'use client'
// The questions about the shape, the size and the parts of the building, about its name, and about the person who sets it up.
import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { Route } from 'next'
import { knownBy } from '@/core/known'
import { emailHint } from '@/core/read'
import { count, upperFirst } from '@/core/words'
import { Parts, Roofs, Shapes, Size } from '@/hotel/building/questions'
import { heardIn } from '@/hotel/building/said'
import { readTime } from '@/hotel/parts/when'
import { zoneOptions } from '@/hotel/screens/settings/view'
import type { Answers } from '@/hotel/building/plan'
import { Button, buttonClass } from '@/ui/button'
import { TimeField } from '@/ui/days'
import { Field } from '@/ui/field'
import { Pick } from '@/ui/pick'
import { Title } from '../public/entry'
import { FromThere } from './coming'
import { keepAddress } from '../public/typed'
import { named, only, type Who } from './draft'
import { zoneHere } from './guess'
import type { QuestionProps } from './setup'
import s from './new.module.css'

export function Shaped({ draft, change }: QuestionProps) {
  /** The building without the sentence. What is taken out of the sentence again also goes out of the building. */
  const [bare, setBare] = useState({ answers: draft.answers, own: draft.own })
  const { heard, error } = useMemo(() => heardIn(draft.said, bare.answers), [draft.said, bare])
  const say = (said: string) => {
    const h = heardIn(said, bare.answers)
    const next = { ...draft, said, answers: h.answers, own: bare.own }
    change(h.rooms ? only(next, h.rooms) : next)
  }
  const choose = (answers: Answers) => {
    setBare({ answers, own: draft.own })
    change({ ...draft, answers })
  }
  const theirs = knownBy(draft.known)
  if (theirs)
    return (
      <>
        <Title below="It is drawn from its real outline and from pictures. If yours looks different by now, choose a shape instead.">Your building is here already</Title>
        <Shapes answers={draft.answers} onChange={choose} label="The shape of the building" quiet own={theirs.building} ownName="Your own" />
      </>
    )
  return (
    <>
      <Title below="The closest one is enough.">Which one looks most like your hotel?</Title>
      <Shapes answers={draft.answers} onChange={choose} label="The shape of the building" quiet />
      <Field
        data-later=""
        label="Or say it in one sentence"
        autoComplete="off"
        placeholder="3 floors, 14 rooms on each, corner, pool"
        value={draft.said}
        onChange={say}
        error={error}
        says={heard.length > 0 && `${upperFirst(heard.join(', '))}.`}
      />
    </>
  )
}

export function Sized({ draft, plan, change }: QuestionProps) {
  const { rooms, out } = plan
  return (
    <>
      <Title below={draft.answers.form === 'own' ? 'We have only counted the windows on pictures. Put it right if it is different.' : 'Do some floors have fewer rooms? You can leave rooms out in a moment.'}>How big is it?</Title>
      <Size answers={draft.answers} onChange={answers => change({ ...draft, answers })} />
      <p className="name" aria-live="polite">
        {count(rooms.length, 'room')}
      </p>
      {out.length > 0 && <p className={s.quiet}>{count(out.length, 'place')} without a guest room {out.length === 1 ? 'is' : 'are'} not counted.</p>}
    </>
  )
}

export function Parted({ draft, change }: QuestionProps) {
  const ask = { answers: draft.answers, onChange: (answers: Answers) => change({ ...draft, answers }) }
  return (
    <>
      <Title below="Each one appears where it fits. It is only there so that everybody recognises the house.">What else is in the building?</Title>
      <Parts {...ask} label="Besides the rooms" />
      <Roofs {...ask} />
    </>
  )
}

export function Named({ draft, change, wrong, coming, setOpen }: QuestionProps) {
  const zones = useMemo(() => zoneOptions(), [])
  const errorOf = (field: string) => (wrong?.field === field ? wrong.error : null)
  const theirs = knownBy(draft.known)
  return (
    <>
      <Title below="The rest is a good guess. Change what is different.">What is your hotel called?</Title>
      <Field
        id="new-name"
        label="The name of the hotel"
        autoComplete="organization"
        value={draft.name}
        onChange={name => change(named(draft, name, zoneHere()))}
        error={errorOf('name')}
        says={theirs && `We know the ${theirs.name}. That is its own building.`}
      />
      <div className={s.pair}>
        <TimeField id="new-checkInFrom" label="Guests arrive from" read={readTime} value={draft.checkInFrom} onChange={checkInFrom => change({ ...draft, checkInFrom })} error={errorOf('checkInFrom')} />
        <TimeField id="new-checkOutBy" label="and leave by" read={readTime} value={draft.checkOutBy} onChange={checkOutBy => change({ ...draft, checkOutBy })} error={errorOf('checkOutBy')} />
      </div>
      <Pick id="new-timezone" label="The hotel is in" options={zones} value={draft.timezone} onChange={timezone => change({ ...draft, timezone })} error={errorOf('timezone')} hint="The nearest large city in the same time zone." />
      <FromThere draft={draft} change={next => (change(next), setOpen(next.kinds[0]!.id))} coming={coming} />
    </>
  )
}

export function Keep({ draft, wrong, who, setWho, other, coming }: QuestionProps) {
  const name = draft.name.trim()
  const meant = who.email.trim() ? emailHint(who.email) : null
  const bind = (field: keyof Who) => ({ id: `new-${field}`, name: field, value: who[field], onChange: (text: string) => setWho({ ...who, [field]: text }), error: wrong?.field === field ? wrong.error : null })
  return (
    <>
      <Title below={`With this you come back to it, on any computer.${other ? ` ${other} is signed in on this browser now, and will be signed out.` : ''}`}>{name && name.length <= 24 ? `Keep ${name}` : 'Keep this hotel'}</Title>
      <Field {...bind('owner')} label="Your name" autoComplete="name" />
      <Field
        {...bind('email')}
        label="Your email address"
        type="email"
        autoComplete="username"
        help={
          wrong?.taken && (
            <span className={s.ask}>
              Is it yours?
              <Link href={'/sign-in' as Route} className={buttonClass({ size: 'low' })} onClick={() => keepAddress(who.email.trim())}>
                Sign in
              </Link>
              This hotel stays here for you.
            </span>
          )
        }
        says={
          meant && (
            <span className={s.ask}>
              Did you mean {meant}?
              <Button size="low" onClick={() => setWho({ ...who, email: meant })}>
                Yes, change it
              </Button>
            </span>
          )
        }
      />
      <Field {...bind('password')} label="A password" type="password" autoComplete="new-password" hint="At least 10 characters. A few words that belong to nobody else are the easiest to remember." />
      {(coming.key || draft.there) && <p className={s.quiet}>{coming.key ? 'The bookings from Cloudbeds come over right after this.' : 'Your key was not kept, so the bookings do not come by themselves. You bring them over later: Settings, Hotel.'}</p>}
    </>
  )
}
