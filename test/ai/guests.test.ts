// Orders about guests, sentence by sentence. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { wrong } from './kit'

test('moving to a room', () => {
  expect(wrong(`
    Please move Elena to room 110 => does: Move Elena Ruiz from 109 to 110
    could you move Elena Ruiz to 110 => does: Move Elena Ruiz from 109 to 110
    Can you put Mrs Ruiz into 110? => does: Move Elena Ruiz from 109 to 110
    we need to move elena to 110 => offers: Move Elena Ruiz from 109 to 110
    i want to move elena to 110 => offers: Move Elena Ruiz from 109 to 110
    let's move Elena to 110 => does: Move Elena Ruiz from 109 to 110
    shall we give Elena 204? => offers: Move Elena Ruiz from 109 to 204 (Two queens, same price as booked)
    Move 109 into 110 => does: Move Elena Ruiz from 109 to 110
    Move the guest from 109 to 110 => does: Move Elena Ruiz from 109 to 110
    transfer booking {Elena Ruiz} to 110 => does: Move Elena Ruiz from 109 to 110
    Elena goes to 110 => does: Move Elena Ruiz from 109 to 110
    Elena wants 110 => offers: Move Elena Ruiz from 109 to 110
    move 205 from joel to amira => says: Amira already has 205.
    move amira to 110 => lost: Amira works here. I need a guest or a room for that.
  `)).toEqual([])
})

test('another room', () => {
  expect(wrong(`
    Elena would like a quieter room => offers: Move Elena Ruiz from 109 to 210 / I do not know which rooms are quiet. 210 is on floor 2.
    elena needs a bigger room => offers: Move Elena Ruiz from 109 to 204 (Two queens, same price as booked)
    Upgrade Elena to a corner king => chooses: No such room is free for Elena until Sat 26 Dec. These are. [Room 210: King, floor 2] [Room 110: King, floor 1] [Room 207: King, floor 2]
    move elena to a corner king => chooses: No such room is free for Elena until Sat 26 Dec. These are. [Room 210: King, floor 2] [Room 110: King, floor 1] [Room 207: King, floor 2]
    move elena to the top floor => does: Move Elena Ruiz from 109 to 210
    move elena to floor 2 => does: Move Elena Ruiz from 109 to 210
    move elena upstairs => does: Move Elena Ruiz from 109 to 210
    move elena to another king => does: Move Elena Ruiz from 109 to 210
    Find a different room for Tomas => does: Move Tomas Lindqvist from 209 to 110
    upgrade elena => does: Move Elena Ruiz from 109 to 204 (Two queens, same price as booked)
    move priya to a clean room => does: Move Priya Nair from 118 to 204
  `)).toEqual([])
})

test('rooms for bookings that have none', () => {
  expect(wrong(`
    Find room for Nadia Petrov => does: Give Nadia Petrov room 220
    Callum still needs a room => offers: Give Callum Reid room 110
    Assign a room to Callum => does: Give Callum Reid room 110
    give everyone a room => does: Give Callum Reid room 110; Give Nadia Petrov room 220
    place all unassigned guests => does: Give Callum Reid room 110; Give Nadia Petrov room 220
    give rooms to everybody => does: Give Callum Reid room 110; Give Nadia Petrov room 220
    place all bookings without a room => does: Give Callum Reid room 110; Give Nadia Petrov room 220
  `)).toEqual([])
})

test('swapping', () => {
  expect(wrong(`
    swap mei and priya => says: 118 is taken by … from Sun 27 Dec.
    swap the rooms of Mei Tanaka and Hannah Boyd => says: 126 sleeps 2. Mei Tanaka booked for 3 people.
    exchange 215 and 118 => says: 118 is taken by … from Sun 27 Dec.
    let greta and samuel switch rooms => says: 116 is taken by … from Sat 26 Dec.
    swap elena and mei => says: 215 is not clean yet.
  `)).toEqual([])
})

test('rooms that are taken, closed or not clean', () => {
  expect(wrong(`
    put callum in 210 => chooses: 210 is taken by … from Sat 26 Dec. [110 instead] [207 instead] [204 instead]
    put callum in 109 => chooses: 109 is taken by Elena Ruiz from Tue 22 Dec. [110 instead] [207 instead] [204 instead]
    move elena to 209 => chooses: 209 is taken by Tomas Lindqvist from Wed 23 Dec. [210 instead] [110 instead] [207 instead]
    move elena to 122 => chooses: 122 is closed from Mon 21 Dec. [210 instead] [110 instead] [207 instead]
    move elena to 118 => chooses: 118 is taken by Priya Nair from Thu 24 Dec. It should be ready at 11:40 am. [210 instead] [110 instead] [207 instead]
    move greta to 116 => says: Greta Holm already has 116.
    move nora to 110 => says: 110 sleeps 2. Nora Pelletier booked for 3 people.
  `)).toEqual([])
})

test('arriving', () => {
  expect(wrong(`
    check in samuel osei => chooses: Clara Voss is still in 203. [Give them 204] [Give them 110] [They wait for 203]
    Samuel Osei has arrived => chooses: Clara Voss is still in 203. [Give them 204] [Give them 110] [They wait for 203]
    priya is here => chooses: Room 118 is ready at 11:40 am. [Give them 204] [Give them 110] [They wait for 118]
    check in mei => chooses: Room 215 is ready at 1:30 pm. [Give them 204] [They wait for 215]
    check in callum => chooses: Callum Reid arrives on Fri 25 Dec, not today. [Arrive today, 2 nights, in 210, $15.00 less] [Arrive today, 2 nights, $15.00 less] [Arrive today, 3 nights, in 110, $98.00 more]
    Hannah Boyd checked in => chooses: Room 126 is ready at 11:45 am. [Give them 210] [Give them 110] [They wait for 126]
    elena is here => says: Elena Ruiz is already checked in, in 109.
  `)).toEqual([])
})

test('leaving', () => {
  expect(wrong(`
    check Nora out => does: Check out Nora Pelletier from 116
    Check out 116 => does: Check out Nora Pelletier from 116
    check out amara => chooses: Amara Okafor still has $18.00 to pay. [Record $18.00 by card and check out] [Record $18.00 in cash and check out]
    check out ben and nora => chooses: Ben Achter still has $112.00 to pay. [Record $112.00 by card and check out] [Record $112.00 in cash and check out] [Only Nora Pelletier]
    check out elena => chooses: Elena Ruiz still has $214.00 to pay. [Record $214.00 by card and check out] [Record $214.00 in cash and check out]
    Tomas is leaving today => chooses: Tomas Lindqvist still has $36.00 to pay. [Record $36.00 by card and check out] [Record $36.00 in cash and check out]
    nora is checking out now => does: Check out Nora Pelletier from 116
    Yusuf Demir has left => does: Check out Yusuf Demir from 124
    amara wants to leave => chooses: Amara Okafor still has $18.00 to pay. [Record $18.00 by card and check out] [Record $18.00 in cash and check out]
    mark nora as checked out => does: Check out Nora Pelletier from 116
    check out {Elena Ruiz} => chooses: Elena Ruiz still has $214.00 to pay. [Record $214.00 by card and check out] [Record $214.00 in cash and check out]
    116 is empty => offers: Check out Nora Pelletier from 116
    103 is empty => chooses: Amara Okafor still has $18.00 to pay. [Record $18.00 by card and check out] [Record $18.00 in cash and check out]
    109 is empty => chooses: Elena Ruiz is still checked in there, until Sat 26 Dec. [Check out Elena Ruiz]
    104 is empty => says: Nobody is staying in 104.
    103 is still occupied => says: Amara Okafor is in 103, and leaves today.
    nobody is in 109 => chooses: Elena Ruiz is still checked in there, until Sat 26 Dec. [Check out Elena Ruiz]
    218 is empty now => chooses: Ben Achter still has $112.00 to pay. [Record $112.00 by card and check out] [Record $112.00 in cash and check out]
  `)).toEqual([])
})

test('everybody who leaves today', () => {
  expect(wrong(`
    check out everyone who leaves today => offers: Check out Nora Pelletier from 116; Check out Yusuf Demir from 124; Check out Clara Voss from 203 / Amara Okafor and Ben Achter still have to pay.
    check out everybody who leaves today and has paid => offers: Check out Nora Pelletier from 116; Check out Yusuf Demir from 124; Check out Clara Voss from 203 / Amara Okafor and Ben Achter still have to pay.
    check out all guests who have paid => offers: Check out Nora Pelletier from 116; Check out Yusuf Demir from 124; Check out Clara Voss from 203 / Only the guests who leave today. Amara Okafor and Ben Achter still have to pay.
    check out all guests who are leaving today => offers: Check out Nora Pelletier from 116; Check out Yusuf Demir from 124; Check out Clara Voss from 203 / Amara Okafor and Ben Achter still have to pay.
    check out everyone => offers: Check out Nora Pelletier from 116; Check out Yusuf Demir from 124; Check out Clara Voss from 203 / Only the guests who leave today. Amara Okafor and Ben Achter still have to pay.
    check in everyone => lost: That is too much at once. Say who or which room you mean.
    check in everyone who arrives today => lost: That is too much at once. Say who or which room you mean.
    check in everybody who is here => lost: That is too much at once. Say who or which room you mean.
    everyone who leaves today is gone => offers: Check out Nora Pelletier from 116; Check out Yusuf Demir from 124; Check out Clara Voss from 203 / Amara Okafor and Ben Achter still have to pay.
  `)).toEqual([])
})

test('cancelled, or never came', () => {
  expect(wrong(`
    cancel the booking of Nadia => asks: Cancel Nadia Petrov's booking, Sat 26 Dec to Mon 28 Dec. $129.00 already paid is kept, unless you refund it
    Nadia Petrov cancelled => asks: Cancel Nadia Petrov's booking, Sat 26 Dec to Mon 28 Dec. $129.00 already paid is kept, unless you refund it
    nadia wants to cancel her booking => asks: Cancel Nadia Petrov's booking, Sat 26 Dec to Mon 28 Dec. $129.00 already paid is kept, unless you refund it
    cancel Elena => chooses: Elena Ruiz is staying. If they never came, take back the check-in first. [Check out Elena Ruiz] [Take back the check-in, then cancel the booking]
    cancel {Hannah Boyd} => offers: Cancel Hannah Boyd's booking, Thu 24 Dec to Sat 26 Dec. $98.00 already paid is kept, unless you refund it
    cancel booking {Hannah Boyd} => asks: Cancel Hannah Boyd's booking, Thu 24 Dec to Sat 26 Dec. $98.00 already paid is kept, unless you refund it
    Samuel Osei did not come => asks: Mark Samuel Osei as did not come. $112.00 already paid is kept, unless you refund it. They said they come at 7:30 pm.
    mark greta as no-show => asks: Mark Greta Holm as did not come. $112.00 already paid is kept, unless you refund it. They said they come at 6:00 pm.
    priya never showed up => asks: Mark Priya Nair as did not come. They said they come at 1:30 pm.
    callum did not come => chooses: Callum Reid arrives on Fri 25 Dec. [Cancel the booking]
    cancel 9999 => says: There is no booking 9999 here, and no room 9999.
  `)).toEqual([])
})

test('longer and shorter stays', () => {
  expect(wrong(`
    Elena stays another night => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    elena one more night => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    extend Elena by 2 nights => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    Extend Elena's stay until Sunday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    Tomas stays until 29 December => chooses: 209 is taken by … from Sun 27 Dec. Move one of them first. [2 guests get other rooms, Tomas Lindqvist stays in 209] [209 until Sun 27 Dec, then 110] [Move them to 110 now]
    tomas is staying a week longer => chooses: 209 is taken by … from Sun 27 Dec. Move one of them first. [4 guests get other rooms, Tomas Lindqvist stays in 209]
    Tomas leaves tomorrow => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Fri 25 Dec, takes off $226.00
    tomas checks out on saturday => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    elena is leaving a day earlier => asks: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, takes off $113.00
    shorten tomas by one night => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
  `)).toEqual([])
})

test('other dates', () => {
  expect(wrong(`
    Nadia arrives on Sunday instead => asks: Change Nadia Petrov's dates: Sun 27 Dec to Mon 28 Dec, takes off $129.00 / Nadia still leaves on Mon 28 Dec.
    nadia comes one day later => asks: Change Nadia Petrov's dates: Sun 27 Dec to Mon 28 Dec, takes off $129.00 / Nadia still leaves on Mon 28 Dec.
    bring nadia forward one day => asks: Change Nadia Petrov's dates: Fri 25 Dec to Sun 27 Dec, adds $17.00
    postpone callum to 4 january => asks: Change Callum Reid's dates: Mon 4 Jan to Wed 6 Jan, takes off $30.00
    move callum to 8 to 10 january => asks: Change Callum Reid's dates: Fri 8 Jan to Sun 10 Jan, same price
    change callum's dates to 8 - 10 January => asks: Change Callum Reid's dates: Fri 8 Jan to Sun 10 Jan, same price
    Elena Ruiz 8 to 10 january => drafts: Which room type? [King: $226 in total, 8 free] [Two queens: $258 in total, 2 free] [Corner king: $308 in total, 1 free]
    Callum Reid 8 to 10 january => chooses: Callum Reid is booked already, Fri 25 Dec to Sun 27 Dec. [Change the dates: Fri 8 Jan to Sun 10 Jan] [Make another booking: Fri 8 Jan to Sun 10 Jan]
    callum reid from 4 to 6 january => chooses: Callum Reid is booked already, Fri 25 Dec to Sun 27 Dec. [Change the dates: Mon 4 Jan to Wed 6 Jan] [Make another booking: Mon 4 Jan to Wed 6 Jan]
    change the dates of booking {Callum Reid} to Fri 8 Jan to Sun 10 Jan => asks: Change Callum Reid's dates: Fri 8 Jan to Sun 10 Jan, same price
    Ann Lee 8 to 10 january => drafts: Which room type? [King: $226 in total, 8 free] [Two queens: $258 in total, 2 free] [Corner king: $308 in total, 1 free]
    Daniel Reyes 8 to 10 january => drafts: Which room type? [King: $226 in total, 8 free] [Two queens: $258 in total, 2 free] [Corner king: $308 in total, 1 free]
  `)).toEqual([])
})

test('the time of arrival', () => {
  expect(wrong(`
    Mei arrives at 3 pm => does: Change Mei Tanaka's booking: arriving about 3:00 pm
    mei comes at 5 => does: Change Mei Tanaka's booking: arriving about 5:00 pm
    Hannah will be here around 8 => does: Change Hannah Boyd's booking: arriving about 8:00 pm
    hannah is running late, she arrives at 9 pm => does: Change Hannah Boyd's booking: arriving about 9:00 pm
    expect Priya at 2:30 pm => does: Change Priya Nair's booking: arriving about 2:30 pm
    change omar's arrival to 7 pm => does: Change Omar Haddad's booking: arriving about 7:00 pm
    Omar arrives after midnight => does: Change Omar Haddad's booking: arriving about 12:00 am
    priya arrives at 6 pm tomorrow => chooses: Priya Nair arrives on Thu 24 Dec, not on Fri 25 Dec. [Change the arrival to Fri 25 Dec: About 6:00 pm]
    hannah is late and arrives at 9 pm => does: Change Hannah Boyd's booking: arriving about 9:00 pm
    priya arrives at 6 pm in 2031 => lost: I do things right away and not later. Should I do it now? [Change Priya Nair's booking: arriving about 6:00 pm]
  `)).toEqual([])
})

test('how many people', () => {
  expect(wrong(`
    Callum comes with 1 person => says: Callum Reid is already booked for 2 people.
    nadia is 4 people => does: Change Nadia Petrov's booking: 4 people
    elena is 3 people => chooses: 109 sleeps 2. [Room 204, $30.00 more] [Room 204 at the old price] [A second room for 1 person, $211.00]
    there are 2 people in 209 => does: Change Tomas Lindqvist's booking: 2 people
    make nadia 2 people => does: Change Nadia Petrov's booking: 2 people
    one more person for nadia => offers: Change Nadia Petrov's booking: 4 people
    109 is now 3 people => chooses: 109 sleeps 2. [Room 204, $30.00 more] [Room 204 at the old price] [A second room for 1 person, $211.00]
    elena has 3 people => chooses: 109 sleeps 2. [Room 204, $30.00 more] [Room 204 at the old price] [A second room for 1 person, $211.00]
    omar has 4 people => chooses: 227 sleeps 3. [Room 204, $116.00 less] [Room 204 at the old price] [A second room for 1 person, $520.00]
  `)).toEqual([])
})

test('names and contact details', () => {
  expect(wrong(`
    elena's email is elena.ruiz@example.com => says: That would change nothing.
    change the phone number of elena to +1 555 0199 => does: Change the contact details of Elena Ruiz: phone +1 555 0199
    elena's new number is 555 0123 456 => does: Change the contact details of Elena Ruiz: phone 555 0123 456
    the email of priya is priya@example => says: The part after the @ is incomplete, for example hotel.com.
    Rename Callum Reid to Callum Reed => does: Change Callum Reid to Callum Reed
    callum's last name is Reed => does: Change Callum Reid to Callum Reed
    correct mei's surname to Tanaca => does: Change Mei Tanaka to Mei Tanaca
    callum booked through Expedia => says: That booking is already marked as Expedia.
  `)).toEqual([])
})

test('notes and IDs', () => {
  expect(wrong(`
    add a note to elena: allergic to nuts => does: Add a note to Elena Ruiz: "Allergic to nuts"
    note for Priya that she needs a baby bed => does: Add a note to Priya Nair: "She needs a baby bed"
    write a note for 109 wants extra towels => does: Add a note to Elena Ruiz: "Wants extra towels"
    remember that elena likes the quiet side => does: Add a note to Elena Ruiz: "Elena likes the quiet side"
    make a note on callum's booking: comes by train => does: Add a note to Callum Reid: "Comes by train"
    i checked elena's passport => says: The ID of Elena Ruiz is already marked as seen.
    confirm the id of hannah => says: Only a person can confirm an ID. Open the booking and mark it there.
  `)).toEqual([])
})

test('two orders in one sentence', () => {
  expect(wrong(`
    move elena to 110 and check out ben => chooses: Ben Achter still has $112.00 to pay. Nothing was done yet. [Record $112.00 by card and check out] [Record $112.00 in cash and check out]
    move elena to 110 and move nora to 204 => chooses: Nora Pelletier leaves today, so there is no night to move. Nothing was done yet. [They stay until Fri 25 Dec, in 204, $112.00 more]
    move elena to 110 tomorrow => lost: I do things right away and not later. Should I do it now? [Move Elena Ruiz from 109 to 110]
    move elena to 110 in 2 hours => lost: I understood "move elena to 110", but not "in 2 hours". So I did nothing.
  `)).toEqual([])
})

test('the booking of somebody', () => {
  expect(wrong(`
    add a note to the booking of elena: vegan => does: Add a note to Elena Ruiz: "Vegan"
    add a note to the booking of elena => says: What should the note for Elena say?
    move the booking of elena to 110 => does: Move Elena Ruiz from 109 to 110
    cancel the booking of callum => asks: Cancel Callum Reid's booking, Fri 25 Dec to Sun 27 Dec. $226.00 already paid is kept, unless you refund it
    check out the booking of nora => does: Check out Nora Pelletier from 116
    show the booking of elena => opens: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    charge the booking of elena $12 for lunch => asks: Add $12.00 for Lunch to the bill of Elena Ruiz
    cancel the booking for callum => asks: Cancel Callum Reid's booking, Fri 25 Dec to Sun 27 Dec. $226.00 already paid is kept, unless you refund it
    move the booking of 109 to 110 => does: Move Elena Ruiz from 109 to 110
    add a note to the booking for 109: vegan => does: Add a note to Elena Ruiz: "Vegan"
    booking of elena => opens: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    change the booking of elena => says: What should be different for Elena Ruiz: the dates, the room, or how many people come?
    change the booking of elena to 3 people => chooses: 109 sleeps 2. [Room 204, $30.00 more] [Room 204 at the old price] [A second room for 1 person, $211.00]
    add 2 nights to the booking of elena => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    mark the booking of priya as no show => asks: Mark Priya Nair as did not come. They said they come at 1:30 pm.
    move the booking to 110 => lost: Who do you mean?
    details of elena => says: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    booking for elena => drafts: For which nights? [Tonight: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec] [Two nights from today: Thu 24 Dec to Sat 26 Dec]
    the booking of callum reid => opens: Callum Reid arrives tomorrow at 4:00 pm, 2 nights, 2 people, King, no room yet. Everything is paid.
    booking 9999 => says: There is no booking 9999 here, and no room 9999.
  `)).toEqual([])
})

test('a type that the guest has already', () => {
  expect(wrong(`
    change elena to king => chooses: Elena Ruiz already has 109, King. [Room 210: King, floor 2] [Room 110: King, floor 1] [Room 207: King, floor 2]
    move elena to a king => chooses: Elena Ruiz already has 109, King. [Room 210: King, floor 2] [Room 110: King, floor 1] [Room 207: King, floor 2]
    move priya to a king => does: Move Priya Nair from 118 to 110 (King, same price as booked)
    move callum to a king => does: Give Callum Reid room 110
    give elena a king => chooses: Elena Ruiz already has 109, King. [Room 210: King, floor 2] [Room 110: King, floor 1] [Room 207: King, floor 2]
  `)).toEqual([])
})

test('a detail without its new value', () => {
  expect(wrong(`
    change the name of elena => says: Say it like this: Elena's name is ...
    change elena's phone => says: Say it like this: Elena's phone is ...
    update elena's email => says: Say it like this: Elena's email is ...
    change the dates of elena => says: Say it like this: Elena stays until Sunday
    change the arrival time of priya => says: Say it like this: Priya arrives at 5 pm
    change elena's arrival => says: Elena Ruiz is already here.
    change the number of people of elena => says: Say it like this: Elena is 2 people
    change elena's booking => says: What should be different for Elena Ruiz: the dates, the room, or how many people come?
    edit booking {Elena Ruiz} => says: What should be different for Elena Ruiz: the dates, the room, or how many people come?
    change the reservation => lost: Who do you mean?
    change elena => says: What should be different for Elena Ruiz: the dates, the room, or how many people come?
    change 109 => says: What should be different for Elena Ruiz: the dates, the room, or how many people come?
    change the details of elena => says: What should be different for Elena Ruiz: the dates, the room, or how many people come?
    note for elena => says: What should the note for Elena say?
  `)).toEqual([])
})

test('reports that begin like notes', () => {
  expect(wrong(`
    add a note to 109 => says: What should the note for Elena say?
    note 109 vegan => does: Add a note to Elena Ruiz: "Vegan"
    note for 109: is vegan => does: Add a note to Elena Ruiz: "Is vegan"
    note 109 is dirty => offers: Mark 109 as "needs cleaning"
    fyi 109 is dirty => offers: Mark 109 as "needs cleaning"
    note 118 is clean => offers: Mark 118 as "clean"
    remember that 118 is clean => offers: Mark 118 as "clean"
    remember to clean 109 => offers: Mark 109 as "needs cleaning" / 109 is marked clean now.
    do not forget to clean 215 first => offers: Clean 215 next, by Amira
    remember that priya arrives at 6 => offers: Change Priya Nair's booking: arriving about 6:00 pm
    note priya wants a quiet room => does: Add a note to Priya Nair: "Wants a quiet room"
    note elena leaves on friday => offers: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, takes off $113.00
    note that callum comes at 9 pm => offers: Change Callum Reid's booking: arriving about 9:00 pm
    remember elena leaves on friday => offers: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, takes off $113.00
    remember that priya comes with her mother => does: Add a note to Priya Nair: "Priya comes with her mother"
  `)).toEqual([])
})

test('where a note begins', () => {
  expect(wrong(`
    note for 212 elena allergic to nuts => offers: Add a note to …: "Elena allergic to nuts"
    note for nora elena allergic to nuts => offers: Add a note to Nora Pelletier: "Elena allergic to nuts"
    note 212 for elena allergic to nuts => offers: Add a note to …: "For elena allergic to nuts"
    note for elena allergic to nuts => does: Add a note to Elena Ruiz: "Allergic to nuts"
    note for elena: nora is her sister => does: Add a note to Elena Ruiz: "Nora is her sister"
    note for elena: nora pelletier is her sister => does: Add a note to Elena Ruiz: "Nora pelletier is her sister"
    note for elena, she is the sister of nora => does: Add a note to Elena Ruiz: "She is the sister of nora"
    note for elena that nora will pay => does: Add a note to Elena Ruiz: "Nora will pay"
    note for 109: nora will pay => does: Add a note to Elena Ruiz: "Nora will pay"
    note for elena and nora: allergic to nuts => does: Add a note to Elena Ruiz: "Allergic to nuts"; Add a note to Nora Pelletier: "Allergic to nuts"
    note for elena, nora: allergic to nuts => does: Add a note to Elena Ruiz: "Allergic to nuts"; Add a note to Nora Pelletier: "Allergic to nuts"
    note for elena, nora allergic to nuts => offers: Add a note to Elena Ruiz: "Nora allergic to nuts"
    note elena wants a late breakfast => does: Add a note to Elena Ruiz: "Wants a late breakfast"
    note for mei: priya is her friend => does: Add a note to Mei Tanaka: "Priya is her friend"
    add a note to elena: elena likes tea => does: Add a note to Elena Ruiz: "Elena likes tea"
    add a note to elena ruiz: nora pelletier called for her => does: Add a note to Elena Ruiz: "Nora pelletier called for her"
    remember 215 likes tea => does: Add a note to Mei Tanaka: "Mei likes tea"
    remember that priya likes tea => does: Add a note to Priya Nair: "Priya likes tea"
    note for nora pelletier: allergic to nuts => does: Add a note to Nora Pelletier: "Allergic to nuts"
    note for elena and nora that they are sisters => does: Add a note to Elena Ruiz: "They are sisters"; Add a note to Nora Pelletier: "They are sisters"
    note for elena and nora allergic to nuts => offers: Add a note to Elena Ruiz: "Allergic to nuts"; Add a note to Nora Pelletier: "Allergic to nuts"
    remember that elena and nora are sisters => does: Add a note to Elena Ruiz: "Elena and nora are sisters"; Add a note to Nora Pelletier: "Elena and nora are sisters"
    note elena and nora are sisters => does: Add a note to Elena Ruiz: "Elena and nora are sisters"; Add a note to Nora Pelletier: "Elena and nora are sisters"
    note elena nora is her sister => offers: Add a note to Elena Ruiz: "Nora is her sister"
    note for elena elena likes tea => does: Add a note to Elena Ruiz: "Likes tea"
    note for elena and her husband: both vegetarian => says: Nothing was done yet. What should the note for Elena say?
    put a note on 109 and 116: late breakfast => chooses: Which guest do you mean? [Greta Holm: 116, Thu 24 Dec to Sat 26 Dec] [Nora Pelletier: 116, until Thu 24 Dec]
    note for priya and hannah and omar: early arrival => does: Add a note to Priya Nair: "Early arrival"; Add a note to Hannah Boyd: "Early arrival"; Add a note to Omar Haddad: "Early arrival"
    add a note to elena and tell nora the taxi is here => says: Nothing was done yet. What should the note for Elena say?
    note for elena: allergic to nuts and move her to 110 => offers: Add a note to Elena Ruiz: "Allergic to nuts and move her to 110"
    note for elena allergic to nuts and mark 118 clean => offers: Add a note to Elena Ruiz: "Allergic to nuts"; Mark 118 as "clean"
  `)).toEqual([])
})

test('two guests who have not arrived change places', () => {
  expect(wrong(`
    swap bruno finch and yara finch => offers: Swap … to 213 and … to 223
    swap yara finch with bruno finch => offers: Swap … to 223 and … to 213
    bruno finch and yara finch swap rooms => offers: Swap … to 213 and … to 223
    swap 223 and 213 => chooses: Nobody is in 223. [Move Ruth to 223]
    swap keiko duarte and ivana wolfe => says: 117 is taken by … from Sat 26 Dec.
    swap keiko duarte and rosa dubois => says: 221 sleeps 2. … booked for 3 people.
    swap mina with keiko => chooses: Which guest do you mean? […: 128, Fri 25 Dec to Wed 30 Dec] […: 105, Fri 25 Dec to Tue 29 Dec]
    swap callum and mei => says: Callum Reid has no room yet.
    swap elena and wanda duarte => says: … is marked "left".
    swap dalia brandt and wanda duarte => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
  `)).toEqual([])
})

test('a first name and a last name that nobody here has together', () => {
  expect(wrong(`
    check in dalia brandt => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    swap elena and dalia brandt => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    move dalia brandt and elena to 110 => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    message dalia brandt: hello => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    is dalia brandt here => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    dalia brandt's bill => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    bill of dalia brandt => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    note for dalia brandt: vegan => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    tell dalia brandt that dinner is ready => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    tell dalia brandt => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    dalia brandt => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    charge dalia brandt 20 for lunch => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    cancel dalia brandt => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    when does dalia brandt arrive => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    dalia brandt arrives at 5 => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    check in elena, dalia brandt => chooses: I cannot find anybody called …. Do you mean …, … or …? […] […] […]
    dalia brandt is vegan => lost: I did not understand that. Try it in other words, for example like this.
    tell elena kelly is here => chooses: Nothing was done yet. What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    dalia => chooses: Which guest do you mean? […: 127, Fri 25 Dec to Sat 26 Dec] […: 219, until Sat 26 Dec]
  `)).toEqual([])
})

test('where a note begins, and rooms that are opened', () => {
  expect(wrong(`
    note elena => says: What should the note for Elena say?
    note elena: vegan => does: Add a note to Elena Ruiz: "Vegan"
    note elena: vegan, for tomas: early breakfast => offers: Add a note to Elena Ruiz: "Vegan, for tomas: early breakfast"
    note for elena that says: vegan => does: Add a note to Elena Ruiz: "Vegan"
    note for elena that says vegan => does: Add a note to Elena Ruiz: "Vegan"
    add a note for elena with the text: vegan => does: Add a note to Elena Ruiz: "Vegan"
    note for elena and nora that says: vegan => does: Add a note to Elena Ruiz: "Vegan"; Add a note to Nora Pelletier: "Vegan"
    note 109: dirty => offers: Mark 109 as "needs cleaning"
    note 109 dirty => offers: Mark 109 as "needs cleaning"
    note 109 => opens: Elena Ruiz is in 109 until Sat 26 Dec. … comes on Mon 28 Dec.
    note 109: broken lamp => offers: Tell the front desk about 109: Broken lamp / [Close 109 until Fri 25 Dec]
    note garcia => lost: I cannot find anybody called Garcia.
    has she been here before, tomas => says: I know of no stay before this one.
    open 109 => opens: Elena Ruiz is in 109 until Sat 26 Dec. … comes on Mon 28 Dec.
    open room 109 please => opens: Elena Ruiz is in 109 until Sat 26 Dec. … comes on Mon 28 Dec.
    open 109 again => says: 109 is not closed.
    open 109 and 110 => says: 109 and 110 are not closed.
    can you open 109 => opens: Elena Ruiz is in 109 until Sat 26 Dec. … comes on Mon 28 Dec.
    open 214 => does: Open 214 again and have it cleaned
  `)).toEqual([])
})
