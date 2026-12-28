'use client'
import { useId, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react'
import { cx } from './cx'
import { Note } from './note'
import { takeCursor, useFresh } from './press'
import s from './button.module.css'

interface Look {
  /** go: the dark one, at most one on the screen, always the next step. quiet: everything else. bare: only the words. */
  kind?: 'go' | 'quiet' | 'bare'
  /** tall: on public pages, and the dark button on a phone. low: inside a row. */
  size?: 'tall' | 'low'
  /** Only a picture, as wide as high. Give it an aria-label. */
  round?: boolean
}
export interface ButtonProps extends Omit<ComponentProps<'button'>, 'type' | 'disabled'>, Look {
  /** It cannot be pressed now, and this is the reason. It stays readable, and says why when somebody presses it. */
  why?: string | null
  /** Shown while the pointer rests on it: "Cmd+Enter" */
  keys?: string
  /** Sends the form it stands in. */
  submit?: boolean
  children?: ReactNode
}

/** For a link that looks like a button. */
export const buttonClass = ({ kind = 'quiet', size, round }: Look = {}, more?: string) => cx(s.button, s[kind], size && s[size], round && s.round, more)

const textOf = (node: ReactNode): string => (typeof node === 'string' || typeof node === 'number' ? String(node) : Array.isArray(node) ? node.map(textOf).join('') : '')

export function Button({ kind, size, round, why, keys, submit, className, onClick, children, ref: given, title, ...rest }: ButtonProps) {
  const own = useRef<HTMLButtonElement>(null)
  const [told, setTold] = useState(false)
  const reason = useId()
  const tooSoon = useFresh(`${rest['aria-label'] ?? ''}${textOf(children)}`)
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    if (tooSoon()) return e.preventDefault()
    takeCursor(e.currentTarget)
    if (why) {
      e.preventDefault()
      setTold(true)
      return
    }
    onClick?.(e)
  }
  return (
    <>
      <button
        {...rest}
        ref={el => {
          own.current = el
          if (typeof given === 'function') return given(el)
          if (given) given.current = el
        }}
        type={submit ? 'submit' : 'button'}
        title={title ?? keys}
        className={buttonClass({ kind, size, round }, className)}
        // Cmd+Enter looks for this one.
        data-go={kind === 'go' && !why ? '' : undefined}
        aria-disabled={why ? true : undefined}
        aria-describedby={cx(rest['aria-describedby'], why && reason) || undefined}
        onClick={press}
      >
        {children}
      </button>
      {why && (
        <span id={reason} className="sr">
          {why}
        </span>
      )}
      {why && told && <Note of={own} text={why} onClose={() => setTold(false)} />}
    </>
  )
}
