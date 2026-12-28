'use client'
// The kinds of rooms and what they cost. The open one is in the hand: a press in the hotel gives a room to it.
import { useMemo, useState } from 'react'
import { currencyNames } from '@/core/money'
import type { Id } from '@/core/types'
import { askedFor, fieldText } from '@/hotel/building/asked'
import { currencyOptions } from '@/hotel/screens/settings/view'
import { CountField, MoneyField } from '@/ui/amount'
import { Button } from '@/ui/button'
import { Field } from '@/ui/field'
import { Fold } from '@/ui/fold'
import { Line, Lines } from '@/ui/line'
import { Pick as Picker } from '@/ui/pick'
import { Title } from '../public/entry'
import { full, given, inARow, kindSet, kindText, withKind, withoutKind, wrongKind, type Kind } from './draft'
import type { QuestionProps } from './setup'
import s from './new.module.css'

export function Kinds(props: QuestionProps) {
  const { draft, plan, change, open, setOpen } = props
  const many = draft.kinds.length > 1
  const rooms = useMemo(() => {
    const n = new Map<Id, number>()
    for (const r of plan.rooms) n.set(r.typeId, (n.get(r.typeId) ?? 0) + 1)
    return n
  }, [plan])
  return (
    <>
      <Title below={many ? 'Open one, then press its rooms in the hotel.' : 'One is enough to begin with.'}>What kinds of rooms do you have?</Title>
      <Lines className={s.kinds}>
        {draft.kinds.map((k, i) => (
          <Line key={k.id} id={`new-kind-${k.id}`} title={k.name.trim() || 'New kind'} text={kindText(k, rooms.get(k.id) ?? 0, draft.currency)} open={open === k.id} onOpen={on => setOpen(on ? k.id : null)}>
            <One {...props} kind={k} at={i} />
          </Line>
        ))}
      </Lines>
      <div className={s.under}>
        <Button
          id="new-add"
          kind="bare"
          className={s.bare}
          onClick={() => {
            const next = withKind(draft)
            change(next)
            setOpen(next.made)
          }}
        >
          Add another kind
        </Button>
        <Currency {...props} />
      </div>
    </>
  )
}

function One({ draft, plan, change, wrong, setOpen, kind: k, at }: QuestionProps & { kind: Kind; at: number }) {
  const [more, setMore] = useState(false)
  /** What is wrong with these may be seen, because somebody has left them. */
  const [told, setTold] = useState<readonly string[]>([])
  const f = full(k)
  const errors = wrongKind(draft, k)
  const mine = wrong?.at === at ? wrong : null
  const bind = (field: 'name' | 'price' | 'sleeps' | 'beds' | 'minutes') => ({
    id: `new-${field}-${k.id}`,
    value: f[field],
    onChange: (text: string) => {
      setTold(told.filter(t => t !== field))
      change(kindSet(draft, k.id, { [field]: text }))
    },
    // Passing through an empty field on the way to another one is no mistake.
    onBlur: () => f[field].trim() && !told.includes(field) && setTold([...told, field]),
    error: mine?.field === field ? mine.error : told.includes(field) ? errors[field] || null : null,
  })
  const many = draft.kinds.length > 1
  const seen = more || (!!mine && ['beds', 'minutes'].includes(mine.field))
  return (
    <>
      <Field {...bind('name')} label="Name" autoFocus={!k.name} placeholder="King" autoComplete="off" />
      <div className={s.pair}>
        <MoneyField {...bind('price')} label="A night" code={draft.currency} autoFocus={!!k.name && !k.price} />
        <CountField {...bind('sleeps')} label="People" what="People" min={1} max={20} />
      </div>
      {many && (at > 0 ? <Rooms draft={draft} plan={plan} kind={k} change={change} error={mine?.field === 'rooms' ? mine.error : null} /> : <p className={s.quiet}>Every room that belongs to no other kind is {k.name.trim() || 'this one'}.</p>)}
      {!seen && (
        <p className={s.fact}>
          <span className="soft">
            {f.beds || 'No beds yet'}, {f.minutes} minutes to clean
          </span>
          <Button id={`new-more-${k.id}`} size="low" kind="bare" onClick={() => setMore(true)}>
            Change
          </Button>
        </p>
      )}
      <Fold open={seen}>
        {seen && (
          <div className={s.pair}>
            <Field {...bind('beds')} label="Beds" autoFocus={more} />
            <CountField {...bind('minutes')} label="Minutes to clean" what="Minutes" min={5} max={480} />
          </div>
        )}
      </Fold>
      {many && (
        <Button
          size="low"
          kind="bare"
          className={s.less}
          onClick={() => {
            change(withoutKind(draft, k.id))
            // The last one that is left is the only thing to look at.
            setOpen(draft.kinds.length === 2 ? (draft.kinds.find(o => o.id !== k.id)?.id ?? null) : null)
            requestAnimationFrame(() => document.getElementById('new-add')?.focus())
          }}
        >
          Remove {k.name.trim() || 'this kind'}
        </Button>
      )}
    </>
  )
}

/** Its rooms as numbers, for whoever would rather write than press. */
function Rooms({ draft, plan, kind, change, error }: Pick<QuestionProps, 'draft' | 'plan' | 'change'> & { kind: Kind; error: string | null }) {
  const mine = plan.rooms.filter(r => r.typeId === kind.id)
  const row = useMemo(() => inARow(plan.rooms), [plan])
  const [typed, setTyped] = useState<string | null>(null)
  const asked = useMemo(() => (typed === null ? null : askedFor(plan, typed)), [plan, typed])
  const wrong = asked && (asked.error || (asked.fresh.length ? `There is no room ${asked.fresh[0]} in the building.` : ''))
  const save = () => {
    if (!asked || wrong) return
    const ids = new Set(asked.rooms.map(r => r.id))
    const gone = mine.filter(r => !ids.has(r.id)).map(r => r.id)
    if (gone.length || ids.size !== mine.length) change(given(given(draft, gone, draft.kinds[0]!.id), [...ids], kind.id))
    setTyped(null)
  }
  return <Field id={`new-rooms-${kind.id}`} label="Its rooms" autoComplete="off" spellCheck={false} placeholder={row.length ? `${row[0]}-${row[3]}` : ''} value={typed ?? fieldText(mine.map(r => r.number))} onChange={setTyped} onBlur={save} error={wrong || (typed === null ? error : null)} hint="Press them in the hotel, pull over them, or write their numbers." />
}

/** The money of the country in which this computer is. */
function Currency({ draft, change }: QuestionProps) {
  const [open, setOpen] = useState(false)
  const options = useMemo(() => currencyOptions(), [])
  if (open) return <Picker id="new-currency" label="Prices are in" autoFocus options={options} value={draft.currency} onChange={currency => change({ ...draft, currency })} />
  return (
    <p className={s.fact}>
      <span className="soft">Prices in {currencyNames(draft.currency)}</span>
      <Button size="low" kind="bare" onClick={() => setOpen(true)}>
        Change
      </Button>
    </p>
  )
}
