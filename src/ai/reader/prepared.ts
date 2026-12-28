// Work that is ready before anybody asks. Every card was tried out on the hotel as it is now, and a quiet hotel has none.
import type { Look } from '@/core/look'
import type { Actor, Thread } from '@/core/types'
import { list } from '@/core/words'
import { buttonFor } from '../button'
import type { Answer, Prepared } from '../types'
import { answerTo, givesOrders, isWhole, sending } from './answer'
import type { Card } from './card'
import { didNotCome, didNotLeave, leavingWithDebts, roomsNotReady, withoutRoom } from './card-guests'
import { betterPrices, reports, shutDoors, tooMuchForOne, withoutCleaner } from './card-rooms'
import { cut, works } from './help'
import type { Desk } from './repairs'

const MOST_CARDS = 12
const TIMES = ['now', 'today', 'soon']

/** Guests who wrote and have no answer yet. Somebody in the house with a problem comes first. */
function letters(t: Desk): Card[] {
  const l = t.look
  const waiting = l.h.all('threads').filter(x => x.open && !x.forgotten).flatMap((x): { x: Thread; text: string; last: string }[] => {
    const m = l.h.by('messages', 'thread', x.id).at(-1)
    return m?.from === 'guest' ? [{ x, text: m.text, last: m.id }] : []
  })
  const cards = waiting.slice(0, 40).map(w => letter(t, w))
  const [now, rest] = [cards.filter(c => c.when === 'now'), cards.filter(c => c.when !== 'now')]
  if (rest.length <= 3) return [...now, ...rest]
  const more = rest.slice(2)
  const names = waiting.filter(w => more.some(c => c.show.thread === w.x.id)).slice(0, 4).map(w => l.writer(w.x))
  return [...now, ...rest.slice(0, 2), { id: `answers:${l.today}`, when: 'today', screens: ['today', 'messages'], title: `${more.length} more guests wait for an answer`, why: `${list(names)}${more.length > names.length ? ' and others' : ''}.`, offer: 'All of them are in the messages.', show: { screen: 'messages' }, button: 'Open the messages' }]
}
function letter(t: Desk, { x, text, last }: { x: Thread; text: string; last: string }): Card {
  const l = t.look
  const a = answerTo(l, x.id)
  const name = l.writer(x)
  const card = { id: `answer:${last}`, when: 'today' as const, screens: ['today', 'messages'] as Prepared['screens'], title: `${name} waits for an answer`, why: `"${cut(text, 110)}"`, show: { thread: x.id } }
  const warn = a.warn ?? card.why
  if (givesOrders(text)) return { ...card, title: `Read the message of ${name} yourself`, why: warn, offer: warn, button: 'Open the message' }
  const inside = x.guestId ? l.h.by('bookings', 'guest', x.guestId).find(b => b.status === 'in') : undefined
  const send = { ...card, steps: sending(x.id, a), offer: 'I wrote an answer. Please read it before you send it.', button: andSend(l, a) }
  if (inside && a.steps?.length) {
    const other = a.steps.flatMap(s => (s.job === 'moveGuest' ? (l.room(s.args.room)?.number ?? []) : []))[0]
    return { ...send, id: `fix:${last}`, when: 'now', title: `${name} has a problem in ${l.roomOf(inside)!.number}`, ...(other && { offer: `${other} is ready for them, and an answer is written.` }), show: { thread: x.id, booking: inside.id } }
  }
  if (isWhole(a)) return send
  return { ...card, offer: a.warn ?? (a.left === 'rest' ? 'I could only answer a part of this. Please add the rest.' : 'I know no answer to this, so I did not guess.'), button: 'Read and answer' }
}
/** "Move Elena to 210, close 109 and send" */
function andSend(l: Look, a: Answer): string {
  if (!a.steps?.length) return 'Send this answer'
  return `${buttonFor(l, a.steps).replace(/ and (?=[^,]*$)/, ', ')} and send`
}

/** Everything that could be done now, the most urgent first. */
export function prepared(look: Look, by: Actor): Prepared[] {
  const t: Desk = { look, by }
  // A card whose steps do not work, for example because a manager does not allow them, is no help.
  const cards = (by.role === 'cleaner' ? [...roomsNotReady(t), ...withoutCleaner(t)] : forDesk(t)).filter(c => !c.steps || works(t, c.steps))
  // Whoever stands at the desk comes before everybody else.
  const place = (c: Card) => (c.show.booking && look.booking(c.show.booking)?.waitingSince != null ? -1 : TIMES.indexOf(c.when))
  return cards.map((c, i) => ({ c, i })).sort((a, b) => place(a.c) - place(b.c) || a.i - b.i).slice(0, MOST_CARDS).map(({ c }) => ({ ...c, button: c.button ?? buttonFor(look, c.steps!) }))
}
function forDesk(t: Desk): Card[] {
  const mail = letters(t)
  const cards = [
    ...mail.filter(c => c.when === 'now'), ...reports(t), ...roomsNotReady(t), ...didNotCome(t), ...didNotLeave(t), ...withoutRoom(t), ...leavingWithDebts(t),
    ...mail.filter(c => c.when !== 'now'), ...withoutCleaner(t), ...tooMuchForOne(t), ...shutDoors(t), ...betterPrices(t),
  ]
  // A guest who wrote about the shower, and whose cleaner saw it too, moves only once.
  const moved = (c: Card) => (c.steps ?? []).flatMap(s => (s.job === 'moveGuest' ? [s.args.booking] : []))
  return cards.filter((c, i) => !moved(c).some(b => cards.slice(0, i).some(x => moved(x).includes(b))))
}
