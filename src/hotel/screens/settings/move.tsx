'use client'
// Everything from the program they used before. First it is read and shown, and only then it comes over.
import { useEffect, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import Link from 'next/link'
import { useStore } from 'zustand'
import { fromIso } from '@/core/days'
import { movesBills, taxesNow } from '@/core/jobs/costs'
import { currencyNames } from '@/core/money'
import { taxText } from '@/core/tax'
import { count, list, sameName, upperFirst } from '@/core/words'
import { bagFrom } from '@/move/bag'
import { fitter, tellOf, unknownIn } from '@/move/fit'
import type { Behind } from '@/move/cloudbeds'
import { asker, costsText, freshIn, gapsIn, Mover, type Bag, type Moving } from '@/move/mover'
import { Way, WhereIsTheKey } from '@/move/where'
import m from '@/move/move.module.css'
import { Button, buttonClass } from '@/ui/button'
import { Choice, Switch } from '@/ui/choice'
import { Field } from '@/ui/field'
import { Pick } from '@/ui/pick'
import { Acts } from '@/ui/say'
import { useApp, useDark, useKept, useLook } from '../../app'
import { Go } from '../../frame/go'
import { madeFor } from '../../store'
import { Half, Voice } from './half'
import s from './settings.module.css'

/** It goes on while somebody looks at another page. */
function useMover(): Mover {
  const { kept, store } = useApp()
  const [mover] = useState(() => (kept.get('mover') as Mover | undefined) ?? new Mover(asker(madeFor(store.me))))
  const here = useRef(false)
  useEffect(() => {
    kept.set('mover', mover)
    here.current = true
    return () => {
      here.current = false
      setTimeout(() => !here.current && mover.leave())
    }
  }, [kept, mover])
  return mover
}

export function BringOver() {
  const look = useLook()
  const mover = useMover()
  const now = useStore(mover.state)
  const { stage } = now
  // Closing the page in the middle would leave half of them behind.
  const under = stage.is === 'reading' || stage.is === 'taking'
  useEffect(() => {
    if (!under) return
    const stay = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', stay)
    return () => removeEventListener('beforeunload', stay)
  }, [under])
  const demo = look.hotel.demo
  return (
    <Half part="move" hotel={{ scene: { shot: { kind: 'building' } }, bind: { turn: true, zoom: true } }} says={<Voice idle={stage.is !== 'done'}>{demo ? 'In your own hotel this takes a few minutes.' : SAYS[stage.is]}</Voice>}>
      {demo ? <OnlyDemo /> : stage.is === 'start' ? <Start mover={mover} error={stage.error} /> : stage.is === 'reading' || stage.is === 'taking' ? <Under stage={stage} mover={mover} /> : stage.is === 'ready' ? <Ready mover={mover} now={now} bag={now.bag!} /> : <Done mover={mover} now={now} error={stage.error} />}
    </Half>
  )
}
const SAYS: Record<Moving['stage']['is'], ReactNode> = {
  start: 'Nothing changes yet. First you see what was found.',
  reading: 'It only reads. Nothing changes there, and nothing here yet.',
  ready: 'Do it on the day you change over. You can repeat it whenever you like: only what is new comes over.',
  taking: 'You can go on working on the other pages. Only keep this window open.',
  done: 'Look at the calendar first. Everybody should be where you expect them.',
}

function OnlyDemo() {
  return (
    <>
      <p className={s.pair}>This hotel is only for trying things out, so nothing can be brought into it.</p>
      <Link href="/new" className={buttonClass({ kind: 'go' })}>
        Set up your own hotel
      </Link>
    </>
  )
}

const WAYS = [
  { key: 'key', text: 'Cloudbeds key' },
  { key: 'file', text: 'File from any program' },
] as const
function Start({ mover, error }: { mover: Mover; error: string | null }) {
  const look = useLook()
  const dark = useDark('page')
  const [way, setWay] = useKept<'key' | 'file'>('move way', 'key')
  const [key, setKey] = useState('')
  const [from, setFrom] = useKept('move from', 'Cloudbeds')
  const [wrong, setWrong] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { currency } = look.hotel
  const read = (e: SyntheticEvent) => {
    e.preventDefault()
    if (!key.trim()) return setWrong('Paste the key first.')
    setWrong('')
    void mover.read(key.trim(), look.today, currency, look)
  }
  const take = async (file: File | undefined) => {
    if (!file) return
    setWrong('')
    const r = await bagFrom(file, { from: from.trim().slice(0, 30) || 'Another program', currency, today: look.today })
    if (input.current) input.current.value = ''
    if (r.ok) void mover.show(r.bag, look)
    else setWrong(r.error)
  }
  return (
    <>
      <Choice kind="pills" label="Where do they come from?" options={WAYS} value={way} onChange={w => (setWay(w), setWrong(''))} />
      {way === 'key' ? (
        <form className={m.form} onSubmit={read} noValidate>
          <Field id="move-key" type="password" label="The key" autoComplete="off" value={key} onChange={k => (setKey(k), setWrong(''))} error={wrong || error} hint="It opens Cloudbeds now, and is not kept anywhere." />
          <WhereIsTheKey />
          <Acts>
            <Button submit kind={dark}>
              Look what is there
            </Button>
          </Acts>
        </form>
      ) : (
        <div className={m.form}>
          <p>An Excel or CSV file with one booking in each line. The columns can stand in any order. In Cloudbeds you get it under Reservations, with Export.</p>
          <Field label="It comes from" autoComplete="off" maxLength={30} value={from} onChange={setFrom} hint="So the same booking never comes twice." />
          <Acts>
            <Button kind={dark} onClick={() => input.current?.click()}>
              Choose the file
            </Button>
          </Acts>
          <input ref={input} type="file" className={m.file} tabIndex={-1} aria-label="The file with the bookings" accept=".xlsx,.csv,.tsv,.txt" onChange={e => void take(e.target.files?.[0])} />
          {(wrong || error) && (
            <p role="alert" className="strong">
              {wrong || error}
            </p>
          )}
        </div>
      )}
    </>
  )
}

function Under({ stage, mover }: { stage: Extract<Moving['stage'], { part: number }>; mover: Mover }) {
  return (
    <>
      <p className="name">{stage.is === 'reading' ? 'Reading' : 'Bringing it over'}</p>
      <Way says={stage.says} part={stage.part} />
      {/* What is here stays here, so stopping in the middle of it would only confuse. */}
      {stage.is === 'reading' && (
        <Acts>
          <Button onClick={mover.stop}>Stop</Button>
        </Acts>
      )}
    </>
  )
}

function Ready({ mover, now, bag }: { mover: Mover; now: Moving; bag: Bag }) {
  const look = useLook()
  const dark = useDark('page')
  const { rooms, types } = look
  // Nobody has to say anything about what is here already.
  const plain = useMemo(() => unknownIn(freshIn(bag), fitter({ rooms, types })), [bag, rooms, types])
  const told = useMemo(() => tellOf(bag.bookings, look.today), [bag, look.today])
  const known = bag.known.size
  const options = types.map(t => ({ key: t.id, text: t.name, second: look.money(t.price, true) }))
  const other = bag.currency && bag.currency !== look.hotel.currency
  const day = (iso: string) => look.day(fromIso(iso)!)
  const nowhere = plain.rooms.reduce((n, r) => n + r.now, 0)
  const nights = new Set(bag.rates.map(r => r.day)).size
  // What the hotel charges here already stays, and nothing stands there twice.
  const own = taxesNow(look).length > 0
  const taxes = own ? [] : bag.taxes
  const extras = bag.extras.filter(x => !look.hotel.extras.some(e => sameName(e.name, x.name)))
  const bills = useMemo(() => movesBills(look, [...look.hotel.taxes, ...taxes.map((t, i) => ({ ...t, id: `new${i}`, from: look.today, until: null }))]).bookings, [look, own, bag]) // eslint-disable-line react-hooks/exhaustive-deps -- the taxes follow from these
  const replaces = bag.closed.length + nights + bag.dirty.length > 0
  const more = list([bag.closed.length ? count(bag.closed.length, 'closed room') : '', nights ? `the prices of ${count(nights, 'night')}` : '', bag.dirty.length ? `${count(bag.dirty.length, 'room')} to clean` : '', costsText(taxes.length, extras.length)].filter(Boolean))
  return (
    <>
      <p className="name">
        {told.bookings ? `${count(told.bookings, 'booking')} of ${count(told.guests, 'guest')}` : `No bookings in ${bag.from} yet`}
      </p>
      <ul className={m.facts}>
        {told.bookings > 0 && (
          <li>
            From {day(told.from)} to {day(told.to)}.
          </li>
        )}
        {told.bookings > 0 && (
          <li>
            {told.here ? `${told.here} ${told.here === 1 ? 'is' : 'are'} in the house now` : 'Nobody is in the house now'}, and {told.coming || 'nobody'} {told.coming === 1 ? 'is' : told.coming ? 'are' : 'is'} still to come.
          </li>
        )}
        {more && !known && <li>{told.bookings ? `Also ${more}` : upperFirst(more)}.</li>}
        {taxes.length > 0 && now.rest && (
          <li>
            From tonight on {taxes.length === 1 ? 'this tax is' : 'these taxes are'} charged: {list(taxes.map(t => taxText(t, look.hotel.currency)))}. Bookings that come over keep the sum they had{bills > 0 && `, and ${count(bills, 'booking')} made here ${bills === 1 ? 'gets' : 'get'} a new one`}.
          </li>
        )}
        {own && bag.taxes.length > 0 && now.rest && <li>The taxes of this hotel stay as they are here.</li>}
        {known > 0 && <li>{known === told.bookings ? 'All of them' : known} {known === 1 ? 'is' : 'are'} here already and {known === 1 ? 'stays' : 'stay'} as {known === 1 ? 'it is' : 'they are'}.</li>}
        {gapsIn(bag) && <li>{gapsIn(bag)}{(told.bookings > 0 || more) && ' Everything else comes over.'}</li>}
        {bag.unclear.length > 0 && (
          <li>
            {count(bag.unclear.length, 'line')} of the file {bag.unclear.length === 1 ? 'is' : 'are'} no booking: {list(bag.unclear.slice(0, 5).map(u => String(u.line)))}
            {bag.unclear.length > 5 && ' and others'}. {bag.unclear[0]!.why}
          </li>
        )}
        {plain.rooms.length > 0 && (
          <li>
            {plain.rooms.length === 1 ? 'Room' : 'Rooms'} {list([...plain.rooms.slice(0, 6).map(r => r.name), ...(plain.rooms.length > 6 ? [`${plain.rooms.length - 6} more`] : [])])} {plain.rooms.length === 1 ? 'does' : 'do'} not exist here. The bookings come without a room
            {nowhere > 0 && `, but whoever is in the house needs one: ${count(nowhere, 'guest')} can only come after you have added ${plain.rooms.length === 1 ? 'it' : 'them'}`}.{' '}
            <Go to="settings" params={{ part: 'rooms' }} className={s.link}>
              To the rooms
            </Go>
          </li>
        )}
      </ul>
      {now.rest && !other && <Stays all={bag.behind} />}
      {plain.types.length > 0 && !other && (
        <div className={m.asks}>
          {plain.types.map(u => (
            <Pick key={u.name} label={u.name ? `Which type is "${u.name}" here?` : 'Which type are those without one?'} options={options} value={now.said[u.name] ?? null} onChange={id => mover.say(u.name, id)} hint={count(u.bookings, 'booking')} />
          ))}
        </div>
      )}
      {((more && known > 0) || (told.open > 0 && known < told.bookings)) && !other && (
        <div className={m.asks}>
          {more && known > 0 && <Switch text={`${upperFirst(list([bag.closed.length && 'closed rooms', bag.rates.length && 'prices', costsText(taxes.length, extras.length)].filter((x): x is string => typeof x === 'string' && !!x))) || 'Rooms to clean'} too`} second={`${more.replace(/^./, c => c.toUpperCase())}.${replaces ? ' Prices and closed rooms replace what is here now.' : ''}`} on={now.rest} onChange={mover.withRest} />}
          {told.open > 0 && known < told.bookings && <Switch text="Close old balances" second={`${told.open === 1 ? 'One stay that is over still has' : `${told.open} stays that are over still have`} something open. With this it counts as settled in ${bag.from}, and nobody is reminded of it.`} on={now.settle} onChange={mover.settle} />}
        </div>
      )}
      {other ? (
        <p className="strong">
          {bag.from} counts in {currencyNames(bag.currency!)}, and this hotel in {currencyNames(look.hotel.currency)}. The amounts would be wrong.{' '}
          <Go to="settings" params={{ at: 'currency' }} className={s.link}>
            Change the currency first
          </Go>
        </p>
      ) : null}
      <Acts>
        {!other && (told.bookings > 0 || more) && (
          <Button kind={dark} why={plain.types.some(u => !now.said[u.name]) ? 'Say first which type of room is meant above.' : null} onClick={() => void mover.take(look)}>
            {!told.bookings ? 'Bring that over' : known === told.bookings ? 'Look for changes' : `Bring ${known ? count(told.bookings - known, 'new booking') : count(told.bookings, 'booking')} over`}
          </Button>
        )}
        <Button onClick={mover.stop}>Not now</Button>
      </Acts>
    </>
  )
}

/** Taxes and extras that cannot be charged here in the same way. Whoever knows the hotel decides about them. */
function Stays({ all }: { all: readonly Behind[] }) {
  if (!all.length) return null
  return (
    <section className={s.section}>
      <p className="soft">{all.length === 1 ? 'One tax or extra does not come over' : `${all.length} taxes or extras do not come over`}. Add {all.length === 1 ? 'it' : 'them'} here yourself</p>
      <ul className={m.names}>
        {all.slice(0, FEW).map((x, i) => (
          <li key={i}>
            <span>{x.name}</span>
            <span className="soft">{x.why}</span>
          </li>
        ))}
        {all.length > FEW && <li className="soft">And {all.length - FEW} more.</li>}
      </ul>
    </section>
  )
}

const FEW = 40
function Done({ mover, now, error }: { mover: Mover; now: Moving; error: string | null }) {
  const look = useLook()
  const dark = useDark('page')
  const { places } = useApp()
  const { brought, known, left, differs, closed, nights, taxes, extras, behind } = now.result
  const from = now.bag?.from ?? 'there'
  return (
    <>
      <p className="name" role="status">
        {error ? 'It stopped in the middle' : brought ? `${count(brought, 'booking')} ${brought === 1 ? 'is' : 'are'} here` : known ? 'Nothing new has come' : left.length ? 'Nothing could come over' : 'There were no bookings yet'}
      </p>
      <ul className={m.facts}>
        {error && (
          <li className="strong">
            {error}
            {brought > 0 && ` ${count(brought, 'booking')} came over before that.`}
          </li>
        )}
        {known > 0 && <li>{known === 1 ? 'One was' : `${known} were`} here already.</li>}
        {taxes + extras > 0 && (
          <li>
            {upperFirst(costsText(taxes, extras))} {taxes + extras === 1 ? 'is' : 'are'} in place.{' '}
            <Go to="settings" params={{ part: taxes ? 'taxes' : 'extras' }} className={s.link}>
              Look at {taxes + extras === 1 ? 'it' : 'them'}
            </Go>
          </li>
        )}
        {(closed > 0 || nights > 0) && <li>{list([...(closed ? [`${count(closed, 'room')} ${closed === 1 ? 'is' : 'are'} closed as before`] : []), ...(nights ? [`the prices of the coming year are in place`] : [])]).replace(/^./, c => c.toUpperCase())}.</li>}
      </ul>
      <Stays all={behind} />
      {left.length > 0 && (
        <section className={s.section}>
          <p className="soft">{left.length === 1 ? 'One could not come' : `${left.length} could not come`}</p>
          <ul className={m.names}>
            {left.slice(0, FEW).map(x => (
              <li key={x.id}>
                <span>
                  {x.name}, {x.id}
                </span>
                <span className="soft">{x.why}</span>
              </li>
            ))}
            {left.length > FEW && <li className="soft">And {left.length - FEW} more.</li>}
          </ul>
        </section>
      )}
      {differs.length > 0 && (
        <section className={s.section}>
          <p className="soft">Changed in {from} since then. Here they are as before</p>
          <ul className={m.names}>
            {differs.slice(0, FEW).map(x => (
              <li key={x.ref}>
                <Go open={{ b: x.ref }}>{x.name}</Go>
                <span className="soft">{x.what}</span>
              </li>
            ))}
            {differs.length > FEW && <li className="soft">And {differs.length - FEW} more.</li>}
          </ul>
        </section>
      )}
      <Acts>
        <Button kind={dark} onClick={() => places.go('calendar')}>
          To the calendar
        </Button>
        {error && now.bag ? <Button onClick={() => void mover.take(look)}>Go on</Button> : <Button onClick={() => (mover.opened ? void mover.again(look.today, look.hotel.currency, look) : mover.stop())}>{mover.opened ? 'Look for new ones' : 'Another file'}</Button>}
      </Acts>
    </>
  )
}
