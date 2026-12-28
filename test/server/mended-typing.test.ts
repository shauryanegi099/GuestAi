// Finding somebody from long ago: PostgreSQL has to understand what was typed as the browser does. And what the record gives back in another currency.
import { expect, it } from 'vitest'
import { POST as undo } from '@/app/api/undo/route'
import { searchText } from '@/core/find'
import { snapshot, query } from '@/server/db'
import { openDemo } from '@/server/demo'
import { findOlder } from '@/server/rows'
import { ownDatabase, whoHas } from './database'
import { ok, seed, step, Visitor } from './visitor'

ownDatabase()

/** A hotel in which these people have booked. names: who is found for this text, the best first. */
async function booked(...people: (readonly [name: string, email?: string, phone?: string])[]) {
  const { hotelId } = (await whoHas(await openDemo()))!
  const old = (await query<{ id: string; guest: string; ref: number }>('select distinct on (guest_id) id, guest_id as guest, ref from bookings where hotel_id = $1 order by guest_id, ref', [hotelId])).rows
  for (const [i, [name, email = '', phone = '']] of people.entries())
    await query('update guests set name = $3, email = $4, phone = $5, search = $6 where hotel_id = $1 and id = $2', [hotelId, old[i]!.guest, name, email, phone, searchText({ name, email, phone })])
  const names = async (text: string, most = 20) => {
    const ids = await snapshot(sql => findOlder(sql, hotelId, text, most))
    const rows = (await query<{ id: string; name: string }>('select b.id, g.name from bookings b join guests g on g.hotel_id = b.hotel_id and g.id = b.guest_id where b.hotel_id = $1 and b.id = any($2)', [hotelId, ids])).rows
    return [...new Set(ids.map(id => rows.find(r => r.id === id)?.name ?? id))]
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
it('somebody is found at once in a hotel that is so new that PostgreSQL has not counted it', async () => {
  await openDemo()
  await query('analyze')
  const { hotelId } = (await whoHas(await openDemo()))!
  const bookings = (await query('select 1 from bookings where hotel_id = $1', [hotelId])).rows.length
  interface Plan { 'Actual Loops': number; 'Actual Rows': number; 'Rows Removed by Filter'?: number; 'Rows Removed by Join Filter'?: number; Plans?: Plan[] }
  const read = (p: Plan): number => (p.Plans ?? []).reduce((n, x) => n + read(x), p['Actual Loops'] * (p['Actual Rows'] + (p['Rows Removed by Filter'] ?? 0) + (p['Rows Removed by Join Filter'] ?? 0)))
  let rows = 0
  await snapshot(sql => findOlder({
    async query(text, values) {
      rows += read((await sql.query<{ 'QUERY PLAN': [{ Plan: Plan }] }>(`explain (analyze, format json) ${text}`, values)).rows[0]!['QUERY PLAN'][0].Plan)
      return sql.query(text, values)
    },
  }, hotelId, 'elena', 20))
  // Comparing every booking with every guest is more than a million.
  expect(rows).toBeGreaterThan(bookings)
  expect(rows).toBeLessThan(10 * bookings)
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
