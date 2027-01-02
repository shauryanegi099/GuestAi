import { z } from 'zod'
import { noKey } from '@/move/key'
import { theirBookings, theirCleaning, theirClosed, theirHotel, theirItems, theirNotes, theirRates, theirTaxes, type Got } from '@/server/cloudbeds'
import { inPace } from '@/server/pace'
import { json, postAs, tooFast } from '@/server/web'

const zDay = z.number().int().min(0).max(100_000)
const key = z.string().max(400)
/** Its number over there. An account can have several hotels. A page that is open since yesterday does not say it. */
const hotel = z.string().max(60).default('')
const zAsked = z.discriminatedUnion('what', [
  z.strictObject({ what: z.literal('hotel'), key }),
  /** A hundred at a time, all that end between these days. bare: without how to reach the guests. */
  z.strictObject({ what: z.literal('bookings'), key, hotel, from: zDay, to: zDay, page: z.number().int().min(1).max(500), bare: z.boolean().default(false) }),
  z.strictObject({ what: z.literal('notes'), key, ids: z.array(z.string().max(60)).min(1).max(20) }),
  /** From a day on, for as long as they give at a time. */
  z.strictObject({ what: z.literal('closed'), key, from: zDay }),
  z.strictObject({ what: z.literal('rates'), key, from: zDay, currency: z.string().length(3) }),
  z.strictObject({ what: z.literal('dirty'), key, hotel }),
  /** types: the ids of all types of room over there. */
  z.strictObject({ what: z.literal('taxes'), key, hotel, currency: z.string().length(3), types: z.array(z.string().max(60)).max(500), today: zDay }),
  z.strictObject({ what: z.literal('items'), key, hotel, currency: z.string().length(3) }),
])

/** Reads from Cloudbeds with the key of whoever is moving their hotel. The browser gets it in our words and keeps it until everything is there. */
export const POST = postAs(zAsked, async (me, a) => {
  if (me.role !== 'manager' || me.demo) return json({ ok: false, error: me.demo ? 'A demo hotel cannot bring anything over.' : 'Only a manager can bring bookings over.' })
  const why = noKey(a.key)
  if (why) return { ok: false, error: why }
  if (!inPace(`move ${me.hotelId}`, 240)) return tooFast()
  switch (a.what) {
    case 'hotel':
      return as('hotel', await theirHotel(a.key))
    case 'bookings': {
      const r = await theirBookings(a.key, a)
      return r.ok ? { ok: true, ...r.value } : r
    }
    case 'notes':
      return as('notes', await theirNotes(a.key, a.ids))
    case 'closed':
      return as('closed', await theirClosed(a.key, a.from))
    case 'rates':
      return as('rates', await theirRates(a.key, a.from, a.currency))
    case 'dirty':
      return as('dirty', await theirCleaning(a.key, a.hotel))
    case 'taxes':
      return as('levies', await theirTaxes(a.key, a))
    case 'items':
      return as('items', await theirItems(a.key, a))
  }
})
const as = <T,>(name: string, r: Got<T>) => (r.ok ? { ok: true, [name]: r.value } : r)
