// Prepared work in one line each, and what every card has to keep to.
import { Look } from '@/core/look'
import { run, sentences } from '@/core/run'
import type { HotelState } from '@/core/state'
import type { Actor } from '@/core/types'
import { prepared } from '@/ai/reader'
import type { Prepared } from '@/ai/types'
import { LENA, NOW } from '../core/kit'
import { lookAt } from './kit'

export interface Moment {
  h: HotelState
  now?: number
  by?: Actor
}
export const cardsOf = ({ h, now = NOW, by = LENA }: Moment) => prepared(lookAt(h, now, by), by)
let n = 0
/** Presses the button of a card. */
export const press = (c: Prepared, { h, now = NOW, by = LENA }: Moment) => run(h, c.steps ?? [], { now, by, seed: `p${++n}`, via: 'ai' })
/** "now: Mei Tanaka may have to wait | 215 is ready … | Clean 215 next, by Amira | [Clean 215 next]" */
export function shown(c: Prepared, m: Moment): string {
  const o = c.steps && press(c, m)
  const steps = !o ? 'opens something' : o.ok ? sentences(o.done).join('; ').replace(/\n/g, '. ') : `broken: ${o.error}`
  return `${c.when}: ${c.title} | ${c.why} | ${steps} | [${c.button}]`
}
/** What is wrong with these cards, or nothing. */
export function wrongCards(cards: readonly Prepared[], m: Moment): string[] {
  const { h, now = NOW } = m
  const l = Look.at(h, now)
  const wrong: string[] = []
  const no = (c: Prepared, what: string) => wrong.push(`${c.id} "${c.title}" [${c.button}]: ${what}`)
  if (new Set(cards.map(c => c.id)).size !== cards.length) wrong.push(`the same id twice: ${cards.map(c => c.id).join()}`)
  if (cards.length > 12) wrong.push(`${cards.length} cards`)
  for (const c of cards) {
    const words = [c.title, c.why, c.offer ?? '', c.button]
    for (const t of words) if (/undefined|null|NaN|\[object|[—–]|\.\.|\s{2}|\s[.,]/.test(t)) no(c, `strange words: ${t}`)
    if (!/[.!?…"]$/.test(c.why)) no(c, `no full stop: ${c.why}`)
    // What the button offers is said in one place next to it, where the title and the reason may be missing.
    if (!c.offer || !/^[\p{Lu}\p{Lo}\d$€].*[.!?…"]$/u.test(c.offer) || [...c.offer].length > 260) no(c, `the offer: ${c.offer}`)
    if (/[.!?]$/.test(c.title) || !/^[\p{Lu}\p{Lo}\d]/u.test(c.title)) no(c, 'the title')
    if (!c.button || [...c.button].length > 48 || /[.!?]$/.test(c.button)) no(c, 'the button')
    if (!c.screens.length) no(c, 'no screen')
    const { booking, rooms = [], thread } = c.show
    if (!booking && !rooms.length && !thread && !c.show.screen && c.show.from === undefined) no(c, 'shows nothing')
    if (booking && !l.booking(booking)) no(c, 'shows a booking that is not there')
    if (rooms.some(r => !l.room(r))) no(c, 'shows a room that is not there')
    if (thread && !h.get('threads', thread)) no(c, 'shows a conversation that is not there')
    if (!c.steps) continue
    if (!c.steps.length || c.steps.length > 8) no(c, `${c.steps.length} steps`)
    const o = press(c, m)
    if (!o.ok) no(c, `refused: ${o.error}`)
    else if (o.done.some(d => d.job === 'forget' || d.job === 'cancel' || d.job === 'refund' || d.job === 'charge')) no(c, 'a person has to think of this')
  }
  return wrong
}
