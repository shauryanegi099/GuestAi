// Everyday words for every job, the way people at a front desk say them. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { wrong } from './kit'

test('what has to work', () => {
  expect(wrong(`
    joel is ill today => asks: Mark Joel as not here today, and give 7 rooms to Amira
    Tom is ill today => chooses: I cannot find a colleague called Tom. [Amira: Housekeeping] [Joel: Housekeeping]
    Callum is already here and waits => chooses: Callum Reid arrives on Fri 25 Dec, not today. [Arrive today, 2 nights, in …, $15.00 less] [Arrive today, 2 nights, $15.00 less] [Arrive today, 3 nights, in …, $98.00 more]
    swap 204 and 207 => says: … has 204 from Tue 29 Dec, and … has 207 from Tue 29 Dec. 207 is taken by … from Wed 30 Dec.
    swap 109 and 209 => asks: Swap Elena Ruiz to 209 and Tomas Lindqvist to 109. Both rooms need cleaning before the other guest goes in.
    open 126 on Friday already => says: 126 is not closed.
    open 122 on Friday already => does: Open 122 on Fri 25 Dec already, instead of Mon 11 Jan
    what is still unpaid? => says: 19 guests owe $4,545.00 together. Ben Achter: 218, $112.00, leaves today Amara Okafor: 103, $18.00, leaves today …: 101, $402.00, leaves tomorrow …: 128, $284.00, leaves tomorrow …: 206, $34.00, leaves tomorrow …: 112, $12.00, leaves tomorrow …: 107, $407.00, leaves on Sat 26 Dec …: 219, $362.00, leaves on Sat 26 Dec +11
    who should have left? => says: Nobody yet. 5 bookings still have time to leave today. Amara Okafor: 103, until 12:00 pm Nora Pelletier: 116, until 12:00 pm Yusuf Demir: 124, until 12:00 pm Clara Voss: 203, until 12:00 pm Ben Achter: 218, until 12:00 pm
    the lamp in 118 is broken => offers: Tell the front desk about 118: The lamp is broken / [Close 118 until Fri 25 Dec]
    that is repaired => chooses: Nothing is reported as broken. Which room is it about? [Open 122 again: Bathroom refit] [Open 214 again: Bathroom refit] [Open 226 again: Bathroom refit]
    change the price of this booking to 90 a night (looking at Elena Ruiz) => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    she leaves at 2 pm tomorrow, that is fine (looking at Elena Ruiz) => asks: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, takes off $113.00; Change Elena Ruiz's booking: leaving by 2:00 pm
    he was checked in by mistake (looking at Tomas Lindqvist) => asks: Take back the check-in of Tomas Lindqvist to 209. The room has to be cleaned. Tomas Lindqvist was checked in on Wed 23 Dec. If they were really here, check them out instead.
    how long until 205 is ready? => says: 205 should be ready at 12:30 pm, in 1 hour and 10 minutes.
    who cleans 118? => says: Amira is cleaning 118 now, ready at 11:40 am.
    do 118 first => says: 118 is already being cleaned.
    do 215 first => does: Clean 215 next, by Amira
    she wants to leave a day early and not pay for it (looking at Elena Ruiz) => offers: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, takes off $113.00
    cancel it but keep 50 (looking at Priya Nair) => asks: Cancel Priya Nair's booking, Thu 24 Dec to Sun 27 Dec. They still owe $50.00
    clean only every third day from now on => says: That would change nothing.
    clean only every second day from now on => asks: Change cleaning during a stay to every 2 days
  `)).toEqual([])
})

test('somebody waits, or gets a key', () => {
  expect(wrong(`
    hannah is waiting => does: Let Hannah Boyd wait for 126
    jonah is here and waits => does: Let Jonah Whitlock wait for 205
    samuel and hannah are waiting => does: Let Samuel Osei wait for 203, and clean it first; Let Hannah Boyd wait for 126
    omar is waiting in the bar for his room => does: Let Omar Haddad wait for 227, and clean it first
    let greta wait => does: Let Greta Holm wait for 116, and clean it first
    hannah went for a walk => says: Hannah Boyd is not marked as waiting.
    priya is no longer waiting => says: Priya Nair is not marked as waiting.
    hannah is at the desk => chooses: Room 126 is ready at 11:45 am. [Give them 210] [Give them 110] [They wait for 126]
    greta is in the lobby => chooses: Nora Pelletier is still in 116. [Give them 204] [Give them 210] [They wait for 116]
    greta holm is here, her room is not ready => chooses: Nora Pelletier is still in 116. Nothing was done yet. [Give them 204] [Give them 210] [They wait for 116]
    jonah whitlock has arrived early => chooses: Room 205 is ready at 12:30 pm. [Give them 221] [Give them 223] [They wait for 205]
    give jonah his key => chooses: Room 205 is ready at 12:30 pm. [Give them 221] [Give them 223] [They wait for 205]
    hand mei the key => chooses: Room 215 is ready at 1:30 pm. [Give them 204] [They wait for 215]
    give elena the key => lost: I did not understand that. Try it in other words, for example like this.
    elena is waiting => says: Elena Ruiz is marked "staying".
  `)).toEqual([])
})

test('a check-in by mistake', () => {
  expect(wrong(`
    nora was never here => asks: Take back the check-in of Nora Pelletier to 116. The room has to be cleaned. Nora Pelletier was checked in on Tue 22 Dec. If they were really here, check them out instead.
    nora never came, take the check-in back => asks: Take back the check-in of Nora Pelletier to 116. The room has to be cleaned. Nora Pelletier was checked in on Tue 22 Dec. If they were really here, check them out instead.
    elena was checked in by mistake => asks: Take back the check-in of Elena Ruiz to 109. The room has to be cleaned. Elena Ruiz was checked in on Tue 22 Dec. If they were really here, check them out instead.
    elena was checked in too early => asks: Take back the check-in of Elena Ruiz to 109. The room has to be cleaned. Elena Ruiz was checked in on Tue 22 Dec. If they were really here, check them out instead.
    i checked in elena by mistake => asks: Take back the check-in of Elena Ruiz to 109. The room has to be cleaned. Elena Ruiz was checked in on Tue 22 Dec. If they were really here, check them out instead.
    we checked tomas in by accident => asks: Take back the check-in of Tomas Lindqvist to 209. The room has to be cleaned. Tomas Lindqvist was checked in on Wed 23 Dec. If they were really here, check them out instead.
    take the check-in of tomas back => asks: Take back the check-in of Tomas Lindqvist to 209. The room has to be cleaned. Tomas Lindqvist was checked in on Wed 23 Dec. If they were really here, check them out instead.
    undo the check-in of tomas => asks: Take back the check-in of Tomas Lindqvist to 209. The room has to be cleaned. Tomas Lindqvist was checked in on Wed 23 Dec. If they were really here, check them out instead.
    the check-in of elena was a mistake => asks: Take back the check-in of Elena Ruiz to 109. The room has to be cleaned. Elena Ruiz was checked in on Tue 22 Dec. If they were really here, check them out instead.
    elena never got a key => asks: Take back the check-in of Elena Ruiz to 109. The room has to be cleaned. Elena Ruiz was checked in on Tue 22 Dec. If they were really here, check them out instead.
    tomas is not here after all => offers: Take back the check-in of Tomas Lindqvist to 209. The room has to be cleaned. Tomas Lindqvist was checked in on Wed 23 Dec. If they were really here, check them out instead.
  `)).toEqual([])
})

test('leaving without paying, or somebody else pays', () => {
  expect(wrong(`
    check out ben, the company pays => asks: Check out Ben Achter from 218, leaving without paying $112.00: The company pays
    check out ben without paying because the company pays => asks: Check out Ben Achter from 218, leaving without paying $112.00: the company pays
    let ben go without paying => asks: Check out Ben Achter from 218, leaving without paying $112.00: No reason was given / It would help to say why.
    check out amara even though she has not paid => asks: Check out Amara Okafor from 103, leaving without paying $18.00: No reason was given / It would help to say why.
    ben leaves without paying, his firm pays => asks: Check out Ben Achter from 218, leaving without paying $112.00: His firm pays
    check out ben without paying, the bill goes to his company => asks: Check out Ben Achter from 218, leaving without paying $112.00: The bill goes to his company
    nora leaves today without paying for the unused nights => does: Check out Nora Pelletier from 116
  `)).toEqual([])
})

test('leaving early, and what happens to the bill', () => {
  expect(wrong(`
    tomas leaves a day early => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early and pays for it anyway => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early and pays for everything => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early and still pays for all nights => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early and has to pay the full price => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early but he pays for the whole stay => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early, he pays for the unused night => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early and the bill stays the same => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves one day earlier, the bill stays the same => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early without a refund => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early, no refund => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early and keep the unused night on the bill => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early and charge him for the last night => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early but charge everything => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, the bill stays the same
    tomas leaves a day early and does not pay for it => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early and does not want to pay for that night => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early and should not pay for the last night => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early without paying for the unused night => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early and refund the unused night => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early and remove the unused night => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early and only pays for the nights he slept here => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early, he does not have to pay for the last night => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early and the bill gets smaller => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early and don't charge him for that night => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves a day early and he must not pay for the rest => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Sat 26 Dec, takes off $113.00
    tomas leaves two days early, take off the unused nights => asks: Change Tomas Lindqvist's dates: Wed 23 Dec to Fri 25 Dec, takes off $226.00
    tomas leaves today and pays for everything => chooses: Tomas Lindqvist still has $36.00 to pay. [Record $36.00 by card and check out] [Record $36.00 in cash and check out]
    tomas leaves today without paying for the unused nights => asks: Check out Tomas Lindqvist from 209, 3 nights early. The bill gets $324.00 smaller. The hotel still has $288.00 to give back to Tomas Lindqvist.
    tomas leaves today and does not pay for the rest => asks: Check out Tomas Lindqvist from 209, 3 nights early. The bill gets $324.00 smaller. The hotel still has $288.00 to give back to Tomas Lindqvist.
    tomas leaves today, the bill stays the same => chooses: Tomas Lindqvist still has $36.00 to pay. [Record $36.00 by card and check out] [Record $36.00 in cash and check out]
    tomas leaves today without paying => asks: Check out Tomas Lindqvist from 209, 3 nights early. The bill stays the same. They leave without paying $36.00: No reason was given / It would help to say why.
    check out tomas and refund the unused nights => asks: Check out Tomas Lindqvist from 209, 3 nights early. The bill gets $324.00 smaller. The hotel still has $288.00 to give back to Tomas Lindqvist.
    check out tomas, he pays for all nights => chooses: Tomas Lindqvist still has $36.00 to pay. [Record $36.00 by card and check out] [Record $36.00 in cash and check out]
    check out tomas and do not charge the unused nights => asks: Check out Tomas Lindqvist from 209, 3 nights early. The bill gets $324.00 smaller. The hotel still has $288.00 to give back to Tomas Lindqvist.
    check out tomas without a refund => chooses: Tomas Lindqvist still has $36.00 to pay. [Record $36.00 by card and check out] [Record $36.00 in cash and check out]
    elena checks out today and does not pay for the other nights => chooses: Without those nights, Elena Ruiz still has $3.00 to pay. [Record $3.00 by card and check out] [Record $3.00 in cash and check out]
    elena leaves today, she pays for all nights => chooses: Elena Ruiz still has $214.00 to pay. [Record $214.00 by card and check out] [Record $214.00 in cash and check out]
    elena goes home today and pays for everything => chooses: Elena Ruiz still has $214.00 to pay. [Record $214.00 by card and check out] [Record $214.00 in cash and check out]
    elena goes home a day early => asks: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, takes off $113.00
  `)).toEqual([])
})

test('longer, later, earlier', () => {
  expect(wrong(`
    elena stays one more night => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    elena stays one more week => chooses: 109 is taken by … from Mon 28 Dec. Move one of them first. [3 guests get other rooms, Elena Ruiz stays in 109] [Only until Mon 28 Dec]
    elena stays another week => chooses: 109 is taken by … from Mon 28 Dec. Move one of them first. [3 guests get other rooms, Elena Ruiz stays in 109] [Only until Mon 28 Dec]
    elena stays 2 weeks longer => chooses: 109 is taken by … from Mon 28 Dec. Move one of them first. [4 guests get other rooms, Elena Ruiz stays in 109] [Only until Mon 28 Dec]
    elena wants another 2 days => offers: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    callum stays one more week => says: No room of the type King would be left for Callum Reid on Sat 2 Jan.
    callum comes today already => asks: Change Callum Reid's dates: Thu 24 Dec to Sun 27 Dec, adds $98.00 / Callum still leaves on Sun 27 Dec.
    callum is here a day early => chooses: Callum Reid arrives on Fri 25 Dec, not today. [Arrive today, 2 nights, in …, $15.00 less] [Arrive today, 2 nights, $15.00 less] [Arrive today, 3 nights, in …, $98.00 more]
    callum is already here => chooses: Callum Reid arrives on Fri 25 Dec, not today. [Arrive today, 2 nights, in …, $15.00 less] [Arrive today, 2 nights, $15.00 less] [Arrive today, 3 nights, in …, $98.00 more]
    callum comes a day later => asks: Change Callum Reid's dates: Sat 26 Dec to Sun 27 Dec, takes off $113.00 / Callum still leaves on Sun 27 Dec.
    callum arrives a day early => asks: Change Callum Reid's dates: Thu 24 Dec to Sun 27 Dec, adds $98.00 / Callum still leaves on Sun 27 Dec.
    nadia comes a day later => asks: Change Nadia Petrov's dates: Sun 27 Dec to Mon 28 Dec, takes off $129.00 / Nadia still leaves on Mon 28 Dec.
    nadia arrives a day early => asks: Change Nadia Petrov's dates: Fri 25 Dec to Mon 28 Dec, adds $129.00 / Nadia still leaves on Mon 28 Dec.
    priya comes tomorrow instead => asks: Change Priya Nair's dates: Fri 25 Dec to Sun 27 Dec, takes off $112.00 / Priya still leaves on Sun 27 Dec.
    greta comes a day later => asks: Change Greta Holm's dates: Fri 25 Dec to Sat 26 Dec, takes off $112.00 / Greta still leaves on Sat 26 Dec.
    postpone callum by a day => asks: Change Callum Reid's dates: Sat 26 Dec to Mon 28 Dec, takes off $15.00
    bring callum forward by a day => asks: Change Callum Reid's dates: Thu 24 Dec to Sat 26 Dec, takes off $15.00
    push nadia back by two days => asks: Change Nadia Petrov's dates: Mon 28 Dec to Wed 30 Dec, takes off $17.00
    elena may leave at 2 pm => offers: Change Elena Ruiz's booking: leaving by 2:00 pm / Elena Ruiz leaves on Sat 26 Dec.
    elena leaves at 2 pm => offers: Change Elena Ruiz's booking: leaving by 2:00 pm / Elena Ruiz leaves on Sat 26 Dec.
    nora can stay until 2 pm => does: Change Nora Pelletier's booking: leaving by 2:00 pm
    nora may leave at half past one => offers: Change Nora Pelletier's booking: leaving by 1:30 pm
    nora leaves at the usual time => says: That would change nothing.
    ben gets a late checkout until 3 => offers: Change Ben Achter's booking: leaving by 3:00 pm
  `)).toEqual([])
})

test('bringing somebody back', () => {
  expect(wrong(`
    bring edith ibarra back => asks: Bring back …'s booking, Fri 25 Dec to Sun 27 Dec, without a room, with $226.00 to pay
    bring back edith ibarra => asks: Bring back …'s booking, Fri 25 Dec to Sun 27 Dec, without a room, with $226.00 to pay
    walter kaya comes after all => chooses: Corner king is full on Sat 2 Jan. [Bring it back, in …] [Bring it back, in …]
    walter kaya is coming after all => chooses: Corner king is full on Sat 2 Jan. [Bring it back, in …] [Bring it back, in …]
    reactivate the booking of walter kaya => chooses: Corner king is full on Sat 2 Jan. [Bring it back, in …] [Bring it back, in …]
    simon thorne is here after all => chooses: … is already marked "did not come". …'s nights are over. Let them begin today, or make a new booking. [Let their nights begin today, in …] [Let their nights begin today, in …] [Let their nights begin today]
    simon thorne finally arrived => chooses: … is already marked "did not come". …'s nights are over. Let them begin today, or make a new booking. [Let their nights begin today, in …] [Let their nights begin today, in …] [Let their nights begin today]
    simon thorne is here => chooses: … is already marked "did not come". …'s nights are over. Let them begin today, or make a new booking. [Let their nights begin today, in …] [Let their nights begin today, in …] [Let their nights begin today]
    bring simon thorne back => chooses: …'s nights are over. Let them begin today, or make a new booking. [Let their nights begin today, in …] [Let their nights begin today, in …] [Let their nights begin today, in …]
    undo the no show of simon thorne => chooses: …'s nights are over. Let them begin today, or make a new booking. [Let their nights begin today, in …] [Let their nights begin today, in …] [Let their nights begin today, in …]
    undo the check-out of nora => lost: I cannot find that among the last changes. The record shows everything.
  `)).toEqual([])
})

test('other rooms, and two guests who change places', () => {
  expect(wrong(`
    move elena to 204 at the new price => asks: Move Elena Ruiz from 109 to 204 (Two queens, adds $30.00)
    move elena to 204, same price => does: Move Elena Ruiz from 109 to 204 (Two queens, same price as booked)
    move elena to 204 and charge the difference => asks: Move Elena Ruiz from 109 to 204 (Two queens, adds $30.00)
    move priya to 110 for the same price => does: Move Priya Nair from 118 to 110 (King, same price as booked)
    move priya to a corner king for the new price => chooses: No such room is free for Priya until Sun 27 Dec. These are. [Room 204: Two queens, floor 2] [Room 110: King, floor 1] [Room 207: King, floor 2]
    upgrade elena to a corner king for free => chooses: No such room is free for Elena until Sat 26 Dec. These are. [Room 210: King, floor 2] [Room 110: King, floor 1] [Room 207: King, floor 2]
    upgrade elena to a corner king and charge the new price => chooses: No such room is free for Elena until Sat 26 Dec. These are. [Room 210: King, floor 2] [Room 110: King, floor 1] [Room 207: King, floor 2]
    change rooms between elena and tomas => asks: Swap Elena Ruiz to 209 and Tomas Lindqvist to 109. Both rooms need cleaning before the other guest goes in.
    elena and tomas want to swap rooms => offers: Swap Elena Ruiz to 209 and Tomas Lindqvist to 109. Both rooms need cleaning before the other guest goes in.
    swap elena and tomas => asks: Swap Elena Ruiz to 209 and Tomas Lindqvist to 109. Both rooms need cleaning before the other guest goes in.
    put elena in 209 and tomas in 109 => asks: Swap Elena Ruiz to 209 and Tomas Lindqvist to 109. Both rooms need cleaning before the other guest goes in.
    swap greta and hannah => offers: Swap Greta Holm to 126 and Hannah Boyd to 116
  `)).toEqual([])
})

test('cancelled, or never came', () => {
  expect(wrong(`
    cancel priya and keep 50 => asks: Cancel Priya Nair's booking, Thu 24 Dec to Sun 27 Dec. They still owe $50.00
    cancel priya, she pays one night => asks: Cancel Priya Nair's booking, Thu 24 Dec to Sun 27 Dec. They still owe $112.00
    cancel priya without a fee => asks: Cancel Priya Nair's booking, Thu 24 Dec to Sun 27 Dec
    priya did not come, charge one night => asks: Mark Priya Nair as did not come. They still owe $112.00. They said they come at 1:30 pm.
    priya did not come and pays nothing => asks: Mark Priya Nair as did not come. They said they come at 1:30 pm.
    cancel callum but keep the first night => asks: Cancel Callum Reid's booking, Fri 25 Dec to Sun 27 Dec. $113.00 goes back to them, $113.00 is kept
    cancel callum and give everything back => asks: Cancel Callum Reid's booking, Fri 25 Dec to Sun 27 Dec. $226.00 goes back to them; Refund $226.00 to Callum Reid (cancelled, from Fri 25 Dec): Cancelled booking
  `)).toEqual([])
})

test('what is written down about a booking and a guest', () => {
  expect(wrong(`
    callum booked for 2 people => says: Callum Reid is already booked for 2 people.
    priya brings one more person => offers: Change Priya Nair's booking: 3 people
    make it 2 people for priya => says: Priya Nair is already booked for 2 people.
    priya arrives at 14:30 => does: Change Priya Nair's booking: arriving about 2:30 pm
    priya arrives at half past two => does: Change Priya Nair's booking: arriving about 2:30 pm
    priya comes around 10 at night => does: Change Priya Nair's booking: arriving about 10:00 pm
    hannah comes at 5 pm => does: Change Hannah Boyd's booking: arriving about 5:00 pm
    callum came through a travel agent => does: Change Callum Reid's booking: booked through Travel agent
    priya booked directly on our website => does: Change Priya Nair's booking: booked through Hotel website
    jonahs phone is +1 555 0199 => does: Change the contact details of Jonah Whitlock: phone +1 555 0199
    callum has a new email callum@example.net => does: Change the contact details of Callum Reid: email callum@example.net
    elena is called elena ruiz garcia => does: Change Elena Ruiz to Elena Ruiz Garcia
    callum's surname is reed, not reid => does: Change Callum Reid to Callum Reed
    note for elena: she is allergic to nuts => does: Add a note to Elena Ruiz: "She is allergic to nuts"
    write down that tomas needs a cot => does: Add a note to Tomas Lindqvist: "Tomas needs a cot"
    add to elena's notes that she likes the window side => does: Add a note to Elena Ruiz: "She likes the window side"
    priya is coming with her sister => says: Priya Nair is already booked for 2 people.
    elena is vegan => lost: I cannot do that myself, but I can keep it as a note for Elena Ruiz. [Write the note: Elena is vegan]
  `)).toEqual([])
})

test('only a person does these', () => {
  expect(wrong(`
    delete elena's data => says: Removing personal details is for good, so only a manager can do it. It is in the booking of Elena Ruiz.
    forget elena ruiz => says: Removing personal details is for good, so only a manager can do it. It is in the booking of Elena Ruiz.
    delete the conversation with oscar doyle => chooses: Removing a conversation is for good, so only a manager can do it. This is the one with Oscar Doyle. [Mark it as done]
    add amira as a cleaner => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
    remove marco from the team => says: Only a person can change who may do what, so I leave that to you. You find the team in the settings.
    make marco a manager => says: Only a person can change who may do what, so I leave that to you. You find the team in the settings.
    marco forgot his password => says: Only a person can change who may do what, so I leave that to you. You find the team in the settings.
    elena showed her passport => says: The ID of Elena Ruiz is already marked as seen.
    the passport of hannah is checked => says: Only a person can confirm an ID. Open the booking and mark it there.
    hannah showed her id => says: Only a person can confirm an ID. Open the booking and mark it there.
    start the new day => says: A new hotel day starts by itself at 4:00 am. Nothing has to be done.
    let guest ai cancel bookings without asking => says: "Cancel a booking" always waits for a yes. Nobody can change that.
    make the building larger => says: Only a person can change the building, so I leave that to you. You can draw it in the settings.
    add a third floor => says: Only a person can change the building, so I leave that to you. You can draw it in the settings.
    bring my bookings over from cloudbeds => says: Only a person can bring bookings over from another program, so I leave that to you. It is in the settings, and takes a few minutes.
    how do we switch from cloudbeds => says: Only a person can bring bookings over from another program, so I leave that to you. It is in the settings, and takes a few minutes.
    import our reservations => says: Only a person can bring bookings over from another program, so I leave that to you. It is in the settings, and takes a few minutes.
  `)).toEqual([])
})

test('cleaning', () => {
  expect(wrong(`
    clean 215 now => chooses: 215 is on the list of Amira and should be ready at 1:30 pm. [Clean 215 next]
    start cleaning 215 => chooses: Amira is still cleaning 118. Finish it first. [118 is clean, start 215]
    amira started on 215 => chooses: Amira is still cleaning 118. Finish it first. [118 is clean, start 215]
    215 is being cleaned => chooses: Amira is still cleaning 118. Finish it first. [118 is clean, start 215]
    215 is finished => does: Mark 215 as "clean"
    i am done with 215 => does: Mark 215 as "clean"
    215 is spotless => does: Mark 215 as "clean"
    118 was checked => offers: Mark 118 as "clean"; Mark 118 as "clean and checked"
    118 passed the check => offers: Mark 118 as "clean"; Mark 118 as "clean and checked"
    119 has to be cleaned again => does: Mark 119 as "needs cleaning"
    119 needs a new clean => does: Mark 119 as "needs cleaning"
    please have 119 cleaned => offers: Mark 119 as "needs cleaning" / 119 is marked clean now.
    send somebody to clean 119 => offers: Mark 119 as "needs cleaning" / 119 is marked clean now.
    send somebody to 109 => lost: I cannot do that myself, but I can keep it as a note for Elena Ruiz. [Write the note: Send somebody to 109]
    126 has to be clean by 2 => says: 126 should be ready at 11:45 am.
    clean 215 before noon => offers: Clean 215 next, by Amira / Cleaned next, 215 is ready at 12:40 pm, not by 12:00 pm.
    clean 220 before 215 => says: 220 and 215 are not on the same list.
    215 is urgent => does: Clean 215 next, by Amira
    215 has priority => does: Clean 215 next, by Amira
    hurry up with 215 => does: Clean 215 next, by Amira
    220 can wait => chooses: A room cannot wait on the list. Say which one comes first, or take it off. [Take 220 off the list]
    109 wants its room cleaned => offers: Mark 109 as "needs cleaning"
    elena wants no cleaning today => offers: Turn on do not disturb for 109 / It stays on until somebody turns it off.
    elena does not want to be disturbed => does: Turn on do not disturb for 109
    109 has the do not disturb sign on the door => does: Turn on do not disturb for 109
    do not disturb 109 today => does: Turn on do not disturb for 109
    212 can be cleaned again => offers: Turn off do not disturb for 212
    212 does not want to be cleaned => says: Do not disturb is already on for 212.
  `)).toEqual([])
})

test('who cleans what', () => {
  expect(wrong(`
    give 119 to amira => does: Give 119 to Amira
    amira should clean 119 => does: Give 119 to Amira
    amira does 119 => does: Give 119 to Amira
    let joel clean 215 instead of amira => does: Give 215 to Joel
    let joel clean 119 instead of amira => says: 119 is on no cleaning list, not of Amira.
    take 215 away from amira => does: Take 215 off the cleaning lists
    nobody should clean 215 => does: Take 215 off the cleaning lists
    share the rooms of amira with joel => offers: Give 103 to Amira; Give 124 to Joel; Give 218 to Amira; Give 201 to Joel / Then Amira is done at 5:22 pm and Joel is done at 5:25 pm. Cleaning ends at 5:00 pm, so it is too much for today.
    split the rooms between amira and joel => offers: Give 103 to Amira; Give 124 to Joel; Give 218 to Amira; Give 201 to Joel / Then Amira is done at 5:22 pm and Joel is done at 5:25 pm. Cleaning ends at 5:00 pm, so it is too much for today.
    divide the rooms among the cleaners => offers: Give 103 to Amira; Give 124 to Joel; Give 218 to Amira; Give 201 to Joel / Then Amira is done at 5:22 pm and Joel is done at 5:25 pm. Cleaning ends at 5:00 pm, so it is too much for today.
    make the lists even => offers: Give 103 to Amira; Give 124 to Joel; Give 218 to Amira; Give 201 to Joel / Then Amira is done at 5:22 pm and Joel is done at 5:25 pm. Cleaning ends at 5:00 pm, so it is too much for today.
    joel takes over from amira => does: Give 205 to Joel; Give 215 to Joel; Give 116 to Joel; Give 101 to Joel; Give 115 to Joel; Give 201 to Joel
    joel is not coming today => asks: Mark Joel as not here today, and give 7 rooms to Amira
    joel did not come to work today => asks: Mark Joel as not here today, and give 7 rooms to Amira
    amira called in sick => asks: Mark Amira as not here today, and give 7 rooms to Joel
    joel has the day off => asks: Mark Joel as not here today, and give 7 rooms to Amira
    joel is on holiday today => asks: Mark Joel as not here today, and give 7 rooms to Amira
    joel goes home now => asks: Mark Joel as not here today, and give 7 rooms to Amira
    joel is back => says: Joel is already marked as here today.
    amira is feeling better and is back => says: Amira is already marked as here today.
    joel is sick tomorrow => says: I can only write down who is here today. Say it again on Fri 25 Dec, and I share out the rooms of Joel.
    who is ill today => says: Nobody is away. Amira and Joel clean today. Amira: 7 rooms, done at 3:50 pm Joel: 7 rooms, done at 4:07 pm
    amira works only until noon => says: I only know who is here today, not from when until when.
  `)).toEqual([])
})

test('closed and open rooms', () => {
  expect(wrong(`
    close 104 for a week => offers: Move … from 104 to 204; Move … from 104 to 213; Move … from 104 to 117; Close 104 until Thu 31 Dec: Repair
    close 104 and 105 until monday because of painting => offers: Move … from 104 to 204; Close 104 until Mon 28 Dec: Painting; Move … from 105 to 110; Close 105 until Mon 28 Dec: Painting
    104 is out of order until friday => offers: Close 104 until Fri 25 Dec: Repair
    block 104 tomorrow => offers: Move … from 104 to 204; Close 104 from Fri 25 Dec until Sat 26 Dec: Repair
    104 has a water leak, close it until sunday => offers: Move … from 104 to 204; Close 104 until Sun 27 Dec: Water leak / [Only write it down]
    the shower in 104 leaks, so close it until sunday => offers: Move … from 104 to 204; Close 104 until Sun 27 Dec: Shower leaks / [Only write it down]
    we need 104 for storage until friday => offers: Close 104 until Fri 25 Dec: Storage
    122 is ready again => does: Open 122 again and have it cleaned
    the refit of 122 is finished => does: Open 122 again and have it cleaned
    everything is repaired in 122 => offers: Open 122 again and have it cleaned
    open 122 and it is clean => does: Open 122 again, clean and ready
    open 122, it is clean already => does: Open 122 again, clean and ready
    122 can be sold from friday => does: Open 122 on Fri 25 Dec already, instead of Mon 11 Jan
    122 opens on friday => does: Open 122 on Fri 25 Dec already, instead of Mon 11 Jan
    122 opens on 5 january instead => does: Open 122 on Tue 5 Jan already, instead of Mon 11 Jan
    open 122 a week earlier => does: Open 122 on Mon 4 Jan already, instead of Mon 11 Jan
    the refit in 122 is finished on 2 january => does: Open 122 on Sat 2 Jan already, instead of Mon 11 Jan
    close 122 until 2 january => offers: Open 122 on Sat 2 Jan already, instead of Mon 11 Jan / 122 is closed until Mon 11 Jan so far.
    close 122 until 13 january => offers: Move … from 122 to 223; Keep 122 closed until Wed 13 Jan instead of Mon 11 Jan / 122 is closed until Mon 11 Jan so far.
    close 122 until 20 january => says: There is no other room for …, who comes on Thu 14 Jan.
    122 stays closed one more week => says: There is no other room for …, who comes on Thu 14 Jan.
    the work in 122 takes longer, until 15 january => says: There is no other room for …, who comes on Thu 14 Jan.
    the work in 122 takes longer => chooses: Until when? 122 is closed until Mon 11 Jan now. [Tue 12 Jan: 1 more day] [Thu 14 Jan: 3 more days] [Mon 18 Jan: One more week]
    clean 122 when it opens => lost: I do things right away and not later. Should I do it now? [Mark 122 as "needs cleaning"]
  `)).toEqual([])
})

test('faults that are reported', () => {
  expect(wrong(`
    report 110: the tap drips => does: Tell the front desk about 110: The tap drips
    tell the desk that the lamp in 118 is broken => does: Tell the front desk about 118: The lamp in 118 is broken
    the tv in 104 does not work => offers: Tell the front desk about 104: The TV does not work / [Close 104 until Fri 25 Dec]
    there is no hot water in 215 => offers: Move Mei Tanaka from 215 to 204; Close 215 until Fri 25 Dec: No hot water / No end was given, so 215 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    the toilet in 103 is blocked => offers: Close 103 until Fri 25 Dec: Toilet is blocked. Amara Okafor is still in 103 and leaves today. / No end was given, so 103 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    119 has no towels => offers: Tell the front desk about 119: No towels
    the window in 207 does not close => offers: Close 207 until Fri 25 Dec: Window does not close / No end was given, so 207 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    a guest left a jacket in 119 => offers: Tell the front desk about 119: A guest left a jacket
  `)).toEqual([])
})

test('what goes on a bill', () => {
  expect(wrong(`
    charge elena 12 for the minibar => asks: Add $12.00 for Minibar to the bill of Elena Ruiz
    elena had two beers for 14 dollars => asks: Add $14.00 for Two beers to the bill of Elena Ruiz
    elena used the minibar, $12 => asks: Add $12.00 for Minibar to the bill of Elena Ruiz
    elena had breakfast, $12 => asks: Add $12.00 for Breakfast to the bill of Elena Ruiz
    add a late checkout fee of $40 to ben => asks: Add $40.00 for Late checkout fee to the bill of Ben Achter
    ben broke a glass, charge him 15 => asks: Add $15.00 for Broke a glass to the bill of Ben Achter
    ben broke the lamp, 30 dollars => asks: Add $30.00 for Broke the lamp to the bill of Ben Achter
    ben smoked in the room, charge him 100 => asks: Add $100.00 for Smoked in the room to the bill of Ben Achter
    elena lost her key, charge her 20 => asks: Add $20.00 for Lost her key to the bill of Elena Ruiz
    charge 109 $8.50 for laundry => asks: Add $8.50 for Laundry to the bill of Elena Ruiz
    charge elena and tomas $10 each for the taxi => asks: Add $10.00 for Taxi to the bill of Elena Ruiz; Add $10.00 for Taxi to the bill of Tomas Lindqvist
    remove the minibar from elena's bill => says: There is no "minibar" on the bill of Elena Ruiz.
    take the last charge off elena's bill => says: There is nothing like that on the bill of Elena Ruiz.
  `)).toEqual([])
})

test('what was paid', () => {
  expect(wrong(`
    elena paid 100 by card => asks: Record $100.00 from Elena Ruiz, by card
    elena paid half in cash => asks: Record $107.00 from Elena Ruiz, in cash
    elena paid everything => asks: Record $214.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    elena paid the rest by bank transfer => asks: Record $214.00 from Elena Ruiz, by bank transfer
    elena gave us $50 in cash => asks: Record $50.00 from Elena Ruiz, in cash
    i got $18 from amara => asks: Record $18.00 from Amara Okafor, by card / [Paid in cash] [Paid by bank transfer]
    amara paid => offers: Record $18.00 from Amara Okafor, by card / [Paid in cash] [Paid by bank transfer]
    amara settled her bill => asks: Record $18.00 from Amara Okafor, by card / [Paid in cash] [Paid by bank transfer]
    take $50 from elena's card => offers: Record $50.00 from Elena Ruiz, by card
    charge elena's card 50 => offers: Record $50.00 from Elena Ruiz, by card
    elena paid too much, give 20 back => says: On the bill, Elena Ruiz has not paid too much. Nothing was done yet.
    refund elena 30 because the ac was broken => asks: Refund $30.00 to Elena Ruiz: AC was broken. The bill gets $30.00 smaller
    give elena her deposit back => chooses: How much? Elena has paid $193.00. [All of it: $193.00] [Half: $96.50]
    give elena $30 back in cash => asks: Refund $30.00 to Elena Ruiz: Goodwill. The bill gets $30.00 smaller / No reason was given, so the bill will say goodwill. How it is paid back is not on the bill.
    elena gets 15% off => offers: Take $61.05 off the bill of Elena Ruiz: Goodwill / 15% of $407.00. No reason was given, so the bill will say goodwill.
    that payment of elena was wrong => asks: Take back "Paid by card", $193.00, on the bill of Elena Ruiz
    the payment of 193 by elena was a mistake => asks: Take back "Paid by card", $193.00, on the bill of Elena Ruiz
    elena never paid that => asks: Take back "Paid by card", $193.00, on the bill of Elena Ruiz
    cancel elena's payment => asks: Take back "Paid by card", $193.00, on the bill of Elena Ruiz
  `)).toEqual([])
})

test('the price of one guest', () => {
  expect(wrong(`
    change elena's price to 90 a night => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    charge elena only 90 a night => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    elena gets the first night for free => asks: Change Elena Ruiz's price to $0.00 on Tue 22 Dec, takes off $98.00. $0 is far from the usual $98 for King.
    make tonight free for elena => asks: Change Elena Ruiz's price to $0.00 on Thu 24 Dec, takes off $98.00. $0 is far from the usual $98 for King.
    elena should pay only 90 per night => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    elena pays 90 instead of 113 a night => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    elena agreed to 90 for tonight => asks: Change Elena Ruiz's price to $90.00 on Thu 24 Dec, takes off $8.00
    lower elena's price to 90 from tomorrow => asks: Change Elena Ruiz's price to $90.00 on Fri 25 Dec, takes off $23.00
    the price of elena is 95 a night => asks: Change Elena Ruiz's price to $95.00 a night, takes off $27.00
    elena pays the usual price again => says: That is already the agreed price.
  `)).toEqual([])
})

test('prices for everybody', () => {
  expect(wrong(`
    set a price of $120 for two queens on friday => asks: Price Two queens on Fri 25 Dec: $120.00
    corner king costs 150 at the weekend => asks: Price Corner king on Fri 25 Dec and Sat 26 Dec: $150.00
    make weekends 10% more expensive => asks: Price all room types every Fri and Sat from Fri 25 Dec to Fri 22 Jan: $124.00 to $169.00 / No dates were given, so this is for the next 30 nights.
    raise all prices by 5 dollars until sunday => asks: Price all room types every night from Thu 24 Dec to Sun 27 Dec: $103.00 to $159.00
    prices for christmas up 20% => asks: Price all room types on Fri 25 Dec: $136.00 to $185.00
    king costs the usual price again tomorrow => asks: Price King on Fri 25 Dec: the usual price, $98.00
    king back to normal tonight => says: Those nights already have the usual price.
    remove the special prices in january => asks: Price all room types every Fri and Sat from Fri 1 Jan to Sat 30 Jan: the usual price, $98.00 to $134.00
    king 105 tonight => chooses: Do you mean the price $105 or room 105? [Price $105] [Room 105]
    raise prices 10% for the weekend => asks: Price all room types on Fri 25 Dec and Sat 26 Dec: $124.00 to $169.00
    raise the weekend prices by 10% => asks: Price all room types every Fri and Sat from Fri 25 Dec to Fri 22 Jan: $124.00 to $169.00 / No dates were given, so this is for the next 30 nights.
    raise prices 10% the weekend => asks: Price all room types on Fri 25 Dec and Sat 26 Dec: $124.00 to $169.00
    no arrivals under 3 nights on new year => asks: Set the shortest stay for all room types on Fri 1 Jan to 3 nights
    new year's eve needs at least 3 nights => asks: Set the shortest stay for all room types on Thu 31 Dec to 3 nights
    minimum two nights at weekends => asks: Set the shortest stay for all room types every Fri and Sat from Fri 25 Dec to Fri 22 Jan to 2 nights / No dates were given, so this is for the next 30 nights.
    the shortest stay on saturday is 2 nights => asks: Set the shortest stay for all room types on Sat 26 Dec to 2 nights
    no minimum stay any more => asks: Set the shortest stay for all room types on Fri 15 Jan to 1 night
    follow your price ideas for the weekend => says: The prices look right. There is nothing I would change there.
  `)).toEqual([])
})

test('messages', () => {
  expect(wrong(`
    tell elena her taxi is here => asks: Send to Elena Ruiz: "Hello Elena. Your taxi is here."
    tell elena, she can leave later => asks: Send to Elena Ruiz: "Hello Elena. You can leave later."
    let elena know that the ac is repaired => asks: Send to Elena Ruiz: "Hello Elena. The ac is repaired."
    let tomas know his parcel is here => asks: Send to Tomas Lindqvist: "Hello Tomas. Your parcel is here."
    tell everyone who leaves today to check out by noon => asks: Send to Amara Okafor: "Hello Amara. Please check out by noon."; Send to Nora Pelletier: "Hello Nora. Please check out by noon."; Send to Yusuf Demir: "Hello Yusuf. Please check out by noon."; Send to Clara Voss: "Hello Clara. Please check out by noon."; Send to Ben Achter: "Hello Ben. Please check out by noon." / 5 guests get this message.
    remind ben to pay => asks: Send to Ben Achter: "Hello Ben. There is still $112.00 to pay on your bill. Please pay at the front desk before you leave."
    ask elena if she wants to move => asks: Send to Elena Ruiz: "Hello Elena. Do you want to move?"
    ask priya when she arrives => asks: Send to Priya Nair: "Hello Priya. When do you arrive?"
    answer samuel => asks: Send to Samuel Osei: "Hello Samuel. The front door locks at 10 pm. After that, ring the bell and the night desk opens it."
    write samuel an answer => asks: Send to Samuel Osei: "Hello Samuel. The front door locks at 10 pm. After that, ring the bell and the night desk opens it."
    send samuel the answer => asks: Send to Samuel Osei: "Hello Samuel. The front door locks at 10 pm. After that, ring the bell and the night desk opens it."
    answer samuel: the door locks at 10 => asks: Send to Samuel Osei: "Hello Samuel. The door locks at 10."
    reply to dana saying we have two rooms => asks: Send to Dana Wirth: "Hello Dana. We have two rooms."
    answer dana with our price => lost: I understood "answer dana", but not "with our price". So I did nothing.
    samuel has been answered => offers: Mark the conversation with Samuel Osei as done
    close the conversation with samuel => does: Mark the conversation with Samuel Osei as done
    open the conversation with samuel again => says: That conversation is already open.
    let elena sleep => lost: I did not understand that. Try it in other words, for example like this.
  `)).toEqual([])
})

test('the hotel itself', () => {
  expect(wrong(`
    breakfast is from 7 to 10:30 => asks: Change what guests are told / Guests will read: "Breakfast is from 7 to 10:30 am in the restaurant."
    breakfast costs 15 now => asks: Change what guests are told / Guests will read: "Breakfast costs 15." Until now it was: "Breakfast is from 7 to 10 am in the restaurant." [Say both: Breakfast is from 7 to 10 am in the restaurant. Breakfast costs 15.]
    breakfast is included now => asks: Change what guests are told / Guests will read: "Breakfast is included." Until now it was: "Breakfast is from 7 to 10 am in the restaurant." [Say both: Breakfast is from 7 to 10 am in the restaurant. Breakfast is included.]
    pets are welcome => asks: Change what guests are told / Guests will read: "Pets are welcome."
    dogs cost 20 a night => asks: Change what guests are told / Guests will read: "Dogs cost 20 a night."
    no pets => asks: Change what guests are told / Guests will read: "No pets."
    parking is free => says: Guests are told that already: "Parking is free, in front of the hotel."
    the wifi password is snowflake => asks: Change what guests are told / Guests will read: "The wifi password is snowflake." Until now it was: "The wifi name is PresqueIsle and the password is on the key card."
    the front door locks at 11 pm now => asks: Change what guests are told / Guests will read: "The front door locks at 11 pm. After that, ring the bell and the night desk opens it."
    luggage can stay until 6 pm => asks: Change what guests are told / Guests will read: "Luggage can stay until 6 pm." Until now it was: "You can leave luggage at the front desk before check-in and after check-out." [Say both: You can leave luggage at the front desk before check-in and after check-out. Luggage can stay until 6 pm.]
    the way to us: from the station take bus 3 => asks: Change what guests are told / Guests will read: "The way to us: from the station take bus 3."
    check-in is from 2 pm now => asks: Change check-in to 2:00 pm
    check-out is until 11 => asks: Change check-out to 11:00 am
    call the hotel Lakeside Hotel => asks: Change the name to Lakeside Hotel
    change the currency to euros => says: The currency cannot change once there are bookings.
    we are in time zone Europe/Rome => asks: Change the time zone to Rome
    clean the rooms every day => asks: Change cleaning during a stay to every day
    no more cleaning during a stay => asks: Change cleaning during a stay to only when somebody asks
    clean only when guests ask => asks: Change cleaning during a stay to only when somebody asks
    cleaning is from 9 to 4 => asks: Change the hours for cleaning to 9:00 am until 4:00 pm
    cleaning starts at 7 => asks: Change the hours for cleaning to 7:00 am until 5:00 pm
    cleaning ends at 4 pm => asks: Change the hours for cleaning to 8:00 am until 4:00 pm
    a second person checks every room => asks: Change the second look at clean rooms to on
    somebody checks every room before a guest goes in => asks: Change the second look at clean rooms to on
    no second look any more => says: That would change nothing.
  `)).toEqual([])
})

test('room types and rooms', () => {
  expect(wrong(`
    add a room type Suite, one king bed, sleeps 2, $200 => asks: Add room type Suite, sleeps 2, $200.00 a night / Beds: one king bed. Cleaning is set to 45 minutes. You can change that later.
    rename two queens to family room => asks: Change Two queens: name Family room
    king costs 105 normally => asks: Change King: $105.00 a night / Nights with their own price keep it.
    corner king sleeps 4 => asks: Change Corner king: sleeps 4
    cleaning a king takes 30 minutes => asks: Change King: 30 minutes to clean
    delete room type corner king => says: 8 rooms still have this type. Give them another one first.
    add room 130 as a king => says: There is no free place for 130 in the building. A manager can make the building larger in the settings.
    add rooms 301 to 304 as king => says: There is no free place for 301 in the building. A manager can make the building larger in the settings.
    105 is a corner king now => asks: Change room 105: type Corner king
    rename 105 to 105a => asks: Change room 105: number 105a
    remove room 214 from the hotel => says: 214 has 4 bookings ahead: … from Fri 15 Jan, … from Sun 24 Jan, … from Sat 30 Jan and 1 more. Move them first.
    delete room 105 => says: 105 has 8 bookings ahead: … from Fri 25 Dec, … from Tue 29 Dec, … from Mon 4 Jan and 5 more. Move them first.
  `)).toEqual([])
})

test('what somebody saw in a room', () => {
  expect(wrong(`
    the lamp is broken => lost: Which room is it?
    the lamp is broken (looking at Elena Ruiz) => offers: Tell the front desk about 109: The lamp is broken / [Close 109 until Fri 25 Dec]
    the shower does not work (looking at Elena Ruiz) => offers: Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: Shower does not work / No end was given, so 109 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    the heating stopped working (looking at Priya Nair) => offers: Move Priya Nair from 118 to 204; Close 118 until Fri 25 Dec: Heating stopped working / No end was given, so 118 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    her key does not work (looking at Elena Ruiz) => offers: Tell the front desk about 109: Key does not work / [Close 109 until Fri 25 Dec]
    it does not work => lost: I did not understand that. Try it in other words, for example like this.
    it is broken => lost: Which room do you mean?
    the wifi is down => lost: Which room is it?
    the card machine does not work => lost: Which room is it?
    the coffee machine in 118 does not work => offers: Tell the front desk about 118: The coffee machine does not work / [Close 118 until Fri 25 Dec]
    118 leaks => offers: Move Priya Nair from 118 to 204; Close 118 until Fri 25 Dec: Leaks / No end was given, so 118 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    104 is flooded => offers: Close 104 until Fri 25 Dec: Flooded / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    104 and 105 are flooded => offers: Close 104 until Fri 25 Dec: Flooded; Close 105 until Fri 25 Dec: Flooded / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    report 110 => says: What is the matter with 110?
    report 110 is dirty => does: Tell the front desk about 110: 110 is dirty
    tell the desk that the lamp is broken => lost: Which room is it?
    118 is clean but the lamp is broken => offers: Mark 118 as "clean"; Tell the front desk about 118: The lamp is broken
    118 is done, but the tv does not work => offers: Mark 118 as "clean"; Tell the front desk about 118: The TV does not work
    i am done with 118 but there is a stain on the carpet => offers: Mark 118 as "clean"; Tell the front desk about 118: A stain on the carpet
    118 is clean but there are no towels => offers: Mark 118 as "clean"; Tell the front desk about 118: No towels
    118 is clean but it smells => offers: Mark 118 as "clean"; Tell the front desk about 118: Smells
    118 is clean but not ready => lost: I understood "118 is clean", but I am not sure about "but not ready". So I did nothing.
    118 is clean but there are two guests => lost: I understood "118 is clean", but I am not sure about "but there are two guests". So I did nothing.
    118 is clean but 205 is dirty => offers: Mark 118 as "clean" / 205 is on the list of Amira and should be ready at 12:10 pm.
    205 is clean but the lamp in 118 is broken => offers: Mark 205 as "clean"; Tell the front desk about 118: The lamp in 118 is broken
    110 is clean but the lamp is broken => offers: Tell the front desk about 110: The lamp is broken
    118 is clean but the light is broken and 205 is dirty => offers: Mark 118 as "clean"; Tell the front desk about 118: The light is broken / 205 is on the list of Amira and should be ready at 12:10 pm.
    check in priya but give her 204 => lost: I understood "check in priya", but I am not sure about "but give her 204". So I did nothing.
    move elena to 110 but only tomorrow => lost: I understood "move elena to 110", but I am not sure about "but only tomorrow". So I did nothing.
    cancel callum but keep his notes => lost: I understood "cancel callum", but I am not sure about "but keep his notes". So I did nothing.
  `)).toEqual([])
})

test('amounts and prices in other words', () => {
  expect(wrong(`
    add 12 for breakfast to 109 => asks: Add $12.00 for Breakfast to the bill of Elena Ruiz
    add 12 for breakfast to elena's bill => asks: Add $12.00 for Breakfast to the bill of Elena Ruiz
    add 12 to 109 for breakfast => asks: Add $12.00 for Breakfast to the bill of Elena Ruiz
    put 12 for breakfast on 109 => asks: Add $12.00 for Breakfast to the bill of Elena Ruiz
    charge 12 for breakfast to elena => asks: Add $12.00 for Breakfast to the bill of Elena Ruiz
    add 12.50 for two coffees to elena's bill => asks: Add $12.50 for Two coffees to the bill of Elena Ruiz
    add 12 to elena => chooses: What are the $12.00 for? [Breakfast] [Minibar] [Parking]
    change the price of elena's booking to 90 a night => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    set the price of elena's stay to 300 in total => asks: Change Elena Ruiz's price to $75.00 a night, takes off $107.00 / $300.00 for 4 nights.
    lower the price of elena's booking by 10% => asks: Change Elena Ruiz's price to $88.20 on Tue 22 Dec, Wed 23 Dec and Thu 24 Dec, takes off $29.40; Change Elena Ruiz's price to $101.70 on Fri 25 Dec, takes off $11.30
    set the price of elena's booking back to normal => says: That is already the agreed price.
    the price for elena is 90 now => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    the usual price for the king again => asks: Price King every Fri and Sat from Fri 25 Dec to Fri 22 Jan: the usual price, $98.00 / No dates were given, so this is for the next 30 nights.
    usual prices again for the king tomorrow => asks: Price King on Fri 25 Dec: the usual price, $98.00
    the usual price for the king tomorrow => says: King costs $113.00 tomorrow. The normal price is $98.00.
    what is the usual price for a king => says: King costs $98.00 tonight.
    who comes tomorrow morning => says: Nobody arrives tomorrow in the morning.
    who leaves tomorrow morning => says: 7 bookings leave tomorrow. …: 101, Fri 25 Dec, $402.00 to pay …: 112, Fri 25 Dec, $12.00 to pay …: 127, Fri 25 Dec …: 128, Fri 25 Dec, $284.00 to pay …: 206, Fri 25 Dec, $34.00 to pay …: 213, Fri 25 Dec Jonah Whitlock: 205, Fri 25 Dec, $98.00 to pay
    who comes on saturday evening => says: 5 bookings arrive on Sat 26 Dec in the evening, 9 people. …: 127, 6:00 pm, 2 people …: 228, 8:30 pm, 2 people …: 115, 8:45 pm, 2 people …: 120, 9:00 pm, 2 people …: 219, 9:00 pm, 1 person
    who arrives this evening => says: 2 bookings arrive today in the evening, 4 people. Greta Holm: 116, 6:00 pm, 2 people Samuel Osei: 203, 7:30 pm, 2 people
  `)).toEqual([])
})

test('bookings in other words', () => {
  expect(wrong(`
    put 104 on the list of joel => does: Give 104 to Joel
    add 205 to joel => does: Give 205 to Joel
    take 205 off the list of amira => does: Take 205 off the cleaning lists
    add 12 to 109 => chooses: What are the $12.00 for? [Breakfast] [Minibar] [Parking]
    check out ben, his company pays => asks: Check out Ben Achter from 218, leaving without paying $112.00: His company pays
    new guest for 105 tomorrow => drafts: How many nights from Fri 25 Dec? [1 night: Until Sat 26 Dec] [2 nights: Until Sun 27 Dec] [3 nights: Until Mon 28 Dec] [7 nights: Until Fri 1 Jan]
    new guest Ann Lee tomorrow 2 nights king 1 person => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00
    book a king for Dr Smith tomorrow, 2 nights, 1 person => asks: Book Dr Smith, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00
    book a king for Mrs Ruiz tomorrow, 2 nights, 1 person => asks: Book Mrs Ruiz, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00 / [It is Elena Ruiz: elena.ruiz@example.com]
    book a king for Ann Lee from 8 to 10 january, 2 nights, 2 people => asks: Book Ann Lee, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00
    book a king for Ann Lee from 8 to 10 january, 3 nights, 2 people => drafts: Fri 8 Jan to Sun 10 Jan is 2 nights, not 3.
    book a king for Ann Lee, 3 nights, 2 people => drafts: 3 nights from which day? [Today: Thu 24 Dec to Sun 27 Dec] [Tomorrow: Fri 25 Dec to Mon 28 Dec]
    book a king for Ann Lee, 8 jan to 1 jan, 2 people => drafts: The last day must come after the first one.
    book a king for Ann Lee, 24 december to 24 december, 2 people => drafts: The last day must come after the first one.
    book 1 king for Ann Lee tomorrow, 2 nights, 1 person => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00
    king for Ann Lee tomorrow 2 nights she has a dog 1 person => offers: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00 / Note: "She has a dog"
    king for Ann Lee 1 person she is arriving tomorrow for 2 nights => offers: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00
    king for Ann Lee tomorrow 2 nights 1 person she wants a quiet room on the first floor => offers: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00 / Note: "She wants a quiet room on the first floor"
    king for Ann Lee tomorrow 2 nights she has 2 children => drafts: How many people, with the children? [3 people] [4 people]
    king for Ann Lee tomorrow 2 nights 1 person, she is 90 years old => offers: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00 / Note: "She is 90 years old"
    tomorrow for two nights, 1 person, she has a dog, a king, max roth => offers: Book Max Roth, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00 / Note: "She has a dog"
    for 2, king, Ann Lee, 8 to 10 january => offers: Book Ann Lee, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00
    book a king for Mark King tomorrow, 2 nights, 1 person => asks: Book Mark King, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00
    Elena Ruiz King fri to mon, 2 guests => offers: Book Elena Ruiz, King 110, Fri 25 Dec to Mon 28 Dec, 2 people, $324.00. Elena Ruiz already has a booking for Tue 22 Dec to Sat 26 Dec. / Elena Ruiz is here until Sat 26 Dec.
    king tomorrow 2 nights Ann Lee phone 555 123 4567 2 people => offers: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 2 people, $226.00 / Phone 555 123 4567.
  `)).toEqual([])
})
