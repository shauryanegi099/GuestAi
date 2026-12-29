'use client'
// The file beside the words in the box: chosen, dropped anywhere on the page, or pasted.
import { useEffect, useEffectEvent, useState, type ChangeEvent, type ClipboardEvent } from 'react'
import type { Attached } from '@/ai/list'
import { count } from '@/core/words'
import { useApp, useLook } from '../app'
import { attach, attachText, KINDS } from '../parts/attach'
import { LONGEST } from '../conversation'

type Reader = typeof import('@/ai/reader')
const holdsFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')

/** on: whether this person may book guests. ready: a file is here, so the words about it can come. */
export function useAttached({ on, ready }: { on: boolean; ready(): void }) {
  const { store } = useApp()
  const look = useLook()
  const [file, put] = useState<Attached | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)

  const set = (next: Attached | null) => {
    put(next)
    setError('')
  }
  const got = (r: Awaited<ReturnType<typeof attach>>) => {
    setBusy(false)
    if (!r.ok) return setError(r.error)
    set(r.file)
    ready()
  }
  const take = async (all: FileList | null | undefined) => {
    const [first, more] = all ?? []
    if (!first) return
    if (more) return setError('One file at a time, please.')
    setBusy(true)
    got(await attach(first, store.claude).catch(() => ({ ok: false as const, error: 'This file cannot be read.' })))
  }
  // A file that misses the box would open in place of the whole page.
  const drop = useEffectEvent((e: DragEvent) => {
    if (!holdsFile(e) || e.defaultPrevented) return
    e.preventDefault()
    setOver(false)
    if (on) void take(e.dataTransfer?.files)
  })
  const drag = useEffectEvent((e: DragEvent) => {
    if (!holdsFile(e) || e.defaultPrevented) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = on ? 'copy' : 'none'
    setOver(on)
  })
  useEffect(() => {
    // It has left the window when it goes nowhere else.
    const away = (e: DragEvent) => !e.relatedTarget && setOver(false)
    const [onDrop, onDrag] = [(e: DragEvent) => drop(e), (e: DragEvent) => drag(e)]
    window.addEventListener('drop', onDrop)
    window.addEventListener('dragover', onDrag)
    window.addEventListener('dragleave', away)
    return () => {
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('dragover', onDrag)
      window.removeEventListener('dragleave', away)
    }
  }, [])
  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(''), 12_000)
    return () => clearTimeout(t)
  }, [error])

  return {
    on, file, error, busy, over, set, kinds: KINDS,
    choose(e: ChangeEvent<HTMLInputElement>) {
      const field = e.currentTarget
      // The same file can be chosen again.
      void take(field.files).then(() => (field.value = ''))
    },
    /** A list becomes a file of its own, so that there is room for what should happen with it. */
    paste(e: ClipboardEvent, reader: Reader | null) {
      if (!on) return
      const text = e.clipboardData.getData('text/plain')
      // Whoever copies cells also copies a picture of them.
      if (!text.trim()) {
        if (!e.clipboardData.files.length) return
        e.preventDefault()
        return void take(e.clipboardData.files)
      }
      if (text.length <= LONGEST && !(text.includes('\n') && reader?.isList(text, look))) return
      e.preventDefault()
      got(attachText(`Pasted, ${count(text.trim().split('\n').length, 'line')}`, text))
    },
  }
}
