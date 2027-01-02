// Questions about what kind of guests come: from which state or country, how many together, for how long, and how they found the hotel.
import { homesOf } from '@/core/places'
import type { Booking } from '@/core/types'
import { count, list } from '@/core/words'
import type { Reply, Row } from '../types'
import { daysOf, SHOW } from './ask-people'
import type { Fit } from './grammar'
import { onlyDesk, rows, say } from './help'
import { question, type Rule } from './rule'
import type { Talk } from './talk'

const percent = (n: number, of: number) => `${Math.round((100 * n) / of)}%`
/** Where these guests live. when: "today", "in the last 30 nights". */
export function homes(t: Talk, all: readonly Booking[], when: string): Reply {
  const { places, parts, known, unknown } = homesOf(t.look, all)
  const looked = ['Guests']
  if (!all.length) return say(`Nobody was here ${when}.`, { looked })
  if (!known) return say('Nobody has written down where the guests live. You can say it, for example: Elena is from Maine. A list or Cloudbeds can bring it along too.', { looked })
  const [first, second] = [parts[0], places[0]!]
  const region = first && first.name !== second.name && first.name !== 'Other countries' ? `Most guests come from ${first.name}, ${percent(first.count, known)} ${when}. ` : ''
  const lead = region ? `${second.name} is first with ${percent(second.count, known)}.` : `Most guests come from ${second.name}, ${percent(second.count, known)} ${when}.`
  const rest = places.slice(8).reduce((n, p) => n + p.count, 0)
  return say(`${region}${lead}${unknown ? ` For ${count(unknown, 'booking')} nobody has written it down.` : ''}`, {
    ...rows<Row>([...places.slice(0, 8).map(p => ({ text: p.name, sub: `${count(p.count, 'booking')}, ${percent(p.count, known)}` })), ...(rest ? [{ text: `${count(places.length - 8, 'other place')}`, sub: `${count(rest, 'booking')}, ${percent(rest, known)}` }] : [])], r => r),
    map: Object.fromEntries(places.map(p => [p.home, p.count])), looked,
  })
}

/** Those who come on these days. Without a day: in the next seven. */
function coming(t: Talk, f: Fit) {
  const l = t.look
  const said = f.get('DAY') ?? f.get('STAY')
  const d = said ? daysOf(t, f.get('DAY'), f.get('STAY')) : { from: l.today, to: l.today + 7, words: 'in the next 7 days' }
  return { all: l.h.by('bookings', 'status', 'booked').filter(b => b.from >= d.from && b.from < d.to), words: d.words }
}
function comingFrom(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const { all, words } = coming(t, f)
  return all.length ? homes(t, all, `of those who arrive ${words}`) : say(`Nobody arrives ${words}.`, { looked: ['Arrivals'] })
}
function kinds(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const { all, words } = coming(t, f)
  if (!all.length) return say(`Nobody arrives ${words}.`, { looked: ['Arrivals'] })
  const groups = [['on their own', (n: number) => n < 2], ['two together', (n: number) => n === 2], ['three or more together', (n: number) => n > 2]] as const
  const sizes = groups.map(([text, fits]) => ({ text, n: all.filter(b => fits(b.people)).length })).filter(g => g.n)
  const nights = all.reduce((n, b) => n + b.to - b.from, 0) / all.length
  const { places, known } = homesOf(l, all)
  const by = new Map<string, number>()
  for (const b of all) if (b.source) by.set(b.source, (by.get(b.source) ?? 0) + 1)
  const way = [...by].sort((a, b) => b[1] - a[1])[0]
  const again = all.filter(b => l.h.by('bookings', 'guest', b.guestId).some(x => x.id !== b.id && x.from < b.from && x.status === 'out')).length
  const most = [...sizes].sort((a, b) => b.n - a.n)[0]!
  return say(`${count(all.length, 'booking')} ${all.length === 1 ? 'arrives' : 'arrive'} ${words}, ${count(all.reduce((n, b) => n + b.people, 0), 'person', 'people')}. ${all.length > 1 ? `Most are ${most.text}, and they stay ${nights.toFixed(1).replace('.0', '')} nights on average.` : ''}`.trim(), {
    rows: [
      { text: 'How many together', sub: list(sizes.map(s => `${s.n} ${s.text}`)) },
      { text: 'How long', sub: `${nights.toFixed(1).replace('.0', '')} nights on average, the longest ${count(Math.max(...all.map(b => b.to - b.from)), 'night')}` },
      ...(known ? [{ text: 'Where from', sub: list(places.slice(0, 3).map(p => `${p.name} ${percent(p.count, known)}`)) }] : []),
      ...(way ? [{ text: 'How they booked', sub: `Most through ${way[0]}, ${percent(way[1], all.length)}` }] : []),
      ...(again ? [{ text: 'Here before', sub: count(again, 'booking') }] : []),
    ],
    ...(known && { map: Object.fromEntries(places.map(p => [p.home, p.count])) }), looked: ['Arrivals', 'Guests'],
  })
}

const WHEN = '[(DAY|STAY)]'
const PLACE = '(state|states|country|countries|region|part of america|part of us|part of usa|part of country|part of world|place|places|area|city|cities)'
const COME = '(come|coming|arrive|arriving|we expect|expected)'
export const homeQuestions: Rule[] = [
  question(`
    (what|which) (kind|kinds|type|types|sort|sorts) of (guests|people|guest) (is|are|do we have) [${COME}] ${WHEN}
    (what|which) (kind|kinds|type|types|sort|sorts) of (guests|people|guest) (will|do) (come|arrive|we get|we expect) ${WHEN}
    (describe|tell me about|tell me something about) [our|the] (guests|arrivals|people) [who (is|are) ${COME}] ${WHEN}
    (describe|tell me about) [our|the] (guests|people) who (come|arrive) ${WHEN}
  `, (f, t) => kinds(t, f)),
  question(`
    where (do|are|will) [our|the] [next] (guests|arrivals|people) (who|that) [is|are] (come|coming|arrive|arriving) ${WHEN} [come|coming|live] [from]
    (what|which) ${PLACE} (are|do) [our|the] (guests|arrivals|people) (who|that) [is|are] (come|coming|arrive|arriving) ${WHEN} [come|coming|live] [from|in]
  `, (f, t) => comingFrom(t, f)),
  question(`
    [from] (what|which) ${PLACE} (do|did|are|were) [most|most of] [the|our] (guests|people|customers|visitors) [come|coming|live] [from|in]
    (what|which) ${PLACE} (sends|brings|has) [us] [the] most (guests|people)
    where (do|are|did) [most|most of] [the|our] (guests|people|customers|visitors) (live|living|at home|travel from)
    ${SHOW} (map|analysis|overview) [(of|with)] [where] [our|the] (guests|homes) [come from|are from|live|are coming from|homes]
    (analyse|analyze) where [most|most of] [our|the] (guests|people) (come from|are from|live|are coming from)
    ${SHOW} (analysis|overview) of where [most|most of] [our|the] (guests|people) (come from|are from|live|are coming from)
    ${SHOW} where [most|most of] [our|the] (guests|people) (come from|are from|live|are coming from)
  `, (_, t) => {
    onlyDesk(t)
    const l = t.look
    return homes(t, l.h.all('bookings').filter(b => (b.status === 'in' || b.status === 'out') && b.from <= l.today && b.to > l.today - 30), 'in the last 30 nights')
  }),
]
