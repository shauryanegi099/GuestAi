'use client'
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { useAuto } from './auto'
import { cx } from './cx'
import { Fold } from './fold'
import s from './field.module.css'

export interface AroundProps {
  label: ReactNode
  /** The label is only heard, because something beside the field already says it. */
  quiet?: boolean
  hint?: ReactNode
  /** What it understood, or what it still has to know. It takes the place of the hint, and is read aloud when it changes. */
  says?: ReactNode
  error?: string | null
  /** What can be done about the error. It stands below it. */
  help?: ReactNode
  className?: string
}
/** The ids that tie a field to its words. The names in here belong to the field with this id. */
const ids = (id: string) => ({ label: `${id}-label`, hint: `${id}-hint`, error: `${id}-error` })
export const labelOf = (id: string) => ids(id).label
/** For a group of several things, which has no field that a label could point at. */
export const groupBy = (id: string, around: Pick<AroundProps, 'error' | 'hint'>) => ({ id, 'aria-labelledby': ids(id).label, 'aria-describedby': saidBy(id, around), 'aria-invalid': around.error ? true : undefined })
/** What a field says about itself, for screen readers: what stands below it at this moment. */
export const saidBy = (id: string, { error, hint }: Pick<AroundProps, 'error' | 'hint'>, more?: string) => cx(more, error ? ids(id).error : hint ? ids(id).hint : null) || undefined

/** The words around a field, or around a group of choices: the label above it, and below it one place that the hint and the error share. */
export function Around({ id, group, label, quiet, hint, says, error, help, className, children }: AroundProps & { id: string; group?: boolean; children: ReactNode }) {
  const of = ids(id)
  const Label = group ? 'p' : 'label'
  return (
    <div className={cx(s.field, className)}>
      <Label id={of.label} {...(!group && { htmlFor: id })} className={quiet ? 'sr' : s.label}>
        {label}
      </Label>
      {children}
      <div aria-live="polite">
        <Fold open={!!error} quick>
          {error && (
            <p id={of.error} className={cx(s.below, s.error)}>
              {error}
            </p>
          )}
        </Fold>
        <Fold open={!!error && !!help} quick>
          {help && <div className={cx(s.below, s.says)}>{help}</div>}
        </Fold>
        <Fold open={!!says && !error} quick>
          {says && <div className={cx(s.below, s.says)}>{says}</div>}
        </Fold>
      </div>
      <Fold open={!!hint && !error && !says} quick>
        {hint && (
          <div id={of.hint} className={s.below}>
            {hint}
          </div>
        )}
      </Fold>
    </div>
  )
}

/** A press on a sign or on the ground of a field is meant for the field. */
const toField = {
  onMouseDown(e: MouseEvent<HTMLElement>) {
    if (!(e.target instanceof Element) || e.target.closest('input, textarea, button')) return
    e.preventDefault()
    e.currentTarget.querySelector<HTMLElement>('input, textarea')?.focus()
  },
}
/** The box itself, with an input or a textarea in it. Directly behind that one stands the ring: it shows where the cursor is. */
export function Box({ start, end, children, className }: { start?: ReactNode; end?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cx(s.box, className)} {...toField}>
      {start !== undefined && <span className={s.start}>{start}</span>}
      {children}
      {end !== undefined && <span className={s.end}>{end}</span>}
    </div>
  )
}
/** The whole text is chosen when the cursor enters, so typing takes its place. A second press puts the cursor between the letters, as everywhere. */
export const whole = {
  onMouseDown(e: MouseEvent<HTMLInputElement>) {
    const field = e.currentTarget
    // Everything is still chosen, because the cursor came with Tab or by itself: this press only says "here", and what they type next takes its place.
    const all = field.value !== '' && field.selectionStart === 0 && field.selectionEnd === field.value.length
    if (e.button !== 0 || (document.activeElement === field && !(all && pressed !== field))) return
    e.preventDefault()
    pressed = field
    field.focus()
    field.select()
  },
  onFocus: (e: FocusEvent<HTMLInputElement>) => e.currentTarget.select(),
  onBlur: () => void (pressed = null),
}
/** The field that was pressed since the cursor is in it. */
let pressed: Element | null = null
export const ring = <span className={s.ring} aria-hidden="true" />
export const inputClass = s.input

const KINDS = {
  text: {},
  // Browsers clean what is typed into a field of type "email". Then it would not be what they typed.
  email: { inputMode: 'email', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false },
  tel: { type: 'tel' },
  password: { type: 'password', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false },
} as const satisfies Record<string, ComponentProps<'input'>>

export interface FieldProps extends Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'className'>, AroundProps {
  value: string
  onChange(text: string): void
  type?: keyof typeof KINDS
  /** What is typed takes the place of what stands there. Fields with the number keys always do that: 100 before 129 would be a dear night. */
  anew?: boolean
  /** A sign or a unit inside the field, such as "$" or "nights". */
  start?: ReactNode
  /** In a password it takes the place of "Show", also when it is empty. */
  end?: ReactNode
}
/** One line. Enter and Escape are left to the form around it. */
export function Field({ label, quiet, hint, says, error, help, className, value, onChange, type = 'text', anew, start, end, id: given, autoFocus, ...rest }: FieldProps) {
  const made = useId()
  const id = given ?? made
  const auto = useAuto(id, autoFocus)
  const secret = useSecret(id, type === 'password', rest.disabled)
  const all = anew ?? (rest.inputMode === 'decimal' || rest.inputMode === 'numeric')
  // With a wrong password it is the most useful thing to know, so it stands beside what is wrong.
  const around = { label, quiet, error: error && secret.caps ? `${error} Caps lock is on.` : error, help, says, hint: secret.caps ? 'Caps lock is on.' : hint, className }
  return (
    <Around id={id} {...around}>
      <Box start={start} end={end ?? secret.button}>
        <input
          {...KINDS[type]}
          {...rest}
          {...auto}
          {...(secret.shown && { type: 'text' })}
          id={id}
          className={s.input}
          value={value}
          onChange={e => onChange(e.target.value)}
          onMouseDown={e => (all && whole.onMouseDown(e), rest.onMouseDown?.(e))}
          onFocus={e => (all && whole.onFocus(e), rest.onFocus?.(e))}
          onKeyDown={e => (secret.look(e), rest.onKeyDown?.(e))}
          onKeyUp={e => (secret.look(e), rest.onKeyUp?.(e))}
          onMouseUp={e => (secret.look(e), rest.onMouseUp?.(e))}
          onBlur={e => (secret.leave(), whole.onBlur(), rest.onBlur?.(e))}
          aria-invalid={error || rest['aria-invalid'] ? true : undefined}
          aria-describedby={saidBy(id, around, rest['aria-describedby'])}
        />
        {ring}
      </Box>
    </Around>
  )
}

/** A password can be shown, and somebody whose capitals are locked hears about it before it is wrong. */
function useSecret(id: string, on: boolean, off = false) {
  const [shown, setShown] = useState(false)
  const [caps, setCaps] = useState(false)
  const field = () => document.getElementById(id) as HTMLInputElement
  const cursor = useRef<[number | null, number | null] | null>(null)
  useLayoutEffect(() => {
    // Browsers move the cursor when a field changes its kind.
    if (cursor.current) field().setSelectionRange(...cursor.current)
    cursor.current = null
  })
  return {
    shown,
    caps,
    look: (e: KeyboardEvent | MouseEvent) => on && setCaps(e.getModifierState('CapsLock')),
    leave: () => on && setCaps(false),
    button: on ? (
      <button
        type="button"
        className={s.show}
        disabled={off}
        aria-label={shown ? 'Hide the password' : 'Show the password'}
        onMouseDown={e => e.preventDefault()}
        onClick={() => {
          cursor.current = [field().selectionStart, field().selectionEnd]
          setShown(!shown)
        }}
      >
        {shown ? 'Hide' : 'Show'}
      </button>
    ) : undefined,
  }
}

export interface TextAreaProps extends Omit<ComponentProps<'textarea'>, 'value' | 'onChange' | 'className' | 'rows'>, AroundProps {
  value: string
  onChange(text: string): void
  /** Lines that are always there, and the most it grows to. After that it scrolls. */
  least?: number
  most?: number
  /** So many letters are allowed. Shortly before the end it says how many there are. */
  letters?: number
}
/** Several lines, as high as its text. Enter begins a new line, Cmd+Enter is left to the page. */
export function TextArea({ label, quiet, hint, says, error, className, value, onChange, least = 3, most = 12, letters, id: given, autoFocus, ...rest }: TextAreaProps) {
  const made = useId()
  const id = given ?? made
  const auto = useAuto(id, autoFocus)
  const long = letters ? [...value].length : 0
  const around = { label, quiet, error, says, className, hint: letters && long > letters * 0.88 && !error ? `${long} of ${letters} letters` : hint }
  return (
    <Around id={id} {...around}>
      <Box>
        {/* The same words stand invisibly behind it and give it their height. They are real words, because Safari does not always follow an attr() that changes. */}
        <span className={s.grow} style={{ '--least': least, '--most': most } as CSSProperties}>
          <span className={s.copy} aria-hidden="true">{`${value} `}</span>
          <textarea {...rest} {...auto} id={id} className={s.area} rows={1} value={value} onChange={e => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={saidBy(id, around, rest['aria-describedby'])} />
          {ring}
        </span>
      </Box>
    </Around>
  )
}
