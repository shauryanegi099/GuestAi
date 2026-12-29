// Finding somebody from long ago: MongoDB has to understand what was typed as the browser does. And what the record gives back in another currency.
import { expect, it } from 'vitest'
import { POST as undo } from '@/app/api/undo/route'
import { searchText } from '@/core/find'
import { raw, snapshot } from '@/server/db'
import { openDemo } from '@/server/demo'
import { findOlder } from '@/server/rows'
import { kept, ownDatabase, rowsRead, whoHas } from './database'
import { ok, seed, step, Visitor } from './visitor'

ownDatabase()

/** A hotel in which these people have booked. names: who is found for this text, the best first. */
async function booked(...people: (readonly [name: string, email?: string, phone?: string])[]) {
  const { hotelId } = (await whoHas(await openDemo()))!
  // The first booking of everybody.
  const old = [...new Map((await kept('bookings', hotelId)).sort((a, b) => b.ref - a.ref).map(b => [b.guestId, { id: b.id, guest: b.guestId, ref: b.ref }])).values()].sort((a, b) => (a.guest < b.guest ? -1 : 1))
  for (const [i, [name, email = '', phone = '']] of people.entries())
    await raw('guests').updateOne({ hotel: hotelId, id: old[i]!.guest }, { $set: { name, email, phone, search: searchText({ name, email, phone }) } })
  const names = async (text: string, most = 20) => {
    const ids = await snapshot(db => findOlder(db, hotelId, text, most))
    const [bookings, guests] = [await kept('bookings', hotelId), await kept('guests', hotelId)]
    return [...new Set(ids.map(id => guests.find(g => g.id === bookings.find(b => b.id === id)?.guestId)?.name ?? id))]
  }
  return { names, old }
}

it('somebody from long ago is found by whatever finds somebody from today', async () => {
  const { names, old } = await booked(['Hans Müller', 'ina-lou.oneil@my-hotel.co.uk', '07700 900123'], ['Petra Mueller', '', '+49 30 1234567'], ['Mary Ann Lee', '', '6123 4567'], ['山田 太郎'], ['Li Wei'], ['Ng'], ['O'], ['李'])
  const all: Record<string, string[]> = {
    'Hans Müller': ['ina-lou.oneil@my-hotel.co.uk', 'my-hotel.co.uk', '+44 7700 900123', '\u202a0044 7700 900123\u202c', `booking ${old[0]!.ref}`, `Ref. ${old[0]!.ref}`],
    'Petra Mueller': ['+49 (0)30 1234567', '030/1234567', 'Mueller, Petra'], 'Mary Ann Lee': ['+65 6123 4567', 'Mary-Ann', 'Mrs. Maryann Lee'], 山田太郎: ['山田太郎'],
  }
  for (const [name, typed] of Object.entries(all)) for (const t of typed) expect((await names(t)).map(n => n.replace(/^山田 太郎$/, '山田太郎')), t).toEqual([name])
  expect((await names('Müller')).sort()).toEqual(['Hans Müller', 'Petra Mueller'])
  // The best comes first, also when only one is asked for, and a name of one letter is a name.
  for (const t of ['Li', 'Ng', 'O', '李']) expect(await names(t, 1), t).toEqual([t === 'Li' ? 'Li Wei' : t])
  expect(await names('')).toEqual([])
})
it('a name written in one piece finds somebody from long ago, but the letters where two names meet find nobody', async () => {
  const { names } = await booked(['Kurt van der Zwergh'], ['Pablo Zusmann'], ['Hans Zöllner'])
  for (const [text, name] of [['vanderzwergh', 'Kurt van der Zwergh'], ['Kurt Vander Zwergh', 'Kurt van der Zwergh'], ['pablozusmann', 'Pablo Zusmann'], ['HansZoellner', 'Hans Zöllner'], ['zusman', 'Pablo Zusmann']] as const) expect(await names(text), text).toEqual([name])
  for (const text of ['lozu', 'loz', 'nszo', 'rtvan']) expect(await names(text), text).toEqual([])
})
it('finding somebody does not go through everything a hundred times', async () => {
  const { hotelId } = (await whoHas(await openDemo()))!
  const bookings = (await kept('bookings', hotelId)).length
  // Comparing every booking with every guest is more than a million.
  for (const text of ['elena', 'a', '555', 'nobody at all']) expect(await rowsRead(db => findOlder(db, hotelId, text, 20)), text).toBeLessThan(10 * bookings)
})
it('a new hotel still changes its currency after a test booking, and what was removed before comes back with the number people saw', async () => {
  const v = await Visitor.withHotel()
  const back = async (a: Awaited<ReturnType<Visitor['does']>>) => ok(await v.post(undo, { seed: seed(), entry: a.ok && a.saved[0]!.entries[0]!.id }, '/api/undo'))
  const { today, types: [double] } = await v.look()
  await back(await v.does(step('newBooking', { name: 'Test', type: double!.id, from: today, to: today + 1, people: 1 })))
  ok(await v.does(step('addType', { name: 'Loft', beds: 'One bed', sleeps: 2, price: 119_00, cleanMinutes: 30 })))
  const removed = await v.does(step('dropType', { type: (await v.look()).types.find(t => t.name === 'Loft')!.id }))
  ok(await v.does(step('setHotel', { currency: 'JPY' })))
  await back(removed)
  const l = await v.look()
  expect(l.types.map(t => `${t.name} ${l.money(t.price)}`)).toEqual(['Double ¥120', 'Loft ¥119'])
})
