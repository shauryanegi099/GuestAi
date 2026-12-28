'use client'
// What somebody types, kept exactly as typed, and what it means.
import { useRef, useState } from 'react'
import type { Read } from '@/core/read'

export interface Typed<T> {
  /** What stands in the field, letter by letter. */
  text: string
  set(text: string): void
  /** What it means. null: it cannot be read, or an optional field is empty. */
  value: T | null
  /** What is wrong, once they have left the field or show() was called. It goes as soon as it is no longer true. */
  error: string | null
  /** Shows now what is wrong. false: something is, so do not go on. */
  show(): boolean
  /** Starts afresh with this text. */
  reset(text?: string): void
  /** For a field: <Field label="Email" {...email.bind} /> */
  bind: { value: string; onChange(text: string): void; onBlur(): void; error: string | null }
}

/** read may be another function on every render, for example when the currency changes. optional: an empty field is fine. */
export function useTyped<T>(first: string, read: (text: string) => Read<T>, { optional = false } = {}): Typed<T> {
  // told: the error may be seen. touched: something was typed.
  const [now, setNow] = useState({ text: first, told: false, touched: false })
  // show() can be called in the same moment as set(), before anything is drawn again.
  const latest = useRef(first)
  const errorOf = (text: string) => {
    if (optional && !text.trim()) return null
    const r = read(text)
    return r.ok ? null : r.error
  }
  const { text, told, touched } = now
  const empty = optional && !text.trim()
  const meant = empty ? null : read(text)
  const error = meant && !meant.ok ? meant.error : null

  const set = (next: string) => {
    latest.current = next
    // Another sentence would only say that they are not done typing. It waits until they leave.
    setNow(n => ({ text: next, told: n.told && errorOf(next) !== null && errorOf(next) === errorOf(n.text), touched: true }))
  }
  const tell = () => setNow(n => (n.told ? n : { ...n, told: true }))
  // Passing through an empty field on the way to another one is no mistake.
  const leave = () => (text || touched) && tell()
  const seen = told ? error : null
  return {
    text,
    set,
    value: meant?.ok ? meant.value : null,
    error: seen,
    show() {
      if (errorOf(latest.current) === null) return true
      tell()
      return false
    },
    reset(next = first) {
      latest.current = next
      setNow({ text: next, told: false, touched: false })
    },
    bind: { value: text, onChange: set, onBlur: leave, error: seen },
  }
}
