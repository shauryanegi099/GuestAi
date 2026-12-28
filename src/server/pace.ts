// How much one person and one hotel may ask of the computer that all hotels share. Only in memory, because this is about load and not about safety.
import 'server-only'
import type { Me } from './accounts'

const kept = globalThis as typeof globalThis & { guestAiPace?: Map<string, { from: number; n: number }>; guestAiTurns?: Map<string, Promise<void>> }
const pace = (kept.guestAiPace ??= new Map())
/** False when this adds up to more than `most` in some minutes. */
export function inPace(key: string, most: number, { now = Date.now(), count = 1, minutes = 1 } = {}): boolean {
  let p = pace.get(key)
  if (!p || now - p.from > minutes * 60_000 || now < p.from) {
    if (pace.size > 5000) pace.clear()
    pace.set(key, (p = { from: now, n: 0 }))
  }
  // What is refused does not count, so that something smaller still fits.
  if (p.n + count > most) return false
  p.n += count
  return true
}
/** One person first, and the whole hotel only far above that. So one tab that runs wild does not stop the front desk. How much somebody sends only counts for themselves. */
export const mayWrite = (me: Me, size: number) =>
  inPace(`write ${me.hotelId} ${me.id}`, 300) && inPace(`write ${me.hotelId}`, 3000) && inPace(`size ${me.hotelId} ${me.id}`, me.demo ? 5_000_000 : 100_000_000, { count: size, minutes: 60 })

/** Whoever asked has used up their time. The browser tries again by itself a moment later. */
export class Busy extends Error {}
/** Somebody who pays for the time that something takes. */
export interface Purse {
  name: string
  /** Milliseconds in a minute. */
  most: number
}
/** The first one is the person. */
export type Purses = readonly [Purse, ...Purse[]]
/** One person first, and the whole hotel only far above that, as in mayWrite. Everybody at one place who tries out a demo hotel counts as one person, because anybody can open many of those. */
export const pursesOf = (me: Me, place: string): Purses => (me.demo ? [{ name: `demo ${place}`, most: 10_000 }] : [{ name: `${me.hotelId} ${me.id}`, most: 10_000 }, { name: me.hotelId, most: 30_000 }])
/** For somebody who is not signed in and sends something long, which can only be a new hotel. */
export const pursesAt = (place: string): Purses => [{ name: `new ${place}`, most: 10_000 }]
/** A stopwatch, in milliseconds. When the computer is busy with other things, the clock runs on although nothing is done here, and nobody has to pay for that. */
function stopwatch(): () => number {
  const [from, before] = [performance.now(), process.cpuUsage()]
  return () => {
    const { user, system } = process.cpuUsage(before)
    return Math.min(performance.now() - from, (user + system) / 1000)
  }
}
/** Does something that keeps the computer busy. Nothing else happens while it runs, so the time is counted, and looked at right before it begins: many orders can arrive at once. */
export function onTime<T>(purses: readonly Purse[], work: () => T): T {
  if (!purses.every(p => inPace(`time ${p.name}`, p.most, { count: 0 }))) throw new Busy()
  const time = stopwatch()
  try {
    return work()
  } finally {
    const count = time()
    for (const p of purses) inPace(`time ${p.name}`, Infinity, { count })
  }
}

const queues = (kept.guestAiTurns ??= new Map())
/** Runs the part of an order that takes time. */
export type Busily = <T>(work: () => T) => T
/** After a long order of somebody the next one waits as long as it took, but never longer than this, in milliseconds. It is enough for everybody else to get their answer. */
const REST = 250
/** One order of a person after the other, with a moment for everybody else after a long one. So whoever sends many at once waits for themselves only, and holds one line to the database and not all of them. */
export function inTurn<T>(purses: Purses, work: (busily: Busily) => Promise<T>): Promise<T> {
  let took = 0
  const busily: Busily = f => {
    const time = stopwatch()
    try {
      return onTime(purses, f)
    } finally {
      took += time()
    }
  }
  const { name } = purses[0]
  const mine = (queues.get(name) ?? Promise.resolve()).then(() => work(busily))
  const rest = () => (took > 20 ? new Promise<void>(r => setTimeout(r, Math.min(took, REST))) : undefined)
  const free: Promise<void> = mine.then(rest, rest)
  queues.set(name, free)
  void free.then(() => queues.get(name) === free && queues.delete(name))
  return mine
}
