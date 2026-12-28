// What a sentence leads to, in one line, so that a test can be a list of sentences.
import { Look } from '@/core/look'
import { run, sentences } from '@/core/run'
import { HotelState } from '@/core/state'
import type { Actor, Entry } from '@/core/types'
import { dataFor } from '@/core/view'
import { understand } from '@/ai/reader'
import type { Context, Reply } from '@/ai/types'
import { demo, LENA, NOW } from '../core/kit'

const views = new WeakMap<HotelState, HotelState>()
/** What the server sends to somebody who cleans: no names, no money. */
function viewOf(h: HotelState): HotelState {
  const v = views.get(h) ?? HotelState.from(dataFor('cleaner', h.data()), h.version)
  views.set(h, v)
  return v
}
const looks = new WeakMap<HotelState, Map<number, Look>>()
/** One Look for each hotel and moment, as in the browser. */
export function lookAt(hotel: HotelState, now = NOW, by: Actor = LENA): Look {
  const h = by.role === 'cleaner' ? viewOf(hotel) : hotel
  const all = looks.get(h) ?? new Map<number, Look>()
  looks.set(h, all)
  const l = all.get(now) ?? Look.at(h, now)
  all.set(now, l)
  return l
}
export interface Told {
  h?: HotelState
  now?: number
  by?: Actor
  context?: Context
  entries?: readonly Entry[]
}
export const ask = (text: string, { h = demo(), now = NOW, by = LENA, context = {}, entries = [] }: Told = {}): Reply => understand(text, { look: lookAt(h, now, by), by, context, entries })

let n = 0
/**
 * "does": done at once. "asks": a plan that always waits for a yes. "offers": a plan that was guessed or only wished.
 * "chooses": one of a few. "drafts": a booking with something missing. "says": an answer. "opens": the screen goes there at once. "lost": not understood, nothing is done.
 */
export function seen(r: Reply, { h = demo(), now = NOW, by = LENA }: Told = {}): string {
  const more = (r.rows?.length ?? 0) - 8
  const rest = [r.say, ...(r.rows ?? []).slice(0, 8).map(x => (x.sub ? `${x.text}: ${x.sub}` : x.text)), more > 0 ? `+${more}` : '', ...(r.choose ?? []).map(c => `[${c.text}${c.sub ? `: ${c.sub}` : ''}]`)].filter(Boolean).join(' ')
  if (r.steps) {
    const o = run(h, r.steps, { now, by, seed: `t${++n}`, via: 'ai' })
    if (!o.ok) return `broken: ${o.error}`
    const kind = r.lost ? 'half lost' : r.unsure ? 'offers' : o.done.some(d => d.asks) ? 'asks' : 'does'
    return `${kind}: ${sentences(o.done).join('; ').replace(/\n/g, '. ')}${rest ? ` / ${rest}` : ''}`
  }
  return `${r.undo ? (r.unsure ? 'offers undo' : 'undoes') : r.lost ? 'lost' : r.draft ? 'drafts' : r.choose ? 'chooses' : r.go ? 'opens' : 'says'}: ${rest}`
}
/** A hotel after a few sentences were carried out, one minute after the other, with the record that the server would have written. Newest first. */
export function history(h: HotelState, said: readonly [text: string, by: Actor][], start = NOW): { h: HotelState; now: number; entries: Entry[] } {
  const entries: Entry[] = []
  let now = start
  for (const [text, by] of said) {
    const r = ask(text, { h, now, by, entries })
    if (!r.steps) throw new Error(`"${text}" is no order: ${r.say}`)
    const o = run(h, r.steps, { now, by, seed: `h${++n}`, via: 'ai' })
    if (!o.ok) throw new Error(`"${text}": ${o.error}`)
    // What can be taken back and what cannot are two entries, as in src/server/hotel.ts.
    for (const final of [false, true]) {
      const some = o.done.filter(d => !!d.final === final)
      if (some.length) entries.unshift({ id: `h${n}${final ? '+1' : ''}`, version: n, at: now, by: by.name, via: 'ai', asked: text, lines: some.map(d => d.past), jobs: some.map(d => d.job), undo: final ? 'final' : 'yes', undoes: null })
    }
    h = o.state
    now += 60_000
  }
  return { h, now, entries }
}
/** Whether what came out is what was expected. "…" stands for anything. */
export function matches(got: string, want: string): boolean {
  let at = 0
  const pieces = want.split('…').map(p => p.trim())
  for (const [i, p] of pieces.entries()) {
    const found = got.indexOf(p, at)
    if (found < 0 || (i === 0 && found > 0)) return false
    at = found + p.length
  }
  return want.trim().endsWith('…') || at === got.length
}
/** "sentence => what must happen", one on each line. (109) or (Elena Ruiz) at the end of the sentence: what the person looks at. */
export function table(text: string): { said: string; about: string; want: string }[] {
  return text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//')).map(line => {
    const [left = '', want = ''] = line.split(/\s*=>\s*/)
    const about = /\s+\(looking at ([^)]+)\)$/.exec(left)
    return { said: about ? left.slice(0, about.index) : left, about: about?.[1] ?? '', want }
  })
}
/** The booking or the room that somebody looks at, by its name. */
export function lookingAt(l: Look, name: string): Context {
  const room = l.roomNumbered(name)
  if (room) return { room: room.id }
  const all = l.h.all('bookings').filter(x => l.name(x) === name)
  const b = all.find(x => x.status === 'in' || x.status === 'booked') ?? all.at(-1)
  // Somebody who only wrote has a conversation.
  const thread = b ? undefined : l.h.all('threads').find(x => x.name === name)
  return b ? { booking: b.id } : thread ? { thread: thread.id } : {}
}
/** What no answer may ever have: words that do not belong on a screen, or a button that Guest AI does not understand itself. */
export function untidy(r: Reply, told: Told = {}): string[] {
  const written = [r.say, ...(r.rows ?? []).flatMap(x => [x.text, x.sub]), ...(r.choose ?? []).flatMap(x => [x.text, x.sub ?? ''])]
  const words = written.filter(x => /[!\u2013\u2014]|\b(undefined|NaN|null|Infinity)\b|\[object|\s{2,}|\s[,?]|\s\.(?!\.\.)|^\s|\s$/.test(x))
  const buttons = [...(r.choose ?? []).map(x => x.ask), ...(r.examples ?? [])].filter(x => /^(lost|broken|half lost)/.test(seen(ask(x, { ...told, context: r.context ?? {} }), told)))
  // The words are not shown when the screen goes somewhere, so it has to show everything.
  const nowhere = r.go && !(r.show?.screen || r.show?.booking || r.show?.thread || r.show?.rooms?.length === 1)
  return [...words.map(x => `words: ${x}`), ...buttons.map(x => `not understood: ${x}`), ...(nowhere ? ['opens nothing'] : []), ...(r.text === undefined || takesText(r.text, told) ? [] : [`loses the text behind: ${r.text}`])]
}
/** Whatever is typed after a question for a text has to stand in the plan, also when it looks like an order. What costs something is a thing, so it has to look like one. */
function takesText(front: string, told: Told): boolean {
  const typed = front.endsWith(':') ? ' is leaking, and close 12' : ' minibar and 2 coffees'
  const r = ask(front + typed, { ...told, context: {} })
  return !!r.steps?.some(s => JSON.stringify(s.args).toLowerCase().includes(typed.slice(2)))
}
/** "{Elena Ruiz}" stands for the number of her booking, because numbers are given one after the other. */
const withNumbers = (l: Look, text: string) => text.replace(/\{([^}]+)\}/g, (all, name: string) => String(l.booking(lookingAt(l, name).booking)?.ref ?? all))
/** The lines of a table that came out differently, ready to read. */
export function wrong(text: string, told: Told = {}): string[] {
  const l = lookAt(told.h ?? demo(), told.now, told.by)
  return table(text).flatMap(({ said, about, want }) => {
    const r = ask(withNumbers(l, said), { ...told, ...(about && { context: lookingAt(l, about) }) })
    const got = seen(r, told)
    return [...(matches(got, withNumbers(l, want)) ? [] : [`${said} => ${got}\n    wanted: ${want}`]), ...untidy(r, told).map(x => `${said} => ${x}`)]
  })
}
