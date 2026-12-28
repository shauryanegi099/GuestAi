'use client'
// What one press cannot answer: how they paid, what happens to nights they do not use, what stays with the hotel. It unfolds above the buttons, and its own buttons take their place.
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { step, type Step } from '@/core/jobs'
import { leaving } from '@/core/jobs/guests'
import { readReason } from '@/core/read'
import type { Booking } from '@/core/types'
import { count } from '@/core/words'
import { Button } from '@/ui/button'
import { Choice } from '@/ui/choice'
import { Field } from '@/ui/field'
import { useTyped } from '@/ui/typed'
import { useDark, useLook, useMe } from '../../app'
import { Act } from '../../parts/act'
import { useAmount } from '../../parts/amount'
import { InFoot } from '../foot'
import { after, giveBack, howBack, type Question } from './next'
import { earlyOf, keepWays, lessOf, more, readShare, REASONS, usuals, type Keep } from './sums'
import s from './booking.module.css'

interface Props {
  b: Booking
  /** It is done, or they do not want it any more. */
  onClose(): void
}
export function Ask({ what, ...rest }: Props & { what: Question }) {
  switch (what) {
    case 'pay': return <Pay {...rest} />
    case 'leave': return <Leave {...rest} />
    case 'cancel': return <Stop {...rest} job="cancel" />
    case 'noshow': return <Stop {...rest} job="noShow" />
    case 'add': return <Add {...rest} />
    case 'less': return <TakeOff {...rest} />
    case 'price': return <Price {...rest} />
  }
}

const HOW = [
  { how: 'card', text: 'Card' },
  { how: 'cash', text: 'Cash' },
  { how: 'bank', text: 'Bank transfer' },
  { how: 'other', text: 'Other' },
] as const

/** Four equal buttons, and each of them writes it down at once. then: what follows when everything is paid. */
function Paying({ b, due, then, onClose, more: below }: Props & { due: number; then?: Step; more?: ReactNode }) {
  const look = useLook()
  const me = useMe()
  const amount = useAmount(due)
  const cents = amount.value
  const left = cents === null ? 0 : due - cents
  const pay = (how: (typeof HOW)[number]['how']) => step('pay', { booking: b.id, cents: cents ?? due, how })
  // Too much, or something else the bill does not allow. It is known before anybody presses.
  const no = cents === null ? '' : refusal(after(look, [pay('card')], me))
  const buttons = useRef<HTMLDivElement>(null)
  return (
    <div
      // The cursor stands on the first way to pay. A digit is meant for the amount, and the arrows go to the next way.
      onKeyDown={e => {
        const all = [...(buttons.current?.querySelectorAll<HTMLElement>('button') ?? [])]
        const at = all.indexOf(e.target as HTMLElement)
        if (at < 0 || e.metaKey || e.ctrlKey || e.altKey) {
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement && amount.show()) {
            e.preventDefault()
            all[0]?.focus()
          }
          return
        }
        const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
        if (by) {
          e.preventDefault()
          all[(at + by + all.length) % all.length]?.focus()
        }
        // It takes the place of the amount that stands there.
        if (/^\d$/.test(e.key)) e.currentTarget.querySelector('input')?.select()
      }}
    >
      <div className={s.money}>
        <Field label="How much" className={s.amount} {...amount.field} error={amount.field.error ?? (no || null)} />
        <p className={s.beside}>{left > 0 ? `${look.money(left)} stays to pay${then ? ', so they stay checked in' : ''}.` : 'Take the money first. This only writes it down.'}</p>
      </div>
      <InFoot says={<p className="small soft">They pay by</p>}>
        <div ref={buttons} data-keys="" className={s.ways} role="group" aria-label="They pay by">
          {HOW.map(({ how, text }, i) => (
            <Act key={how} steps={() => [pay(how), ...(then && left <= 0 ? [then] : [])]} ready={amount.show} onDone={onClose} aria-label={`${text}, ${look.money(cents ?? due)}`} data-first={i === 0 ? '' : undefined}>
              {text}
            </Act>
          ))}
        </div>
        {below}
        <Button kind="bare" onClick={onClose}>
          Not now
        </Button>
      </InFoot>
    </div>
  )
}
const refusal = (o: ReturnType<typeof after>) => (o.ok ? '' : o.error)

function Pay({ b, onClose }: Props) {
  return <Paying b={b} due={useLook().bill(b).due} onClose={onClose} />
}

/** They go. Before their last day, there is one thing to decide: the nights they do not use. */
function Leave({ b, onClose }: Props) {
  const look = useLook()
  const go = useDark('open')
  const [unused, setUnused] = useState<'keep' | 'off'>('keep')
  const [owes, setOwes] = useState(false)
  const early = earlyOf(look, b)
  const { due } = leaving(look, b, unused)
  const without = leaving(look, b, 'off').charged < 0
  const out = step('checkOut', { booking: b.id, unused })
  if (owes) return <Owing b={b} out={out} onClose={() => setOwes(false)} onDone={onClose} />
  const back = giveBack(look, b, unused)
  return (
    <>
      {early.nights > 0 && (
        <p className="strong">
          {look.person(b)} is booked until {look.day(b.to)}. That is {more(early.nights)}.
        </p>
      )}
      {early.worth > 0 && (
        <Choice
          label="The nights they do not use"
          quiet
          className={s.choice}
          value={unused}
          onChange={k => setUnused(k)}
          options={[
            { key: 'keep', text: 'Keep the bill as it is' },
            { key: 'off', text: `Take off ${count(early.nights, 'night')}, ${look.money(early.worth)}`, why: without ? 'More was taken off this bill than would be left on it.' : null },
          ]}
        />
      )}
      {due > 0 ? (
        <Paying
          b={b}
          due={due}
          then={out}
          onClose={onClose}
          more={
            <Button kind="bare" onClick={() => setOwes(true)}>
              They leave without paying
            </Button>
          }
        />
      ) : (
        <InFoot says={due < 0 && howBack(look, b)}>
          {/* Nights that are not used come off the bill in the check-out, so the money goes back after it. */}
          <Act kind={go} steps={unused === 'off' ? [out, ...back] : [...back, out]} onDone={onClose}>
            {due < 0 ? `Check out and give back ${look.money(-due)}` : early.worth > 0 && unused === 'keep' ? 'Check out, the bill stays the same' : 'Check out'}
          </Act>
          <Button onClick={onClose}>Not yet</Button>
        </InFoot>
      )}
    </>
  )
}
function Owing({ b, out, onClose, onDone }: { b: Booking; out: Step; onClose(): void; onDone(): void }) {
  const look = useLook()
  const why = useTyped('', t => readReason(t, 120))
  const { due } = leaving(look, b, (out.args as { unused?: 'keep' | 'off' }).unused ?? 'keep')
  return (
    <>
      <Field label={`Why may they leave without paying ${look.money(due)}?`} hint="For example: the company pays by bank transfer" data-first="" autoFocus {...why.bind} />
      <InFoot>
        <Act kind={useDark('open')} steps={() => [{ ...out, args: { ...out.args, owes: why.text } } as Step]} onDone={onDone} ready={why.show}>
          Check out without paying
        </Act>
        <Button onClick={onClose}>Back</Button>
      </InFoot>
    </>
  )
}

/** The booking ends without a stay: cancelled, or nobody came. */
function Stop({ b, job, onClose }: Props & { job: 'cancel' | 'noShow' }) {
  const look = useLook()
  const go = useDark('open')
  const { paid } = look.bill(b)
  const [keep, setKeep] = useState<Keep>('all')
  const ways = keepWays(look, b)
  const fee = paid > 0 ? (ways.find(w => w.key === keep) ?? ways[0])?.fee : undefined
  const days = look.span(b.from, b.to)
  return (
    <>
      <p className="strong">{job === 'cancel' ? `Cancel ${look.person(b)}, ${days}.` : `${look.person(b)} did not come, ${days}.`}</p>
      {paid > 0 && <Choice label={`${look.money(paid)} is paid`} quiet className={s.choice} value={keep} onChange={k => setKeep(k)} options={ways} />}
      <InFoot>
        <Act kind={go} steps={[job === 'cancel' ? step('cancel', { booking: b.id, fee }) : step('noShow', { booking: b.id, fee })]} onDone={onClose}>
          {job === 'cancel' ? 'Cancel the booking' : 'They did not come'}
        </Act>
        <Button onClick={onClose}>{job === 'cancel' ? 'Keep the booking' : 'Not yet'}</Button>
      </InFoot>
    </>
  )
}

const ELSE = 'Something else'
/** What it is for: the usual things as buttons, everything else typed. */
function useFor(usual: readonly string[], max: number, what?: string) {
  const [pick, setPick] = useState<string | null>(null)
  const own = useTyped('', t => readReason(t, max, what))
  const options = [...usual, ELSE].map(t => ({ key: t, text: t }))
  return {
    text: pick === ELSE ? own.text : (pick ?? ''),
    pick,
    setPick,
    options,
    own,
    show: () => (pick === ELSE ? own.show() : pick !== null),
  }
}

function Add({ b, onClose }: Props) {
  const look = useLook()
  const go = useDark('open')
  const usual = useMemo(() => usuals(look), [look])
  const what = useFor(usual.map(u => u.text), 80, 'What it is for')
  const price = usual.find(u => u.text === what.pick)?.cents ?? null
  const [missing, setMissing] = useState('')
  const amount = useAmount(price)
  const ready = () => {
    const said = what.show()
    setMissing(what.pick === null ? 'Choose what it is for.' : '')
    return amount.show() && said
  }
  return (
    <>
      <Choice label="What is it for?" kind="pills" value={what.pick} options={what.options} onChange={k => (what.setPick(k), setMissing(''))} error={missing || null} />
      <div className={s.money}>
        {what.pick === ELSE && <Field label="What it is" className={s.wide} autoFocus {...what.own.bind} />}
        <Field label="How much" className={s.amount} {...amount.field} />
      </div>
      <InFoot>
        <Act kind={go} steps={() => [step('charge', { booking: b.id, text: what.text, cents: amount.value ?? 0 })]} onDone={onClose} ready={ready}>
          {amount.value === null ? 'Add to the bill' : `Add ${look.money(amount.value)} to the bill`}
        </Act>
        <Button onClick={onClose}>Not now</Button>
      </InFoot>
    </>
  )
}

/** A discount and a refund are the same question. Which of them it is depends on what they have paid. */
function TakeOff({ b, onClose }: Props) {
  const look = useLook()
  const me = useMe()
  const go = useDark('open')
  const { charged } = look.bill(b)
  const { currency } = look.hotel
  const amount = useAmount(null, t => readShare(t, charged, currency))
  const why = useFor(REASONS, 120)
  const [missing, setMissing] = useState('')
  const less = amount.value ? lessOf(look, b, amount.value, why.text || 'x') : null
  const no = less ? refusal(after(look, less.steps, me)) : ''
  const ready = () => {
    const said = why.show()
    setMissing(why.pick === null ? 'Choose a reason.' : '')
    return amount.show() && said && !no
  }
  return (
    <>
      <div className={s.money}>
        <Field label="How much" hint="24, 10% or half" className={s.amount} autoFocus data-first="" {...amount.field} error={amount.field.error ?? (no || null)} />
        <p className={s.beside}>{less && !no ? less.says : ''}</p>
      </div>
      <Choice label="Why?" kind="pills" value={why.pick} options={why.options} onChange={k => (why.setPick(k), setMissing(''))} error={missing || null} />
      {why.pick === ELSE && <Field label="The reason" quiet autoFocus {...why.own.bind} />}
      <InFoot>
        <Act kind={go} steps={() => lessOf(look, b, amount.value ?? 0, why.text).steps} onDone={onClose} ready={ready}>
          {less ? less.button : 'Take it off'}
        </Act>
        <Button onClick={onClose}>Not now</Button>
      </InFoot>
    </>
  )
}

/** What this guest pays for a night. The prices of the hotel stay as they are. */
function Price({ b, onClose }: Props) {
  const look = useLook()
  const me = useMe()
  const go = useDark('open')
  const slept = b.status === 'in' ? Math.max(0, look.today - b.from) : 0
  const rest = Array.from({ length: Math.max(0, b.to - b.from - slept) }, (_, i) => b.from + slept + i)
  const [which, setWhich] = useState<'all' | 'rest'>(slept ? 'rest' : 'all')
  const amount = useAmount(b.prices[slept] ?? b.prices[0] ?? 0)
  const steps = (cents: number) => [step('agree', { booking: b.id, cents, nights: which === 'rest' ? rest : null })]
  const o = amount.value === null ? null : after(look, steps(amount.value), me)
  const diff = o?.ok ? o.look.bill(o.look.booking(b.id)!).charged - look.bill(b).charged : 0
  const same = b.prices[slept] === amount.value
  return (
    <>
      <div className={s.money}>
        <Field label="Price for a night" className={s.amount} autoFocus data-first="" {...amount.field} error={amount.field.error ?? (o && !o.ok && !same ? o.error : null)} />
        <p className={s.beside}>{o?.ok ? (diff ? `This ${diff > 0 ? 'adds' : 'takes off'} ${look.money(Math.abs(diff))}.` : 'The bill stays the same.') : `The hotel asks ${look.money(look.type(b.typeId).price)} for ${look.type(b.typeId).name}.`}</p>
      </div>
      {slept > 0 && rest.length > 0 && (
        <Choice
          label="For which nights?"
          kind="pills"
          value={which}
          onChange={k => setWhich(k)}
          options={[
            { key: 'rest', text: 'From tonight on' },
            { key: 'all', text: `All ${b.to - b.from} nights` },
          ]}
        />
      )}
      <InFoot>
        <Act kind={go} steps={() => steps(amount.value ?? 0)} onDone={onClose} ready={amount.show}>
          Change the price
        </Act>
        <Button onClick={onClose}>Not now</Button>
      </InFoot>
    </>
  )
}
