'use client'
// The confirmation of a new booking. It is a field in the open booking, and the dark button sends what stands in it.
import { useState } from 'react'
import type { Booking } from '@/core/types'
import { TextArea } from '@/ui/field'
import { useApp, useHotel, useLook, useMe } from '../../app'
import { LONGEST, NO_MAIL } from '../../parts/write'
import { carried } from './letters'
import { isNew, justBooked, type Just } from './next'
import s from './booking.module.css'

/** What somebody has done with it. */
interface Begun {
  /** null: it still has the words of Guest AI. */
  text: string | null
  /** The words that were changed. */
  was: string
  /** It is sent, or nobody wants it. */
  over: boolean
}
const AS_IT_IS: Begun = { text: null, was: '', over: false }

interface LetterProps {
  label: string
  text: string
  onChange(text: string): void
}
/** From the booking until it is sent. What is done with the booking in between does not take it away, and neither does the clock while somebody writes. */
export function useConfirm(b: Booking): { just: Just; letter: LetterProps | null; anew(): void; end(): void } | null {
  const { kept } = useApp()
  const look = useLook()
  const me = useMe()
  const entries = useHotel(n => n.entries)
  const key = `letter ${b.id}`
  const read = () => ({ of: b.id, shown: false, begun: (kept.get(key) as Begun | undefined) ?? AS_IT_IS })
  const [held, hold] = useState(read)
  const mine = held.of === b.id ? held : read()
  const { begun } = mine
  // Whoever comes to the desk today is checked in, whatever was written.
  const shown = mine.shown || isNew(look, b, entries, me.name) || (begun.text !== null && b.from > look.today)
  if (held.of !== b.id || held.shown !== shown) hold({ ...mine, shown })

  const just = shown && !begun.over ? justBooked(look, b) : null
  if (!just) return null
  const set = (more: Partial<Begun>) => {
    const next = { ...begun, ...more }
    kept.set(key, next)
    hold({ of: b.id, shown, begun: next })
  }
  const anew = () => set(AS_IT_IS)
  const end = () => set({ ...AS_IT_IS, over: true })
  const words = just.letter
  if (words === undefined) return { just, letter: null, anew, end }
  const same = begun.text === null || begun.was === words
  const mended = same ? null : carried(begun.text!, begun.was, words)
  const text = mended ?? begun.text ?? words
  const old = !same && mended === null
  const g = look.guest(b)
  const to = g.email || g.phone
  return {
    just: { ...just, letter: text, old },
    letter: {
      label: to ? `Confirmation to ${to}` : 'Confirmation',
      text,
      onChange: next => set(next === words ? AS_IT_IS : { text: next, was: old ? begun.was : words }),
    },
    anew,
    end,
  }
}

export function Letter({ label, text, onChange }: LetterProps) {
  return (
    <div className={s.letter} data-letter="">
      <TextArea label={label} letters={LONGEST} least={2} value={text} onChange={onChange} hint={NO_MAIL} />
    </div>
  )
}
