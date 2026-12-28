// A letter from a guest, and the answer that is prepared for it, in one line.
import { Look } from '@/core/look'
import { run, sentences } from '@/core/run'
import type { HotelState } from '@/core/state'
import { answerTo } from '@/ai/reader'
import type { Answer } from '@/ai/types'
import { book, demo, LENA, NOW } from '../core/kit'
import { lookAt, matches } from './kit'

/** The hotel, with one more letter in it. Somebody whom the hotel does not know has only asked. */
export function letterFrom(guest: string, text: string, h: HotelState = demo(), now = NOW): { look: Look; thread: string } {
  const l = lookAt(h, now)
  const next = h.fork()
  const known = h.all('guests').find(g => g.name === guest)
  next.put('threads', 'letter', { id: 'letter', guestId: known?.id ?? null, name: guest, via: 'Email', open: true, enquiry: null, at: now, forgotten: false })
  next.put('messages', 'words', { id: 'words', threadId: 'letter', from: 'guest', text, at: now, by: guest })
  return { look: new Look(next, l), thread: 'letter' }
}
let n = 0
/** "text [what it is based on] {what is done first: button} !! warning" */
export function told(look: Look, a: Answer): string {
  const o = a.steps && run(look.h, a.steps, { now: look.now, by: LENA, seed: `a${++n}`, via: 'ai' })
  const first = o ? ` {${o.ok ? sentences(o.done).join('; ') : `broken: ${o.error}`}: ${a.button}}` : ''
  return `${a.text} [${a.used.join('; ')}]${first}${a.warn ? ` !! ${a.warn}` : ''}`.replace(/\s*\n\s*/g, ' ')
}
/** The numbers of bookings change with the demo hotel, so the one of this guest is printed as "#". */
export const answered = (guest: string, text: string) => {
  const { look, thread } = letterFrom(guest, text)
  const a = told(look, answerTo(look, thread))
  return look.h.all('bookings').filter(b => look.guest(b).name === guest).reduce((s, b) => s.replaceAll(`ooking ${b.ref}`, 'ooking #'), a)
}
/** "Elena Ruiz: The shower is leaking! => Hello Elena. We are sorry …", one on each line. What came out differently. */
export const wrongAnswers = (table: string): string[] => table.split('\n').map(l => l.trim()).filter(Boolean).flatMap(line => {
  const [letter = '', want = ''] = line.split(' => ')
  const at = letter.indexOf(': ')
  const got = answered(letter.slice(0, at), letter.slice(at + 2))
  return matches(got, want) ? [] : [`${letter} => ${got}\n    wanted: ${want}`]
})
/** Two guests are called Elena Ruiz and two strangers Dana Wirth, and all of them wrote. */
export function namesakes(): HotelState {
  const first = demo()
  const { today, types } = lookAt(first)
  const h = book(first, 'Elena Ruiz', types[0]!.id, today + 3, today + 5).h.fork()
  const wrote = (id: string, name: string, guestId: string | null, text: string) => {
    h.put('threads', id, { id, guestId, name, via: 'Email', open: true, enquiry: null, at: NOW - 60_000, forgotten: false })
    h.put('messages', `${id}-1`, { id: `${id}-1`, threadId: id, from: 'guest', text, at: NOW - 60_000, by: name })
  }
  wrote('elena', 'Elena Ruiz', h.all('bookings').at(-1)!.guestId, 'Is there a lift?')
  wrote('dana', 'Dana Wirth', null, 'Do you have a pool?')
  return h
}
