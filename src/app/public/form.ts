'use client'
import { useRef, useState, type SyntheticEvent } from 'react'
import { send } from './send'

/**
 * What goes to the server when somebody presses the button, and what is said about it. empty: what is said about a field with nothing in it.
 * The forms also say method="post": pressed before the page is awake, a form would otherwise write the password into the address.
 */
export function useForm<T extends object>(path: `/api/${string}`, empty: Readonly<Record<string, string>>, more: Readonly<Record<string, string>>, done: (answer: T) => void) {
  const [wrong, setWrong] = useState<{ field: string; error: string } | null>(null)
  const [asking, setAsking] = useState(false)
  const busy = useRef(false)
  const names = Object.keys(empty)
  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy.current) return
    const form = e.currentTarget
    // From the fields themselves: what the browser filled in before the page was awake is known only there.
    const typed = new FormData(form)
    const body = Object.fromEntries(names.map(n => [n, String(typed.get(n) ?? '')]))
    const point = (field: string, error: string) => {
      setWrong({ field, error })
      const input = form.elements.namedItem(field || names.at(-1)!)
      if (input instanceof HTMLInputElement) {
        input.focus()
        input.select()
      }
    }
    const missing = names.find(n => !body[n]!.trim())
    if (missing) return point(missing, empty[missing]!)
    busy.current = true
    setAsking(true)
    setWrong(null)
    const r = await send<T>(path, { ...body, ...more })
    // After a yes the next page comes. Until then nobody should be able to press again.
    if (r.ok) return done(r)
    busy.current = false
    setAsking(false)
    const field = r.field && names.includes(r.field) ? r.field : ''
    point(field, r.error)
  }
  return {
    submit,
    asking,
    /** The sentence for this field, or without a name the one for the whole form. */
    says: (field = '') => (wrong?.field === field ? wrong.error : null),
    /** Somebody is mending it. */
    typing: () => setWrong(null),
  }
}
