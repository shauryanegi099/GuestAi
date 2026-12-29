'use client'
// The microphone in the box. Pressed once it listens until the sentence is over. Held, it listens until it is let go, like a walkie-talkie.
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { asMeant, canHear, Ear, nowTold, quiet, wasTold, type EarNow } from '../speech'
import s from './box.module.css'

/** A press that lasts longer than this is held. */
const HELD = 320
const never = () => () => {}

export function useEar({ words, done }: { words(text: string): void; done(text: string): void }) {
  const [ear] = useState(() => new Ear())
  const [now, setNow] = useState<EarNow>(ear.now)
  /** Before the first use it says once where the sound goes. */
  const [asks, setAsks] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const can = useSyncExternalStore(never, canHear, () => false)
  const heard = useEffectEvent(words)
  const over = useEffectEvent(done)
  useEffect(() => ear.tell({ words: t => heard(asMeant(t)), done: t => over(asMeant(t)), now: setNow }), [ear])

  const on = now.state !== 'off'
  const busy = on || !!now.error
  useEffect(() => {
    if (!busy) return
    // Any key and any touch stops it, so that a wrong word can be repaired before it is sent.
    const key = (e: KeyboardEvent) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return
      if (on && button.current?.contains(e.target as Node) && (e.key === ' ' || e.key === 'Enter')) return
      const was = ear.on
      ear.stop()
      if (!was) return
      document.getElementById('box')?.focus()
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
    }
    const touch = (e: Event) => {
      if (!button.current?.contains(e.target as Node)) ear.stop()
    }
    // Nobody listens to somebody who is looking at something else.
    const gone = () => document.hidden && ear.stop()
    document.addEventListener('keydown', key, true)
    document.addEventListener('pointerdown', touch, true)
    document.addEventListener('visibilitychange', gone)
    return () => {
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('pointerdown', touch, true)
      document.removeEventListener('visibilitychange', gone)
    }
  }, [busy, on, ear])

  const open = (held = false) => {
    // It does not listen to itself.
    quiet()
    if (wasTold()) ear.open(held)
    else setAsks(true)
  }
  return {
    ear,
    now,
    on,
    can,
    asks,
    button,
    open,
    yes: () => {
      nowTold()
      setAsks(false)
      ear.open()
    },
    no: () => setAsks(false),
  }
}
export type EarHook = ReturnType<typeof useEar>

export function Speak({ is, className }: { is: EarHook; className?: string }) {
  const { ear, now, on, open, button } = is
  const press = useRef<{ at: number; stops: boolean; timer?: ReturnType<typeof setTimeout> } | null>(null)
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !e.isPrimary) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const mouse = e.pointerType === 'mouse'
    press.current = { at: e.timeStamp, stops: ear.on }
    if (ear.on || !wasTold()) return
    // With a finger only letting go counts as a press for the browser. Until then it may refuse the microphone.
    if (mouse) open(true)
    else press.current.timer = setTimeout(() => open(true), HELD)
  }
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    const p = press.current
    if (!p) return
    clearTimeout(p.timer)
    if (p.stops) return ear.finish()
    if (!ear.on) return open()
    if (e.timeStamp - p.at < HELD) ear.letGo()
    else ear.finish()
  }
  return (
    <button
      ref={button}
      type="button"
      className={cx(s.send, s.speak, on && s.listens, className)}
      aria-label={on ? 'Stop listening' : 'Speak'}
      aria-pressed={on}
      data-state={now.state}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={() => {
        clearTimeout(press.current?.timer)
        press.current = null
        ear.stop()
      }}
      onContextMenu={e => e.preventDefault()}
      onClick={() => {
        // The pointer has done it already. This is for the keyboard, and for everything that presses without a pointer.
        if (press.current) return void (press.current = null)
        if (ear.on) ear.finish()
        else open()
      }}
    >
      <Icon name={on ? 'stop' : 'speak'} />
    </button>
  )
}
