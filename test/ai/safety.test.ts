// The most important thing about the reader: it never acts on a sentence that it did not understand completely.
import { expect, test } from 'vitest'
import { JOBS, type JobName } from '@/core/jobs'
import { jobOf } from '@/core/jobs'
import { ask, seen } from './kit'
import { ASKED_FIRST, BY_HAND, DONE_AT_ONCE, FOR_CLAUDE, hotelOf } from './orders'
import { strange } from './sense'

test('there is a plain order for every job', () => {
  const told = new Set([...DONE_AT_ONCE, ...ASKED_FIRST, ...FOR_CLAUDE, ...BY_HAND].map(o => o.job))
  expect((Object.keys(JOBS) as JobName[]).filter(j => !told.has(j))).toEqual([])
  expect(BY_HAND.filter(o => !jobOf(o.job)?.personOnly)).toEqual([])
  expect(FOR_CLAUDE.flatMap(o => (r => (r.lost && !r.steps && r.show?.screen === 'settings' ? [] : [o.says]))(ask(o.says)))).toEqual([])
})

test('plain orders do what they say', () => {
  const wrong = [...DONE_AT_ONCE.map(o => ({ ...o, kind: 'does' })), ...ASKED_FIRST.map(o => ({ ...o, kind: 'asks' }))].flatMap(o => {
    const told = hotelOf(o)
    const r = ask(o.says, told)
    const got = seen(r, told)
    const odd = strange(o.says, r, told)
    return got.startsWith(o.kind) && r.steps?.some(s => s.job === o.job) && !odd.length ? [] : [`${o.says} => ${got} (${odd.join(' ')})`]
  })
  expect(wrong).toEqual([])
})

test('what only a person does is never a plan, and the right place is shown', () => {
  const wrong = BY_HAND.flatMap(o => {
    const r = ask(o.says)
    return r.steps || r.lost || !(r.show?.screen === 'settings' || (r.show?.screen === 'record' && r.show.at?.['tab'] === 'may') || r.show?.booking || o.job === 'newDay') ? [`${o.says} => ${seen(r)}`] : []
  })
  expect(wrong).toEqual([])
})
