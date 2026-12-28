// The front desk of a small hotel, for tests that tell a story: the clock runs, and everything that is done is inspected.
import { expect } from 'vitest'
import { step, type ArgsOf, type JobName, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import type { HotelState } from '@/core/state'
import { waysFor } from '@/core/ways'
import { back, book, doAll, doOne, inspect, LENA, must, NOW, refusal, tiny } from './kit'

const HOUR = 3_600_000
const DAY = 24 * HOUR
export const today = Look.at(tiny(), NOW).today
/** The hotel's clock: days from now, and the hour. NOW is Thu 24 Dec, 11:20 am. */
export const at = (day: number, hour: number) => NOW - (11 + 1 / 3) * HOUR + day * DAY + hour * HOUR

export class Desk {
  now = NOW
  constructor(public h: HotelState = tiny()) {}
  get l() {
    return Look.at(this.h, this.now)
  }
  time(day: number, hour: number) {
    this.now = at(day, hour)
    return this
  }
  /** Does it, and says what the button said and what somebody should look at twice. */
  does(...steps: Step[]) {
    const was = this.h
    const o = must(doAll(this.h, steps, { now: this.now }))
    this.h = o.state
    expect(inspect(this.h, this.now, was)).toBe('')
    return Object.assign(o, { said: o.done.map(d => d.now).join(' | '), odd: o.done.map(d => d.unusual).filter(Boolean).join(' '), at: this.now })
  }
  do<N extends JobName>(job: N, args: ArgsOf<N>) {
    return this.does(step(job, args))
  }
  no<N extends JobName>(job: N, args: ArgsOf<N>, more = {}) {
    return refusal(doOne(this.h, job, args, { now: this.now, ...more }))
  }
  ways<N extends JobName>(job: N, args: ArgsOf<N>) {
    return waysFor(this.h, step(job, args), { now: this.now, by: LENA })
  }
  texts<N extends JobName>(job: N, args: ArgsOf<N>) {
    return this.ways(job, args).map(w => w.text)
  }
  /** Presses the button with these words. */
  press<N extends JobName>(job: N, args: ArgsOf<N>, text: string) {
    const w = this.ways(job, args).find(w => w.text === text)
    if (!w) throw new Error(`There is no way "${text}", only: ${this.texts(job, args).join(' | ')}`)
    return this.does(...w.steps)
  }
  undo(o: ReturnType<Desk['does']>) {
    const was = this.h
    const u = back(this.h, o, { now: this.now, at: o.at })
    if (!u.ok) return u.error
    this.h = u.state
    expect(inspect(this.h, this.now, was)).toBe('')
    return ''
  }
  book(name: string, room: string | null, from: number, nights: number, more: Partial<ArgsOf<'newBooking'>> = {}) {
    const type = room ? this.h.get('rooms', room)!.typeId : 'a'
    const b = book(this.h, name, type, today + from, today + from + nights, { room, ...more }, { now: this.now })
    this.h = b.h
    return b.id
  }
  enter(...ids: string[]) {
    for (const booking of ids) this.does(...(this.h.get('bookings', booking)!.idSeen ? [] : [step('seeId', { booking, seen: true })]), step('checkIn', { booking }))
  }
  guest(name: string, room: string, from: number, nights: number, paid = 0) {
    const id = this.book(name, room, from, nights)
    this.enter(id)
    if (paid) this.do('pay', { booking: id, cents: paid * 100 })
    return id
  }
  /** Charged, paid, due, in whole dollars. */
  bill(id: string) {
    const { charged, paid, due } = this.l.bill(this.h.get('bookings', id)!)
    return [charged / 100, paid / 100, due / 100]
  }
  lines(id: string) {
    return this.l.bill(this.h.get('bookings', id)!).rows.filter(r => !r.gone).map(r => `${r.line.text} ${r.line.cents / 100}`)
  }
  room(id: string) {
    return this.l.roomOf(this.h.get('bookings', id)!)?.number
  }
}
