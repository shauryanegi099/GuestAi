// The long version of the random tests: other hotels every time it is given another PART. `pnpm wide` runs four of them side by side.
import { expect, it } from 'vitest'
import { demoHotel } from '@/core/demo'
import { Look } from '@/core/look'
import { HotelState } from '@/core/state'
import { inspect, lively } from './kit'
import { play } from './play'

const [part, of, from, seconds] = (process.env.PART ?? '').split('/').map(Number) as [number, number, number, number]
it.skipIf(!process.env.PART)('many small hotels', () => {
  const until = Date.now() + seconds * 1000
  let n = 0
  for (let seed = from + part; Date.now() < until; seed += of, n++) play(lively(), seed, 60)
  console.error(`played ${n} hotels, seeds from ${from + part} in steps of ${of}`)
  expect(n).toBeGreaterThan(50)
}, 600_000)

it.skipIf(!process.env.PART)('the demo on every day of a year, at three hours', () => {
  for (let d = part; d < 366; d += of) for (const hour of [4.05, 13.6, 23.9]) {
    const now = Date.UTC(2027, 0, 1) + d * 86_400_000 + hour * 3_600_000
    const h = HotelState.from(demoHotel('demo', now), 1)
    const l = Look.at(h, now)
    expect(inspect(h, now), new Date(now).toISOString()).toBe('')
    expect(l.arriving().length, new Date(now).toISOString()).toBeGreaterThan(2)
    expect(l.leaving().length, new Date(now).toISOString()).toBeGreaterThan(1)
  }
}, 600_000)
