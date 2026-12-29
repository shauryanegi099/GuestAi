// What people ask on every page of the hotel, and the exact place that the answer opens. The demo has its own past here.
import { describe, expect, test } from 'vitest'
import { demoStart } from '@/core/demo-past'
import { HotelState } from '@/core/state'
import type { Entry } from '@/core/types'
import { AMIRA, doOne, MARCO, must, NOW } from '../core/kit'
import { ask, type Told, wrong } from './kit'

const { data, past } = demoStart('demo', NOW)
const h = HotelState.from(data, 1)
const entries = past.map((e, i): Entry => ({ ...e, version: past.length - i }) as Entry)
const thread = h.all('threads').find(x => x.open)!.id
const told: Told = { h, entries }
const amira: Told = { ...told, by: AMIRA }
const marco: Told = { ...told, by: MARCO }
const record: Told = { ...told, context: { screen: 'record' } }
const messages: Told = { ...told, context: { screen: 'messages', thread } }
const bookings: Told = { ...told, context: { screen: 'bookings' } }

test('The record: parts of the day, what was missed, and who changed what', () => {
  expect(wrong(`
    what happened this morning => says: There were 52 changes this morning. Marked 126 as "being cleaned": Joel, 10:55 am Checked out Sofia Marin from 227: Lena Ortiz, 10:54 am Marked 223 as "clean": …
    what happened last night => says: There were 22 changes last night. Added $29.00 for Breakfast to the bill of Quinn Santos: Guest AI for Marco Diaz, 12:15 am on Wed 23 Dec Added $22.00 for …
    what happened yesterday evening => says: There were 22 changes yesterday evening. Added $29.00 for Breakfast to the bill of Quinn Santos: Guest AI for Marco Diaz, 12:15 am on Wed 23 Dec Added $22.00 for …
    what happened this afternoon => says: Nothing was changed this afternoon.
    what changed since 9 am => says: There were 26 changes since 9:00 am. Marked 126 as "being cleaned": Joel, 10:55 am Checked out Sofia Marin from 227: Lena Ortiz, 10:54 am Marked 223 as "clean": …
    what did marco do this morning => says: Marco Diaz changed nothing this morning.
    what did guest ai do in the last hour => says: Guest AI changed nothing in the last hour.
    what did i miss => says: 1 change by others since your last change at 10:54 am. Marked 126 as "being cleaned": Joel, 10:55 am
    what did i miss while i was away => says: 1 change by others since your last change at 10:54 am. Marked 126 as "being cleaned": Joel, 10:55 am
    catch me up => says: 1 change by others since your last change at 10:54 am. Marked 126 as "being cleaned": Joel, 10:55 am
    what changed since i left => says: 1 change by others since your last change at 10:54 am. Marked 126 as "being cleaned": Joel, 10:55 am
    who changed 118 => says: 3 changes, the newest first. Marked 118 as "being cleaned": Amira, 10:40 am Checked out Daniel Reyes from 118: Lena Ortiz, 9:12 am Saw the ID of Daniel Reyes. …
    who edited room 118 => says: 3 changes, the newest first. Marked 118 as "being cleaned": Amira, 10:40 am Checked out Daniel Reyes from 118: Lena Ortiz, 9:12 am Saw the ID of Daniel Reyes. …
    who has changed rooms today => says: Nobody changed rooms today.
    which guests changed rooms yesterday => says: Nobody changed rooms yesterday.
    show me what marco did => says: Marco Diaz changed nothing today.
    changes by guest ai => says: Guest AI made 10 changes today. Checked out Vera Sato from 224: Guest AI for Lena Ortiz, 10:18 am Put 205 next on the list of Amira: Guest AI for Lena Ortiz, 9:50 …
    marcos changes => says: Marco Diaz changed nothing today.
    my changes today => says: You made 35 changes today. Checked out Sofia Marin from 227: Lena Ortiz, 10:54 am Recorded $268.00 from Sofia Marin, by card: Lena Ortiz, 10:44 am Checked out Rosa …
    who closed 122 => says: I cannot find that among the last changes. The record shows everything.
    who is fastest => says: Joel has marked the most rooms as clean today: 4. Joel: 4 rooms: 223, 110, 210 and 221 Amira: 3 rooms: 224, 216 and 104
    who cleaned the most rooms today => says: Joel has marked the most rooms as clean today: 4. Joel: 4 rooms: 223, 110, 210 and 221 Amira: 3 rooms: 224, 216 and 104
    which rooms are done => says: 7 rooms were marked as clean today: 104, 110, 210, 216, 221, 223 and 224. 17 rooms still have to be cleaned.
  `, told)).toEqual([])
})
test('The record: only a part of it', () => {
  expect(wrong(`
    show only money => opens: Here is what was changed about money.
    show only marco => opens: Here is what Marco Diaz did.
    only 118 => opens: Here is everything about 118.
    show everything => opens: Here is the whole record.
    filter by messages => opens: Here is what was changed about messages.
    only what you did => opens: Here is what Guest AI did.
    only my changes => opens: Here is what you did.
    clear the filters => opens: Here is the whole record.
  `, record)).toEqual([])
  expect(wrong(`
    show only money => lost: I did not understand that. Try it in other words, for example like this.
  `, bookings)).toEqual([])
})
test('What it may do by itself', () => {
  expect(wrong(`
    may you cancel bookings => says: Only after your yes. Before "Cancel a booking" I show you what would happen.
    can you move guests by yourself => says: Yes. "Give or change a room" is something I do at once, and you can undo it.
    are you allowed to refund somebody => says: Only after your yes. Before "Refund a guest" I show you what would happen.
    do you ask me before you change prices => says: Only after your yes. Before "Change prices" I show you what would happen.
    may you forget a guest => says: Only after your yes. Before "Remove personal details" I show you what would happen.
    may you scan passports => says: Only after your yes. Before "Confirm a guest's ID" I show you what would happen.
    stop checking people in by yourself => says: Only a person can change my rules, so I leave that to you. The rule for "Check a guest in" is "Does it, with undo" now.
    ask me before you check somebody in => says: Only a person can change my rules, so I leave that to you. The rule for "Check a guest in" is "Does it, with undo" now.
    ask me before you change a price => says: That is how it is already. The rule for "Change prices" is "Shows it and waits for yes".
    always ask me => says: Only a person can change what Guest AI may do alone, so I leave that to you.
    do not refund without asking => says: That is how it is already. The rule for "Refund a guest" is "Shows it and waits for yes".
    you may cancel bookings without asking me => says: "Cancel a booking" always waits for a yes. Nobody can change that.
    which rules can i change => says: A manager can change 32 rules. The others are about money, messages, and what cannot be taken back, so they always wait for a person.
  `, told)).toEqual([])
})
test('The settings', () => {
  expect(wrong(`
    change my password => says: This is a demo hotel. Nobody signs in here, so it has no passwords.
    change my email => says: This is a demo hotel. Nobody signs in here, so it has no passwords.
    i forgot my password => says: This is a demo hotel. Nobody signs in here, so it has no passwords.
    rename the hotel => says: What should the hotel be called?
    change the currency => says: Prices and bills are in US dollars. The currency cannot change once there are bookings.
    change the time zone => says: The clock of the hotel is on America/New_York. You can choose another one in the settings.
    add a room type => says: Say its name, its beds, how many people it sleeps and what a night costs, for example: add room type Suite, one king bed, sleeps 2, $180.
    add 3 rooms => says: Which numbers do they get? Say for example: add rooms 229 and 230 as King. In the settings you can also press a free place in the building.
    add a room type called Loft for 4 people at $220 => chooses: Which beds does Loft have? [One king bed] [Two queen beds] [One king bed and a sofa bed]
    add a room type called Loft for 4 people at $220 with two double beds => asks: Add room type Loft, sleeps 4, $220.00 a night / Beds: two double beds. Cleaning is set to 45 minutes. You can change that later.
    add room type Loft, two double beds, $220 => chooses: How many people does Loft sleep? [1 person] [2 people] [3 people] [4 people]
    add a room type called Loft => says: Tell me which beds it has, how many people it sleeps and what a night costs too, for example: add room type Loft, one king bed, sleeps 2, $180.
    add a type Suite with a king bed for 2 people => says: Tell me what a night costs too, for example: add room type Suite, a king bed, sleeps 2, $180.
  `, told)).toEqual([])
})
test('Rooms and cleaning', () => {
  expect(wrong(`
    show me everything about room 118 => says: Amira is cleaning 118, ready at 11:40 am. Priya Nair comes today at 1:30 pm.
    show the king rooms => says: King: One king bed, sleeps 2. There are 28.
    which room has a sofa bed => says: Corner king: one king bed and a sofa bed. There are 8.
    which rooms have two beds => says: Two queens: two queen beds. There are 20.
    do we have a room with a bunk bed => says: No room has that. These are the beds here. King: One king bed Two queens: Two queen beds Corner king: One king bed and a sofa bed
    where is the nearest free room to 118 => says: 110 is free, on the same floor as 118. Room 110: King, floor 1 Room 106: King, floor 1 Room 104: Two queens, floor 1 Room 102: Corner king, floor 1
    nearest free king to 118 => says: 110 is free, on the same floor as 118. Room 110: King, floor 1 Room 106: King, floor 1 Room 105: King, floor 1 Room 224: King, floor 2
    what is in room 118 => says: 118 is on floor 1. Two queens: Two queen beds, sleeps 4.
    is everything ready for tonight => says: Not yet. 2 of 8 rooms for today's arrivals are ready. Mei Tanaka: 215 should be ready at 1:30 pm Priya Nair: Amira is cleaning 118, ready at 11:40 am Jonah …
    are all arrivals ready => says: Not yet. 2 of 8 rooms for today's arrivals are ready. Mei Tanaka: 215 should be ready at 1:30 pm Priya Nair: Amira is cleaning 118, ready at 11:40 am Jonah …
    which rooms are not done yet => says: 14 rooms have to be cleaned, done at 4:07 pm. 3 more follow when their guests have left. 1 room will not be ready in time. Amira: 7 rooms: 118, 205, 215, 116, 101, …
    how long will it take => says: 14 rooms have to be cleaned, done at 4:07 pm. 3 more follow when their guests have left. 1 room will not be ready in time. Amira: 7 rooms: 118, 205, 215, 116, 101, …
    nobody can clean today => offers: Mark Amira as not here today, and give 7 rooms to Joel; Mark Joel as not here today. Nobody else cleans today, so 14 rooms have no cleaner.
    give amira fewer rooms => says: Amira has 7 rooms. The lists are as even as they can be.
    amira has too many rooms => says: Amira has 7 rooms. The lists are as even as they can be.
  `, told)).toEqual([])
})
test('Guests, messages and bookings', () => {
  expect(wrong(`
    messages from priya => opens: Priya Nair wrote: "Hello, our flight landed early. Could we come to the hotel around noon?"
    answer all => chooses: 5 people are waiting for an answer. Samuel Osei: WhatsApp Dana Wirth: Hotel website Oscar Doyle: Email Priya Nair: Booking.com Elena Ruiz: WhatsApp [Answer …
    put callum in a room => does: Give Callum Reid room 110
    bookings for new year => says: 40 bookings on Fri 1 Jan, for 80 people. Anya Chen: Corner king, Mon 28 Dec to Sat 2 Jan Leila Mercer: Two queens, Mon 28 Dec to Sat 2 Jan Bruno Bianchi: King, Tue …
    how many bookings next month => says: 375 bookings from Fri 1 Jan to Mon 1 Feb, for 700 people. Anya Chen: Corner king, Mon 28 Dec to Sat 2 Jan Leila Mercer: Two queens, Mon 28 Dec to Sat 2 Jan Bruno …
    big groups => says: No guest has more than one room from today on.
    find a room for 3 nights next week => says: A room is next free from Mon 28 Dec to Thu 31 Dec. King: 1 free, $294 for 3 nights
    is there a room for 3 nights next week => says: A room is next free from Mon 28 Dec to Thu 31 Dec. King: 1 free, $294 for 3 nights
    charge elena 20 for early check-in => asks: Add $20.00 for Early check-in to the bill of Elena Ruiz
    charge callum 50 for no show => asks: Add $50.00 for No show to the bill of Callum Reid
    charge elena 20 for a late checkout => asks: Add $20.00 for Late checkout to the bill of Elena Ruiz
  `, told)).toEqual([])
  expect(wrong(`
    mark this as done => does: Mark the conversation with Samuel Osei as done
    this is done => does: Mark the conversation with Samuel Osei as done
    close this conversation => does: Mark the conversation with Samuel Osei as done
  `, messages)).toEqual([])
})
test('Numbers and prices', () => {
  expect(wrong(`
    why was it so quiet => says: I know the numbers, but not the reasons. $35,674.00 for rooms in the last 7 nights, and $34,464.00 from Thu 10 Dec to Wed 16 Dec. In the last 7 nights: 314 of 383 …
    why was last week so quiet => says: I know the numbers, but not the reasons. $34,266.00 for rooms from Mon 14 Dec to Sun 20 Dec, and $34,992.00 from Mon 7 Dec to Sun 13 Dec. From Mon 14 Dec to Sun 20 …
    who is our best guest => says: Ruth Young spent the most in the last two months: $1,112.00 for 8 nights. Ruth Young: $1,112, 1 stay, 8 nights Ximena Ortega: $844, 1 stay, 6 nights Tara Novak: …
    export this => says: The page Reports makes files for a spreadsheet. Press "Save a file" above the picture.
    which nights should cost more => chooses: 14 prices could be better. A price goes up when few rooms are left, and down when most are empty. Corner king, Thu 24 Dec: $134 to $154: only 1 of 8 left Corner …
    why should it cost more => chooses: 14 prices could be better. A price goes up when few rooms are left, and down when most are empty. Corner king, Thu 24 Dec: $134 to $154: only 1 of 8 left Corner …
    make the weekend cheaper => chooses: By how much? [5% less] [10% less] [15% less]
    raise the weekend by 10% => offers: Price all room types on Fri 25 Dec and Sat 26 Dec: $124.00 to $169.00
    lower weekends by 5% => offers: Price all room types every Fri and Sat from Fri 25 Dec to Fri 22 Jan: $107.00 to $146.00 / No dates were given, so this is for the next 30 nights.
    usual price for new year => says: These are the usual prices. King: $98, and $113 on Fri 1 Jan Two queens: $112, and $129 on Fri 1 Jan Corner king: $134, and $154 on Fri 1 Jan
    normal prices for the weekend => offers: Price all room types on Fri 25 Dec and Sat 26 Dec: the usual price, $98.00 to $134.00
  `, told)).toEqual([])
})
test('Somebody who cleans', () => {
  expect(wrong(`
    change my password => says: Ask a manager for a new link. With it you choose a new password.
    change my name => says: A manager can change that in the settings.
    is everything ready for tonight => says: Not yet. 2 of 8 rooms for today's arrivals are ready. Room 215: 215 should be ready at 1:30 pm Room 118: Amira is cleaning 118, ready at 11:40 am Room 205: 205 …
    what did i miss => says: 4 changes by others since your last change at 10:40 am. Marked 126 as "being cleaned": Joel, 10:55 am Checked out Sofia Marin from 227: Lena Ortiz, 10:54 am Marked …
    may you cancel bookings => says: "Cancel a booking" is for the front desk.
    may you clean rooms by yourself => says: Yes. "Change how clean a room is" is something I do at once, and you can undo it.
    who is our best guest => says: You see rooms and cleaning here. For everything else, ask the front desk.
  `, amira)).toEqual([])
})
test('The front desk', () => {
  expect(wrong(`
    ask me before you check somebody in => says: Only a manager can change what Guest AI may do alone.
    rename the hotel => says: Only a manager can do that.
    change my password => says: This is a demo hotel. Nobody signs in here, so it has no passwords.
  `, marco)).toEqual([])
})
test('Asked politely', () => {
  expect(wrong(`
    can you check in priya => chooses: Room 118 is ready at 11:40 am. [Give them 204] [Give them 110] [They wait for 118]
    could you check priya in => chooses: Room 118 is ready at 11:40 am. [Give them 204] [Give them 110] [They wait for 118]
    please can you check out amara => chooses: Amara Okafor still has $18.00 to pay. [Record $18.00 by card and check out] [Record $18.00 in cash and check out]
    can you check 118 => says: Amira is cleaning 118, ready at 11:40 am. Priya Nair comes today at 1:30 pm.
    can you check if 118 is clean => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    can you check whether elena has paid => says: Not everything. Elena Ruiz owes $214.00. The bill is $407.00, and $193.00 is paid. Paid by card: $193.00, Tue 22 Dec
  `, told)).toEqual([])
})
test('In a hotel of its own there are passwords', () => {
  const own = HotelState.from({ ...data, hotel: data.hotel.map(x => ({ ...x, demo: false })) }, 1)
  expect(wrong(`
    change my password => says: Only you can do that yourself. It is in the settings, under You.
    i forgot my password => says: Only you can do that yourself. It is in the settings, under You.
    change my email => says: Only you can do that yourself. It is in the settings, under You.
  `, { ...told, h: own })).toEqual([])
  expect(ask('change my password', { ...told, h: own }).show).toEqual({ screen: 'settings', at: { part: 'you', at: 'password' } })
})
test('A room type that no room has yet is new, and not full', () => {
  const more = doOne(h, 'addType', { name: 'Loft', beds: 'two queen beds', sleeps: 4, price: 22000, cleanMinutes: 45 })
  expect(wrong(`
    is a loft free tonight => says: No room is a Loft yet. King: 9 free, …
    do we have a loft for new year => says: No room is a Loft yet. King: …
    when is a loft free => says: No room is a Loft yet.
    how many lofts do we have => says: Loft: two queen beds, sleeps 4. No room is a Loft yet.
    book a loft for Dana Wirth tomorrow for 2 nights => drafts: No room is a Loft yet. [Two queens, $258]
    what is our best room => says: Corner king: sleeps 3, $134 tonight, …
    which room for 5 people => says: No room here sleeps 5. The largest sleeps 4.
    what do our rooms cost => says: Prices tonight. King: $98.00 Two queens: $112.00 Corner king: $134.00 Loft: $220.00
    make 105 a loft => asks: Change room 105: type Loft
  `, { ...told, h: must(more).state })).toEqual([])
})

describe('an answer opens the exact place', () => {
  test.each<[string, object]>([
    ['what happened last night', { screen: 'record', at: { day: '2026-12-23' } }],
    ['what happened yesterday evening', { screen: 'record', at: { day: '2026-12-23' } }],
    ['what did marco do this morning', { screen: 'record', at: { who: 'marco' } }],
    ['what did guest ai do in the last hour', { screen: 'record', at: { who: 'ai' } }],
    ['who changed 118', { screen: 'record', at: { in: '118' } }],
    ['who edited room 118', { screen: 'record', at: { in: '118' } }],
    ['who has changed rooms today', { screen: 'record', at: { what: 'Guests' } }],
    ['which guests changed rooms yesterday', { screen: 'record', at: { what: 'Guests', day: '2026-12-23' } }],
    ['show me what marco did', { screen: 'record', at: { who: 'marco' } }],
    ['changes by guest ai', { screen: 'record', at: { who: 'ai' } }],
    ['marcos changes', { screen: 'record', at: { who: 'marco' } }],
    ['my changes today', { screen: 'record', at: { who: 'lena' } }],
    ['who closed 122', { screen: 'record', at: { in: '122' } }],
    ['may you cancel bookings', { screen: 'record', at: { tab: 'may', at: 'cancel' } }],
    ['can you move guests by yourself', { screen: 'record', at: { tab: 'may', at: 'moveGuest' } }],
    ['are you allowed to refund somebody', { screen: 'record', at: { tab: 'may', at: 'refund' } }],
    ['do you ask me before you change prices', { screen: 'record', at: { tab: 'may', at: 'setPrice' } }],
    ['may you forget a guest', { screen: 'record', at: { tab: 'may', at: 'forget' } }],
    ['may you scan passports', { screen: 'record', at: { tab: 'may', at: 'seeId' } }],
    ['stop checking people in by yourself', { screen: 'record', at: { tab: 'may', at: 'checkIn' } }],
    ['ask me before you check somebody in', { screen: 'record', at: { tab: 'may', at: 'checkIn' } }],
    ['ask me before you change a price', { screen: 'record', at: { tab: 'may', at: 'setPrice' } }],
    ['always ask me', { screen: 'record', at: { tab: 'may' } }],
    ['do not refund without asking', { screen: 'record', at: { tab: 'may', at: 'refund' } }],
    ['you may cancel bookings without asking me', { screen: 'record', at: { tab: 'may', at: 'cancel' } }],
    ['which rules can i change', { screen: 'record', at: { tab: 'may' } }],
    ['change my password', { screen: 'settings', at: { part: 'you' } }],
    ['change my email', { screen: 'settings', at: { part: 'you' } }],
    ['i forgot my password', { screen: 'settings', at: { part: 'you' } }],
    ['rename the hotel', { screen: 'settings', at: { at: 'name' } }],
    ['change the currency', { screen: 'settings', at: { at: 'currency' } }],
    ['change the time zone', { screen: 'settings', at: { at: 'zone' } }],
    ['add a room type', { screen: 'settings', at: { part: 'rooms' } }],
    ['add 3 rooms', { screen: 'settings', at: { part: 'rooms' } }],
    ['add a room type called Loft for 4 people at $220 with two double beds', { screen: 'settings', at: { part: 'rooms' } }],
  ])('%s', (said, show) => expect(ask(said, told).show).toMatchObject(show))
  test.each<[string, object]>([
    ['show only money', { screen: 'record', at: { what: 'Money' } }],
    ['show only marco', { screen: 'record', at: { who: 'marco' } }],
    ['only 118', { screen: 'record', at: { in: '118' } }],
    ['filter by messages', { screen: 'record', at: { what: 'Messages' } }],
    ['only what you did', { screen: 'record', at: { who: 'ai' } }],
    ['only my changes', { screen: 'record', at: { who: 'lena' } }],
  ])('%s (on the page record)', (said, show) => expect(ask(said, record).show).toMatchObject(show))
  test.each<[string, object]>([
    ['ask me before you check somebody in', { screen: 'record', at: { tab: 'may', at: 'checkIn' } }],
    ['change my password', { screen: 'settings', at: { part: 'you' } }],
  ])('%s (front desk)', (said, show) => expect(ask(said, marco).show).toMatchObject(show))
})
