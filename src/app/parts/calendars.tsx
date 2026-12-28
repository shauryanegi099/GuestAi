'use client'
import { useState } from 'react'
import { isWeekend, shortDay, type Day, type Minutes } from '@/core/days'
import { count } from '@/core/words'
import { Days, DaysField, TimeField, type DayInfo, type Span } from '@/ui/days'
import { readDay, readTime, TODAY } from './read'

const LONG = 'Maximiliana Wolfeschlegelsteinhausen-Bergerdorff'

/** Prices, and three nights without a room. */
export function prices(day: Day): DayInfo {
  const full = day > TODAY + 13 && day < TODAY + 17
  const price = isWeekend(day) ? (day % 11 === 0 ? '1248' : '112') : '98'
  return { text: '$' + price, full, says: full ? 'no Two queens room is free' : undefined }
}
/** Room 121: two guests of the same name, one after the other, then a long name, and at last what the night would cost. */
function whose(day: Day): DayInfo | undefined {
  if (day > TODAY + 2 && day < TODAY + 5) return { text: 'Novak', taken: 'b1', says: 'Colin Novak has 121' }
  if (day > TODAY + 4 && day < TODAY + 7) return { text: 'Novak', taken: 'b2', says: 'Petra Novak has 121' }
  if (day > TODAY + 8 && day < TODAY + 13) return { text: LONG, taken: 'b3' }
  if (day > TODAY + 13 && day < TODAY + 17) return { text: '$98', taken: 'b4', says: '$98, Mei Tanaka has 121' }
}

export function Calendars() {
  const [stay, setStay] = useState<Span>({ from: TODAY + 11, to: TODAY + 13 })
  const [longer, setLonger] = useState<Span>({ from: TODAY - 2, to: TODAY + 3 })
  const [day, setDay] = useState<Day | null>(null)
  const [some, setSome] = useState<Span>({ from: null, to: null })
  return (
    <>
      <Days {...stay} onChange={(from, to) => setStay({ from, to })} today={TODAY} min={TODAY} max={TODAY + 730} info={prices} was={{ from: TODAY + 11, to: TODAY + 13 }} monday label="Days of the stay" />
      <Days {...stay} onChange={(from, to) => setStay({ from, to })} today={TODAY} min={TODAY} info={day => ({ text: isWeekend(day) ? '₹12,800' : '₹4,500' })} label="Long prices" />
      <Days {...longer} onChange={(from, to) => setLonger({ from, to })} today={TODAY} min={TODAY} info={whose} fixed label="How long they stay" />
      <Days from={day} to={day} onChange={setDay} mode="day" today={TODAY} months={1} label="Go to a day" />
      <Days {...some} onChange={(from, to) => setSome({ from, to })} mode="span" today={TODAY} min={TODAY} label="Nights with another price" />
    </>
  )
}

export function DayFields() {
  const [stay, setStay] = useState<Span>({ from: null, to: null })
  const [closed, setClosed] = useState<Span>({ from: TODAY + 18, to: TODAY + 22 })
  const [longer, setLonger] = useState<Span>({ from: TODAY - 2, to: TODAY + 3 })
  const [day, setDay] = useState<Day | null>(null)
  const [night, setNight] = useState<Span>({ from: TODAY + 1, to: TODAY + 1 })
  const [time, setTime] = useState<Minutes | null>(15 * 60)
  const [other, setOther] = useState<Minutes | null>(null)
  const rest = { today: TODAY, min: TODAY, max: TODAY + 730, read: readDay }
  return (
    <>
      <DaysField {...stay} {...rest} onChange={(from, to) => setStay({ from, to })} labels={['Arrives', 'Leaves']} info={prices} label="Days of the stay" />
      <DaysField
        {...closed}
        {...rest}
        onChange={(from, to) => setClosed({ from, to })}
        labels={['Closed from', 'Open again on']}
        label="Days on which the room is closed"
        order="It has to open after it closes."
        says={({ from, to }) => (from === null || to === null || to <= from ? null : `Closed for ${count(to - from, 'night')}, open again on ${shortDay(to, TODAY)}.`)}
      />
      <DaysField {...longer} {...rest} onChange={(from, to) => setLonger({ from, to })} labels={['Came', 'Leaves']} info={whose} fixed label="How long they stay" />
      <DaysField {...night} {...rest} onChange={(from, to) => setNight({ from, to })} mode="span" labels={['First night', 'Last night']} label="Nights with another price" error="The price for these nights is locked by the group Alvarez Wedding." />
      <DaysField from={day} to={day} {...rest} onChange={setDay} mode="day" months={1} labels={['Day']} label="Go to a day" />
      <TimeField label="Arrives at" value={time} onChange={setTime} read={readTime} hint="For example 3 pm" />
      <TimeField label="Woken at" value={other} onChange={setOther} read={readTime} error="A wake-up call needs a time." />
    </>
  )
}
