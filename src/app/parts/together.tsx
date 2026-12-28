'use client'
import { useState } from 'react'
import type { Minutes } from '@/core/days'
import { readCount, readMoney, readName, readText } from '@/core/read'
import { CountField, MoneyField } from '@/ui/amount'
import { Button } from '@/ui/button'
import { Choice } from '@/ui/choice'
import { DaysField, TimeField } from '@/ui/days'
import { Field, TextArea } from '@/ui/field'
import { Sheet } from '@/ui/float'
import { Pick } from '@/ui/pick'
import type { Span } from '@/ui/span'
import { useTyped } from '@/ui/typed'
import { COUNTRIES, ROOMS } from './picks'
import { readDay, readTime, TODAY } from './read'
import s from './parts.module.css'

/** What a page does with them: a whole booking in one sheet. */
export function Together() {
  const [open, setOpen] = useState(false)
  const name = useTyped('', t => readName(t, 'The guest name'))
  const [stay, setStay] = useState<Span>({ from: null, to: null })
  const [time, setTime] = useState<Minutes | null>(null)
  const [room, setRoom] = useState<string | null>(null)
  const [country, setCountry] = useState<string | null>(null)
  const [cleaner, setCleaner] = useState<string | null>(null)
  const [way, setWay] = useState('card')
  const people = useTyped('2', t => readCount(t, 1, 8, 'People'))
  const each = useTyped('112', t => readMoney(t, 'USD'))
  const note = useTyped('', t => readText(t, 500, 'The note'))
  return (
    <>
      <Button onClick={() => setOpen(true)}>New booking</Button>
      <Sheet
        open={open}
        onOpen={setOpen}
        title="New booking"
        foot={
          <Button kind="go" size="tall" onClick={() => name.show() && setOpen(false)}>
            Book it
          </Button>
        }
      >
        <div className={s.stack}>
          <Field label="Guest name" autoFocus {...name.bind} />
          <DaysField {...stay} onChange={(from, to) => setStay({ from, to })} labels={['Arrives', 'Leaves']} label="Days of the stay" today={TODAY} min={TODAY} max={TODAY + 730} read={readDay} months={1} />
          <TimeField label="Comes at" value={time} onChange={setTime} read={readTime} />
          <Pick label="Room" options={ROOMS} value={room} onChange={setRoom} />
          <Pick label="Country" options={COUNTRIES} value={country} onChange={setCountry} />
          <div className={s.two}>
            <CountField label="People" min={1} max={8} {...people.bind} />
            <MoneyField label="Each night" code="USD" {...each.bind} />
          </div>
          <Choice
            label="Paid with"
            kind="pills"
            value={way}
            onChange={setWay}
            options={[
              { key: 'card', text: 'Card' },
              { key: 'cash', text: 'Cash' },
              { key: 'bank', text: 'Bank transfer' },
            ]}
          />
          <TextArea label="Note" {...note.bind} />
          <Pick label="Who cleans it" options={['Lena', 'Tomasz', 'Mei'].map(n => ({ key: n, text: n }))} value={cleaner} onChange={setCleaner} />
        </div>
      </Sheet>
    </>
  )
}
