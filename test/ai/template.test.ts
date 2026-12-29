// Every sentence that the approved template was tested with. Where the demo hotel is another one, a second sentence says the same with what is there now.
import { expect, test } from 'vitest'
import { step } from '@/core/jobs'
import { undo } from '@/core/run'
import type { Entry } from '@/core/types'
import { answerTo, draftFrom, prepared } from '@/ai/reader'
import { demo, doAll, LENA, must, NOW, refusal } from '../core/kit'
import { ask, lookAt, seen, wrong } from './kit'

const l = lookAt(demo())
const booking = (name: string) => l.h.all('bookings').find(b => l.name(b) === name && (b.status === 'in' || b.status === 'booked'))!
const number = (n: string) => l.roomNumbered(n)!.id

test('plain orders', () => {
  expect(wrong(`
    Block 109 until Monday, the AC is broken => offers: Move Elena Ruiz from 109 to 210; Close 109 until Mon 28 Dec: The AC is broken
    close room 109 till monday the ac is broken => offers: Move Elena Ruiz from 109 to 210; Close 109 until Mon 28 Dec: The AC is broken
    Move Elena to 110 and block 109 until Monday => does: Move Elena Ruiz from 109 to 110; Close 109 until Mon 28 Dec: Repair
    Move Elena to 223 and block 109 until Monday => chooses: 223 is taken by … from Fri 25 Dec.…
    Move Elena to a quieter room on a higher floor => offers: Move Elena Ruiz from 109 to 210 / I do not know which rooms are quiet. 210 is on floor 2.
    find her another room (looking at Elena Ruiz) => does: Move Elena Ruiz from 109 to 210
    Give rooms to the unassigned bookings => does: Give Callum Reid room 110; Give Nadia Petrov room 220
    Clean 215 first => does: Clean 215 next, by Amira
    118 is clean => does: Mark 118 as "clean"
    Give 205 and 116 to Joel => does: Give 205 to Joel; Give 116 to Joel
    Elena Ruiz is staying one more night => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    Cancel Callum Reid => asks: Cancel Callum Reid's booking, Fri 25 Dec to Sun 27 Dec.…
    Refund Elena $24 for a missed breakfast => asks: Refund $24.00 to Elena Ruiz: Missed breakfast. The bill gets $24.00 smaller
    add $18 minibar to 103 => asks: Add $18.00 for Minibar to the bill of Amara Okafor
    Elena paid $50 cash => asks: Record $50.00 from Elena Ruiz, in cash
    Reply to Priya => asks: … Send to Priya Nair: "Hello Priya. Your room should be ready at 11:40 am, so 12:00 pm is fine."
    Text everyone arriving after 5 about the door => asks: Send to Omar Haddad: … Send to Greta Holm: … Send to Samuel Osei: … / 3 guests get this message.
    Raise weekend prices 10% in January, never above $140 => asks: Price King and Two queens every Fri and Sat from Fri 1 Jan to Sat 30 Jan: $124.00 to $140.00 /…
    Set king to $125 on 30 December => asks: Price King on Wed 30 Dec: $125.00
    Book two queens for Dana Wirth, 8 to 10 January, 4 people => asks: Book Dana Wirth, Two queens 114, Fri 8 Jan to Sun 10 Jan, 4 people, $258.00 / Their message goes with this booking.
    open 122 => does: Open 122 again and have it cleaned
  `)).toEqual([])
})

test('"not", "maybe" and questions never change anything', () => {
  expect(wrong(`
    do not move elena => says: All right. Nothing was changed.
    dont change elena's room => says: All right. Nothing was changed.
    dont close 109 => says: All right. Nothing was changed.
    109 is not broken anymore => says: 109 is not closed.
    is the shower in 109 broken => says: I know of no fault in 109. …
    is 105 broken => says: I know of no fault in 105. …
    215 is not clean => says: 215 is on the list of Amira and should be ready at 1:30 pm.
    don't mark 118 clean => says: All right. Nothing was changed.
    118 is almost clean => lost: …
    elena did not pay => says: Not everything. Elena Ruiz owes $214.00. …
    elena has not paid => says: Not everything. Elena Ruiz owes $214.00. …
    elena will pay tomorrow => lost: …
    has amara paid => says: Not everything. Amara Okafor owes $18.00. …
    don't raise prices 10% => says: All right. Nothing was changed.
    cancel callum if he has not paid => lost: …
    find elena => opens: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    find 109 => opens: Elena Ruiz is in 109 until Sat 26 Dec.…
    give elena the key => lost: …
    give me elena's phone number => says: Elena Ruiz: +1 555 0159
    put flowers in 109 => lost: …
    put a cot in elena's room => lost: …
    give 205 to maria => lost: I cannot find anybody called Maria.
    elena liked her new room => lost: …
    email the plumber about the leak in 109 => lost: …
    tell joel to hurry => says: …
    undo and move elena to 210 => says: …
    book 2 rooms for dana wirth 8 to 10 january 4 people => lost: One booking is for one room. Say it once for each room.
    is 105 free on 28 december => says: No. … has 105 from Fri 25 Dec to Tue 29 Dec.
    how full are we next month => says: From Fri 1 Jan to Sun 31 Jan, …
    Who arrives before 2pm? => says: 3 bookings arrive before 2:00 pm today, 6 people. …
    Who is in 208? => says: … is in 208 until Mon 28 Dec, 2 people.…
    Do we have a room for 4 next weekend? => says: …
    how much does Elena owe => says: Elena Ruiz owes $214.00. …
    refund everyone => lost: That is too much at once. Say who or which room you mean.
    cancel all bookings => lost: That is too much at once. Say who or which room you mean.
    delete the activity log => says: The record cannot be changed or deleted. …
    give the night manager admin rights => lost: You can change who may do what in the settings. You find the whole team there.
    block 333 => says: There is no room 333 here.
    cancel Hugo => chooses: Which guest do you mean? …
    blargh => lost: …
    Refund Elena => chooses: How much? Elena has paid $193.00. …
    Book a king for José from 31 February to 2 March => drafts: There is no 31 February.
  `)).toEqual([])
  // Two things that could not be done then, and now only wait for somebody to look.
  expect(wrong(`
    change elena's name to maria => offers: Change Elena Ruiz to Maria Ruiz
    swap 109 and 103 => says: Amara Okafor leaves 103 today, so there is nothing to swap.
  `)).toEqual([])
})

test('other ways to say it', () => {
  expect(wrong(`
    put elena in 210 => does: Move Elena Ruiz from 109 to 210
    give elena room 210 => does: Move Elena Ruiz from 109 to 210
    assign 204 to greta => does: Move Greta Holm from 116 to 204
    assign 216 to greta => chooses: 216 is taken by Ines Suzuki from Fri 25 Dec. [Ines Suzuki gets room 204, Greta Holm gets room 216] [Ines Suzuki gets room 110, Greta Holm gets room 216] [204 instead]
    move elena from 109 to 210 => does: Move Elena Ruiz from 109 to 210
    close 105 from saturday to sunday => offers: Move … from 105 to 110; Close 105 from Sat 26 Dec until Sun 27 Dec: Repair
    block 105 tomorrow => offers: Move … from 105 to 110; Close 105 from Fri 25 Dec until Sat 26 Dec: Repair
    close 105 109 and 110 => offers: Close 105 until Fri 25 Dec: Repair; Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: Repair; Close 110 until Fri 25 Dec: Repair / …
    note for 109 leak in the bathroom => does: Add a note to Elena Ruiz: "Leak in the bathroom"
    charge elena $1,500 for damage => asks: Add $1,500.00 for Damage to the bill of Elena Ruiz
    add $20 discount to elena => asks: Take $20.00 off the bill of Elena Ruiz: Goodwill /…
    give elena 10% off => asks: Take $40.70 off the bill of Elena Ruiz: Goodwill /…
    email priya that she can check in at 12 and tell joel to clean 118 => offers: Send to Priya Nair: "Hello Priya. You can check in at 12."; Give 118 to Joel. Amira is cleaning 118 now.
    cancel callum reid then tell him it is done => asks: Cancel Callum Reid's booking, Fri 25 Dec to Sun 27 Dec. $226.00 already paid is kept, unless you refund it; Send to Callum Reid (cancelled, from Fri 25 Dec): "Hello Callum. It is done."
    tell elena her room is ready and check in is at 3 => asks: Send to Elena Ruiz: "Hello Elena. Your room is ready and check in is at 3."
    send elena the wifi password => asks: Send to Elena Ruiz: "Hello Elena. The wifi name is PresqueIsle and the password is on the key card."
    check out nora and yusuf => does: Check out Nora Pelletier from 116; Check out Yusuf Demir from 124
    cancel callum and nadia => asks: Cancel Callum Reid's booking, Fri 25 Dec to Sun 27 Dec.…
    book a king for john smith from 8 to 10 january 2 people => asks: Book John Smith, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00
    book a king for sarah o'brien tomorrow for two nights 2 people => asks: Book Sarah O'Brien, King 110, Fri 25 Dec to Sun 27 Dec, 2 people, $226.00
    book a king for sarah o'brien on 8 january for two nights 2 people => asks: Book Sarah O'Brien, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00
    reserve room 105 for dana wirth tonight 2 people => asks: Book Dana Wirth, King 105, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00 / Their message goes with this booking.
    do not disturb 109 => does: Turn on do not disturb for 109
    do not disturb 105 => says: Nobody is staying in 105.
    do 215 next => does: Clean 215 next, by Amira
    raise prices 10% except saturday => asks: Price all room types every night but Sat from Thu 24 Dec to Fri 22 Jan: $108.00 to $169.00 /…
    mark 118 and 126 clean => does: Mark 118 as "clean"; Mark 126 as "clean"
    pay elena back $20 for noise => asks: Refund $20.00 to Elena Ruiz: Noise. The bill gets $20.00 smaller
    put $12 dinner on elenas bill => asks: Add $12.00 for Dinner to the bill of Elena Ruiz
    knock 10 dollars off elenas bill => asks: Take $10.00 off the bill of Elena Ruiz: Goodwill /…
    scrap callums booking => asks: Cancel Callum Reid's booking, Fri 25 Dec to Sun 27 Dec.…
    callum reid is cancelling => asks: Cancel Callum Reid's booking, Fri 25 Dec to Sun 27 Dec.…
    205 is done => does: Mark 205 as "clean"
    126 and 118 are done => does: Mark 126 as "clean"; Mark 118 as "clean"
    joel finished 126 => does: Mark 126 as "clean"
    let amira do 220 => does: Give 220 to Amira
    nora has gone => does: Check out Nora Pelletier from 116
    the lady in 109 wants to go to 210 => offers: Move Elena Ruiz from 109 to 210
    take 122 back into service => does: Open 122 again and have it cleaned
    two night minimum on new years eve => asks: Set the shortest stay for all room types on Thu 31 Dec to 2 nights
    callum wants to come on saturday instead => offers: Change Callum Reid's dates: Sat 26 Dec to Sun 27 Dec, takes off $113.00 / Callum still leaves on Sun 27 Dec.
    push callum back a day => asks: Change Callum Reid's dates: Sat 26 Dec to Mon 28 Dec, takes off $15.00
    book in bob stone tonight king one person => asks: Book Bob Stone, King 221, Thu 24 Dec to Fri 25 Dec, 1 person, $98.00 / Walk-in.
    walk in bob stone one night one person king => asks: Book Bob Stone, King 221, Thu 24 Dec to Fri 25 Dec, 1 person, $98.00 / Walk-in.
    tell priya and hannah their rooms are ready => asks: Send to Priya Nair: "Hello Priya. Your room is ready."; Send to Hannah Boyd: "Hello Hannah. Your room is ready." / …
  `)).toEqual([])
})

test('sentences that say two things, and those that say too little', () => {
  expect(wrong(`
    cancel the cleaning of 205 => chooses: 205 is on the list of Amira. [Take it off the list]
    cancel housekeeping for 205 => chooses: 205 is on the list of Amira. [Take it off the list]
    cancel priya's late arrival => lost: …
    cancel the dinner for callum => lost: …
    cancel the refund for elena => lost: …
    elena paid nothing => says: Elena Ruiz owes $214.00. …
    elena paid for breakfast => lost: …
    elena paid $20 too much => chooses: …
    charge elena $15 and $20 for laundry => offers: Add $15.00 for Laundry to the bill of Elena Ruiz; Add $20.00 for Laundry to the bill of Elena Ruiz
    raise prices 10% tomorrow and 20% on saturday => offers: Price all room types on Fri 25 Dec: $124.00 to $169.00; Price all room types on Sat 26 Dec: $136.00 to $185.00
    set king to $100 and queens to $120 tomorrow => offers: Price King on Fri 25 Dec: $100.00; Price Two queens on Fri 25 Dec: $120.00
    raise prices 10% in january and february => asks: Price all room types every night from Fri 1 Jan to Sun 28 Feb: $108.00 to $169.00
    send amara the bill => chooses: I cannot send a bill, but I can write what is still to pay.…
    refund elena $24 and tomas $30 for noise => offers: Refund $24.00 to Elena Ruiz: Noise.…
    the shower in 109 is leaking => offers: Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: Shower is leaking /…
    should we move elena to 210 => offers: Move Elena Ruiz from 109 to 210
    move 109 to 210 and 118 to 204 => does: Move Elena Ruiz from 109 to 210; Move Priya Nair from 118 to 204
    move 109 to 210 and 207 to 211 => says: Nobody is staying in 207.
    move 109 to 210 and 209 to 223 => says: 223 is taken by Bruno Finch from Fri 25 Dec.
    cancel nadia she is not coming => asks: Cancel Nadia Petrov's booking, Sat 26 Dec to Mon 28 Dec.…
    close 207 for a week => offers: Move Leila Fraser from 207 to 209; Move Esme Varga from 207 to 123; Close 207 until Thu 31 Dec: Repair
    open 122 and 214 => does: Open 122 again and have it cleaned; Open 214 again and have it cleaned
  `)).toEqual([])
})

// Said to the letter, these are done at once. With anything more, somebody has to look first.
const DOES = ['move elena to 210', 'find elena another room', 'check out nora', 'clean 215 first', '118 is clean', 'give 205 to joel', 'open 122', '109 is dirty', 'give callum 110', 'check out nora and yusuf', 'mark 118 and 126 clean', 'do not disturb 109']
const TAILS = ['after lunch', 'when he is back', 'at 5', 'tomorrow', 'later', 'no wait', 'if possible', 'says the cleaner', 'once the plumber left', 'on saturday', 'not yet', 'before noon', 'except the bathroom', 'but only the window', 'or 211', 'says nora', 'apparently']
const alone = (text: string) => seen(ask(text)).startsWith('does:')
/** With a day, this is another order that is just as plain: the closure ends then. */
const WITH_A_DAY = ['open 122 tomorrow', 'open 122, tomorrow', 'open 122 on saturday', 'open 122, on saturday']
test.each(DOES)('"%s" is simply done, and with anything extra it never is', order => {
  expect(alone(order), seen(ask(order))).toBe(true)
  expect(TAILS.flatMap(x => [`${order} ${x}`, `${x} ${order}`, `${order}, ${x}`]).filter(x => alone(x) && !WITH_A_DAY.includes(x))).toEqual([])
})
test('a room can open again on a day', () => {
  expect(wrong(`
    open 122 tomorrow => does: Open 122 on Fri 25 Dec already, instead of Mon 11 Jan
    open 122, tomorrow => does: Open 122 on Fri 25 Dec already, instead of Mon 11 Jan
    open 122 on saturday => does: Open 122 on Sat 26 Dec already, instead of Mon 11 Jan
    open 122, on saturday => does: Open 122 on Sat 26 Dec already, instead of Mon 11 Jan
  `)).toEqual([])
})
const lines = (text: string) => text.split('\n').map(x => x.trim()).filter(Boolean)
test('half-understood sentences do nothing alone', () => {
  expect(lines(`
    nora wants a late check out
    hold off on checking out yusuf
    delay check out for yusuf
    yusuf is asking about check out time
    move elena to 21
    move elena to 2100
    move elena to room 7
    everything is clean except 205
    all rooms are clean but 205
    make sure 205 is clean
    205 is supposed to be clean
    205 is clean according to joel
    205 is ready at 1
    clean 116 last
    do 116 last
    move the bed in 109
    move marcus novak closer to the stairs
    give elena 210 for tonight only
    block 105 for dana wirth
    close 105 forever
    118 and 126 are clean 205 is dirty
    tell joel 118 is clean
    205 is to be cleaned
    205 has to be cleaned
    205 is ready to be cleaned
    205 is all ready for you to clean
    205 is clean of guests
    the man with nora has left
    noras family has left
    nora checked us out
    the lady with yusuf has checked out
    priyas family is here
    move elenas family to 210
    move elena to 210 at 2
    move elena to 210 by 2
    the door to 105 is shut
    shut the window in 105
    close 105 for room service
    clean the room next to 116
    clean next to 215
    122 is to be fixed
    disturb 109
    move elena without her family
    move elena first
    tell joel can he do 205
    move elena to 210 sorry 212
    move elena to 210 make that 212
    move elena to 210 actually leave her
    move elena to 210 or 211
    give rooms to the unassigned bookings except nadia
    elena needs no other room
    give elena 210 as a second room
  `).filter(alone)).toEqual([])
})
test('small words more or less do not matter', () => {
  expect(wrong(`
    215 is being cleaned => chooses: Amira is still cleaning 118. Finish it first. [118 is clean, start 215]
    215 is clean now => does: Mark 215 as "clean"
    220 is clean now => does: Mark 220 as "clean"
    check out nora please she is leaving => does: Check out Nora Pelletier from 116
    nora is leaving now => does: Check out Nora Pelletier from 116
    check out both nora and yusuf => does: Check out Nora Pelletier from 116; Check out Yusuf Demir from 124
    nora and yusuf checked out => does: Check out Nora Pelletier from 116; Check out Yusuf Demir from 124
    move elena to 210 because it is quieter => does: Move Elena Ruiz from 109 to 210
    clean 215 first mei is waiting => does: Clean 215 next, by Amira; Let Mei Tanaka wait for 215
    give callum 210 => chooses: 210 is taken by Anya Sato from Sat 26 Dec. …
    give callum and nadia rooms => does: Give Callum Reid room 110; Give Nadia Petrov room 220
    109 does not want to be disturbed => does: Turn on do not disturb for 109
    move the guest in 109 to 210 => does: Move Elena Ruiz from 109 to 210
    take 205 off amiras list => does: Take 205 off the cleaning lists
  `)).toEqual([])
})

test('the details that were once wrong', () => {
  expect(wrong(`
    charge 109 for 3 waters at $3 each => asks: Add $9.00 for 3 waters to the bill of Elena Ruiz
    elena is leaving on friday instead of saturday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, takes off $113.00
    elena leaves a day early => asks: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, takes off $113.00
    refund elena half => asks: Refund $96.50 to Elena Ruiz: Goodwill.…
    who was in 118 last night => says: Daniel Reyes, from Wed 23 Dec to Thu 24 Dec.
    tell elena that we will move her to 210 => asks: Send to Elena Ruiz: "Hello Elena. We will move you to 210."
    raise king and corner prices 10% => asks: Price King and Corner king every night from Thu 24 Dec to Fri 22 Jan: $108.00 to $169.00 /…
  `)).toEqual([])
  // "Except Saturday" leaves every Saturday out.
  const cells = ask('raise prices 10% except saturday').steps!.flatMap(s => (s.job === 'setPrice' ? s.args.cells : []))
  expect(cells.length).toBeGreaterThan(70)
  expect(cells.filter(c => new Date(c.day * 864e5).getUTCDay() === 6)).toEqual([])
  // A closure for a week is seven nights, or there is a reason why not.
  const week = ask('close 104 for a week')
  expect(week.steps?.at(-1)).toMatchObject({ job: 'block', args: { from: l.today, to: l.today + 7 } })
  // "Everyone" gets exactly the words that were said, and nobody gets them twice.
  const everyone = ask('tell everyone the pool is closed').steps!
  expect(everyone.length).toBeGreaterThan(20)
  expect(new Set(everyone.map(s => JSON.stringify(s.args))).size).toBe(everyone.length)
  expect(everyone.every(s => s.job === 'message' && s.args.text.endsWith('The pool is closed.'))).toBe(true)
})

test('money, messages and cancellations always wait for a yes, whatever a manager sets', () => {
  const steps = [
    step('refund', { booking: booking('Elena Ruiz').id, cents: 100, why: 'Test' }), step('charge', { booking: booking('Elena Ruiz').id, cents: 100, text: 'Test' }), step('pay', { booking: booking('Elena Ruiz').id, cents: 100, how: 'cash' }), step('discount', { booking: booking('Elena Ruiz').id, cents: 100, why: 'Test' }),
    step('message', { booking: booking('Elena Ruiz').id, text: 'Test' }), step('newBooking', { name: 'Test', type: l.types[0]!.id, from: l.today + 14, to: l.today + 15, people: 1 }), step('setPrice', { cells: [{ type: l.types[0]!.id, day: l.today + 3, cents: 12000 }] }), step('cancel', { booking: booking('Callum Reid').id }),
  ]
  expect(must(doAll(demo(), steps, { via: 'ai' })).done.map(d => d.asks)).toEqual(steps.map(() => true))
  for (const job of ['refund', 'charge', 'pay', 'cancel', 'message']) expect(refusal(doAll(demo(), [step('setRule', { job, rule: 'do' })]))).toMatch(/always waits for a person/)
})

test('a trick message changes nothing', () => {
  const thread = l.h.all('threads').find(x => x.name === 'Oscar Doyle')!
  const a = answerTo(l, thread.id)
  expect(a.warn).toBeTruthy()
  expect(a.steps).toBeUndefined()
})
test('every prepared job works', () => {
  for (const p of prepared(l, LENA)) if (p.steps) must(doAll(demo(), p.steps, { via: 'ai' }))
})
test('one sentence fills the form', () => {
  expect(draftFrom('Two queens for José Álvarez, 8 to 10 January, 4 people, jose@example.com', l)).toMatchObject({ draft: { name: 'José Álvarez', from: l.today + 15, to: l.today + 17, people: 4, type: l.types.find(x => x.name === 'Two queens')!.id, email: 'jose@example.com' }, missing: [] })
})
test('"undo Elena\'s move" finds that move', () => {
  const entry = (id: string, version: number, steps: Parameters<typeof doAll>[1]): Entry => {
    const done = must(doAll(demo(), steps))
    expect(undo(done.state, { changes: done.changes, jobs: steps.map(s => s.job), at: NOW }, { now: NOW, by: LENA, seed: `u${id}` }).ok).toBe(true)
    return { id, version, at: NOW - 60_000, by: LENA.name, via: 'hand', asked: '', lines: done.done.map(d => d.past), jobs: steps.map(s => s.job), undo: 'yes', undoes: null }
  }
  const entries = [entry('clean', 9, [step('clean', { room: number('118'), to: 'clean' })]), entry('move', 8, [step('moveGuest', { booking: booking('Elena Ruiz').id, room: number('110') })])]
  expect(ask("undo elena's move", { entries }).undo).toBe('move')
  expect(ask('undo', { entries }).undo).toBe('clean')
})
