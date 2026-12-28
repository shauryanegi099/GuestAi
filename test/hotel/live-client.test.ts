import * as fc from 'fast-check'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { calm, inOrder, type LiveEvent, type LiveStatus } from '@/hotel/live-client'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const event = (version: number): LiveEvent => ({ hotel: 'rose', version, body: `change ${version}` })

/** A tab that shows a hotel, and a server that knows all changes. */
function tab({ version = 0, server = { version: 0 }, works = (): boolean => true } = {}) {
  /** log: every change handed over, and "fresh n" for every fresh copy. */
  const t = { version, log: [] as (number | string)[], fails: 0 }
  const order = inOrder({
    version: () => t.version,
    change(e) {
      expect(e.version).toBe(t.version + 1)
      t.log.push(e.version)
      t.version = e.version
    },
    async refresh(wanted) {
      await new Promise(r => setTimeout(r, 20))
      if (!works()) {
        t.fails++
        throw new Error('offline')
      }
      expect(server.version).toBeGreaterThanOrEqual(wanted)
      t.version = server.version
      t.log.push(`fresh ${server.version}`)
    },
  })
  return Object.assign(t, { order })
}

test('hands over changes one after the other, and each only once', () => {
  const t = tab({ version: 3 })
  for (const v of [4, 4, 3, 5, 1, 6]) t.order.heard(event(v))
  expect(t.log).toEqual([4, 5, 6])
})

test('waits a moment for a change that is late, before it loads a fresh copy', async () => {
  const server = { version: 5 }
  const t = tab({ version: 3, server })
  t.order.heard(event(5))
  await vi.advanceTimersByTimeAsync(200)
  expect(t.log).toEqual([])
  t.order.heard(event(4))
  expect(t.log).toEqual([4, 5])
  await vi.advanceTimersByTimeAsync(60_000)
  expect(t.log).toEqual([4, 5])

  server.version = 8
  t.order.heard(event(8))
  await vi.advanceTimersByTimeAsync(400)
  expect(t.log).toEqual([4, 5, 'fresh 8'])
})

test('notices that the last change was missed', async () => {
  const t = tab({ version: 3, server: { version: 4 } })
  t.order.at(3)
  await vi.advanceTimersByTimeAsync(1000)
  expect(t.log).toEqual([])
  t.order.at(4)
  await vi.advanceTimersByTimeAsync(1000)
  expect(t.log).toEqual(['fresh 4'])
})

test('changes that arrive while the fresh copy loads are not lost', async () => {
  const server = { version: 9 }
  const t = tab({ version: 3, server })
  t.order.heard(event(9))
  await vi.advanceTimersByTimeAsync(310)
  t.order.heard(event(10))
  t.order.heard(event(11))
  await vi.advanceTimersByTimeAsync(100)
  expect(t.log).toEqual(['fresh 9', 10, 11])
})

test('loads one fresh copy at a time, however long it takes', async () => {
  let version = 3
  const log: string[] = []
  const order = inOrder({
    version: () => version,
    change(e) {
      log.push(`change ${e.version}`)
      version = e.version
    },
    async refresh() {
      log.push('asked')
      await new Promise(r => setTimeout(r, 5000))
      version = 6
      log.push('fresh 6')
    },
  })
  order.heard(event(5))
  await vi.advanceTimersByTimeAsync(400)
  // These fit now, but the copy that is on its way would take the page back again.
  for (const v of [4, 6, 7]) order.heard(event(v))
  await vi.advanceTimersByTimeAsync(4000)
  expect(log).toEqual(['asked'])
  await vi.advanceTimersByTimeAsync(60_000)
  expect(log).toEqual(['asked', 'fresh 6', 'change 7'])
})

test('a page that stays open for weeks and misses many changes stays as quick as on the first day', async () => {
  const server = { version: 0 }
  const t = tab({ server })
  for (let i = 0; i < 600; i++) {
    server.version += 2
    t.order.heard(event(server.version))
    await vi.advanceTimersByTimeAsync(400)
  }
  expect(t.version).toBe(1200)
  t.log.length = 0
  t.order.heard(event(1202))
  t.order.heard(event(1201))
  expect(t.log).toEqual([1201, 1202])
})

test('tries again, with growing pauses, when the fresh copy cannot be loaded', async () => {
  let online = false
  const t = tab({ version: 3, server: { version: 5 }, works: () => online })
  t.order.heard(event(5))
  await vi.advanceTimersByTimeAsync(60_000)
  expect(t.fails).toBeGreaterThan(4)
  expect(t.fails).toBeLessThan(10)
  online = true
  await vi.advanceTimersByTimeAsync(31_000)
  expect(t.log).toEqual(['fresh 5'])
})

test('a change that cannot be shown leads to a fresh copy, and never to a loop', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  let version = 3
  let copies = 0
  const order = inOrder({
    version: () => version,
    change() {
      throw new Error('cannot show it')
    },
    async refresh(wanted) {
      copies++
      if (copies > 2) version = wanted
      else throw new Error('offline')
    },
  })
  order.heard(event(4))
  await vi.advanceTimersByTimeAsync(10_000)
  expect(copies).toBe(3)
  expect(version).toBe(4)
  expect(error).toHaveBeenCalledTimes(1)
  error.mockRestore()
})

test('follows a server that went back to an older state', async () => {
  const server = { version: 40 }
  const t = tab({ version: 60, server })
  t.order.at(59) // this tab's own change was faster than the message
  t.order.at(60)
  t.order.at(59)
  await vi.advanceTimersByTimeAsync(1000)
  expect(t.log).toEqual([])
  t.order.at(60)
  t.order.at(40)
  t.order.at(40)
  await vi.advanceTimersByTimeAsync(1000)
  expect(t.log).toEqual(['fresh 40'])
  server.version = 41
  t.order.heard(event(41))
  expect(t.log).toEqual(['fresh 40', 41])
})

test('is silent after it was closed', async () => {
  const t = tab({ version: 3, server: { version: 5 } })
  t.order.heard(event(5))
  t.order.close()
  t.order.heard(event(4))
  t.order.at(9)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(t.log).toEqual([])
})

test('says that the connection is away after three seconds, however often it was tried in between', async () => {
  const said: LiveStatus[] = []
  const status = calm(s => said.push(s))
  status.now('live')
  status.now('away')
  await vi.advanceTimersByTimeAsync(2500)
  status.now('live')
  await vi.advanceTimersByTimeAsync(10_000)
  expect(said).toEqual(['live'])

  // Every attempt that fails says it again.
  for (const pause of [500, 1000, 1400]) {
    status.now('away')
    await vi.advanceTimersByTimeAsync(pause)
  }
  expect(said).toEqual(['live'])
  await vi.advanceTimersByTimeAsync(100)
  expect(said).toEqual(['live', 'away'])
  status.now('away')
  status.now('live')
  status.now('away')
  status.close()
  await vi.advanceTimersByTimeAsync(10_000)
  expect(said).toEqual(['live', 'away', 'live'])
})

test('whatever is lost, doubled or mixed up on the way, every tab ends where the server is', async () => {
  const news = fc.array(fc.record({ lost: fc.boolean(), twice: fc.boolean(), late: fc.nat(900), own: fc.boolean() }), { maxLength: 40 })
  await fc.assert(
    fc.asyncProperty(news, fc.integer({ min: 0, max: 5 }), fc.array(fc.boolean(), { maxLength: 8 }), async (all, start, luck) => {
      const server = { version: start }
      const t = tab({ version: start, server, works: () => luck.shift() ?? true })
      for (const { lost, twice, late, own } of all) {
        server.version++
        const e = event(server.version)
        // A change that this tab made itself: the answer to it came first.
        if (own && t.version === e.version - 1) t.version = e.version
        if (!lost) setTimeout(() => t.order.heard(e), late)
        if (twice) setTimeout(() => t.order.heard(e), late * 2)
        await vi.advanceTimersByTimeAsync(37)
      }
      t.order.at(server.version)
      await vi.advanceTimersByTimeAsync(600_000)
      expect(t.version).toBe(server.version)
      t.order.close()
    }),
    { numRuns: 300 },
  )
})
