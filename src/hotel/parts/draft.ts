'use client'
// The fields of something new, such as a room type or a colleague. What was typed is still there when somebody comes back.
import { useId, useState } from 'react'
import type { Read } from '@/core/read'
import { useKept } from '../app'

type Readers = Record<string, (text: string) => Read<unknown>>
type Values<R extends Readers> = { [K in keyof R]: R[K] extends (text: string) => Read<infer T> ? T : never }

export function useDraft<R extends Readers>(key: string, first: { [K in keyof R]: string }, readers: R) {
  const id = useId()
  const [typed, setTyped] = useKept(key, first)
  /** What is wrong with these may be seen: they have left the field, or wanted to go on. */
  const [told, setTold] = useState<readonly string[]>([])
  const names = Object.keys(readers) as (keyof R & string)[]
  const read = (name: keyof R & string) => readers[name]!(typed[name])
  const errorOf = (name: keyof R & string) => (r => (r.ok ? null : r.error))(read(name))
  return {
    typed,
    set(name: keyof R & string, text: string) {
      setTyped({ ...typed, [name]: text })
      setTold(told.filter(n => n !== name))
    },
    /** <Field label="Name" {...draft.bind('name')} /> */
    bind(name: keyof R & string) {
      return {
        id: `${id}-${name}`,
        value: typed[name],
        onChange: (text: string) => this.set(name, text),
        onBlur: () => {
          // Passing through an empty field on the way to another one is no mistake.
          if (typed[name].trim() && !told.includes(name)) setTold([...told, name])
        },
        error: told.includes(name) ? errorOf(name) : null,
      }
    },
    /** What all of it means. null: something is missing or wrong, and the cursor stands there now. */
    all(): Values<R> | null {
      setTold(names)
      const wrong = names.find(n => errorOf(n) !== null)
      if (wrong) return (document.getElementById(`${id}-${wrong}`)?.focus(), null)
      return Object.fromEntries(names.map(n => [n, (r => (r.ok ? r.value : null))(read(n))])) as Values<R>
    },
    reset() {
      setTyped(first)
      setTold([])
    },
  }
}
