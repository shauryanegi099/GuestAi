import { z } from 'zod'
import { rateId, type Look } from '../look'
import { unitOf } from '../money'
import { HORIZON, type Rate } from '../types'
import { count, list } from '../words'
import { DESK, job, onNights, tooMuch, zCents, zDay, zId, type Work } from './kit'

/** Changes a night's row. A night without its own price and shortest stay has no row at all. A price somebody chose stays, even when it equals the usual one of today. */
function setRate(w: Work, typeId: string, day: number, patch: Partial<Rate>) {
  const id = rateId(typeId, day)
  const old = w.state.get('rates', id)
  const now = { id, typeId, day, price: old?.price ?? null, minStay: old?.minStay ?? null, ...patch }
  if (now.minStay === 1) now.minStay = null
  if (now.price === null && now.minStay === null) {
    if (old) w.drop('rates', id)
  } else w.add('rates', now)
}
const whichTypes = (l: Look, ids: readonly string[]) => {
  const u = [...new Set(ids)]
  return u.length === l.types.length && u.length > 1 ? 'all room types' : list(l.types.filter(t => u.includes(t.id)).map(t => t.name))
}

type Cell = { type: string; day: number; cents: number | null }
/** Nights of one room type in one order. */
const MOST = 2000
const TOO_MANY = 'That is too much at once. Do it in smaller parts.'
/** "Small and Big on Sat 26 Dec, King every night from Fri 25 Dec to Sun 27 Dec". Types with the same nights belong together, and no night is named that does not change. */
function whichPrices(l: Look, cells: readonly Cell[]) {
  const days = new Map<string, number[]>()
  for (const c of cells) days.set(c.type, [...(days.get(c.type) ?? []), c.day])
  const alike = new Map<string, { types: string[]; days: number[] }>()
  for (const [type, d] of days) {
    const key = d.sort((a, b) => a - b).join()
    alike.set(key, { days: d, types: [...(alike.get(key)?.types ?? []), type] })
  }
  if (alike.size <= 3) return list([...alike.values()].map(g => `${whichTypes(l, g.types)} ${onNights(l, g.days)}`))
  const all = cells.map(c => c.day)
  return `${cells.length} nights between ${l.day(all.reduce((a, b) => Math.min(a, b)))} and ${l.day(all.reduce((a, b) => Math.max(a, b)))}`
}
/** The nights that get another price, or their own price for the first time. When a night is there twice, the last one counts. */
const changed = (l: Look, cells: readonly Cell[]) => [...new Map(cells.map(c => [rateId(c.type, c.day), c])).entries()].flatMap(([id, c]) => ((l.h.get('rates', id)?.price ?? null) !== c.cents ? [c] : []))

export const priceJobs = {
  setPrice: job({
    name: 'Change prices', group: 'Prices', rule: 'ask', who: DESK, needs: 'room types, nights and the price',
    help: 'Sets the price of single nights. cents null: back to the usual price of the room type. Bookings that exist keep their price.',
    args: z.object({ cells: z.array(z.object({ type: zId, day: zDay, cents: zCents.nullable() })).min(1, 'No nights match that.').max(200 * MOST, TOO_MANY) }),
    check(l, a) {
      if (a.cells.length > l.types.length * MOST) return TOO_MANY
      const least = unitOf(l.hotel.currency)
      for (const c of a.cells) {
        if (!l.h.get('types', c.type)) return 'Choose a room type.'
        if (c.day < l.today) return 'Past nights cannot change.'
        if (c.day > l.today + HORIZON) return `Rooms are sold up to ${l.day(l.today + HORIZON)}.`
        if (c.cents === null) continue
        if (c.cents < least) return `A price must be at least ${l.money(least)}.`
        const much = tooMuch(l, c.cents)
        if (much) return much
      }
      return changed(l, a.cells).length ? '' : a.cells.every(c => c.cents === null) ? 'Those nights already have the usual price.' : 'Those are already the prices.'
    },
    unusual(l, a) {
      const odd = changed(l, a.cells).find(c => c.cents !== null && l.price(c.type, c.day) !== c.cents && (c.cents > 3 * l.type(c.type).price || c.cents * 3 < l.type(c.type).price))
      return odd ? `${l.money(odd.cents!, true)} is far from the usual ${l.money(l.type(odd.type).price, true)} for ${l.type(odd.type).name}.` : ''
    },
    say(l, a) {
      const c = changed(l, a.cells)
      const all = c.map(x => x.cents ?? l.type(x.type).price)
      const [lo, hi] = [all.reduce((x, y) => Math.min(x, y)), all.reduce((x, y) => Math.max(x, y))]
      const usual = c.every(x => x.cents === null)
      const t = `${whichPrices(l, c)}: ${usual ? 'the usual price, ' : ''}${lo === hi ? l.money(lo) : `${l.money(lo)} to ${l.money(hi)}`}`
      return [`Price ${t}`, `Priced ${t}`]
    },
    run(w, a, l) {
      for (const c of changed(l, a.cells)) setRate(w, c.type, c.day, { price: c.cents })
    },
  }),

  minStay: job({
    name: 'Set the shortest stay', group: 'Prices', rule: 'ask', who: DESK, needs: 'room types, nights, and how many nights at least',
    help: 'Guests who arrive on these nights must stay at least this many nights. 1 means no limit.',
    args: z.object({ types: z.array(zId).min(1, 'Choose a room type.').max(200), days: z.array(zDay).min(1, 'No nights match that.').max(800), nights: z.number().int() }),
    check(l, a) {
      if (a.types.some(t => !l.h.get('types', t))) return 'Choose a room type.'
      if (a.days.some(d => d < l.today)) return 'Past nights cannot change.'
      if (a.days.some(d => d > l.today + HORIZON)) return `Rooms are sold up to ${l.day(l.today + HORIZON)}.`
      if (a.nights < 1 || a.nights > 30) return 'The shortest stay must be 1 to 30 nights.'
      return a.types.every(t => a.days.every(d => l.minStay(t, d) === a.nights)) ? 'That is already the shortest stay.' : ''
    },
    say(l, a) {
      const t = `the shortest stay for ${whichTypes(l, a.types)} ${onNights(l, a.days)} to ${count(a.nights, 'night')}`
      return [`Set ${t}`, `Set ${t}`]
    },
    run(w, a, l) {
      for (const t of a.types) for (const d of a.days) if (l.minStay(t, d) !== a.nights) setRate(w, t, d, { minStay: a.nights })
    },
  }),
}
