// Two very small hotels: one empty, one busy. Rooms are called 1 to 8. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { lively, tiny } from '../core/kit'
import { wrong } from './kit'

test('an empty hotel', () => {
  expect(wrong(`
    who is here => says: Nobody is here now.
    who arrives today => says: Nobody arrives today.
    what is free tonight => says: 4 rooms are free tonight. Small: 2 free, $100 a night Big: 2 free, $150 a night
    walk-in, ann lee, two nights, small => drafts: How many people? [1 person] [2 people]
    walk-in, ann lee, one night, big => drafts: How many people? [1 person] [2 people] [3 people] [4 people]
    book big for max roth from 8 to 10 january, 3 people => asks: Book Max Roth, Big 3, Fri 8 Jan to Sun 10 Jan, 3 people, $300.00
    book a small room for max roth from friday to sunday => drafts: How many people? [1 person] [2 people]
    close 3 until monday, painting => does: Close 3 until Mon 28 Dec: Painting
    open 3 => opens: 3 is free and clean.
    3 is dirty => does: Mark 3 as "needs cleaning"
    clean 3 => offers: Mark 3 as "needs cleaning" / 3 is marked clean now.
    give 3 to joel => does: Give 3 to Joel
    3 is clean => says: 3 is already marked "clean".
    is 3 free => says: Yes, 3 is free tonight.
    is 3 clean => says: Yes. 3 is free and clean.
    3 => opens: 3 is free and clean.
    what is free from 3 to 5 january => says: 4 rooms are free from Sun 3 Jan to Tue 5 Jan, the whole time. Small: 2 free, $200 for 2 nights Big: 2 free, $300 for 2 nights
    raise prices 10% next weekend => offers: Price all room types on Fri 1 Jan and Sat 2 Jan: $110.00 to $165.00
    set small to 90 tomorrow => asks: Price Small on Fri 25 Dec: $90.00
    set big to $160 on saturday => asks: Price Big on Sat 26 Dec: $160.00
    minimum stay of 2 nights next weekend => offers: Set the shortest stay for all room types on Fri 1 Jan and Sat 2 Jan to 2 nights
    how much is a big room tomorrow => says: Big costs $150.00 tomorrow.
    prices tomorrow => says: Prices tomorrow. Small: $100.00 Big: $150.00
    how full are we tonight => says: 0% full tonight. 0 of 4 rooms are taken, 4 are free.
    which rooms are dirty => says: No room is dirty or being cleaned.
    what does amira have to do => says: Amira has no rooms left to clean.
    add room 5, big => asks: Add room 5, Big / It is on floor 2, at the next free place.
    add room 5 => chooses: Which room type is it? [Small: Sleeps 2] [Big: Sleeps 4]
    rename 3 to 13 => asks: Change room 3: number 13
    make 3 a big room => says: The type of 3 is Big already.
    small sleeps 3 now => asks: Change Small: sleeps 3
    small costs 110 => asks: Price Small every night from Thu 24 Dec to Fri 22 Jan: $110.00 / No dates were given, so this is for the next 30 nights.
    add a type suite, one king bed, sleeps 2, $200 => asks: Add room type Suite, sleeps 2, $200.00 a night / Beds: one king bed. Cleaning is set to 45 minutes. You can change that later.
    remove room 4 => asks: Remove room 4 / If 4 only needs a repair, close it instead.
    breakfast is from 8 to 11 => asks: Change what guests are told / Guests will read: "Breakfast is from 8 to 11."
    close 2 and 3 until friday => does: Close 2 until Fri 25 Dec: Repair; Close 3 until Fri 25 Dec: Repair
    1 to 2 are clean => says: 1 and 2 are already marked "clean".
    how many rooms do we have => says: 4 rooms of 2 types. Small: 2 rooms, sleeps 2, normally $100 Big: 2 rooms, sleeps 4, normally $150
    what is new => says: Nothing was changed today.
    give rooms to everybody => says: Every booking has a room.
    who pays => says: Everybody who is here has paid.
    undo => says: There is nothing to take back.
    move 1 to 2 => says: Nobody is staying in 1.
    close the hotel => lost: I did not understand that. Try it in other words, for example like this.
  `, { h: tiny() })).toEqual([])
})

test('asking in a busy one', () => {
  expect(wrong(`
    who is here => says: 2 people in 2 bookings are here now. Ida Bell: 1, until Sun 27 Dec Per Lund: 3, until Sat 26 Dec
    who arrives today => says: 1 booking arrives today, 1 person. Una Cole: 2, 3:00 pm, 1 person
    who arrives tomorrow => says: 2 bookings arrive tomorrow, 2 people. Lia Kern: 6, 3:00 pm, 1 person Max Roth: 5, 3:00 pm, 1 person
    who leaves today => says: Nobody leaves today.
    who leaves tomorrow => says: Nobody leaves tomorrow.
    who still has to pay => says: 2 guests owe $600.00 together. Per Lund: 3, $300.00, leaves on Sat 26 Dec Ida Bell: 1, $300.00, leaves on Sun 27 Dec
    who owes money => says: 2 guests owe $600.00 together. Per Lund: 3, $300.00, leaves on Sat 26 Dec Ida Bell: 1, $300.00, leaves on Sun 27 Dec
    ida => opens: Ida Bell is in 1 until Sun 27 Dec, 1 person. $300.00 still to pay.
    where is per => says: Per Lund is in 3, Big, floor 2.
    who cleans 2 => says: Amira has 2 on the list, ready at 11:50 am.
    when is 2 ready => says: 2 should be ready at 11:50 am.
    is 5 free tomorrow => says: No. Max Roth has 5 from Fri 25 Dec to Sun 27 Dec.
    is 1 free on sunday => says: Yes, 1 is free on Sun 27 Dec.
    who is in 1 => says: Ida Bell is in 1 until Sun 27 Dec, 1 person. $300.00 still to pay.
    who is in 5 tomorrow => says: Max Roth gets 5 from Fri 25 Dec to Sun 27 Dec.
    what is free tomorrow => says: 3 rooms are free tomorrow. Big: 3 free, $150 a night
    what is free on saturday for 4 people => says: 4 rooms for 4 people are free on Sat 26 Dec. Big: 4 free, $150 a night
    how much did we earn today => says: $350.00 for rooms today so far. Sold nights: 3 of 8, 38% Average for a sold night: $116.67
    how full are we this weekend => says: From Fri 25 Dec to Sat 26 Dec, the hotel is 50% full so far. The fullest night is Fri 25 Dec, with 5 of 8 rooms. The quietest is Sat 26 Dec, with 3.…
    who has room 7 => says: Nobody. 7 is dirty, on the list of Amira, ready at 12:35 pm.
    who moved ida => says: I cannot find that among the last changes. The record shows everything.
    max => opens: Max Roth arrives tomorrow, 2 nights, 1 person, room 5. $200.00 still to pay.
    per => opens: Per Lund is in 3 until Sat 26 Dec, 1 person. $300.00 still to pay.
  `, { h: lively() })).toEqual([])
})

test('guests in a busy one', () => {
  expect(wrong(`
    check out ida => chooses: Ida Bell still has $300.00 to pay. [Record $300.00 by card and check out] [Record $300.00 in cash and check out]
    check out 1 => chooses: Ida Bell still has $300.00 to pay. [Record $300.00 by card and check out] [Record $300.00 in cash and check out]
    check out per => chooses: Per Lund still has $300.00 to pay. [Record $300.00 by card and check out] [Record $300.00 in cash and check out]
    ida is leaving today => chooses: Ida Bell still has $300.00 to pay. [Record $300.00 by card and check out] [Record $300.00 in cash and check out]
    ida is staying one more night => asks: Change Ida Bell's dates: Thu 24 Dec to Mon 28 Dec, adds $100.00
    ida is staying until monday => asks: Change Ida Bell's dates: Thu 24 Dec to Mon 28 Dec, adds $100.00
    move ida to 4 => chooses: 4 is not clean yet. It should be ready at 12:05 pm. [4 is ready now, move them there]
    move 1 to 4 => chooses: 4 is not clean yet. It should be ready at 12:05 pm. [4 is ready now, move them there]
    swap ida and per => offers: Swap Ida Bell to 3 and Per Lund to 1. Both rooms need cleaning before the other guest goes in.
    swap 1 and 3 => asks: Swap Ida Bell to 3 and Per Lund to 1. Both rooms need cleaning before the other guest goes in.
    una is here => chooses: Room 2 is ready at 11:50 am. [They wait for 2]
    check in una => chooses: Room 2 is ready at 11:50 am. [They wait for 2]
    cancel max roth => asks: Cancel Max Roth's booking, Fri 25 Dec to Sun 27 Dec
    cancel max => offers: Cancel Max Roth's booking, Fri 25 Dec to Sun 27 Dec
    max did not come => chooses: Max Roth arrives on Fri 25 Dec. [Cancel the booking]
    max arrives at 9 pm => offers: Change Max Roth's booking: arriving about 9:00 pm
    max comes on saturday instead => offers: Change Max Roth's dates: Sat 26 Dec to Sun 27 Dec, takes off $100.00 / Max still leaves on Sun 27 Dec.
    lia is 3 people => chooses: 6 sleeps 2. [Room 7, $100.00 more] [Room 7 at the old price] [A second room for 1 person, $300.00]
    book 5 for max => drafts: For which nights? [Tonight: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec] [Two nights from today: Thu 24 Dec to Sat 26 Dec]
    una comes at 7 => does: Change Una Cole's booking: arriving about 7:00 pm
    una comes at 7 pm => does: Change Una Cole's booking: arriving about 7:00 pm
    ida and per are leaving => says: Ida Bell still has $300.00 to pay. Per Lund still has $300.00 to pay.
    ida needs a bigger room => chooses: No such room is ready for Ida now. 4 should be clean at 12:05 pm. [Clean 4 next: Big]
    give ida a big room => chooses: No such room is ready for Ida now. 4 should be clean at 12:05 pm. [Clean 4 next: Big]
    change the room of ida => chooses: No other room is ready for Ida now. 4 should be clean at 12:05 pm. [Clean 4 next: Big]
    una wants to stay longer => chooses: How many nights longer? Una leaves on Sat 26 Dec now. [1 more night: Until Sun 27 Dec] [2 more nights: Until Mon 28 Dec] [3 more nights: Until Tue 29 Dec] [7 more nights: Until Sat 2 Jan]
    una stays until sunday => asks: Change Una Cole's dates: Thu 24 Dec to Sun 27 Dec, adds $100.00
    una leaves on saturday => says: Una Cole already leaves on Sat 26 Dec.
    change the room for ida => chooses: No other room is ready for Ida now. 4 should be clean at 12:05 pm. [Clean 4 next: Big]
    extend una => chooses: How many nights longer? Una leaves on Sat 26 Dec now. [1 more night: Until Sun 27 Dec] [2 more nights: Until Mon 28 Dec] [3 more nights: Until Tue 29 Dec] [7 more nights: Until Sat 2 Jan]
    extend the booking of una => chooses: How many nights longer? Una leaves on Sat 26 Dec now. [1 more night: Until Sun 27 Dec] [2 more nights: Until Mon 28 Dec] [3 more nights: Until Tue 29 Dec] [7 more nights: Until Sat 2 Jan]
    will ida come => says: Yes. Ida Bell arrived today at 11:20 am.
  `, { h: lively() })).toEqual([])
})

test('money in a busy one', () => {
  expect(wrong(`
    per lund paid by card => asks: Record $300.00 from Per Lund, by card
    charge per $20 for minibar => offers: Add $20.00 for Minibar to the bill of Per Lund
    charge 3 $20 for minibar => asks: Add $20.00 for Minibar to the bill of Per Lund
    refund per $50, broken shower => chooses: Per Lund has not paid anything yet, so there is nothing to refund. [Take money off the bill]
    refund ida $50, broken shower => chooses: Ida Bell has not paid anything yet, so there is nothing to refund. [Take money off the bill]
    give per 10% off => offers: Take $30.00 off the bill of Per Lund: Goodwill / 10% of $300.00. No reason was given, so the bill will say goodwill.
    per gets $30 off for the noise => offers: Take $30.00 off the bill of Per Lund: Noise
    per paid $300 in cash => offers: Record $300.00 from Per Lund, in cash
    per's email is per@example.com => offers: Change the contact details of Per Lund: email per@example.com
    remind per to pay => says: There is no email address or phone number for Per Lund yet.
    raise prices 10% on saturday, never above 150 => asks: Price Small on Sat 26 Dec: $110.00 / 1 price already at or above $150 stays.
    $20 per night for ida => asks: Change Ida Bell's price to $20.00 a night, takes off $240.00. $20 is far from the usual $100 for Small.
    charge ida $20 per night => asks: Change Ida Bell's price to $20.00 a night, takes off $240.00. $20 is far from the usual $100 for Small.
    charge ida $20 some for lunch => asks: Add $20.00 for Lunch to the bill of Ida Bell
    charge ida $20 for a massage => asks: Add $20.00 for Massage to the bill of Ida Bell
    charge ida $20 each day => says: One line on the bill has one amount. Say the whole amount, and what it is for.
    max 100 => lost: I did not understand that. Try it in other words, for example like this.
    raise prices to max 200 on saturday => lost: I understood "raise prices", but not "to max 200 on saturday". So I did nothing.
    set small to max on saturday => lost: I understood "set small", but not "to max on saturday". So I did nothing.
  `, { h: lively() })).toEqual([])
})

test('rooms, bookings and messages in a busy one', () => {
  expect(wrong(`
    2 is clean => does: Mark 2 as "clean"
    2 and 7 are clean => does: Mark 2 as "clean"; Mark 7 as "clean"
    start 2 => does: Mark 2 as "being cleaned"
    clean 2 first => says: 2 is already next.
    give 2 to joel => does: Give 2 to Joel
    tell ida that breakfast is at 8 => asks: Send to Ida Bell: "Hello Ida. Breakfast is at 8."
    message everyone who arrives tomorrow about parking => says: I do not know anything about parking yet. Write it down in the settings, and I can tell guests.
    close 4 until sunday, painting => does: Close 4 until Sun 27 Dec: Painting
    close 1 until sunday, painting => chooses: Ida Bell is in 1 until Sun 27 Dec, and no other room is ready for them. [7 is ready now: Ida Bell moves there, then close 1] [Clean 7 first, for Ida Bell] [8 is ready now: Ida Bell moves there, then close 1]
    the shower in 1 is broken => offers: Tell the front desk about 1: The shower is broken / Ida Bell is in 1 until Sun 27 Dec, and no other room is ready for them.
    the light in 4 is broken => offers: Tell the front desk about 4: The light is broken / [Close 4 until Fri 25 Dec]
    note for ida: birthday tomorrow => does: Add a note to Ida Bell: "Birthday tomorrow"
    una brings a dog => lost: I cannot do that myself, but I can keep it as a note for Una Cole. [Write the note: Una brings a dog]
    walk-in tom reed, one night, 2 people => drafts: Which room type? [Small: $100 in total, 2 free] [Big: $150 in total, 3 free]
    new booking for tom reed from friday to sunday, small, 2 people => drafts: Small is full on Fri 25 Dec. [Big, $300] [From Sat 26 Dec]
    book big for max roth from 8 to 10 january, 3 people => asks: Book Max Roth, Big 3, Fri 8 Jan to Sun 10 Jan, 3 people, $300.00 / Max Roth is booked already, Fri 25 Dec to Sun 27 Dec.
    book a small room for max roth from friday to sunday => drafts: How many people? [1 person] [2 people]
    book a small room for max from 8 to 10 january, 1 person => asks: Book Max, Small 1, Fri 8 Jan to Sun 10 Jan, 1 person, $200.00 / [It is Max Roth: guest@example.com]
    book big for will smith from 8 to 10 january, 3 people => asks: Book Will Smith, Big 3, Fri 8 Jan to Sun 10 Jan, 3 people, $300.00
    book big for ann king from 8 to 10 january, 3 people => asks: Book Ann King, Big 3, Fri 8 Jan to Sun 10 Jan, 3 people, $300.00
    book big for four people from 8 to 10 january => drafts: What is the name of the guest?
    make 3 a big room => says: The type of 3 is Big already.
    book big for ida bell from 8 to 10 january, 3 people => asks: Book Ida Bell, Big 3, Fri 8 Jan to Sun 10 Jan, 3 people, $300.00 / Ida Bell is here until Sun 27 Dec.
  `, { h: lively() })).toEqual([])
})

test('a working day in a busy one', () => {
  expect(wrong(`
    joel is ill today => asks: Mark Joel as not here today, and give 4 and 8 to Amira
    una is here and waits => does: Let Una Cole wait for 2
    una is already here => chooses: Room 2 is ready at 11:50 am. [They wait for 2]
    ida wants to leave a day early and not pay for it => offers: Change Ida Bell's dates: Thu 24 Dec to Sat 26 Dec, takes off $100.00
    ida leaves at 2 pm on sunday, that is fine => does: Change Ida Bell's booking: leaving by 2:00 pm
    swap 1 and 2 => chooses: 2 is not clean yet. [2 is ready now, swap them]
    the lamp in 3 is broken => offers: Tell the front desk about 3: The lamp is broken / [Close 3 until Fri 25 Dec]
    the shower in 1 does not work => offers: Tell the front desk about 1: The shower does not work / Ida Bell is in 1 until Sun 27 Dec, and no other room is ready for them.
    change the price of ida's booking to 90 a night => asks: Change Ida Bell's price to $90.00 a night, takes off $30.00
    do 2 first => says: 2 is already next.
    how long until 2 is ready => says: 2 should be ready at 11:50 am, in 30 minutes.
    who should have left => says: Nobody yet.
    who has to pay => says: 2 guests owe $600.00 together. Per Lund: 3, $300.00, leaves on Sat 26 Dec Ida Bell: 1, $300.00, leaves on Sun 27 Dec
    per was checked in by mistake => offers: Take back the check-in of Per Lund to 3. The room has to be cleaned
    max is already here and waits => chooses: Max Roth arrives on Fri 25 Dec, not today. [Arrive today, 2 nights, in 5] [Arrive today, 3 nights, in 5, $100.00 more]
    cancel lia but keep 50 => asks: Cancel Lia Kern's booking, Fri 25 Dec to Sun 27 Dec. They still owe $50.00
    cancel lia => asks: Cancel Lia Kern's booking, Fri 25 Dec to Sun 27 Dec
    move ida to 3 => says: 3 is taken by Per Lund from Thu 24 Dec.
    una wants a bigger room => offers: Move Una Cole from 2 to 7 (Big, same price as booked)
    book small for Ann Lee tonight, 1 person, ann@example.com => asks: Book Ann Lee, Small 5, Thu 24 Dec to Fri 25 Dec, 1 person, $100.00 / Email ann@example.com.
    is there a room for four tonight => says: Yes. 3 rooms for 4 people are free tonight. Big: 3 free, none ready now, $150 a night
    open 4 again => says: 4 is not closed.
    4 is clean but the tap drips => offers: Mark 4 as "clean"; Tell the front desk about 4: The tap drips
    clean only every second day from now on => asks: Change cleaning during a stay to every 2 days
    minimum stay 2 nights for small on friday => asks: Set the shortest stay for Small on Fri 25 Dec to 2 nights
    small costs 120 on friday => asks: Price Small on Fri 25 Dec: $120.00
    refund ida 20 because of noise => chooses: Ida Bell has not paid anything yet, so there is nothing to refund. [Take money off the bill]
    ida paid 100 in cash => asks: Record $100.00 from Ida Bell, in cash
    add 12 for breakfast to 1 => asks: Add $12.00 for Breakfast to the bill of Ida Bell
  `, { h: lively() })).toEqual([])
})

test('everyday questions in an empty one', () => {
  expect(wrong(`
    who cancelled => says: No booking was cancelled in the last two months.
    which bookings are new => says: No booking came in today yet.
    who paid today => says: Nobody has paid anything today.
    how many people sleep here tonight => says: Nobody sleeps here tonight.
    how many breakfasts tomorrow => says: No breakfast is needed tomorrow: nobody sleeps here the night before.
    which night is the busiest => says: No room is booked in the next 30 nights yet.
    what is the cheapest room => says: Small: sleeps 2, $100 tonight, 2 rooms free. Small: sleeps 2, $100 tonight, 2 rooms free Big: sleeps 4, $150 tonight, 2 rooms free
    which room is the biggest => says: Big: sleeps 4, $150 tonight, 2 rooms free. Big: sleeps 4, $150 tonight, 2 rooms free Small: sleeps 2, $100 tonight, 2 rooms free
    which rooms sleep three => says: Big: sleeps 4, $150 tonight, 2 rooms free.
    how many floors do we have => says: 2 floors with rooms. Floor 1: 2 rooms Floor 2: 2 rooms
    what types of rooms do we have => says: 4 rooms of 2 types. Small: 2 rooms, sleeps 2, normally $100 Big: 2 rooms, sleeps 4, normally $150
    what currency do we use => says: Prices and bills are in US dollars.
    what is our time zone => says: America/New York. It is 11:20 am there now.
    what is planned for tomorrow => says: Tomorrow nobody arrives or leaves. 0 of 4 rooms are taken.
    how does tomorrow look => says: Tomorrow nobody arrives or leaves. 0 of 4 rooms are taken.
    who stays the longest => says: Nobody is here now.
    how much did we take today => says: $0.00 for rooms today so far. Sold nights: 0 of 4, 0%
    revenue this month => says: $0.00 for rooms from Tue 1 Dec to Thu 31 Dec so far. Sold nights: 0 of 124, 0%
    where do our guests come from => says: No nights were sold in the last 30 nights.
    is there a night when we are full => says: The hotel is not sold out on any night in the next 60 nights.
    which room is most urgent => says: No room is needed today before it is clean.
    who works here => says: Amira, Joel and Lena Ortiz. Amira: Housekeeping Joel: Housekeeping Lena Ortiz: Manager
    who is the manager => says: Lena Ortiz.
    what is the name of the hotel => says: Tiny.
    is there a minimum stay => says: One night is enough tonight.
    which rooms are free tonight => says: 4 rooms are free tonight. Small: 2 free, $100 a night Big: 2 free, $150 a night
    what do i do next => says: You have no rooms to clean.
    what needs a yes => says: I do 18 kinds of work at once. 34 wait for a yes, and 3 only a person can do. Take back a check-in: After your yes Make a booking: After your yes Change dates: After your yes Cancel a booking: After your yes Mark as did not come: After your yes Bring a booking back: After your yes Confirm a guest's ID: After your yes Remove personal details: After your yes +26
  `, { h: tiny() })).toEqual([])
})
