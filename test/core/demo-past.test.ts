// The record of a fresh demo hotel is invented, like its guests. But it has to be possible: every line in it can be done again, and then the same happens.
import { describe, expect, it } from 'vitest'
import { understand } from '@/ai/reader'
import { demoHotel } from '@/core/demo'
import { demoStart, type Past } from '@/core/demo-past'
import { jobOf } from '@/core/jobs'
import { Look } from '@/core/look'
import { run, undo } from '@/core/run'
import { HotelState } from '@/core/state'
import { TABLES, type Actor, type Change } from '@/core/types'
import { LENA, NOW } from './kit'

const DAY = 86_400_000
const days = Array.from({ length: 8 }, (_, i) => NOW + i * DAY)
const who = (h: HotelState, p: Past): Actor => (p.staffId ? h.get('staff', p.staffId)! : { id: '', name: 'Guest AI', role: 'manager' })
/** Every entry with the hotel as it was right before, oldest first. */
function story(now: number) {
  const { data, past } = demoStart('demo', now)
  const end = HotelState.from(data, 1)
  let h = end
  const steps = past.map(p => {
    for (const c of p.changes) expect(h.get(c.t, c.id) ?? null, `${p.lines[0]}: ${c.t} ${c.id}`).toEqual(c.now)
    h = h.with(p.changes.map(c => ({ ...c, was: c.now, now: c.was }) as Change))
    return { p, h }
  })
  return { end, past, steps: steps.reverse() }
}
/** Which list a cleaner's room is on, the number of a booking and the words on a bill can differ. Everything else must be the same. */
const FREE: Record<string, string[]> = { rooms: ['cleanerId', 'cleanOrder'], lines: ['id', 'text'], bookings: ['id', 'ref', 'guestId'], guests: ['id', 'home'], stays: ['id', 'bookingId'] }
const plain = (changes: readonly Change[]) =>
  changes.filter(c => c.t !== 'hotel').map(c => {
    const [was, now] = [c.was, c.now].map(r => r && Object.fromEntries(Object.entries(r).filter(([k]) => !FREE[c.t]?.includes(k)).sort(([a], [b]) => (a < b ? -1 : 1))))
    return JSON.stringify([c.t, c.was ? c.id : '', now, was])
  })

describe('the past of the demo hotel', () => {
  it('leaves the hotel as it is, except for who cleaned a room and who was at the desk', () => {
    for (const now of days) {
      const [is, was] = [demoStart('demo', now).data, demoHotel('demo', now)]
      for (const t of TABLES) {
        const rows = (d: typeof is) => [...d[t]].sort((a, b) => (a.id < b.id ? -1 : 1)).map(r => ({ ...r, ...(t === 'rooms' && { cleanedBy: null }), ...(t === 'lines' && { by: '' }) }))
        expect(rows(is), t).toEqual(rows(was))
      }
    }
  })

  it('is possible, one thing after the other, on every day of the week', () => {
    for (const now of days) {
      const { steps } = story(now)
      expect(steps.length).toBeGreaterThan(70)
      let last = 0
      for (const { p, h } of steps) {
        const at = `${Look.at(h, p.at).when(p.at)} ${p.lines[0]}`
        expect(p.at, at).toBeGreaterThanOrEqual(last)
        last = p.at
        expect(p.at, at).toBeLessThan(now)
        const o = run(h, p.steps, { now: p.at, by: who(h, p), seed: 'again', via: p.via === 'ai' ? 'ai' : 'hand' })
        expect(o.ok ? o.done.map(d => d.past) : o.error, at).toEqual(p.lines)
        if (!o.ok || p.via === 'clock') continue
        const [mine, theirs] = [plain(p.changes), plain(o.done.flatMap(d => d.changes))]
        // What a step changed twice stands there twice. Only the end counts here.
        const rows = (c: string[]) => [...new Set(c.map(x => (JSON.parse(x) as [string, string])).map(x => x.slice(0, 2).join(' ')))].sort()
        if (p.jobs.length === 1) expect(theirs.sort(), at).toEqual(mine.sort())
        else expect(rows(theirs), at).toEqual(rows(mine))
      }
    }
  })

  it('starts both days with the rooms that are freshened up', () => {
    for (const now of days)
      for (const { p, h } of story(now).steps.filter(s => s.p.via === 'clock')) {
        const o = run(h, p.steps, { now: p.at, by: who(h, p), seed: 'again' })
        const dirty = (c: readonly Change[]) => c.flatMap(x => (x.t === 'rooms' && x.now?.clean === 'dirty' ? [x.id] : [])).sort()
        expect(o.ok && [...new Set(dirty(o.changes))]).toEqual(dirty(p.changes))
      }
  })

  it('has only sentences that Guest AI understands in the same way', () => {
    const seen = new Set<string>()
    for (const now of days)
      for (const { p, h } of story(now).steps.filter(s => s.p.via === 'ai')) {
        const r = understand(p.asked, { look: Look.at(h, p.at), by: who(h, p), context: {}, entries: [] })
        const same = (s: { job: string; args: unknown }) => ({ job: s.job, args: jobOf(s.job)!.args.parse(s.args) })
        expect(r.steps?.map(same), `${p.asked}: ${r.say}`).toEqual(p.steps.map(same))
        seen.add(p.jobs[0]!)
      }
    expect([...seen].sort()).toEqual(['cancel', 'charge', 'checkOut', 'cleanFirst', 'cleaner', 'dnd', 'minStay', 'pay'])
  })

  it('can be taken back like everything else, as long as nothing newer stands in the way', () => {
    const { end, past } = story(NOW)
    const back = (word: RegExp, by = LENA) => {
      const p = past.find(x => word.test(x.lines.at(-1)!))!
      const o = undo(end, p, { now: NOW, by, seed: 'back' })
      return o.ok ? 'done' : o.error
    }
    expect(back(/^Checked out Sofia Marin/)).toBe('done')
    expect(back(/^Cancelled Edith/)).toBe('done')
    expect(back(/^Recorded .* from Sofia Marin/)).toBe('done')
    expect(back(/^Put 205 next/)).toBe('done')
    expect(back(/^Marked 118 as "being cleaned"/)).toBe('done')
    expect(back(/^Started/)).toBe('A new day cannot be taken back.')
    expect(back(/^Checked out Wanda Park|^Checked out Victor Koval/)).toBe('done')
    expect(back(/^Checked in Yara Park/)).toMatch(/^That was on Wed 23 Dec/)
  })
})
