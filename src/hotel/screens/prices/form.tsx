'use client'
// What should happen to the nights that are chosen: which ones, how much, and what comes of it, in one sentence each.
import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import type { Day } from '@/core/days'
import type { Step } from '@/core/jobs'
import type { Look } from '@/core/look'
import { amountText, currencyOf, type Cents } from '@/core/money'
import { HORIZON } from '@/core/types'
import { MoneyField } from '@/ui/amount'
import { Button } from '@/ui/button'
import { Checks, Choice as Pills } from '@/ui/choice'
import { cx } from '@/ui/cx'
import { Days, type Span } from '@/ui/days'
import { Field } from '@/ui/field'
import { Menu, Popover } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { usePhone } from '@/ui/phone'
import { doText, firstText, HOWS, isOne, nightsText, typesText, WEEKS, type Choice, type How, type Result, type Typed } from './view'
import s from './prices.module.css'

export interface FormHandle {
  /** The cursor goes to the amount, and all of it is chosen, so that what is typed takes its place. */
  focus(): void
}
export interface FormProps {
  look: Look
  choice: Choice
  typed: Typed
  result: Result
  /** Somebody else changed it meanwhile. */
  news: string
  /** It could not be done. */
  no: string
  /** The slip was shown once. The button says "anyway". */
  anyway: boolean
  /** They pressed the button although something is missing. */
  told: boolean
  idea: { price: Cents; why: string } | null
  /** Back to the usual price, if a night has another one. */
  usual: readonly Step[] | null
  go: 'go' | 'quiet'
  away: string | null
  onChoice(choice: Choice): void
  onTyped(typed: Typed): void
  onSave(by: 'enter' | 'press'): void
  onDo(steps: readonly Step[]): void
  onLeave(): void
  /** The sheet of a phone has its own place for the buttons. */
  sheet?: boolean
  /** Which night it is stands above it already. */
  fixed?: boolean
  /** The buttons at its end belong to this form. */
  id?: string
  ref?: Ref<FormHandle>
}

/** First and last night. It is handed on when both are there. */
function Period({ look, from, to, months, onDone }: { look: Look; from: Day; to: Day; months: 1 | 2; onDone(from: Day, to: Day): void }) {
  const [span, setSpan] = useState<Span>({ from, to })
  return (
    <div className={s.period}>
      <p className="soft">{span.to === null ? 'Now the last night.' : 'Press the first night and then the last one.'}</p>
      <Days
        {...span}
        mode="span"
        today={look.today}
        min={look.today}
        max={look.today + HORIZON}
        months={months}
        label="Nights"
        onChange={(from, to) => {
          setSpan({ from, to })
          if (from !== null && to !== null) onDone(from, to)
        }}
      />
    </div>
  )
}

export function Form({ look, choice, typed, result, news, no, anyway, told, idea, usual, go, away, onChoice, onTyped, onSave, onDo, onLeave, sheet, fixed, id, ref }: FormProps) {
  const field = useRef<HTMLDivElement>(null)
  const line = useId()
  const phone = usePhone()
  const { how, unit } = typed
  const code = look.hotel.currency
  useImperativeHandle(ref, () => ({
    focus() {
      const input = field.current?.querySelector('input')
      input?.focus({ preventScroll: true })
      input?.select()
    },
  }))
  // The price can change under the cursor, because somebody else was quicker. What is typed then still takes its place.
  const first = typed.text === null ? firstText(look, choice, how) : null
  useLayoutEffect(() => {
    const input = field.current?.querySelector('input')
    if (first !== null && input && input === document.activeElement) input.select()
  }, [first])
  const type = (text: string) => {
    // "10%" says both at once, and so does "$20".
    const percent = how !== 'set' && how !== 'stay' && /[%٪]/.test(text)
    const money = how !== 'set' && how !== 'stay' && unit === 'percent' && text.includes(currencyOf(code).symbol)
    onTyped({ how, text: percent ? text.replace(/[%٪]/g, '') : money ? text.replace(currencyOf(code).symbol, '') : text, unit: percent ? 'percent' : money ? 'money' : unit })
  }
  const share = (how === 'raise' || how === 'lower') && unit === 'percent'
  const what = { value: typed.text ?? first!, onChange: type, quiet: true, label: how === 'set' ? 'New price' : how === 'stay' ? 'Nights at least' : HOWS.find(h => h.key === how)!.text, className: cx(s.amount, how === 'stay' && s.short), 'aria-describedby': line, 'aria-invalid': (told && !!result.error) || undefined, disabled: !!away }
  const wrong = no || result.error || (anyway && result.odd)
  // Whoever has not typed yet reads who it was. Afterwards also what would happen now.
  const words = wrong || [news, (!news || typed.text !== null) && result.says].filter(Boolean).join(' ')
  const many = look.types.length > 1
  return (
    <form
      id={id}
      className={cx(s.form, sheet && s.inSheet)}
      noValidate
      aria-label={`${typesText(look, choice.types)}, ${nightsText(look, choice.from, choice.to)}`}
      onSubmit={e => {
        e.preventDefault()
        onSave((e.nativeEvent as SubmitEvent).submitter === document.activeElement ? 'press' : 'enter')
      }}
      onKeyDown={e => {
        if (e.key !== 'Escape' || e.defaultPrevented) return
        e.preventDefault()
        e.stopPropagation()
        onLeave()
      }}
    >
      {!fixed && (
        <div className={s.which}>
          {many ? (
            <Popover
              label="Which room types"
              place="top start"
              button={
                <Button size="low">
                  {typesText(look, choice.types)}
                  <Icon name="down" />
                </Button>
              }
            >
              <div className={s.checks}>
                <Checks quiet label="Room types" options={look.types.map(t => ({ key: t.id, text: t.name }))} value={choice.types} onChange={types => onChoice({ ...choice, types })} />
                {choice.types.length < look.types.length && (
                  <Button size="low" onClick={() => onChoice({ ...choice, types: look.types.map(t => t.id) })}>
                    All of them
                  </Button>
                )}
              </div>
            </Popover>
          ) : (
            <b className={s.single}>{look.types[0]?.name}</b>
          )}
          <Popover
            label="Which nights"
            place="top start"
            button={
              <Button size="low">
                {nightsText(look, choice.from, choice.to)}
                <Icon name="down" />
              </Button>
            }
          >
            {close => (
              <Period
                look={look}
                from={choice.from}
                to={choice.to}
                months={phone ? 1 : 2}
                onDone={(from, to) => {
                  onChoice({ ...choice, from, to, week: from === to ? 'all' : choice.week })
                  close()
                }}
              />
            )}
          </Popover>
          {choice.from !== choice.to && (
            <Menu
              label="Which days of the week"
              place="top start"
              button={
                <Button size="low">
                  {WEEKS.find(w => w.key === choice.week)!.text}
                  <Icon name="down" />
                </Button>
              }
              actions={WEEKS.map(w => ({ key: w.key, text: w.text, now: w.key === choice.week, onPick: () => onChoice({ ...choice, week: w.key }) }))}
            />
          )}
        </div>
      )}
      <div className={s.how}>
        <Pills quiet kind="pills" label="What should happen" className={s.hows} options={HOWS} value={how} onChange={(how: How) => onTyped({ how, text: null, unit })} />
        <div ref={field} className={s.field}>
          {how === 'stay' ? <Field {...what} inputMode="numeric" autoComplete="off" end="nights" /> : share ? <Field {...what} inputMode="decimal" autoComplete="off" /> : <MoneyField {...what} code={code} />}
          {(how === 'raise' || how === 'lower') && (
            <Pills
              quiet
              kind="pills"
              label="Percent or money"
              className={s.unit}
              options={[
                { key: 'percent', text: '%' },
                { key: 'money', text: currencyOf(code).symbol },
              ]}
              value={unit}
              onChange={(unit: Typed['unit']) => onTyped({ how, text: typed.text, unit })}
            />
          )}
        </div>
        {!sheet && <FormButtons {...{ choice, result, how, anyway, go, away, onLeave }} />}
      </div>
      <div className={s.words}>
        <p id={line} role="status" className={cx(!news && !wrong && 'soft')}>
          {words} {!wrong && !result.odd && <span className="soft">Bookings that exist keep their price.</span>}
        </p>
        {how !== 'stay' && result.count === 0 && (
          <>
            {idea && isOne(choice) && (
              <Button size="low" title={idea.why} onClick={() => onTyped({ how: 'set', text: amountText(idea.price, code), unit })}>
                Try {look.money(idea.price, true)}, {idea.why}
              </Button>
            )}
            {usual && (
              <Button size="low" why={away} onClick={() => onDo(usual)}>
                Back to the usual price
              </Button>
            )}
          </>
        )}
      </div>
    </form>
  )
}

/** The dark button says how many prices change. */
export function FormButtons({ result, how, anyway, go, away, onLeave, choice, form }: Pick<FormProps, 'result' | 'anyway' | 'go' | 'away' | 'onLeave' | 'choice'> & { how: How; form?: string }): ReactNode {
  const none = result.count === 0
  return (
    <div className={s.do}>
      <Button submit form={form} kind={none ? 'quiet' : go} why={away ?? (none ? result.error || (how === 'stay' ? 'Type how many nights first.' : how === 'set' ? 'Type a new price first.' : 'Type how much first.') : null)}>
        {none ? (how === 'stay' ? 'Set it' : isOne(choice) ? 'Change the price' : 'Change the prices') : doText(result, how, anyway)}
      </Button>
      <Button kind="bare" onClick={onLeave}>
        {isOne(choice) ? 'Leave it' : 'Leave them'}
      </Button>
    </div>
  )
}
