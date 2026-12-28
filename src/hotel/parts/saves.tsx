'use client'
// Fields that save themselves when somebody leaves them or presses Enter. Escape puts back what was there. What was changed stands above the box, with Undo.
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import type { Minutes } from '@/core/days'
import type { Step } from '@/core/jobs'
import { amountText, currencyOf, type Cents } from '@/core/money'
import { readMoney, type Read } from '@/core/read'
import { Button } from '@/ui/button'
import { TimeField, type TimeFieldProps } from '@/ui/days'
import { Field, TextArea, type FieldProps, type TextAreaProps } from '@/ui/field'
import { Acts } from '@/ui/say'
import { useApp } from '../app'
import { useAct } from './act'

/** Escape is only taken while there is something to put back. The next one closes what is around the field. lines: Enter begins a new one, so it only saves together with Cmd or Ctrl. */
const keys = (changed: boolean, save: () => void, back: () => void, lines = false) => (e: KeyboardEvent) => {
  if (e.key === 'Enter' && !e.nativeEvent.isComposing && (!lines || e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    if (lines) e.stopPropagation()
    save()
  }
  if (e.key !== 'Escape' || !changed) return
  e.preventDefault()
  e.stopPropagation()
  back()
}

/** Saves what is usual at once. What is unusual, such as a price ten times as high, is only asked. */
export function useSaving() {
  const { store } = useApp()
  const act = useAct()
  const [asks, setAsks] = useState<{ says: string; steps: readonly Step[]; done(): void; back(): void } | null>(null)
  const clear = () => {
    setAsks(null)
    act.clear()
  }
  return {
    away: act.away,
    error: act.error,
    clear,
    /** done: it is on the screen. back: they would rather leave it as it was. */
    save(steps: readonly Step[], done: () => void = () => {}, back: () => void = () => {}) {
      const tried = store.preview(steps)
      const says = tried.ok ? tried.done.flatMap(d => d.unusual || []).join(' ') : ''
      setAsks(says ? { says, steps, done, back } : null)
      if (!says) act.run(steps, undefined, done)
    },
    question: asks && (
      <>
        <p>{asks.says}</p>
        <Acts>
          <Button
            size="low"
            onClick={() => {
              setAsks(null)
              act.run(asks.steps, undefined, asks.done)
            }}
          >
            Change it anyway
          </Button>
          <Button
            size="low"
            kind="bare"
            onClick={() => {
              clear()
              asks.back()
            }}
          >
            Leave it as it was
          </Button>
        </Acts>
      </>
    ),
  }
}

/** One of several, or a switch: what is chosen is saved at once. done: it is on the screen. */
export function useChosen<T>(now: T, steps: (value: T) => Step[], done?: () => void) {
  const saving = useSaving()
  const [wanted, setWanted] = useState<{ value: T } | null>(null)
  const forget = () => setWanted(null)
  return {
    away: saving.away,
    /** What they chose, as long as it is being asked about. */
    value: wanted && saving.question ? wanted.value : now,
    onChange(value: T) {
      saving.clear()
      if (value === now) return forget()
      setWanted({ value })
      const is = () => {
        forget()
        done?.()
      }
      saving.save(steps(value), is, forget)
    },
    error: saving.error || null,
    question: saving.question && <div role="status">{saving.question}</div>,
  }
}

interface Saved<T> {
  /** What is saved now. */
  now: T
  /** How it stands in the field. */
  text?(value: T): string
  read(text: string): Read<T>
  steps(value: T): Step[]
}
/** What a field with words in it needs, on one line or on several. */
function useSaved<T>({ now, text: say = String, read, steps }: Saved<T>, hint: ReactNode, lines: boolean) {
  // null: nobody has typed, so it shows what is saved, also when a colleague changes it.
  const [text, setText] = useState<string | null>(null)
  /** What was saved when they began to type. */
  const [from, setFrom] = useState('')
  const [told, setTold] = useState(false)
  const saving = useSaving()
  const meant = read(text ?? say(now))
  const other = text !== null && from !== say(now) && text !== say(now)
  const back = () => {
    setText(null)
    setTold(false)
    saving.clear()
  }
  const save = () => {
    // The question stands there already, and leaving the field is the way to its buttons.
    if (text === null || saving.question) return
    if (!meant.ok) return setTold(true)
    if (say(meant.value) === say(now)) return back()
    saving.save(steps(meant.value), back, back)
  }
  return {
    value: text ?? say(now),
    onChange(next: string) {
      if (text === null) setFrom(say(now))
      setText(next)
      setTold(false)
      saving.clear()
    },
    onBlur: save,
    onKeyDown: keys(text !== null, save, back, lines),
    says: saving.question ?? (other ? `Somebody changed this ${say(now) ? `to "${say(now)}"` : 'to nothing'} while you were typing. Your text is still here.` : undefined),
    hint,
    error: (told && !meant.ok ? meant.error : saving.error) || null,
  }
}

type Rest<P> = Omit<P, 'value' | 'onChange' | 'error' | 'says' | 'onBlur' | 'onKeyDown'>
export type SavesProps<T> = Saved<T> & Rest<FieldProps>
export function Saves<T>({ now, text, read, steps, hint, ...rest }: SavesProps<T>) {
  const own = useSaved({ now, ...(text && { text }), read, steps }, hint, false)
  return <Field {...rest} {...own} />
}
/** Several lines, such as how to get to the hotel. */
export function SavesText({ now, text, read, steps, hint, ...rest }: Saved<string> & Rest<TextAreaProps>) {
  const own = useSaved({ now, ...(text && { text }), read, steps }, hint, true)
  return <TextArea {...rest} {...own} />
}
/** code: the currency, such as "USD". */
export function SavesMoney({ code, ...rest }: Omit<SavesProps<Cents>, 'read' | 'text' | 'start'> & { code: string }) {
  const { symbol, digits } = currencyOf(code)
  return <Saves inputMode={digits ? 'decimal' : 'numeric'} autoComplete="off" anew {...rest} start={symbol} text={c => amountText(c, code)} read={t => readMoney(t, code)} />
}

export interface SavesTimeProps extends Omit<TimeFieldProps, 'value' | 'onChange' | 'error' | 'says'> {
  now: Minutes | null
  /** There has to be a time. An empty field shows the one before again. */
  needed?: boolean
  steps(value: Minutes | null): Step[]
}
export function SavesTime({ now, needed, steps, ...rest }: SavesTimeProps) {
  const [typed, setTyped] = useState<{ value: Minutes | null } | null>(null)
  const saving = useSaving()
  const back = () => {
    setTyped(null)
    saving.clear()
  }
  const save = (value: Minutes | null) => (value === now || (needed && value === null) ? back() : saving.save(steps(value), back, back))
  /** What cannot be read is not the same as an empty field. */
  const leave = (text: string) => {
    if (typed && !saving.question && (typed.value !== null || !text.trim())) save(typed.value)
  }
  return (
    <TimeField
      {...rest}
      value={typed ? typed.value : now}
      onChange={value => {
        setTyped({ value })
        saving.clear()
        // "7" was asked about, and they pressed one of the answers.
        if (value !== null && !(document.activeElement instanceof HTMLInputElement)) save(value)
      }}
      onBlur={e => leave(e.currentTarget.value)}
      onKeyDown={e => {
        const field = e.currentTarget
        keys(typed !== null, () => leave(field.value), back)(e)
      }}
      says={saving.question ?? undefined}
      error={saving.error || null}
    />
  )
}
