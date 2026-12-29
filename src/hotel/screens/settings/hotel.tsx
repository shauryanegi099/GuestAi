'use client'
// What is true of the whole hotel: its name, its hours, its money and its clock.
import { useMemo } from 'react'
import { useStore } from 'zustand'
import { sayTime } from '@/core/days'
import { step, type ArgsOf } from '@/core/jobs'
import { CONTACT, hotelName } from '@/core/jobs/hotel'
import { Button } from '@/ui/button'
import { Switch } from '@/ui/choice'
import { Lines } from '@/ui/line'
import { Pick } from '@/ui/pick'
import { useApp, useLook, useMe } from '../../app'
import { Saves, SavesText, SavesTime, useChosen } from '../../parts/saves'
import { readTime } from '../../parts/when'
import { Half, OnlyManagers, Row, Voice } from './half'
import { cleaningText, contactText, CONTACT_FIELDS, currencyOptions, currencyStays, currencyText, extrasText, SERVICE, taxesText, zoneOptions, zoneText, type Inner } from './view'
import s from './settings.module.css'

const change = (args: ArgsOf<'setHotel'>) => [step('setHotel', args)]

export function TheHotel() {
  const { theatre, places } = useApp()
  const look = useLook()
  const me = useMe()
  const off = useStore(theatre.state, t => t.off)
  const h = look.hotel
  return (
    <Half
      part="hotel"
      hotel={{ scene: { shot: { kind: 'building' } }, bind: { turn: true, zoom: true } }}
      says={
        me.role === 'manager' ? (
          <Voice idle>Press a line to change it. It counts at once, and you can always take it back.</Voice>
        ) : (
          <OnlyManagers />
        )
      }
    >
      <Lines className={s.lines}>
        <Row at="name" title="Name" text={h.name}>
          <Saves autoFocus label="The name of the hotel" now={h.name} read={hotelName} steps={name => change({ name })} hint="Guests see it in every message." />
        </Row>
        <Row at="contact" title="Contact" text={contactText(h)} quiet={!Object.keys(h.contact).length}>
          <Contact />
        </Row>
        <Row at="times" title="Check-in" text={`From ${sayTime(h.checkInFrom)}, out by ${sayTime(h.checkOutBy)}`}>
          <div className={s.pair}>
            <SavesTime needed label="Guests come from" read={readTime} now={h.checkInFrom} steps={v => change({ checkInFrom: v! })} />
            <SavesTime needed label="and leave by" read={readTime} now={h.checkOutBy} steps={v => change({ checkOutBy: v! })} />
          </div>
        </Row>
        <Row at="cleaning" title="Cleaning" text={cleaningText(h)}>
          <Cleaning />
        </Row>
        <Row at="currency" title="Currency" text={currencyText(h)}>
          <Currency />
        </Row>
        <Row at="zone" title="Time zone" text={zoneText(look)}>
          <Zone />
        </Row>
      </Lines>
      {me.role !== 'cleaner' && (
        <>
          <Way to="taxes" title="Taxes and fees" text={taxesText(look)}>
            Change taxes and fees
          </Way>
          <Way to="extras" title="Extras" text={extrasText(h)}>
            Change the extras
          </Way>
        </>
      )}
      {me.role === 'manager' && (
        <section className={s.section}>
          <p>
            <span className="soft">Did you work with Cloudbeds or another program before?</span>
          </p>
          <Button id="settings-move" kind="bare" onClick={() => places.into({ part: 'move', at: null })}>
            Bring your bookings over
          </Button>
        </section>
      )}
      {off && <p className="soft">The moving hotel is off on this computer. Everything works the same.</p>}
    </Half>
  )
}

/** What it is now, and the way to the page where it is changed. */
function Way({ to, title, text, children }: { to: Inner; title: string; text: string; children: string }) {
  const { places } = useApp()
  const me = useMe()
  return (
    <section className={s.section}>
      <p>
        <span className="soft">{title}</span> {text}
      </p>
      {me.role === 'manager' && (
        <Button id={`settings-${to}`} kind="bare" onClick={() => places.into({ part: to, at: null })}>
          {children}
        </Button>
      )}
    </section>
  )
}

/** It stands on every bill, and on the page where guests book. */
function Contact() {
  const { contact } = useLook().hotel
  const field = (key: keyof typeof CONTACT) => ({
    now: contact[key] ?? '',
    read: (t: string) => (t.trim() ? CONTACT[key].read(t) : { ok: true as const, value: '' }),
    steps: (value: string) => change({ contact: { [key]: value } }),
  })
  return (
    <>
      <SavesText autoFocus label="Address" letters={300} least={3} hint="It stands on every bill." {...field('address')} />
      <div className={s.pair}>
        {CONTACT_FIELDS.slice(1).map(({ key, label, hint }) => (
          <Saves key={key} label={label} type={key === 'phone' ? 'tel' : key === 'email' ? 'email' : 'text'} hint={hint} autoComplete="off" {...field(key)} />
        ))}
      </div>
    </>
  )
}

function Cleaning() {
  const h = useLook().hotel
  const every = useChosen(String(h.serviceEvery), n => change({ serviceEvery: Number(n) }))
  const twice = useChosen(h.secondLook, secondLook => change({ secondLook }))
  return (
    <>
      <div className={s.pair}>
        <SavesTime needed label="Rooms are cleaned from" read={readTime} now={h.cleanFrom} steps={v => change({ cleanFrom: v! })} />
        <SavesTime needed label="until" read={readTime} now={h.cleanUntil} steps={v => change({ cleanUntil: v! })} />
      </div>
      <Pick label="While a guest stays" options={SERVICE} value={every.value} onChange={every.onChange} error={every.error} />
      <Switch text="A second look at every clean room" second="Somebody else checks it before a guest gets the key." on={twice.value} onChange={twice.onChange} />
      {twice.error && <p role="alert">{twice.error}</p>}
    </>
  )
}

function Currency() {
  const look = useLook()
  const me = useMe()
  const stays = useMemo(() => currencyStays(look, me), [look, me])
  const options = useMemo(() => currencyOptions(), [])
  const money = useChosen(look.hotel.currency, currency => change({ currency }))
  if (stays) return <p className="soft">{stays}</p>
  return (
    <>
      <Pick label="All prices are in" options={options} value={money.value} onChange={money.onChange} error={money.error} />
      {money.question}
    </>
  )
}

function Zone() {
  const look = useLook()
  const options = useMemo(() => zoneOptions(), [])
  const zone = useChosen(look.hotel.timezone, timezone => change({ timezone }))
  return (
    <>
      <Pick label="The hotel is in" options={options} value={zone.value} onChange={zone.onChange} error={zone.error} hint="The nearest large city in the same time zone. The hotel day follows it." />
      {zone.question}
    </>
  )
}
