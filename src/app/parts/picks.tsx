'use client'
import { useState } from 'react'
import { zones } from '@/core/days'
import { Button } from '@/ui/button'
import { Pick } from '@/ui/pick'
import { LONG } from './read'
import s from './parts.module.css'

const NAMES = ['Austria', 'Côte d’Ivoire', 'Curaçao', 'Germany', 'Iceland', 'Ireland', 'Italy', 'Japan', 'Netherlands', 'Papua New Guinea', 'Portugal', 'Spain', 'São Tomé and Príncipe', 'Türkiye', 'United Kingdom', 'United States']
export const COUNTRIES = NAMES.map(c => ({ key: c, text: c, also: c === 'United States' ? 'USA America' : undefined }))
export const ROOMS = [101, 102, 104, 110, 201, 204, 209, 215, 306].map(n => ({ key: String(n), text: String(n), second: n % 2 ? 'King, 2 people' : 'Twin, 3 people', group: `Floor ${String(n)[0]}` }))
export function Picks() {
  const [country, setCountry] = useState<string | null>(null)
  const [zone, setZone] = useState<string | null>('Europe/Lisbon')
  const [room, setRoom] = useState<string | null>('204')
  const [cleaner, setCleaner] = useState<string | null>(null)
  return (
    <>
      <Pick label="Country" options={COUNTRIES} value={country} onChange={setCountry} hint="Where they live." />
      <Pick label="Time zone" options={zones().map(z => ({ key: z, text: z.replace(/.*\//, '').replaceAll('_', ' '), second: z.replaceAll('_', ' ') }))} value={zone} onChange={setZone} />
      <div className={s.two}>
        <Pick label="Room" options={ROOMS} value={room} onChange={setRoom} />
        <Pick label="Who cleans it" options={['Lena', 'Tomasz', 'Mei', LONG].map(n => ({ key: n, text: n }))} value={cleaner} onChange={setCleaner} placeholder="Nobody yet" error={cleaner ? null : 'Somebody has to clean it.'} />
      </div>
      <Another />
    </>
  )
}
/** A list that comes with a press on a button, and is gone with the choice. */
function Another() {
  const [room, setRoom] = useState('110')
  const [asked, setAsked] = useState(false)
  if (!asked)
    return (
      <div className={s.row}>
        <p>
          They get <b>{room}</b>
        </p>
        <Button onClick={() => setAsked(true)}>Another room</Button>
      </div>
    )
  return (
    <Pick
      label="Their room"
      opened
      options={ROOMS}
      value={room}
      onChange={key => {
        setRoom(key)
        setAsked(false)
      }}
    />
  )
}
