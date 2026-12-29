'use client'
// What the hotel charges besides its rooms: taxes and fees that come with every stay, and extras that somebody asks for.
import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react'
import type { Day } from '@/core/days'
import { JOBS, step, type ArgsOf } from '@/core/jobs'
import { extraName, taxesExtras, taxesNow, taxName } from '@/core/jobs/costs'
import { Look } from '@/core/look'
import { amountText, currencyOf } from '@/core/money'
import { readCount, readMoney, readRate } from '@/core/read'
import { percentText } from '@/core/tax'
import { HORIZON, type Extra, type Tax } from '@/core/types'
import { Button } from '@/ui/button'
import { MoneyField } from '@/ui/amount'
import { Choice, Switch } from '@/ui/choice'
import { DaysField } from '@/ui/days'
import { Field } from '@/ui/field'
import { Fold } from '@/ui/fold'
import { Lines } from '@/ui/line'
import { Acts } from '@/ui/say'
import { show } from '@/ui/still'
import { useApp, useLook, useMe } from '../../app'
import { Act, useAct } from '../../parts/act'
import { useDraft } from '../../parts/draft'
import { Saves, SavesMoney, useChosen, useSaving } from '../../parts/saves'
import { readDay } from '../../parts/when'
import { Half, OnlyManagers, Row, useAt, Voice } from './half'
import { example, extraRow, taxRow } from './view'
import s from './settings.module.css'

const HOTEL = { scene: { shot: { kind: 'building' as const } }, bind: { turn: true, zoom: true } }

/** "Add a tax" that unfolds into a form, and folds again when it is done. */
function Adding({ text, children }: { text: string; children(close: () => void): React.ReactNode }) {
  const [at, setAt] = useAt()
  const open = at === 'new'
  return (
    <div className={s.add}>
      {!open && (
        <Button id="settings-new" kind="bare" onClick={() => setAt('new')}>
          {text}
        </Button>
      )}
      <Fold open={open} back="settings-new">
        {open && children(() => setAt(null))}
      </Fold>
    </div>
  )
}

// ---- taxes and fees
export function TheTaxes() {
  const look = useLook()
  const me = useMe()
  const taxes = taxesNow(look)
  return (
    <Half
      part="taxes"
      hotel={HOTEL}
      says={
        me.role !== 'manager' ? (
          <OnlyManagers />
        ) : (
          <Voice idle>{taxes.length ? example(look, look.hotel.taxes, look.today) || 'They stand on every bill, and Reports adds them up for the tax office.' : 'Ask your tax office what comes with a night. Then it stands on every bill, and Reports adds it up.'}</Voice>
        )
      }
    >
      <Lines className={s.lines}>
        {taxes.map(t => (
          <Row key={t.id} at={t.id} title={t.name} text={taxRow(look, t)}>
            <TaxForm tax={t} />
          </Row>
        ))}
      </Lines>
      {me.role === 'manager' && <Adding text="Add a tax or a fee">{close => <TaxForm tax={null} onClose={close} />}</Adding>}
    </Half>
  )
}

const PER = [
  { key: 'percent', text: 'Percent' },
  { key: 'night', text: 'A night' },
  { key: 'person', text: 'A person and night' },
  { key: 'stay', text: 'A stay' },
] as const
type Per = Tax['per']
interface Rest {
  per: Per
  included: boolean
  fee: boolean
  on: 'rooms' | 'extras' | 'both'
  from: Day | null
}
/** All of it is saved at once, because the parts only make sense together. The nights before it keep the old one. */
function TaxForm({ tax, onClose }: { tax: Tax | null; onClose?(): void }) {
  const { store } = useApp()
  const look = useLook()
  const [, setAt] = useAt()
  const { currency } = look.hotel
  const saving = useSaving()
  const first: Rest = { per: tax?.per ?? 'percent', included: tax?.included ?? false, fee: tax?.fee ?? false, on: !tax || (tax.rooms && !tax.extras) ? 'rooms' : tax.rooms ? 'both' : 'extras', from: tax && tax.from > look.today ? tax.from : null }
  const [rest, setRest] = useState(first)
  // Most taxes need a name and a percentage. Whatever else is true of this one is seen at once.
  const [more, setMore] = useState(first.fee || first.on !== 'rooms' || !!tax?.most || first.from !== null)
  const end = useRef<HTMLDivElement>(null)
  const asks = !!saving.question || !!saving.error
  useEffect(() => {
    if (asks) show(end.current)
  }, [asks])
  const set = (more: Partial<Rest>) => (saving.clear(), setRest({ ...rest, ...more }))
  const percent = rest.per === 'percent'
  const d = useDraft(`settings tax ${tax?.id ?? 'new'} ${rest.per}`, {
    name: tax?.name ?? '',
    amount: tax && tax.per === rest.per ? (percent ? percentText(tax.amount).replace('%', '') : amountText(tax.amount, currency)) : '',
    most: tax?.most ? String(tax.most) : '',
  }, {
    name: taxName,
    amount: t => (percent ? readRate(t) : readMoney(t, currency)),
    most: t => (t.trim() ? readCount(t, 1, 365, 'Nights') : { ok: true as const, value: null }),
  })
  const from = rest.from ?? look.today
  const args = (v: { name: string; amount: number; most: number | null }): ArgsOf<'setTax'> => ({ tax: tax?.id ?? null, name: v.name, per: rest.per, amount: v.amount, included: rest.included, fee: rest.fee, rooms: rest.on !== 'extras', extras: rest.on !== 'rooms', most: rest.per === 'stay' ? null : v.most, from })
  // What it does to one room, before anybody presses.
  const amount = percent ? readRate(d.typed.amount) : readMoney(d.typed.amount, currency)
  const says = useMemo(() => {
    if (!amount.ok) return ''
    const o = store.preview([step('setTax', { tax: tax?.id ?? null, name: tax?.name ?? 'This tax', per: rest.per, amount: amount.value, included: rest.included, fee: rest.fee, rooms: rest.on !== 'extras', extras: rest.on !== 'rooms', from })])
    return o.ok ? example(Look.at(o.state, look.now), o.state.hotel.taxes, from) : ''
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the value is all of the amount that matters
  }, [amount.ok && amount.value, rest, from, tax, store, look])
  const close = () => {
    d.reset()
    setAt(null)
    onClose?.()
  }
  const save = (e: SyntheticEvent) => {
    e.preventDefault()
    const v = d.all()
    if (v) saving.save([step('setTax', args(v))], close)
  }
  const changed = !tax || JSON.stringify(first) !== JSON.stringify(rest) || d.typed.name !== tax.name || d.typed.most !== (tax.most ? String(tax.most) : '') || !amount.ok || amount.value !== tax.amount
  return (
    <form noValidate onSubmit={save} className={s.fields}>
      <Choice kind="pills" label="How much for" value={rest.per} onChange={per => set({ per })} options={PER} />
      <div className={s.pair}>
        <Field autoFocus={!tax} label="Name" placeholder={{ percent: 'Sales tax', night: 'City tax', person: 'City tax', stay: 'Cleaning fee' }[rest.per]} {...d.bind('name')} />
        {percent ? <Field label="Percent of the price" inputMode="decimal" autoComplete="off" placeholder="6" end="%" {...d.bind('amount')} /> : <MoneyField code={currency} label={{ night: 'A night', person: 'A person and night', stay: 'A stay' }[rest.per as Exclude<Per, 'percent'>]} {...d.bind('amount')} />}
      </div>
      <Choice
        kind="pills"
        label="Your prices"
        value={rest.included ? 'in' : 'top'}
        onChange={k => set({ included: k === 'in' })}
        options={[
          { key: 'top', text: 'It comes on top' },
          { key: 'in', text: 'It is in them already' },
        ]}
      />
      {says && <p className="soft">{says}</p>}
      <Fold open={more} quick>
        <div className={s.fields}>
          {percent && (
            <Choice
              kind="pills"
              label="Charged on"
              value={rest.on}
              onChange={on => set({ on })}
              options={[
                { key: 'rooms', text: 'Rooms' },
                { key: 'extras', text: 'Extras' },
                { key: 'both', text: 'Both' },
              ]}
            />
          )}
          {rest.per !== 'stay' && <Field className={s.short} label="Only the first nights of a stay" inputMode="numeric" autoComplete="off" placeholder="All nights" {...d.bind('most')} />}
          <DaysField mode="day" labels={['From which night?']} from={from} to={from} onChange={day => set({ from: day })} read={text => readDay(text, look.today)} today={look.today} min={look.today} max={look.today + HORIZON} says={() => null} hint={tax ? `The nights before that keep ${tax.name} as it was.` : null} />
          <Switch text="The hotel keeps it" second="A fee, such as a resort fee. Taxes are charged on it too." on={rest.fee} onChange={fee => set({ fee })} />
        </div>
      </Fold>
      {!more && (
        <Button kind="bare" size="low" className={s.edge} aria-expanded={false} onClick={() => setMore(true)}>
          Extras, certain nights, or a fee
        </Button>
      )}
      <div ref={end} className={s.fields}>
        {saving.error && <p role="alert">{saving.error}</p>}
        {saving.question ? (
          <div role="status">{saving.question}</div>
        ) : (
          <Acts>
            <Button submit why={saving.away ?? (changed ? undefined : 'Nothing is different yet.')}>
              {tax ? `Change ${tax.name}` : 'Add it'}
            </Button>
            {tax ? (
              <Stop tax={tax} from={from} onDone={close} />
            ) : (
              <Button kind="bare" onClick={close}>
                Leave it
              </Button>
            )}
          </Acts>
        )}
      </div>
    </form>
  )
}
/** It stops on the day that stands in the form, which is tonight if nobody chose another. */
function Stop({ tax, from, onDone }: { tax: Tax; from: Day; onDone(): void }) {
  const look = useLook()
  const me = useMe()
  const a = { tax: tax.id, until: from }
  const never = tax.from >= from
  return (
    <Act kind="bare" steps={[step('endTax', a)]} why={JOBS.endTax.check(look, a, me) || undefined} onDone={onDone}>
      {never ? `Remove ${tax.name}` : from === look.today ? 'Stop it from tonight' : `Stop it on ${look.day(from)}`}
    </Act>
  )
}

// ---- extras
export function TheExtras() {
  const look = useLook()
  const me = useMe()
  const { extras } = look.hotel
  return (
    <Half part="extras" hotel={HOTEL} says={me.role !== 'manager' ? <OnlyManagers /> : <Voice idle>{extras.length ? 'They stand first when you add something to a bill. What stands on bills already never changes.' : 'What do guests pay besides the room? Breakfast, parking, a late check-out: write it down once, and it is one press on every bill.'}</Voice>}>
      <Lines className={s.lines}>
        {extras.map(x => (
          <Row key={x.id} at={x.id} title={x.name} text={`${extraRow(look, x)}${x.online ? ', guests can choose it' : ''}`}>
            <ExtraFields x={x} />
          </Row>
        ))}
      </Lines>
      {me.role === 'manager' && <Adding text="Add an extra">{close => <NewExtra onClose={close} />}</Adding>}
    </Half>
  )
}
const FOR = [
  { key: 'once', text: 'Once' },
  { key: 'night', text: 'A night' },
  { key: 'person', text: 'A person' },
  { key: 'both', text: 'A person and night' },
] as const
const ONLINE = { text: 'Guests can choose it', second: 'On your booking page, when they book by themselves.' }

function ExtraFields({ x }: { x: Extra }) {
  const look = useLook()
  const [, setAt] = useAt()
  const { id, ...rest } = x
  const set = (more: Partial<typeof rest>) => [step('setExtra', { extra: id, ...rest, ...more })]
  const per = useChosen(x.per, per => set({ per }))
  const taxed = useChosen(x.taxed, taxed => set({ taxed }))
  const online = useChosen(x.online, online => set({ online }))
  return (
    <>
      <div className={s.pair}>
        <Saves label="Name" now={x.name} read={extraName} steps={name => set({ name })} />
        <SavesMoney code={look.hotel.currency} label="Price" now={x.price} steps={price => set({ price })} />
      </div>
      <Choice kind="pills" label="For" options={FOR} value={per.value} onChange={per.onChange} error={per.error} />
      {(taxesExtras(look) || !x.taxed) && <Switch text="Taxes are charged on it" on={taxed.value} onChange={taxed.onChange} />}
      <Switch {...ONLINE} on={online.value} onChange={online.onChange} />
      <Acts className={s.left}>
        <Act kind="bare" size="low" steps={[step('dropExtra', { extra: id })]} onDone={() => setAt(null)}>
          Remove {x.name}
        </Act>
      </Acts>
    </>
  )
}
function NewExtra({ onClose }: { onClose(): void }) {
  const { hotel } = useLook()
  const act = useAct()
  const [per, setPer] = useState<Extra['per']>('once')
  const [online, setOnline] = useState(true)
  const d = useDraft('settings extra', { name: '', price: '' }, { name: extraName, price: t => readMoney(t, hotel.currency) })
  const add = (e: SyntheticEvent) => {
    e.preventDefault()
    const v = d.all()
    if (!v) return
    act.run([step('setExtra', { ...v, per, online, taxed: true })], undefined, () => {
      d.reset()
      onClose()
    })
  }
  return (
    <form noValidate onSubmit={add} className={s.fields}>
      <div className={s.pair}>
        <Field autoFocus label="Name" placeholder="Breakfast" {...d.bind('name')} />
        <MoneyField code={hotel.currency} label="Price" placeholder={currencyOf(hotel.currency).digits ? '14' : '1400'} {...d.bind('price')} />
      </div>
      <Choice kind="pills" label="For" options={FOR} value={per} onChange={k => setPer(k)} />
      <Switch {...ONLINE} on={online} onChange={setOnline} />
      {act.error && <p role="alert">{act.error}</p>}
      <Acts>
        <Button submit why={act.away ?? undefined}>
          Add this extra
        </Button>
        <Button
          kind="bare"
          onClick={() => {
            d.reset()
            onClose()
          }}
        >
          Leave it
        </Button>
      </Acts>
    </form>
  )
}
