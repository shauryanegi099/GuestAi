// Several things were done with one press. Which of them stands on the line, and how many more there are.
import { count, list } from '@/core/words'
import { numbersText } from '../building/plan'
import type { Exchange } from '../conversation'

/** What goes along with something else. */
const SMALL: ReadonlySet<string> = new Set(['seeId', 'note', 'pay', 'clean', 'cleanFirst', 'cleaner', 'message', 'thread', 'editBooking'])
/** What somebody wanted, when others change their rooms for it. */
const FIRST: ReadonlySet<string> = new Set(['newBooking'])
/** Each of these is said of one room, so the same said of several rooms is one sentence. */
const OF_A_ROOM: ReadonlySet<string> = new Set(['setRoom', 'dropRoom', 'clean', 'cleaner', 'block', 'unblock'])
const MOST = 3

interface Said {
  text: string
  job: string
  /** So many changes are in it. */
  of: number
}
/** "Changed room 208: type King", and the same for 209 and 210, are "Changed rooms 208 to 210: type King". */
export function gathered(lines: readonly string[], jobs: readonly string[] = []): Said[] {
  const all: (Said & { rooms: string[]; words: string[]; at: number })[] = []
  lines.forEach((text, i) => {
    const job = (lines.length === jobs.length && jobs[i]) || ''
    const words = text.split(' ')
    const at = words[1] === 'room' ? 2 : 1
    const [, number, stop] = /^(.*?\d.*?)([:,.]?)$/.exec(words[at] ?? '') ?? []
    if (!OF_A_ROOM.has(job) || !number) return void all.push({ text, job, of: 1, rooms: [], words: [], at })
    words[at] = stop!
    const same = all.find(x => x.job === job && x.words.length === words.length && x.words.every((w, k) => w === words[k]))
    if (!same) return void all.push({ text, job, of: 1, rooms: [number], words, at })
    same.rooms.push(number)
    same.of++
  })
  return all.map(({ text, job, of, rooms, words, at }) => {
    if (of === 1) return { text, job, of }
    const several = at === 2
    // "Gave 101 to 108 to Amira" would be read twice, so a stretch is only said after "rooms".
    const which = several ? numbersText(rooms) : list(rooms.length > MOST + 1 ? [...rooms.slice(0, MOST), `${rooms.length - MOST} more`] : rooms)
    return { text: [words[0], ...(several ? ['rooms'] : []), which + words[at]!, ...words.slice(at + 1)].join(' '), job, of }
  })
}
/** "Checked in Priya Nair to 207, and 1 more change" */
export function shortly(lines: readonly string[], jobs: readonly string[] = []): string {
  const all = gathered(lines, jobs)
  const said = all.find(x => FIRST.has(x.job)) ?? all.find(x => x.job && !SMALL.has(x.job)) ?? all[0]
  if (!said) return ''
  return said.of < lines.length ? `${said.text}, and ${count(lines.length - said.of, 'more change')}` : said.text
}
/** Every one of them, as long as that can be read, without the last full stop. What is unusual about one stands on a line of its own. */
export function fully(every: readonly string[], jobs: readonly string[] = []): string {
  const lines = gathered(every, jobs).map(x => x.text)
  const plain = (text: string) => text.replace(/\.$/, '')
  const shown = lines.length > MOST + 1 ? lines.slice(0, MOST) : lines
  const all = shown.map(l => l.split('\n').map(plain).join('. ')).join('. ')
  return shown === lines ? all : `${all}. And ${count(every.length - gathered(every, jobs).slice(0, MOST).reduce((n, x) => n + x.of, 0), 'more change')}`
}
/** An answer for somebody who listens and does not look. Three lines of a list are enough for that. */
export function aloud(x: Pick<Exchange, 'state' | 'reply' | 'plan' | 'did' | 'error'>): string {
  const whole = (...parts: (string | undefined)[]) => parts.filter(p => p?.trim()).map(p => (/[.?!:]$/.test(p!) ? p : `${p}.`)).join(' ')
  const { say, rows = [] } = x.reply ?? {}
  switch (x.state) {
    case 'plan':
      return whole(say, fully(x.plan?.says ?? []), 'Shall I do it?')
    case 'done':
      return whole(say, fully(x.did))
    case 'answer':
      return whole(say, ...rows.slice(0, MOST).map(r => [r.text, r.sub].filter(Boolean).join(', ')), rows.length > MOST ? `And ${rows.length - MOST} more` : '')
    case 'no':
      return 'Left as it is.'
    case 'failed':
      return x.error
    case 'stopped':
    case 'thinking':
    case 'line':
      return ''
  }
}
