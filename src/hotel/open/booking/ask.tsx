'use client'
// What one press cannot answer: how they paid, what happens to nights they do not use, what stays with the hotel. It unfolds above the buttons, and its own buttons take their place.
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { step, type Step } from '@/core/jobs'
import { extraCosts } from '@/core/jobs/costs'
import { leaving } from '@/core/jobs/guests'
import { isLive } from '@/core/look'
import { readCount, readReason } from '@/core/read'
import { FOR_ONE, sheetOf, type OnePaper } from '@/core/sheets'
import { extraRate, howMany } from '@/core/tax'
import type { Booking } from '@/core/types'
import { count } from '@/core/words'
import { CountField } from '@/ui/amount'
import { Button } from '@/ui/button'
import { Choice } from '@/ui/choice'
import { Field, TextArea } from '@/ui/field'
import { Pick } from '@/ui/pick'
import { useTyped } from '@/ui/typed'
import { useDark, useKept, useLook, useMe } from '../../app'
import { Go } from '../../frame/go'
import { Act } from '../../parts/act'
import { useAmount } from '../../parts/amount'
import { usePrint } from '../../parts/paper'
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
    case 'free': return <Free {...rest} />
    case 'print': return <Print {...rest} />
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

/** So many words still stand in rows. More of them are a list. */
const FEW = 9
function Add({ b, onClose }: Props) {
  const look = useLook()
  const go = useDark('open')
  // The extras of the hotel first: they have a price. A booking that is over only gets fees.
  const extras = useMemo(() => (isLive(b) ? look.hotel.extras : []), [look, b])
  const usual = useMemo(() => usuals(look), [look])
  const what = useFor([...extras, ...usual].map(u => ('text' in u ? u.text : u.name)), 80, 'What it is for')
  const extra = extras.find(x => x.name === what.pick)
  const price = usual.find(u => u.text === what.pick)?.cents ?? null
  const [missing, setMissing] = useState('')
  const amount = useAmount(price)
  const nights = Math.max(1, b.to - Math.max(b.from, look.today))
  const many = useTyped('', t => readCount(t, 1, 9999, 'The number'))
  /** How many it is, as long as nobody has typed: breakfast for everybody and every morning that is left. */
  const first = extra ? howMany(extra, nights, b.people) : 1
  const typed = many.bind.value === '' ? String(first) : many.bind.value
  const n = many.bind.value === '' ? first : many.value
  const all = extra ? (n === null ? null : extraCosts(look, b, extra, n)) : amount.value
  const pick = (k: string) => {
    what.setPick(k)
    many.bind.onChange('')
    setMissing('')
  }
  const ready = () => {
    const said = what.show()
    setMissing(what.pick === null ? 'Choose what it is for.' : '')
    return (extra ? n !== null || many.show() : amount.show()) && said
  }
  const words = { label: 'What is it for?', value: what.pick, options: what.options, error: missing || null }
  return (
    <>
      {what.options.length > FEW ? <Pick {...words} onChange={pick} /> : <Choice kind="pills" {...words} onChange={pick} />}
      {extra ? (
        <div className={s.money}>
          <CountField label="How many" what="The number" min={1} max={9999} className={s.amount} value={typed} onChange={many.bind.onChange} error={many.bind.error} />
          <p className={s.beside}>
            {extraRate(extra, look.hotel.currency)}
            {all !== null && n !== null && all !== n * extra.price && `, ${look.money(all)} with taxes`}
          </p>
        </div>
      ) : (
        <div className={s.money}>
          {what.pick === ELSE && <Field label="What it is" className={s.wide} autoFocus {...what.own.bind} />}
          <Field label="How much" className={s.amount} {...amount.field} />
        </div>
      )}
      <InFoot>
        <Act kind={go} steps={() => [extra ? step('sell', { booking: b.id, extra: extra.id, count: n ?? 1 }) : step('charge', { booking: b.id, text: what.text, cents: amount.value ?? 0 })]} onDone={onClose} ready={ready}>
          {all === null ? 'Add to the bill' : `Add ${look.money(all)} to the bill`}
        </Act>
        <Button onClick={onClose}>Not now</Button>
      </InFoot>
    </>
  )
}

const FREE = ['Government', 'School', 'Charity', 'They stay long'] as const
/** Somebody with a certificate, or an office. The fees of the hotel stay. */
function Free({ b, onClose }: Props) {
  const look = useLook()
  const me = useMe()
  const go = useDark('open')
  const why = useFor(FREE, 120)
  const [missing, setMissing] = useState('')
  const o = after(look, [step('exempt', { booking: b.id, why: 'x' })], me)
  const less = o.ok ? look.bill(b).charged - o.look.bill(o.look.booking(b.id)!).charged : 0
  const ready = () => {
    const said = why.show()
    setMissing(why.pick === null ? 'Choose a reason.' : '')
    return said
  }
  return (
    <>
      <Choice label="Why do they pay no taxes?" kind="pills" value={why.pick} options={why.options} onChange={k => (why.setPick(k), setMissing(''))} error={missing || null} />
      {why.pick === ELSE && <Field label="The reason" quiet autoFocus {...why.own.bind} />}
      <p className="soft">Keep a copy of their certificate. It stands on the bill, and Reports counts these nights apart.</p>
      <InFoot>
        <Act kind={go} steps={() => [step('exempt', { booking: b.id, why: why.text })]} onDone={onClose} ready={ready}>
          {less ? `Take ${look.money(less)} of taxes off` : 'Charge no taxes'}
        </Act>
        <Button onClick={onClose}>Not now</Button>
      </InFoot>
    </>
  )
}

const KINDS: { key: OnePaper; text: string }[] = [
  { key: 'invoice', text: 'Invoice' },
  { key: 'folio', text: 'Guest folio' },
  { key: 'confirmation', text: 'Confirmation' },
  { key: 'card', text: 'Registration card' },
]
/** On paper, or as a file: every computer can save instead of printing. */
function Print({ b, onClose }: Props) {
  const look = useLook()
  const go = useDark('open')
  const [kind, setKind] = useState<OnePaper>('invoice')
  // Companies need their address on it. It stays for as long as this page does, for the case that they print it twice.
  const [to, setTo] = useKept(`bill to ${b.id}`, look.person(b))
  const { print, paper } = usePrint([sheetOf(look, { kind, booking: b.id, to })!], onClose)
  return (
    <>
      <Choice kind="pills" label="Which paper?" options={KINDS} value={kind} onChange={k => setKind(k)} />
      {(kind === 'invoice' || kind === 'folio') && <TextArea label="Who is it for?" letters={400} least={2} value={to} onChange={setTo} hint="Add a company, an address or a tax number if they need one." />}
      {!look.hotel.contact.address && (
        <p className="soft">
          Your own address is not on it yet.{' '}
          <Go to="settings" params={{ at: 'contact' }} className={s.link}>
            Write it down once
          </Go>
        </p>
      )}
      {paper}
      <InFoot says={<p className="small soft">Your computer can also save it as a PDF.</p>}>
        <Button kind={go} data-first="" onClick={print}>
          {`Print the ${FOR_ONE[kind]}`}
        </Button>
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
  const { charged, taxes } = look.bill(b)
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
      {taxes.some(c => !c.tax.fee && c.tax.per === 'percent') && <p className="soft">The taxes stay as they are. If the nights should cost less, choose Another price: then the taxes are less too.</p>}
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
        <p className={s.beside}>{o?.ok ? (diff ? `This ${diff > 0 ? 'adds' : 'takes off'} ${look.money(Math.abs(diff))}.` : 'The bill stays the same.') : `The hotel asks ${look.money(look.type(b.typeId).price)} for ${look.type(b.typeId).name}${look.bill(b).nights.some(n => n.onTop > 0) ? ', and taxes come on top' : ''}.`}</p>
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
