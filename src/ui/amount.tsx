'use client'
// An amount of money, and a number of something. What is typed is never corrected, and the whole of it is chosen when the cursor enters.
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { currencyOf } from '@/core/money'
import { readCount } from '@/core/read'
import { Field, type FieldProps } from './field'
import { Icon } from './icon'
import s from './amount.module.css'

type Rest = Omit<FieldProps, 'type' | 'start' | 'end'>

export interface MoneyFieldProps extends Rest {
  /** The currency, such as "USD". Its sign stands in the field. */
  code: string
}
/** inputMode="text" where "10%" or "half" can be typed too: the number keys of a phone have no letters. */
export function MoneyField({ code, ...rest }: MoneyFieldProps) {
  const { symbol, digits } = currencyOf(code)
  return <Field inputMode={digits ? 'decimal' : 'numeric'} autoComplete="off" anew {...rest} start={symbol} />
}

export interface CountFieldProps extends Omit<Rest, 'label'> {
  label: string
  min?: number
  max: number
  /** Begins the sentence that says why it goes no further: "Nights can be at most 90." Without it, the label does. */
  what?: string
}
/** The arrow keys and the buttons change it by one, and holding a button goes on. */
export function CountField({ min = 0, max, what, value, onChange, says, ...rest }: CountFieldProps) {
  const made = useId()
  const id = rest.id ?? made
  /** What a button did, for those who do not see it. */
  const [said, setSaid] = useState('')
  const [why, setWhy] = useState<string | null>(null)
  const [held, setHeld] = useState<0 | 1 | -1>(0)
  /** They hold it, and it went on by itself. The press that ends it counts no more. */
  const went = useRef(false)
  const locked = !!(rest.disabled || rest.readOnly)
  const stepped = useRef(false)

  const read = readCount(value, 0, 1e9, '')
  const now = read.ok ? read.value : Number.parseInt(value, 10)
  const next = (by: 1 | -1) => (Number.isNaN(now) ? min : Math.max(min, Math.min(max, now + by)))
  const ends = (by: 1 | -1) => next(by) === now

  const step = (by: 1 | -1) => {
    if (locked) return
    if (ends(by)) {
      const no = readCount(String(now + by), min, max, what ?? rest.label)
      setWhy(no.ok ? null : no.error)
      setHeld(0)
      return
    }
    stepped.current = true
    setWhy(null)
    setSaid(String(next(by)))
    onChange(String(next(by)))
  }
  const again = useEffectEvent((by: 1 | -1) => {
    went.current = true
    step(by)
  })
  useEffect(() => {
    if (!held) return
    let timer = setTimeout(function on() {
      again(held)
      timer = setTimeout(on, 90)
    }, 400)
    const stop = () => setHeld(0)
    addEventListener('blur', stop)
    return () => {
      clearTimeout(timer)
      removeEventListener('blur', stop)
    }
  }, [held])
  // A new number is chosen as a whole again.
  useLayoutEffect(() => {
    const field = document.getElementById(id)
    if (stepped.current && field instanceof HTMLInputElement && field === document.activeElement) field.select()
    stepped.current = false
  }, [value, id])

  const button = (by: 1 | -1) => (
    <button
      type="button"
      // The arrow keys do the same in the field.
      tabIndex={-1}
      className={s.step}
      aria-label={`${by < 0 ? 'One less' : 'One more'}, ${rest.label}`}
      aria-disabled={locked || ends(by) || undefined}
      // The cursor stays where it is, and no keyboard comes up.
      onMouseDown={e => e.preventDefault()}
      onPointerDown={e => {
        went.current = false
        if (e.button === 0 && !locked) setHeld(by)
      }}
      onPointerUp={() => setHeld(0)}
      onPointerLeave={() => setHeld(0)}
      onPointerCancel={() => setHeld(0)}
      onContextMenu={e => e.preventDefault()}
      onClick={e => {
        // A screen reader or a voice presses without a pointer. That is never the end of a hold.
        if (e.detail === 0 || !went.current) step(by)
      }}
    >
      <Icon name={by < 0 ? 'minus' : 'plus'} />
    </button>
  )
  return (
    <Field
      inputMode="numeric"
      autoComplete="off"
      {...rest}
      id={id}
      value={value}
      onChange={text => {
        setWhy(null)
        onChange(text)
      }}
      says={why ?? says}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          step(e.key === 'ArrowUp' ? 1 : -1)
        }
        rest.onKeyDown?.(e)
      }}
      onBlur={e => {
        setWhy(null)
        rest.onBlur?.(e)
      }}
      end={
        <span className={s.steps}>
          {button(-1)}
          {button(1)}
          <span className="sr" role="status">
            {said}
          </span>
        </span>
      }
    />
  )
}
