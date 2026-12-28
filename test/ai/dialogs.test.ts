// Short answers to a question of Guest AI, in the real conversation of the screens. A question that nobody can answer in a few words is a dead end.
import { describe, expect, test } from 'vitest'
import { desk } from './desk'
import { lookingAt, matches } from './kit'

/** What stands on the screen after these lines. */
async function after(lines: readonly string[]): Promise<string> {
  const { talk, look } = desk()
  for (const line of lines) {
    const [, about] = /^\(looking at (.+)\)$/.exec(line) ?? []
    if (about) talk.see(lookingAt(look(), about))
    else talk.ask(line)
    await new Promise(done => setTimeout(done))
  }
  const { list, open } = talk.state.getState()
  const x = talk.get(open) ?? list.at(-1)
  if (!x) return 'nothing'
  if (x.state === 'plan') return `asks: ${x.plan!.says.join('; ').replace(/\n/g, '. ')}`
  if (x.state === 'done') return `did: ${x.did.join('; ')}`
  if (x.state === 'no') return 'left as it is'
  const r = x.reply
  const rest = [r?.say, ...(r?.choose ?? []).map(c => `[${c.text}]`)].filter(Boolean).join(' ')
  return x.state === 'answer' ? `${r?.lost ? 'lost' : r?.draft ? 'drafts' : 'says'}: ${rest}` : `${x.state}: ${x.error}`
}

/** "first line > second line => what stands on the screen at the end". "||": both are right, until the conversation hands on every text behind a colon. */
const DIALOGS: Record<string, string> = {
  'dates and rooms': `
    elena extends > until sunday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    elena extends > 2 => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    elena extends > two more nights => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    elena extends > one night => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    elena extends > the last one => says: 109 is taken by Felix Hartley from Mon 28 Dec. Move one of them first. [3 guests get other rooms, Elena Ruiz stays in 109] [Only until Mon 28 Dec]
    elena extends > until 28 december => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    (looking at Elena Ruiz) > stay longer > until sunday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    move elena > 210 => did: Moved Elena Ruiz from 109 to 210
    move elena > to 210 => did: Moved Elena Ruiz from 109 to 210
    move elena > the first one => did: Moved Elena Ruiz from 109 to 210
    move elena > room 204 => did: Moved Elena Ruiz from 109 to 204 (Two queens, same price as booked)
    move elena > upstairs => did: Moved Elena Ruiz from 109 to 210
    move elena > no => left as it is
    priya is late > 9 => did: Changed Priya Nair's booking: arriving about 9:00 pm
    priya is late > around 9 pm => did: Changed Priya Nair's booking: arriving about 9:00 pm
    priya is late > 21:00 => did: Changed Priya Nair's booking: arriving about 9:00 pm
    priya is late > at 6 => did: Changed Priya Nair's booking: arriving about 6:00 pm
    late check out elena > 3 => asks: Change Elena Ruiz's booking: leaving by 3:00 pm
    late check out elena > until 3 => asks: Change Elena Ruiz's booking: leaving by 3:00 pm
    late check out elena > 3 pm => asks: Change Elena Ruiz's booking: leaving by 3:00 pm
    change elena > 1 person => did: Changed Elena Ruiz's booking: 1 person
    change elena > until sunday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    change elena > 3 people => says: 109 sleeps 2. [Room 204, $30.00 more] [Room 204 at the old price] [A second room for 1 person, $211.00]
    change elena > to 110 => asks: Move Elena Ruiz from 109 to 110
    swap > 109 and 111 => asks: Swap Elena Ruiz to 111 and Louis Varga to 109. Both rooms need cleaning before the other guest goes in.
    swap elena > 111 => asks: Swap Elena Ruiz to 111 and Louis Varga to 109. Both rooms need cleaning before the other guest goes in.
    swap elena > with 111 => asks: Swap Elena Ruiz to 111 and Louis Varga to 109. Both rooms need cleaning before the other guest goes in.
    swap elena > louis varga => asks: Swap Elena Ruiz to 111 and Louis Varga to 109. Both rooms need cleaning before the other guest goes in.
    priya is here > 204 => did: Moved Priya Nair from 118 to 204
    priya is here > she waits => did: Priya Nair waits for 118
    priya is here > they wait => did: Priya Nair waits for 118
    cancel hugo > mercer => asks: Cancel Hugo Mercer's booking, Mon 18 Jan to Tue 19 Jan. $112.00 already paid is kept, unless you refund it
    cancel hugo > the last one => asks: Cancel Hugo Zeller's booking, Tue 19 Jan to Wed 20 Jan. $112.00 already paid is kept, unless you refund it
    cancel hugo > 216 => asks: Cancel Hugo Mercer's booking, Mon 18 Jan to Tue 19 Jan. $112.00 already paid is kept, unless you refund it
    cancel hugo > the one in 216 => asks: Cancel Hugo Mercer's booking, Mon 18 Jan to Tue 19 Jan. $112.00 already paid is kept, unless you refund it
    move elena and nora to 110 > elena => did: Moved Elena Ruiz from 109 to 110
  `,
  money: `
    give elena her money back > all of it => asks: Refund $193.00 to Elena Ruiz: Goodwill. The bill gets $193.00 smaller
    give elena her money back > half => asks: Refund $96.50 to Elena Ruiz: Goodwill. The bill gets $96.50 smaller
    give elena $20 > off the bill => asks: Take $20.00 off the bill of Elena Ruiz: Goodwill
    give elena $20 > less to pay => asks: Take $20.00 off the bill of Elena Ruiz: Goodwill
    give elena $20 > refund => asks: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller
    discount for elena > 10% => asks: Take $40.70 off the bill of Elena Ruiz: Goodwill
    discount for elena > 30 => asks: Take $30.00 off the bill of Elena Ruiz: Goodwill
    discount for elena > $30 => asks: Take $30.00 off the bill of Elena Ruiz: Goodwill
    discount for elena > 30 for the noise => asks: Take $30.00 off the bill of Elena Ruiz: Noise
    charge elena $20 > taxi => asks: Add $20.00 for Taxi to the bill of Elena Ruiz
    charge elena $20 > for the taxi => asks: Add $20.00 for Taxi to the bill of Elena Ruiz
    charge elena $20 > breakfast => asks: Add $20.00 for Breakfast to the bill of Elena Ruiz
    (looking at Elena Ruiz) > charge the minibar > 12 => asks: Add $12.00 for Minibar to the bill of Elena Ruiz
    (looking at Elena Ruiz) > charge the minibar > $12.50 => asks: Add $12.50 for Minibar to the bill of Elena Ruiz
    charge elena for breakfast > 15 => asks: Add $15.00 for Breakfast to the bill of Elena Ruiz
    charge elena a $20 deposit > cash => asks: Record $20.00 from Elena Ruiz, in cash
    charge elena a $20 deposit > by card => asks: Record $20.00 from Elena Ruiz, by card
    elena paid > cash => asks: Record $214.00 from Elena Ruiz, in cash
    check out ben > card => asks: Record $112.00 from Ben Achter, by card; Check out Ben Achter from 218
    check out ben > cash => asks: Record $112.00 from Ben Achter, in cash; Check out Ben Achter from 218
    check out ben > he pays later => asks: Check out Ben Achter from 218, leaving without paying $112.00: He pays later
    check out ben > the company pays => asks: Check out Ben Achter from 218, leaving without paying $112.00: The company pays
    check out elena > in cash => asks: Record $214.00 from Elena Ruiz, in cash; Check out Elena Ruiz from 109, 2 nights early. The bill stays the same
    (looking at Elena Ruiz) > change the price to 90 a night > elena => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    (looking at Elena Ruiz) > change the price to 90 a night > all rooms => asks: Price all room types every night from Thu 24 Dec to Fri 22 Jan: $90.00
    (looking at Elena Ruiz) > change the price to 90 a night > this guest => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    give elena a free night > tonight => asks: Change Elena Ruiz's price to $0.00 on Thu 24 Dec, takes off $98.00. $0 is far from the usual $98 for King.
    give elena a free night > friday => asks: Change Elena Ruiz's price to $0.00 on Fri 25 Dec, takes off $113.00. $0 is far from the usual $98 for King.
    give elena a free night > the first one => asks: Change Elena Ruiz's price to $0.00 on Thu 24 Dec, takes off $98.00. $0 is far from the usual $98 for King.
  `,
  prices: `
    raise prices from 30 december to 2 january > 7% => asks: Price all room types every night from Wed 30 Dec to Sat 2 Jan: $105.00 to $165.00
    raise prices from 30 december to 2 january > 10% => asks: Price all room types every night from Wed 30 Dec to Sat 2 Jan: $108.00 to $169.00
    raise prices from 30 december to 2 january > by $10 => asks: Price all room types every night from Wed 30 Dec to Sat 2 Jan: $108.00 to $164.00
    raise kings by 10 in january > percent => asks: Price King every night from Fri 1 Jan to Sun 31 Jan: $108.00 to $124.00
    raise kings by 10 in january > 10% => asks: Price King every night from Fri 1 Jan to Sun 31 Jan: $108.00 to $124.00
    raise kings by 10 in january > dollars => asks: Price King every night from Fri 1 Jan to Sun 31 Jan: $108.00 to $123.00
    raise kings by 10 in january > $10 => asks: Price King every night from Fri 1 Jan to Sun 31 Jan: $108.00 to $123.00
  `,
  'closed rooms, and what is broken': `
    close 104 for good > friday => did: Closed 104 until Fri 25 Dec: Repair
    close 104 for good > in a week => asks: Move Keiko Moreau from 104 to 204; Move Oskar Ortega from 104 to 213; Move Anya Abbott from 104 to 117; Close 104 until Thu 31 Dec: Repair
    close 104 for good > 2 weeks => asks: Move Keiko Moreau from 104 to 204; Move Oskar Ortega from 104 to 213; Move Anya Abbott from 104 to 117; Move Peter Brandt from 104 to 113; Move Tara Petit from 104 to 205 (King, same price as booked); Close 104 until Thu 7 Jan: Repair
    the work in 122 takes longer > one more week => says: There is no other room for Tess Young, who comes on Thu 14 Jan.
    the work in 122 takes longer > until 13 january => asks: Move Leila Singh from 122 to 223; Keep 122 closed until Wed 13 Jan instead of Mon 11 Jan
    the work in 122 takes longer > 2 more days => asks: Move Leila Singh from 122 to 223; Keep 122 closed until Wed 13 Jan instead of Mon 11 Jan
    the work in 122 takes longer > 13 january => asks: Move Leila Singh from 122 to 223; Keep 122 closed until Wed 13 Jan instead of Mon 11 Jan
    the lamp is broken > 118 => asks: Tell the front desk about 118: The lamp is broken
    the lamp is broken > in 118 => asks: Tell the front desk about 118: The lamp is broken
    the lamp is broken > in room 118 => asks: Tell the front desk about 118: The lamp is broken
    the lamp is broken > room 118 => asks: Tell the front desk about 118: The lamp is broken
    report 110 > the tap drips => asks: Tell the front desk about 110: The tap drips || did: Told the front desk about 110: The tap drips
    report 110 > no towels => asks: Tell the front desk about 110: No towels || did: Told the front desk about 110: No towels
    mark 118 to clean > clean => asks: Mark 118 as "clean" || did: Marked 118 as "clean"
    mark 118 to clean > it is clean => did: Marked 118 as "clean"
    mark 118 to clean > still dirty => says: 118 is being cleaned by Amira and should be ready at 11:40 am.
    that is repaired > 122 => did: Opened 122 again, and it needs cleaning
    that is repaired > 214 => did: Opened 214 again, and it needs cleaning
  `,
  'messages and notes': `
    message elena > please come down => asks: Send to Elena Ruiz: "Hello Elena. Please come down."
    message elena > the repair is at 3 => asks: Send to Elena Ruiz: "Hello Elena. The repair is at 3."
    message elena > breakfast is at 8 => asks: Send to Elena Ruiz: "Hello Elena. Breakfast is at 8."
    message elena and nora > breakfast is at 8 => asks: Send to Elena Ruiz: "Hello Elena. Breakfast is at 8."; Send to Nora Pelletier: "Hello Nora. Breakfast is at 8."
    write to dana > we have two rooms left => asks: Send to Dana Wirth: "Hello Dana. We have two rooms left."
    tell elena > an answer to their message => asks: Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: Air conditioning; Send to Elena Ruiz: "Hello Elena. We are sorry about the air conditioning. Room 210 is ready for you. Please come to the front desk for the new key."
    remind elena > pay => asks: Send to Elena Ruiz: "Hello Elena. There is still $214.00 to pay on your bill. Please pay at the front desk before you leave."
    remind elena > to pay => asks: Send to Elena Ruiz: "Hello Elena. There is still $214.00 to pay on your bill. Please pay at the front desk before you leave."
    remind elena > the taxi comes at 8 => asks: Send to Elena Ruiz: "Hello Elena. The taxi comes at 8." || asks: Send to Elena Ruiz: "Hello Elena. Please remember: the taxi comes at 8."
    add a note to elena > vegan => did: Added a note to Elena Ruiz
    add a note to elena > likes a quiet room => did: Added a note to Elena Ruiz
    add a note to elena > she is allergic to nuts => did: Added a note to Elena Ruiz
    who is dana wirth > book it => asks: Book Dana Wirth, Two queens 118, Thu 7 Jan to Sat 9 Jan, 4 people, $241.00
  `,
  'a new booking, one detail after the other': `
    book a king tonight > 2 > ann lee => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00
    book a king tonight > two adults > ann lee => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00
    book a king tonight > just me > ann lee => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 1 person, $98.00
    book a king tonight for ann lee > 2 => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00
    book a king tonight for ann lee > two people => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00
    book a king tonight for ann lee > two => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00
    book a room for ann lee > tonight > king > 2 => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00
    book a room for ann lee > tomorrow for 2 nights > the king please > 2 people => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 2 people, $226.00
    book a room for ann lee > from friday to sunday > cheapest > 1 => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00
    new booking for tomorrow > 2 nights > king > 2 > ann lee => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 2 people, $226.00
    new booking for tomorrow > until monday > king > 2 > ann lee => asks: Book Ann Lee, King 110, Fri 25 Dec to Mon 28 Dec, 2 people, $324.00
    new booking for tomorrow > 3 > king > 2 > ann lee => asks: Book Ann Lee, King 110, Fri 25 Dec to Mon 28 Dec, 2 people, $324.00
    book a king for ann lee, 3 nights, 2 people > from friday => asks: Book Ann Lee, King 110, Fri 25 Dec to Mon 28 Dec, 2 people, $324.00
    book a king for ann lee, 3 nights, 2 people > today => asks: Book Ann Lee, King 110, Thu 24 Dec to Sun 27 Dec, 2 people, $324.00
    book a king for ann lee, 3 nights, 2 people > on the 28th => asks: Book Ann Lee, King 125, Mon 28 Dec to Thu 31 Dec, 2 people, $294.00
    king for ann lee tomorrow 2 nights with 2 children > 4 > two queens => asks: Book Ann Lee, Two queens 204, Fri 25 Dec to Sun 27 Dec, 4 people, $258.00
    somebody at the desk wants a room > two nights > king > 2 > ann lee => asks: Book Ann Lee, King 210, Thu 24 Dec to Sat 26 Dec, 2 people, $211.00
    somebody at the desk wants a room > until sunday > king > 2 > ann lee => asks: Book Ann Lee, King 110, Thu 24 Dec to Sun 27 Dec, 2 people, $324.00
    a couple wants a room for tonight > the king please > ann lee => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00
    a couple wants a room for tonight > the cheapest > ann lee => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00
    walk in > ann lee > tonight > two people > king => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00
    walk in > ann lee, tonight, 2 people > king => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00
    book a king for ann lee tonight, 3 people > two queens => asks: Book Ann Lee, Two queens 104, Thu 24 Dec to Fri 25 Dec, 3 people, $112.00
  `,
  'what was only half understood': `
    118 is almost clean > yes => did: Marked 118 as "clean"
    check out nora later > yes => did: Checked out Nora Pelletier from 116
    check out nora later > no => left as it is
    elena paid 50 cash and nora check out > yes => did: Recorded $50.00 from Elena Ruiz, in cash; Checked out Nora Pelletier from 116
    elena paid 50 cash and the usual for nora > yes => asks: Record $50.00 from Elena Ruiz, in cash
    elena paid 50 cash and tomas somehow > yes => asks: Record $50.00 from Elena Ruiz, in cash
    check out nora and the other one > yes => did: Checked out Nora Pelletier from 116
    floor 1 is clean > yes => did: Marked 101 as "clean"; Marked 107 as "clean"; Marked 115 as "clean"; Marked 118 as "clean"; Marked 126 as "clean"; Marked 127 as "clean"
    who is the guest called whitlok > yes => says: Jonah Whitlock arrives today at 2:00 pm, 1 night, 1 person, room 205. $98.00 still to pay.
    move elena to 118 > the first one => did: Moved Elena Ruiz from 109 to 210
  `,
  'the same person goes on': `
    is elena here > move her to 110 => did: Moved Elena Ruiz from 109 to 110
    where is elena > what does she owe => says: Elena Ruiz owes $214.00. The bill is $407.00, and $193.00 is paid.
    what does elena owe > she pays cash => asks: Record $214.00 from Elena Ruiz, in cash
    what does elena owe > she paid by card => asks: Record $214.00 from Elena Ruiz, by card
    what does elena owe > 10% off => asks: Take $40.70 off the bill of Elena Ruiz: Goodwill
    elena > check out => says: Elena Ruiz still has $214.00 to pay. [Record $214.00 by card and check out] [Record $214.00 in cash and check out]
    is elena here > until when > one more night => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    who is in 118 > is it ready => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
  `,
  'something else instead of an answer': `
    move elena > check out nora => did: Checked out Nora Pelletier from 116
    elena extends > who arrives today => says: 8 bookings arrive today, 17 people.
    charge elena $20 > never mind => left as it is
    close 104 for good > what is free tonight => says: 16 rooms are free tonight.
  `,
  'goes on with the sentence before': `
    who arrives today > and tomorrow? => says: 18 bookings arrive tomorrow, 37 people.
    who arrives today > what about tomorrow => says: 18 bookings arrive tomorrow, 37 people.
    who arrives today > and on saturday > and sunday => says: 9 bookings arrive on Sun 27 Dec, 19 people.
    who arrives today > and leaves? => says: 5 bookings leave today. 2 still have to pay.
    who arrives > and tomorrow => says: 18 bookings arrive tomorrow, 37 people.
    who leaves today > and who arrives? => says: 8 bookings arrive today, 17 people.
    how much does elena owe > and tomas => says: Tomas Lindqvist owes $36.00. The bill is $458.00, and $422.00 is paid.
    how much does elena owe > what about tomas => says: Tomas Lindqvist is in 209 until Sun 27 Dec, 1 person. $36.00 still to pay.
    how much does elena owe > and nora? => says: Nora Pelletier has paid everything, $224.00.
    what is elena's phone number > and nora => says: Nora Pelletier: +1 555 0114
    what is elena's phone number > and nora's => says: Nora Pelletier: +1 555 0114
    is 205 ready > and 215 => says: Not yet. 215 should be ready at 1:30 pm.
    is 205 ready > and 118? => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    what is left on floor 1 > and floor 2 => says: 8 rooms on floor 2 are still to be cleaned.
    what is left on floor 1 > and on floor 2? => says: 8 rooms on floor 2 are still to be cleaned.
    what is free tonight > and tomorrow => says: 5 rooms are free tomorrow.
    what is free tonight > and next weekend => says: 3 rooms are free from Fri 1 Jan to Sun 3 Jan, the whole time.
    what is free tonight for 2 people > and for 4 => says: 6 rooms for 4 people are free tonight.
    what is free tonight for 2 people > and for 4 people => says: 6 rooms for 4 people are free tonight.
    which kings are free tonight > and two queens => says: 6 rooms are free tonight.
    how many kings are free tonight > and corner kings => says: 1 room is free tonight.
    how much is a king tonight > and tomorrow > and a corner king => says: Corner king costs $154.00 tomorrow. The normal price is $134.00.
    who cleans 118 > and 126 => says: Joel is cleaning 126 now, ready at 11:45 am.
    who cleans 118 > and floor 2 => says: 8 rooms are still to be cleaned: 201, 203, 205, 213, 215, 218, 220 and 227.
    what does joel have to do > and amira => says: Amira has 7 rooms left and should be done at 3:50 pm.
    how was last week > and last month => says: $146,793.00 for rooms from Sun 1 Nov to Mon 30 Nov, and $3,629.00 for extras. $173,776.00 was paid in that time.
    how was november > and october => lost: That goes back more than two months. The reports show it.
    how full are we > and tomorrow => says: 91% full tomorrow. 48 of 53 rooms are taken, 5 are free.
    how full are we next week > and the week after => lost: I did not understand that. Try it in other words, for example like this.
    how full are we on friday > and saturday => says: 94% full on Sat 26 Dec. 50 of 53 rooms are taken, 3 are free.
    when does elena leave > and nora => says: Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    when does priya arrive > and hannah => says: Hannah Boyd arrives today at 3:00 pm for 2 nights.
    why is 122 closed > and 214 => says: 214 is closed from Mon 21 Dec to Mon 11 Jan: bathroom refit.
    who is in 109 > and 203 => says: Clara Voss is in 203 until Thu 24 Dec, 2 people. Everything is paid.
    what is the wifi password > and breakfast => says: Breakfast is from 7 to 10 am in the restaurant.
    who has to pay > and tomorrow => says: 5 guests leaving tomorrow have $830.00 to pay together.
    clean 104 > and 105 => asks: Mark 105 as "needs cleaning"
    is 104 clean > and 105 > and 210 => says: Yes. 210 is free and checked.
    check out clara > and nora => asks: Check out Nora Pelletier from 116
    check out nora > and elena => says: Elena Ruiz still has $214.00 to pay. [Record $214.00 by card and check out] [Record $214.00 in cash and check out]
    note for elena: vegan > and tomas => asks: Add a note to Tomas Lindqvist: "Vegan"
    tell elena her taxi is here > and nora => asks: Send to Nora Pelletier: "Hello Nora. Your taxi is here."
    move elena to 110 > and nora => says: 110 sleeps 2. Nora Pelletier booked for 3 people.
    close 104 until friday > and 105 => asks: Close 105 until Fri 25 Dec: Repair
    set kings to 120 on friday > and saturday => asks: Price King on Sat 26 Dec: $120.00
    set kings to 120 on friday > and two queens => asks: Price Two queens on Fri 25 Dec: $120.00
    cancel callum > and nadia => asks: Cancel Nadia Petrov's booking, Sat 26 Dec to Mon 28 Dec. $129.00 already paid is kept, unless you refund it
    refund elena 20 > and nora => asks: Refund $20.00 to Nora Pelletier: Goodwill. The bill gets $20.00 smaller
    check out nora > and tomorrow => says: Tomorrow 18 bookings arrive and 7 bookings leave. 48 of 53 rooms are taken. 1 arrival has no room yet.
    who arrives today > check out nora > and tomorrow => says: Tomorrow 18 bookings arrive and 7 bookings leave. 48 of 53 rooms are taken. 1 arrival has no room yet.
    thanks > and tomorrow => says: Tomorrow 18 bookings arrive and 7 bookings leave. 48 of 53 rooms are taken. 1 arrival has no room yet.
    and tomorrow => says: Tomorrow 18 bookings arrive and 7 bookings leave. 48 of 53 rooms are taken. 1 arrival has no room yet.
    and nora => says: Nora Pelletier is in 116 until Thu 24 Dec, 3 people. Everything is paid.
    and who leaves today => says: 5 bookings leave today. 2 still have to pay.
    but who leaves today => says: 5 bookings leave today. 2 still have to pay.
    and check out nora => asks: Check out Nora Pelletier from 116
    then check out nora => asks: Check out Nora Pelletier from 116
    and what is free tonight => says: 16 rooms are free tonight.
    and when does nora leave => says: Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    and nora check out => asks: Check out Nora Pelletier from 116
    or 205 => says: 205 is dirty, on the list of Amira, ready at 12:30 pm. Jonah Whitlock comes today at 2:00 pm.
    is 104 free tonight > or 105 => says: Yes, 105 is free tonight. From Fri 25 Dec it is taken.
    is 104 free tonight > or tomorrow => says: No. Keiko Moreau has 104 from Fri 25 Dec to Sun 27 Dec.
    what about closing 104 => lost: I did not understand that. Try it in other words, for example like this.
    how about friday => says: Tomorrow 18 bookings arrive and 7 bookings leave. 48 of 53 rooms are taken. 1 arrival has no room yet.
    what about the lamp in 118 => lost: I did not understand that. Try it in other words, for example like this.
    what about tomorrow => says: Tomorrow 18 bookings arrive and 7 bookings leave. 48 of 53 rooms are taken. 1 arrival has no room yet.
    who arrives today > how about you => lost: I did not understand that. Try it in other words, for example like this.
    who arrives today > and then => lost: I did not understand that. Try it in other words, for example like this.
    who arrives today > and => lost: I did not understand that. Try it in other words, for example like this.
    who arrives today > and purple monkeys => lost: I cannot find anybody called Purple Monkeys.
    who arrives today > and why => lost: I did not understand that. Try it in other words, for example like this.
    who arrives today > what about breakfast => says: Breakfast is from 7 to 10 am in the restaurant.
    who arrives today > check out nora > and clara => asks: Check out Clara Voss from 203
    who arrives today > thanks > and tomorrow => says: Tomorrow 18 bookings arrive and 7 bookings leave. 48 of 53 rooms are taken. 1 arrival has no room yet.
    who arrives today > purple monkeys > and tomorrow => says: 18 bookings arrive tomorrow, 37 people.
    who arrives today > who is tomas > and tomorrow => says: Tomorrow 18 bookings arrive and 7 bookings leave. 48 of 53 rooms are taken. 1 arrival has no room yet.
    who arrives today > and leaves => says: 5 bookings leave today. 2 still have to pay.
    who arrives today > and tomorrow > and tomorrow > and friday => says: 18 bookings arrive tomorrow, 37 people.
    is 205 ready > and 215 > and 118 > thanks => says: You are welcome.
    how much does elena owe > and tomas > and her => says: Tomas Lindqvist owes $36.00. The bill is $458.00, and $422.00 is paid.
    how much does elena owe > check him out => says: Elena Ruiz still has $214.00 to pay. [Record $214.00 by card and check out] [Record $214.00 in cash and check out]
    how much does elena owe > and tomas > check him out => says: Tomas Lindqvist still has $36.00 to pay. [Record $36.00 by card and check out] [Record $36.00 in cash and check out]
    is elena here > and nora > and when does she leave => says: Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    is elena here > and is nora here => says: Yes. Nora Pelletier is in 116 until Thu 24 Dec, 3 people. Everything is paid.
    is 205 ready > and who gets it => says: Jonah Whitlock gets 205 from Thu 24 Dec to Fri 25 Dec.
    what is free on friday > book a king for ann lee => drafts: For which nights? [Tonight] [Tomorrow] [Two nights from today]
    what is free on friday > and for 3 nights => says: 2 rooms are free from Fri 25 Dec to Mon 28 Dec, the whole time.
    what is free on friday > and how much is it => lost: Which room do you mean?
    what is free from friday to sunday > and from monday to wednesday => says: 3 rooms are free from Mon 28 Dec to Wed 30 Dec, the whole time.
    what is free from friday to sunday > and monday => says: 10 rooms are free on Mon 28 Dec.
    clean 104 > and 105 and 107 => asks: Mark 105 as "needs cleaning"
    clean 104 > also 105 => says: 105 is free and checked. Mina Fraser comes tomorrow.
    clean 104 > 105 too => says: 105 is free and checked. Mina Fraser comes tomorrow.
    clean 104 > the same for 105 => asks: Mark 105 as "needs cleaning"
    clean 104 > same with 107 => says: 107 is on the list of Joel. [Clean 107 next]
    check out nora > but not clara => lost: I did not understand that. Try it in other words, for example like this.
    check out nora > or clara => says: Clara Voss is in 203 until Thu 24 Dec, 2 people. Everything is paid.
    check out nora > and not clara => lost: I did not understand that. Try it in other words, for example like this.
    check out nora > what about clara => says: Clara Voss is in 203 until Thu 24 Dec, 2 people. Everything is paid.
    give 204 to joel > and 205 => asks: Give 205 to Joel
    give 204 to joel > and 205 to amira => says: Amira already has 205.
    give 204 to joel > and amira => asks: Give 204 to Amira
    how many towels > and tomorrow => says: Tomorrow 18 bookings arrive and 7 bookings leave. 48 of 53 rooms are taken. 1 arrival has no room yet.
    charge elena 20 for the bar > and tomas => asks: Add $20.00 for Bar to the bill of Tomas Lindqvist
    charge elena 20 for the bar > and 30 for lunch => asks: Add $30.00 for Lunch to the bill of Elena Ruiz
    elena paid 50 cash > and tomas => says: Tomas Lindqvist only owes $36.00. Put what is missing on the bill first. [Record $36.00]
    do not disturb 109 > and 203 => asks: Turn on do not disturb for 203
    priya comes at 4 pm > and hannah => asks: Change Hannah Boyd's booking: arriving about 4:00 pm
    priya comes at 4 pm > and hannah at 5 pm => asks: Change Hannah Boyd's booking: arriving about 5:00 pm
    one more night for elena > and tomas => says: 209 is taken by Henrik Santos from Sun 27 Dec. Move one of them first. [Henrik Santos gets room 222, Tomas Lindqvist stays in 209] [209 until Sun 27 Dec, then 222] [Move them to 110 now]
    is there a guest called smith > and jones => lost: I cannot find "jones" here.
    find ruiz > and voss => says: Clara Voss is in 203 until Thu 24 Dec, 2 people. Everything is paid.
    who is nora > and clara => says: Clara Voss is in 203 until Thu 24 Dec, 2 people. Everything is paid.
    what did you do today > and yesterday => says: Guest AI changed nothing yesterday.
    how much did we earn yesterday > and today => says: $4,060.00 for rooms today so far. $3,580.00 was paid in that time.
    how much did we earn yesterday > and last week > and last month => says: $146,793.00 for rooms from Sun 1 Nov to Mon 30 Nov, and $3,629.00 for extras. $173,776.00 was paid in that time.
    how many guests are here > and tomorrow => says: 98 people in 48 bookings are booked tomorrow.
    can priya have breakfast at 6 > and hannah => says: Hannah Boyd arrives today at 3:00 pm, 2 nights, 2 people, room 126. $113.00 still to pay.
    where is the wifi > and tomorrow => says: Tomorrow 18 bookings arrive and 7 bookings leave. 48 of 53 rooms are taken. 1 arrival has no room yet.
    one more night for priya > and hannah => says: 126 is taken by Edith Sato from Sat 26 Dec. Move one of them first. [110 for all nights] [207 for all nights] [204 for all nights]
    what is free for 2 nights from friday > and for 3 nights => says: 2 rooms are free from Fri 25 Dec to Mon 28 Dec, the whole time.
    what is free tonight > and for 2 nights => says: 3 rooms are free from Thu 24 Dec to Sat 26 Dec, the whole time.
    clean 104 and 105 > and 107 => says: 107 is on the list of Joel. [Clean 107 next]
    check out nora > and clara and yusuf => asks: Check out Clara Voss from 203; Check out Yusuf Demir from 124
    are 205 and 215 ready > and 118 => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    who arrives today > and tomorrow => says: 18 bookings arrive tomorrow, 37 people.
    how many people arrive tomorrow > and on saturday => says: 15 bookings arrive on Sat 26 Dec, 29 people.
    who arrives today > who leaves > and tomorrow => says: 7 bookings leave tomorrow.
    which rooms are ready > and on floor 2 => says: 7 rooms are clean and free: 204, 207, 210, 216, 221, 223 and 224.
    is anybody arriving after 6 pm > and before noon => lost: I did not understand that. Try it in other words, for example like this.
    how many kings do we have > and two queens => says: Two queens: Two queen beds, sleeps 4. There are 20.
    how much is a king next weekend > and two queens => says: Two queens costs $129.00 a night, $258.00 together from Fri 1 Jan to Sun 3 Jan.
    how much is a king on friday > and for 3 nights => says: King costs $98.00 to $113.00 a night, $324.00 together from Fri 25 Dec to Mon 28 Dec.
    how many bookings came from booking.com this month > and airbnb => says: No night came from Airbnb from Tue 1 Dec to Thu 24 Dec.
    who cleans 118 > and 126 and 205 => says: Joel is cleaning 126 now, ready at 11:45 am. Amira has 205 on the list, ready at 12:30 pm.
    what did elena pay > and tomas => says: Tomas Lindqvist owes $36.00. The bill is $458.00, and $422.00 is paid.
    what did amira clean today > and joel => says: No room that is clean now was cleaned by Joel. Joel has 7 rooms left and should be done at 4:07 pm.
    when will amira be done > and joel => says: Joel has 7 rooms left and should be done at 4:07 pm.
    is amira here > and joel => says: Yes. Joel is here today.
    what is the price for friday > and saturday => says: Prices on Sat 26 Dec.
    why is friday so expensive > and saturday => says: 3 of 3 room types cost more than normal on Sat 26 Dec. 50 of 53 rooms are taken.
    what happened yesterday > and on monday => says: Nothing was changed on Mon 21 Dec.
    who left yesterday > and on tuesday => says: 17 guests left on Tue 22 Dec.
    who came yesterday > and today => says: Nobody has arrived today yet. 8 bookings are still to come.
    how many no shows last week > and this week => says: Everybody came from Mon 21 Dec to Wed 23 Dec.
    who has to pay today > and tomorrow => says: 5 guests leaving tomorrow have $830.00 to pay together.
    who leaves tomorrow and has to pay => says: 5 guests leaving tomorrow have $830.00 to pay together.
    who leaves today and has to pay => says: 2 guests leaving today owe $130.00 together.
    set kings to 120 on friday > and two queens to 140 => asks: Price Two queens on Fri 25 Dec: $140.00
    set kings to 120 on friday > two queens to 140 => lost: I did not understand that. Try it in other words, for example like this.
    set kings to 120 on friday > and on saturday to 130 => asks: Price King on Sat 26 Dec: $130.00
    charge elena 20 for the bar > 30 for lunch => lost: I did not understand that. Try it in other words, for example like this.
    charge elena 20 for the bar > and tomas 30 => asks: Add $30.00 for Bar to the bill of Tomas Lindqvist
    elena paid 50 cash > and 30 by card => asks: Record $30.00 from Elena Ruiz, by card
    elena paid 50 cash > and the rest by card => lost: I did not understand that. Try it in other words, for example like this.
    priya comes at 4 pm > hannah at 5 pm => lost: I did not understand that. Try it in other words, for example like this.
    move elena to 110 > and tomas to 204 => asks: Move Tomas Lindqvist from 209 to 204 (Two queens, same price as booked)
    move elena to 110 > and tomas to 111 => says: 111 is taken by Louis Varga from Wed 23 Dec. [207 instead] [204 instead]
    one more night for elena > and two for tomas => says: 209 is taken by Henrik Santos from Sun 27 Dec. Move one of them first. [2 guests get other rooms, Tomas Lindqvist stays in 209] [209 until Sun 27 Dec, then 110] [Move them to 110 now]
    clean 104 > and floor 2 => says: 6 rooms on floor 2 are on a cleaning list already.
    close 104 until friday > and 105 until saturday => asks: Move Mina Fraser from 105 to 110; Close 105 until Sat 26 Dec: Repair
    tell elena her taxi is here > and tomas that his bill is ready => asks: Send to Tomas Lindqvist: "Hello Tomas. Your bill is ready."
    note for elena: vegan > and for tomas: allergic to nuts => asks: Add a note to Tomas Lindqvist: "Allergic to nuts"
    clean 104 first > then 105 => says: 105 is clean already.
    give 204 to joel > and 205 and 206 => asks: Give 205 to Joel; Give 206 to Joel
    cancel callum > keep 50 => lost: I did not understand that. Try it in other words, for example like this.
    who arrives today > who is the first => says: Mei Tanaka arrives at 1:00 pm, room 215.
    who arrives today > how many are they => lost: I did not understand that. Try it in other words, for example like this.
    who arrives today > are their rooms ready => lost: I did not understand that. Try it in other words, for example like this.
    who arrives today > the last one => lost: I did not understand that. Try it in other words, for example like this.
    set kings to 120 on 25 december > and two queens to 140 => asks: Price Two queens on Fri 25 Dec: $140.00
    how much is a king for 2 nights > and for 3 => says: King costs $98.00 to $113.00 a night, $324.00 together from Thu 24 Dec to Sun 27 Dec.
    is floor 2 done > and 1 => says: Not yet. 9 rooms on floor 1 are still to be cleaned.
    elena comes at 4 pm > and at 5 => says: Elena Ruiz is already here.
    priya comes at 4 pm > and hannah at 5 => asks: Change Hannah Boyd's booking: arriving about 5:00 pm
    priya comes at 4 pm > and hannah at 5 and mei at 6 => lost: I did not understand that. Try it in other words, for example like this.
    close 104 until friday > and 205 => asks: Move Jonah Whitlock from 205 to 221; Close 205 until Fri 25 Dec: Repair
    who arrives today after 6 pm > and after 8 => lost: I did not understand that. Try it in other words, for example like this.
    who leaves today > and pays => lost: I did not understand that. Try it in other words, for example like this.
    how much did we earn last week > and in november => says: $146,793.00 for rooms from Sun 1 Nov to Mon 30 Nov, and $3,629.00 for extras. $173,776.00 was paid in that time.
    who arrives on friday > and leaves => says: 7 bookings leave tomorrow.
    is a king free tonight > and for the weekend => says: Yes. 1 room is free from Fri 25 Dec to Sun 27 Dec, the whole time.
    is a king free tonight > and a corner king tomorrow => says: Yes. 1 room is free tomorrow.
    which rooms are dirty > and clean => lost: Which room do you mean?
    which rooms are dirty > and on floor 2 => says: 6 rooms are dirty or being cleaned: 201, 205, 213, 215, 220 and 227.
    give 204 to joel > and 215 to amira => says: Amira already has 215.
    give 204 to joel > and the rest to amira => lost: I did not understand that. Try it in other words, for example like this.
    charge 109 $20 for the bar > and 209 $30 => asks: Add $30.00 for Bar to the bill of Tomas Lindqvist
    charge 109 $20 for the bar > and 209 => asks: Add $20.00 for Bar to the bill of Tomas Lindqvist
    add 2 beers to elena > and 3 to tomas => lost: I did not understand that. Try it in other words, for example like this.
    note for 109: vegan > and 209: allergic => asks: Add a note to Tomas Lindqvist: "Allergic"
    elena wants to stay until sunday > and tomas until monday => says: 209 is taken by Henrik Santos from Sun 27 Dec. Move one of them first. [Henrik Santos gets room 222, Tomas Lindqvist stays in 209] [209 until Sun 27 Dec, then 222] [Move them to 110 now]
    check in priya > and hannah and mei => says: Room 126 is ready at 11:45 am. Room 215 is ready at 1:30 pm.
    who arrives on friday > and leaves? => says: 7 bookings leave tomorrow.
    who arrived yesterday > and left => says: 8 guests left yesterday.
    how many guests arrive tomorrow > and leave => says: 7 bookings leave tomorrow.
    when does nora leave > and arrive => says: Nora Pelletier arrived on Tue 22 Dec at 3:30 pm.
  `,
  'going on after several orders': `
    charge elena 20 for the bar and nora 30 for the minibar > yes > and tomas 40 => asks: Add $40.00 for Minibar to the bill of Tomas Lindqvist
    check out nora and charge elena 20 for the bar > yes > and tomas 30 => asks: Add $30.00 for Bar to the bill of Tomas Lindqvist
    115 is clean and move elena to 110 > and tomas to 204 => asks: Move Tomas Lindqvist from 209 to 204 (Two queens, same price as booked)
    priya comes at 4 pm and 115 is clean > and 116 => says: 116 is already marked "clean".
    priya comes at 4 pm and 115 is clean > and hannah at 5 pm => asks: Change Hannah Boyd's booking: arriving about 5:00 pm
    who arrives on friday and saturday > and sunday => says: 9 bookings arrive on Sun 27 Dec, 19 people.
    clean 115 and give 205 to joel > and 215 => asks: Give 215 to Joel
    charge elena 20 for the bar and tomas 30 for the minibar > and nora 40 for parking => asks: Add $40.00 for Parking to the bill of Nora Pelletier
    how many queens are free tomorrow for 2 nights > and for 3 => says: 1 room is free from Fri 25 Dec to Mon 28 Dec, the whole time.
    move elena to 110 > and 2 nights => lost: I did not understand that. Try it in other words, for example like this.
    move elena to 110 > and tomas to 204 for 2 nights => drafts: How many people? [1 person] [2 people] [3 people] [4 people]
    charge elena 110 for the bar > and tomas 30 => asks: Add $30.00 for Bar to the bill of Tomas Lindqvist
    charge elena 110 for the bar > and tomas 120 => asks: Add $120.00 for Bar to the bill of Tomas Lindqvist
    priya comes at 4 pm and hannah at 5 pm > yes > and omar at 6 pm => asks: Change Omar Haddad's booking: arriving about 6:00 pm
    close 118 for 2 days > and 204 for 3 => asks: Close 204 until Sun 27 Dec: Repair
    who arrives on friday and saturday => says: 33 bookings arrive from Fri 25 Dec to Sat 26 Dec, 66 people.
    who arrives on friday and saturday > and leaves => says: 20 bookings leave from Fri 25 Dec to Sat 26 Dec.
    elena paid 50 > and tomas 20 in cash => asks: Record $20.00 from Tomas Lindqvist, in cash
    elena paid 50 by card > and tomas 20 in cash => asks: Record $20.00 from Tomas Lindqvist, in cash
    refund elena 24 for the noise > and tomas 30 => asks: Refund $30.00 to Tomas Lindqvist: Noise. The bill gets $30.00 smaller
    note for elena: vegan > and for tomas => asks: Add a note to Tomas Lindqvist: "Vegan"
    tell elena her room is ready > and tomas => asks: Send to Tomas Lindqvist: "Hello Tomas. Your room is ready."
    tell elena her room is ready > and priya too => asks: Send to Priya Nair: "Hello Priya. Your room is ready."
    give elena 10% off > and tomas 20% => asks: Take $91.60 off the bill of Tomas Lindqvist: Goodwill
    raise kings by 10% this weekend > and queens by 5% => asks: Price Two queens on Fri 25 Dec and Sat 26 Dec: $135.00
  `,
  'a few words are enough': `
    extend elena > sunday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    extend elena > monday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    extend elena > the 28th => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    extend elena > december 28 => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    extend elena > tomorrow => says: Elena Ruiz already stays until Sat 26 Dec. [Leave on Fri 25 Dec instead]
    extend elena > 2 => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    book Bo Ek > 25 to 28 => drafts: Which room type? [King] [Two queens]
    book Bo Ek > 25-28 => drafts: Which room type? [King] [Two queens]
    book Bo Ek > friday to monday => drafts: Which room type? [King] [Two queens]
    book Bo Ek > only tonight => drafts: Which room type? [King] [Two queens] [Corner king]
    set the price of king for friday > $150 => asks: Price King on Fri 25 Dec: $150.00
    set the price of king for friday > 150 => asks: Price King on Fri 25 Dec: $150.00
    when does she arrive > priya => says: Priya Nair arrives today at 1:30 pm for 3 nights.
    is it clean > 104 => says: Yes. 104 is free and clean.
    which room does he have > elena => says: Elena Ruiz is in 109, King, …
    why is it closed > 214 => says: 214 is closed from Mon 21 Dec …
    who cleans it > 118 => says: Amira is cleaning 118 now, …
    rename the hotel > Sea View => asks: Change the name to Sea View
    rename the hotel > the minibar and spa => asks: Change the name to The Minibar and Spa
    how much does she owe > elena => says: Elena Ruiz owes $214.00. …
    set the price of king for friday > 10% more => asks: Price King on Fri 25 Dec: $124.00
    set the price of king for friday > 10% => says: More or less? [10% more] [10% less]
    set the price of king for friday > 5% less => asks: Price King on Fri 25 Dec: $107.00
    set the price of king for friday > no => left as it is
    change prices > 10% => says: More or less? [10% more] [10% less]
    remind elena > the bill => asks: Send to Elena Ruiz: "Hello Elena. There is still $214.00 to pay on your bill. Please pay at the front desk before you leave."
    swap bruno finch > yara finch => asks: Swap … to 213 and … to 223
    message dalia brandt > lena brandt => says: What should I write to Lena? [The room is ready] [When the door locks]
  `,
}
describe.each(Object.entries(DIALOGS))('%s', (_, text) => {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  test.each(lines)('%s', async line => {
    const [said = '', want = ''] = line.split(' => ')
    const got = await after(said.split(' > '))
    expect(want.split(' || ').some(w => matches(got, w)) ? want : got).toBe(want)
  })
})
