// Plain orders for every kind of work. What is safe is tried on all of them.
import { run } from '@/core/run'
import type { JobName } from '@/core/jobs'
import { demo, doOne, LENA, lively, must, NOW, tiny } from '../core/kit'
import { ask, type Told } from './kit'

export interface Order {
  says: string
  job: JobName
  /** Somewhere else than in the demo hotel. */
  at?: 'tiny' | 'lively'
  /** What was said before, so that the order makes sense. */
  first?: string
  /** Somebody has looked at the ID of this guest. It is never assumed. */
  known?: string
}
const orders = (text: string, more: Partial<Order> = {}): Order[] => text.trim().split('\n').map(line => {
  const [says = '', job = ''] = line.split('=>').map(x => x.trim())
  return { says, job: job as JobName, ...more }
})

/** Done at once, because a person can take each of them back. */
export const DONE_AT_ONCE: readonly Order[] = [
  ...orders(`
    move elena to 110 => moveGuest
    move elena to 204, same price => moveGuest
    give callum a room => moveGuest
    find elena another room => moveGuest
    give everyone a room => moveGuest
    check out nora => checkOut
    hannah is waiting => waits
    priya comes at 5 pm => editBooking
    there are 2 people in 209 => editBooking
    priya comes via expedia => editBooking
    nora can stay until 2 pm => editBooking
    elenas email is elena@example.org => editGuest
    rename elena ruiz to elena lopez => editGuest
    118 is clean => clean
    mark 118 and 126 clean => clean
    119 is not clean => clean
    give 205 to joel => cleaner
    take 205 off the list => cleaner
    amira takes the rooms of joel => cleaner
    clean 215 first => cleanFirst
    do not disturb 109 => dnd
    remove do not disturb from 212 => dnd
    close 105 until friday for painting => block
    open 122 again => unblock
    open 122, it is clean already => unblock
    open 122 on friday already => openOn
    keep 214 closed until 13 january => openOn
    report 110: the tap drips => notice
    mark samuel as answered => thread
    note for elena: vegan => note
  `),
  ...orders('check in hannah => checkIn', { first: '126 is clean', known: 'Hannah Boyd' }),
  ...orders('hannah went for a walk => waits', { first: 'hannah is waiting' }),
  ...orders('the report about 110 is done => noticeDone', { first: 'report 110: the tap drips' }),
]
/** Always shown first. */
export const ASKED_FIRST: readonly Order[] = [
  ...orders(`
    cancel priya => cancel
    cancel priya and keep 50 => cancel
    jonah did not come => noShow
    book a king for Ann Lee from 8 to 10 january, 2 people => newBooking
    elena stays until sunday => changeDates
    tomas leaves a day early and pays for it anyway => changeDates
    swap elena and tomas => swapRooms
    check out ben, the company pays => checkOut
    move elena to 204 at the new price => moveGuest
    nora was never here => notHere
    bring edith ibarra back => bringBack
    charge elena $20 for breakfast => charge
    elena paid $50 in cash => pay
    refund $20 to elena because of the noise => refund
    give elena 10% off because of the noise => discount
    void the last payment of elena => voidLine
    add breakfast for 2 to the bill of elena => sell
    add an extra Bike hire, $12 a night => setExtra
    take rollaway bed off the extras => dropExtra
    add a 6% sales tax => setTax
    change elenas price to 90 a night => agree
    joel is ill today => shift
    raise prices 10% in january => setPrice
    set king to $125 tomorrow => setPrice
    king costs the usual price again tomorrow => setPrice
    minimum stay 2 nights on saturday => minStay
    breakfast is until 11 now => setHotel
    check-in is from 2 pm => setHotel
    clean only every second day from now on => setHotel
    add a room type Sea view suite, one king bed, sleeps 2, $180 => addType
    corner king sleeps 4 => setType
    rename room 109 to 109a => setRoom
    tell elena that the repair comes at 3 => message
    the passport of hannah is checked => seeId
    forget walter chen => forget
  `),
  ...orders(`
    no taxes for elena, she is from a school => exempt
    stop the sales tax => endTax
  `, { first: 'add a 6% sales tax' }),
  ...orders('delete type Attic => dropType', { first: 'add a room type Attic, one bed, sleeps 2, $80' }),
  ...orders(`
    add room 5 as Big => addRooms
    delete room 4 => dropRoom
  `, { at: 'tiny' }),
]
/** These can be said in so many ways that Claude reads them. Without Claude the reader shows the place in the settings. */
export const FOR_CLAUDE: readonly Order[] = orders(`
  add amira as a cleaner => addStaff
  make marco a manager => setStaff
  add a third floor => setBuilding
`)
/** Only a person does these. The reader says so and shows the place. */
export const BY_HAND: readonly Order[] = orders(`
  let guest ai cancel bookings without asking => setRule
  start the new day => newDay
  bring my bookings over from cloudbeds => bring
`)

/** The hotel in which this order is given. */
export function hotelOf({ at, first, known }: Order): Told {
  let h = at === 'tiny' ? tiny() : at === 'lively' ? lively() : demo()
  const guest = known && h.all('bookings').find(b => h.get('guests', b.guestId)?.name === known)
  if (guest) h = must(doOne(h, 'seeId', { booking: guest.id, seen: true })).state
  if (!first) return { h }
  const r = ask(first, { h })
  if (!r.steps) throw new Error(`"${first}" is no order: ${r.say}`)
  return { h: must(run(h, r.steps, { now: NOW, by: LENA, seed: 'first', via: 'ai' })).state }
}
