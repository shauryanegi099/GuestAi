// The words on the button of a plan. They always name what will happen, never just "OK".
import { shortDay } from '@/core/days'
import type { ArgsOf, JobName, Step } from '@/core/jobs'
import type { Look } from '@/core/look'
import type { Id } from '@/core/types'
import { list, lowerFirst } from '@/core/words'

/** Whoever is written "Dr Smith" or "J. Smith" is not called "Dr" or "J.". */
const TITLES = new Set('mr mrs ms miss mx dr prof professor sir dame lord lady rev reverend father sister captain herr frau hr fr mme mlle madame monsieur m sr sra srta senor senora señor señora don dona doña mag ing'.split(' '))
/** The name that somebody is called by. */
export function firstName(name: string): string {
  const [first = '', ...more] = name.trim().split(/\s+/)
  const word = first.replace(/[.,]+$/, '')
  return !more.length || first !== word || word.length < 2 || TITLES.has(word.toLowerCase()) ? name.trim() : word
}

type Short = { [N in JobName]: (a: ArgsOf<N>, l: Look) => string }
const first = (l: Look, booking: Id) => {
  const b = l.booking(booking)
  return b ? firstName(l.name(b)) : 'them'
}
const number = (l: Look, room: Id | null | undefined) => (room && l.room(room)?.number) || 'it'
const staff = (l: Look, id: Id) => firstName(l.h.get('staff', id)?.name ?? 'them')
const SHORT: Short = {
  checkIn: (a, l) => {
    const room = l.booking(a.booking) && l.roomOf(l.booking(a.booking)!)
    return room ? `Check in to ${room.number}` : 'Check in'
  },
  notHere: () => 'Take back the check-in',
  checkOut: (a, l) => `Check out ${first(l, a.booking)}`,
  moveGuest: (a, l) => (l.booking(a.booking) && l.roomOf(l.booking(a.booking)!) ? `Move ${first(l, a.booking)} to ${number(l, a.room)}` : `Give ${first(l, a.booking)} ${number(l, a.room)}`),
  swapRooms: (a, l) => {
    const [x, y] = [a.a, a.b].map(id => l.booking(id) && l.roomOf(l.booking(id)!)?.number)
    return x && y ? `Swap ${x} and ${y}` : 'Swap the rooms'
  },
  newBooking: a => (a.name?.trim() ? `Book ${firstName(a.name)}` : 'Book it'),
  changeDates: () => 'Change the dates',
  cancel: () => 'Cancel the booking',
  noShow: () => 'They did not come',
  bringBack: () => 'Bring it back',
  waits: (a, l) => (a.on ? `${first(l, a.booking)} is here and waits` : `${first(l, a.booking)} is not waiting`),
  seeId: () => 'ID seen',
  note: () => 'Add the note',
  editBooking: () => 'Change the booking',
  editGuest: () => 'Change the details',
  forget: () => 'Remove their details',
  charge: (a, l) => `Add ${l.money(a.cents)}`,
  pay: (a, l) => `Record ${l.money(a.cents)}`,
  refund: (a, l) => `Refund ${l.money(a.cents)}`,
  discount: (a, l) => `Take off ${l.money(a.cents)}`,
  agree: () => 'Change the price',
  voidLine: () => 'Take the line back',
  sell: (a, l) => (x => (x ? `Add ${x.name}` : 'Add it'))(l.hotel.extras.find(e => e.id === a.extra)),
  exempt: a => (a.why === null ? 'Charge taxes again' : 'Charge no taxes'),
  setTax: a => (a.tax ? 'Change the tax' : `Add ${a.name.trim() || 'the tax'}`),
  endTax: () => 'Stop the tax',
  setExtra: a => (a.extra ? 'Change the extra' : `Add ${a.name.trim() || 'the extra'}`),
  dropExtra: () => 'Remove the extra',
  block: (a, l) => `Close ${number(l, a.room)}`,
  openOn: (a, l) => `Open ${number(l, a.room)} on ${shortDay(a.to, l.today)}`,
  unblock: (a, l) => `Open ${number(l, a.room)}`,
  clean: (a, l) => ({ dirty: `Put ${number(l, a.room)} down as dirty`, cleaning: `Start ${number(l, a.room)}`, clean: `${number(l, a.room)} is clean`, checked: `${number(l, a.room)} is checked` })[a.to],
  cleaner: (a, l) => (a.staff ? `Give ${number(l, a.room)} to ${staff(l, a.staff)}` : `Take ${number(l, a.room)} off the list`),
  cleanFirst: (a, l) => `Clean ${number(l, a.room)} next`,
  shift: (a, l) => (a.here ? `${staff(l, a.staff)} is here today` : `${staff(l, a.staff)} is away today`),
  dnd: (a, l) => (a.on ? `Do not disturb ${number(l, a.room)}` : `${number(l, a.room)} can be cleaned`),
  notice: () => 'Report it',
  noticeDone: a => (a.done ? 'It is dealt with' : 'Open the report again'),
  setPrice: () => 'Change the prices',
  minStay: () => 'Set the shortest stay',
  message: () => 'Send the message',
  thread: a => (a.open ? 'Keep it open' : 'It needs no answer'),
  setHotel: () => 'Change the hotel details',
  setRule: () => 'Change the rule',
  addType: a => `Add ${a.name.trim() || 'the room type'}`,
  setType: () => 'Change the room type',
  dropType: () => 'Remove the room type',
  addRooms: a => (a.rooms.length === 1 ? 'Add the room' : `Add ${a.rooms.length} rooms`),
  setRoom: (a, l) => `Change ${number(l, a.room)}`,
  dropRoom: (a, l) => `Remove ${number(l, a.room)}`,
  setBuilding: () => 'Change the building',
  addStaff: a => `Add ${firstName(a.name) || 'them'}`,
  setStaff: () => 'Change the colleague',
  newDay: () => 'Start the new day',
  bring: () => 'Bring the bookings over',
}
/** The same thing for several at once. */
const MANY: Partial<Record<JobName, (n: number) => string>> = {
  checkIn: n => `Check in ${n} guests`, checkOut: n => `Check out ${n} guests`, moveGuest: n => `Give ${n} guests a room`, clean: n => `Change ${n} rooms`, cleaner: n => `Share out ${n} rooms`, cleanFirst: n => `Change the order of ${n} rooms`, message: n => `Send ${n} messages`,
  block: n => `Close ${n} rooms`, unblock: n => `Open ${n} rooms`, noShow: n => `${n} guests did not come`, cancel: n => `Cancel ${n} bookings`, note: n => `Add ${n} notes`, charge: n => `Add ${n} lines`, dnd: n => `Change ${n} signs`, newBooking: n => `Make ${n} bookings`,
}
/** Longer than this does not fit on one line of a phone. */
const LONGEST = 44

export function buttonFor(l: Look, steps: readonly Step[]): string {
  const short = (s: Step) => (SHORT[s.job] as (a: unknown, l: Look) => string)(s.args, l)
  const groups: Step[][] = []
  for (const s of steps) {
    const same = groups.find(g => g[0]!.job === s.job)
    if (same) same.push(s)
    else groups.push([s])
  }
  const parts = groups.flatMap(g => (g.length > 1 && MANY[g[0]!.job] ? [MANY[g[0]!.job]!(g.length)] : [...new Set(g.map(short))]))
  // The message is about the rest, so one word is enough.
  const all = parts.map((p, i) => (parts.length > 1 && p === SHORT.message({ text: '' } as ArgsOf<'message'>, l) ? (i ? 'send the message' : 'Send the message') : i && !/^\d/.test(p) && !properNoun(l, p) ? lowerFirst(p) : p))
  const text = list(all)
  if (text.length <= LONGEST) return text
  const [head] = parts
  const more = `${head} and ${steps.length - groups[0]!.length} more`
  // "Check out 34 guests and 155 more" would sound like more guests.
  return parts.length > 1 && groups[0]!.length === 1 && more.length <= LONGEST ? more : steps.length > 1 ? `Do all ${steps.length} steps` : `${text.slice(0, LONGEST - 1).trimEnd()}…`
}
/** "Amira is away today" begins with a name, which keeps its capital letter. */
const properNoun = (l: Look, text: string) => {
  const word = text.split(' ')[0]!
  return l.h.all('staff').some(s => firstName(s.name).split(' ')[0] === word) || / is (here and waits|not waiting)$/.test(text) || word === 'ID'
}
