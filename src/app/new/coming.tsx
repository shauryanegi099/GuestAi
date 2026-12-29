'use client'
// Whoever comes from Cloudbeds need not type anything: with their key the hotel fills itself in, and the bookings follow when it is kept.
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { useStore } from 'zustand'
import { newHotel, type Setup } from '@/core/setup'
import { count, sameName } from '@/core/words'
import type { Theirs } from '@/move/cloudbeds'
import { asker, cameOver, Mover, type Moving } from '@/move/mover'
import { PRACTICE } from '@/move/practice'
import { Way, WhereIsTheKey } from '@/move/where'
import { readMet } from '@/guide/met'
import { Button } from '@/ui/button'
import { Field } from '@/ui/field'
import { Fold } from '@/ui/fold'
import { zoneHere } from './guess'
import { fromThere, type Draft } from './draft'
import s from './new.module.css'

export interface Coming {
  /** Of the hotel that was filled in. Only in this page, and only while it is open. */
  key: string
  /** What was filled in, and what was not. */
  says: string
  comes(key: string, says: string): void
  /** Under way after the hotel was made. */
  moving: Moving
  /** With the hotel as it was sent, and what each of its kinds is called over there. */
  bring(setup: Setup, there: readonly (string | undefined)[]): void
  again(): void
}
export function useComing(): Coming {
  const [{ key, says }, setThere] = useState({ key: '', says: '' })
  const [mover] = useState(() => new Mover(asker()))
  const [sent, setSent] = useState<Parameters<Coming['bring']> | null>(null)
  const moving = useStore(mover.state)
  const under = moving.stage.is === 'reading' || moving.stage.is === 'taking'
  useEffect(() => {
    if (!under) return
    const stay = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', stay)
    return () => removeEventListener('beforeunload', stay)
  }, [under])
  const bring = useCallback(
    (setup: Setup, there: readonly (string | undefined)[]) => {
      if (!key) return
      setSent([setup, there])
      // The same answers give the same rooms and types here as on the server.
      const made = newHotel('new', setup, Date.now())
      if (!made.ok) return
      const { rooms, types, hotel } = made.value.data
      const now = { rooms, types }
      // Somebody can have given a kind another name here. Its bookings still come under the old one.
      const said = Object.fromEntries(there.flatMap((name, i) => (t => (name && t ? [[name, t.id]] : []))(types.find(t => sameName(t.name, setup.types[i]!.name)))))
      void (async () => {
        const { bag } = mover.state.getState()
        if (bag || (await mover.read(key, hotel[0]!.openDay, setup.currency, now, said))) await mover.take(now)
      })()
    },
    [key, mover],
  )
  const comes = useCallback((key: string, says: string) => setThere({ key, says }), [])
  return useMemo(() => ({ key, says, comes, moving, bring, again: () => sent && bring(...sent) }), [key, says, comes, moving, bring, sent])
}
/** Why nobody should leave the page yet. */
export const onTheWay = ({ key, moving: { stage } }: Coming) => (key && (stage.is === 'reading' || stage.is === 'taking') ? 'Your bookings are still on their way. It takes a minute or two.' : null)

/** At the first question. */
export function FromThere({ draft, change, coming }: { draft: Draft; change(next: Draft): void; coming: Coming }) {
  // Whoever has said that they use it finds it open.
  const [open, setOpen] = useState(() => readMet().uses === 'Cloudbeds')
  const [typed, setTyped] = useState('')
  /** With which key it is looking right now. */
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const look = async (key: string) => {
    if (busy) return
    if (!key) return setError('Paste the key first.')
    setBusy(key)
    setError('')
    const a = (await asker()('/api/move/look', { key })) as { ok: true; hotel: Theirs } | { ok: false; error: string }
    setBusy('')
    if (!a.ok) return setError(a.error)
    const { draft: next, says } = fromThere(draft, a.hotel, zoneHere())
    change(next)
    coming.comes(key, says)
    setTyped('')
  }
  if (coming.says) return <p role="status">{coming.says}</p>
  return (
    <div>
      <Button kind="bare" size="low" className={s.bare} aria-expanded={open} onClick={() => setOpen(!open)}>
        Coming from Cloudbeds? It can fill this in
      </Button>
      <Fold open={open}>
        <div className={s.there}>
          <Field
            id="new-key"
            data-later=""
            type="password"
            label="The key from Cloudbeds"
            autoComplete="off"
            value={typed}
            onChange={t => (setTyped(t), setError(''))}
            error={error}
            hint="It opens Cloudbeds now, and is not kept anywhere."
            onKeyDown={(e: KeyboardEvent) => {
              // Enter means this field, not the next question.
              if (e.key !== 'Enter') return
              e.preventDefault()
              void look(typed.trim())
            }}
          />
          <div className={s.under}>
            <Button aria-busy={!!busy && busy !== PRACTICE} onClick={() => void look(typed.trim())}>
              {busy && busy !== PRACTICE ? 'Looking' : 'Fill it in'}
            </Button>
            <WhereIsTheKey />
          </div>
          <Button kind="bare" size="low" className={s.bare} aria-busy={busy === PRACTICE} onClick={() => void look(PRACTICE)}>
            No key at hand? Try it with a practice hotel
          </Button>
        </div>
      </Fold>
    </div>
  )
}

/** Below the recovery code. */
export function Under({ coming }: { coming: Coming }) {
  const { stage, result, bag } = coming.moving
  if (!coming.key || stage.is === 'ready') return null
  if (stage.is === 'reading' || stage.is === 'taking')
    return (
      <div className={s.moving}>
        <Way says={stage.is === 'reading' ? `Reading Cloudbeds: ${stage.says}` : `Coming over: ${stage.says}`} part={stage.is === 'reading' ? stage.part / 2 : 0.5 + stage.part / 2} />
      </div>
    )
  return (
    <div className={s.moving}>
      {stage.error ? (
        <>
          <p role="alert">
            {result.brought ? `${count(result.brought, 'booking')} are here, and then it stopped. ` : 'The bookings are not here yet. '}
            {stage.error}
          </p>
          <Button onClick={coming.again}>Try again</Button>
        </>
      ) : stage.is === 'done' ? (
        <p role="status">{cameOver(result, bag)}</p>
      ) : null}
    </div>
  )
}
