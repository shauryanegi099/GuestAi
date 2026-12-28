'use client'
// A field in which somebody types what they mean: "friday", "half past three". It says how that was understood, and asks when it can mean two things.
import { useState } from 'react'
import type { Read } from '@/core/read'
import { Button } from './button'
import s from './meant.module.css'

/** ask: it can mean each of these, so nobody guesses. */
export type Answer<T> = Read<T> | { ask: readonly T[] }

const valueOf = <T,>(a: Answer<T> | null) => (a && 'ok' in a && a.ok ? a.value : null)
const errorOf = <T,>(a: Answer<T> | null) => (a && 'ok' in a && !a.ok ? a.error : null)

/** value null: it is not known, also while the text cannot be read. So nobody ever works with an older value than the one on the screen. */
export function useMeant<T>({ value, say, read, onChange }: { value: T | null; say(value: T): string; read(text: string): Answer<T>; onChange(value: T | null): void }) {
  // sent: what the text meant when it was typed. If the value is another one by now, somebody chose it elsewhere, and the text is old.
  const [typed, setTyped] = useState<{ text: string; sent: T | null; told: boolean } | null>(null)
  const live = typed && Object.is(typed.sent, value) ? typed : null
  const answer = (text: string) => (text.trim() ? read(text) : null)
  const now = live && answer(live.text)
  const wrong = errorOf(now)
  return {
    text: live ? live.text : value === null ? '' : say(value),
    /** They are still typing. */
    typing: live !== null,
    ask: now && 'ask' in now ? now.ask : null,
    /** What is wrong, once they have left the field. */
    error: live?.told ? wrong : null,
    /** The same, whether they have left or not. */
    wrong,
    set(text: string) {
      const next = answer(text)
      const sent = valueOf(next)
      setTyped({ text, sent, told: !!live?.told && wrong !== null && errorOf(next) === wrong })
      if (!Object.is(sent, value)) onChange(sent)
    },
    /** What was understood is written out: "8 jan" becomes "Fri 8 Jan". What was not stays as it is. */
    leave() {
      if (live) setTyped(wrong !== null || (now && 'ask' in now) ? { ...live, told: true } : null)
    },
    take(value: T) {
      setTyped(null)
      onChange(value)
    },
  }
}

/** It can mean two things: both of them, each a button. */
export function Ask<T extends string | number>({ values, say, onTake }: { values: readonly T[]; say(value: T): string; onTake(value: T): void }) {
  return (
    <span className={s.ask}>
      <span>Which one?</span>
      {values.map(v => (
        <Button key={v} size="low" onClick={() => onTake(v)}>
          {say(v)}
        </Button>
      ))}
    </span>
  )
}
