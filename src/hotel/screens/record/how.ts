// How one request was handled, in the six steps that every request goes through. Pure.
import { sayTime } from '@/core/days'
import { jobOf, type JobName } from '@/core/jobs'
import type { Look } from '@/core/look'
import { ruleOf } from '@/core/run'
import type { Entry } from '@/core/types'
import { list, lowerFirst } from '@/core/words'
import type { Exchange } from '../../conversation'
import { moment } from '../../open/booking/notes'

export interface Stage {
  title: string
  text: string
  /** here: it is there now, or it ended there. */
  state: 'done' | 'here' | 'open'
}
const TITLES = ['Hears you', 'Looks things up', 'Picks from the list below', 'Tries it on a copy', 'Asks, or does it', 'Writes it down'] as const
const stages = (texts: readonly string[], here = texts.length): Stage[] => texts.map((text, i) => ({ title: TITLES[i]!, text, state: i < here ? 'done' : i === here ? 'here' : 'open' }))
/** The names of these jobs, each of them once, and not more than can be read in one glance. */
function named(jobs: readonly string[]): string {
  const all = [...new Set(jobs)].flatMap(j => jobOf(j)?.name ?? [])
  return list(all.length > 3 ? [...all.slice(0, 2).map((n, i) => (i ? lowerFirst(n) : n)), `${all.length - 2} more`] : all.map((n, i) => (i ? lowerFirst(n) : n)))
}
const FITS = 'It fits, and nothing is in the way.'
const NOTHING = 'Nothing was changed, so there is nothing to write down.'
const clock = (l: Look, at: number) => sayTime(l.clock(at).minutes)
const short = (text: string) => (text.length > 90 ? `${text.slice(0, 88).trimEnd()}…` : text)

/** The last request of this person, or else the last one of anybody that is in the record. */
export function howIt(l: Look, x: Exchange | null, last: Entry | null): { title: string; stages: Stage[] } {
  if (x) return { title: 'How your last request was handled', stages: ofExchange(l, x) }
  if (last) return { title: 'How the last request was handled', stages: ofEntry(l, last) }
  return {
    title: 'How every request is handled',
    stages: stages([
      'You type it or say it, in your own words.',
      'Who is meant, which room it is, and what is still to pay.',
      'It can do nothing that is not in this list.',
      'If something is in the way, it says so, and nothing has changed.',
      'What you can take back, it does at once. The rest it shows you first.',
      'With your name and your words, so that everybody knows why.',
    ]),
  }
}
function ofEntry(l: Look, e: Entry): Stage[] {
  const asks = e.jobs.some(j => jobOf(j) && ruleOf(l.hotel, j as JobName) !== 'do')
  return stages([
    e.asked ? `${e.by}, ${moment(l, e.at)}: "${short(e.asked)}"` : `${e.by} pressed what it had prepared, ${moment(l, e.at)}.`,
    'The hotel as it was at that moment.',
    `${named(e.jobs)}.`,
    FITS,
    asks ? `It showed it first, and ${e.by} said yes.` : 'It did it at once, because it can be taken back.',
    e.undo === 'undone' ? 'It is in the record, and was taken back since then.' : e.undo === 'final' ? 'It is in the record. It cannot be taken back.' : 'It is in the record, with Undo beside it.',
  ])
}
function ofExchange(l: Look, x: Exchange): Stage[] {
  const heard = `"${short(x.asked)}", at ${clock(l, x.at)}`
  if (x.state === 'line' || x.state === 'thinking') return stages([heard, 'It is looking now.', '', '', '', ''], 1)
  const steps = x.plan?.steps ?? x.reply?.steps ?? []
  const looked = x.reply?.looked?.length ? `${list(x.reply.looked)}.` : 'The hotel as it was at that moment.'
  if (x.state === 'stopped') return stages([heard, 'You stopped it.', '', '', '', NOTHING], 1)
  const back = !!x.plan?.undo || !!x.reply?.undo
  const picked = steps.length ? `${named(steps.map(s => s.job))}.` : back ? 'Take something back.' : 'Nothing. It only had to answer.'
  if (x.state === 'failed') return stages([heard, looked, picked, x.error, '', NOTHING], 3)
  if (x.state === 'answer') {
    const r = x.reply
    if (r?.lost && !steps.length) return stages([heard, looked, 'Nothing in the list fits what you said.', '', '', NOTHING], 2)
    if (r?.text) return stages([heard, looked, 'It knows what you want, and waits for your words.', '', '', ''], 2)
    if (r?.draft) return stages([heard, looked, 'Make a booking.', 'Something is still missing. The form has the rest.', '', ''], 3)
    if (r?.choose?.length) return stages([heard, looked, 'More than one thing fits. It waits for you to choose.', '', '', ''], 2)
    return stages([heard, looked, r?.go ? 'Nothing. It only had to show it to you.' : 'Nothing. It only had to answer.', 'There was nothing to try.', r?.go ? 'It opened it for you.' : 'It told you what it found.', NOTHING])
  }
  if (x.state === 'plan') return stages([heard, looked, picked, x.plan?.error || FITS, 'It has shown you what would happen, and waits.', 'As soon as you have said yes.'], x.plan?.error ? 3 : 4)
  if (x.state === 'no') return stages([heard, looked, picked, FITS, 'You said no.', NOTHING])
  const asked = x.careful || steps.some(s => jobOf(s.job) && ruleOf(l.hotel, s.job) !== 'do')
  return stages([heard, looked, picked, FITS, asked ? 'It showed it first, and you said yes.' : 'It did it at once, because you can take it back.', 'It is in the record, with your name and your words.'])
}
