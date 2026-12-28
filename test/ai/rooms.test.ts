// Orders about rooms: cleaning, who cleans, closing and opening. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { wrong } from './kit'

test('clean, dirty, being cleaned', () => {
  expect(wrong(`
    118 is clean => does: Mark 118 as "clean"
    118 and 126 are clean => does: Mark 118 as "clean"; Mark 126 as "clean"
    rooms 205, 215 and 220 are done => does: Mark 205 as "clean"; Mark 215 as "clean"; Mark 220 as "clean"
    205 is ready => does: Mark 205 as "clean"
    205 is dirty => says: 205 is on the list of Amira and should be ready at 12:30 pm.
    109 needs cleaning => does: Mark 109 as "needs cleaning"
    109 was cleaned => says: 109 is already marked "clean".
    mark 205 as clean => does: Mark 205 as "clean"
    mark 205 clean => does: Mark 205 as "clean"
    mark 205 as being cleaned => chooses: Amira is still cleaning 118. Finish it first. [118 is clean, start 205]
    set 205 to clean => does: Mark 205 as "clean"
    205 is not clean => says: 205 is on the list of Amira and should be ready at 12:30 pm.
    joel finished 126 => does: Mark 126 as "clean"
    amira is done with 118 => does: Mark 118 as "clean"
    joel started 220 => chooses: Joel is still cleaning 126. Finish it first. [126 is clean, start 220]
    amira is cleaning 205 => chooses: Amira is still cleaning 118. Finish it first. [118 is clean, start 205]
    amira is on 205 => chooses: Amira is still cleaning 118. Finish it first. [118 is clean, start 205]
    start cleaning 205 => chooses: Amira is still cleaning 118. Finish it first. [118 is clean, start 205]
    109 dirty => does: Mark 109 as "needs cleaning"
    118 is not clean yet => says: 118 is being cleaned by Amira and should be ready at 11:40 am.
    205 is not ready yet => chooses: 205 is on the list of Amira and should be ready at 12:30 pm. [Clean 205 next]
    109 is not clean yet => does: Mark 109 as "needs cleaning"
    i have started with 205 => chooses: Amira is still cleaning 118. Finish it first. [118 is clean, start 205]
    joel's rooms are done => offers: Mark 126 as "clean"; Mark 220 as "clean"; Mark 227 as "clean"; Mark 107 as "clean"; Mark 127 as "clean"; Mark 213 as "clean"
  `)).toEqual([])
})

test('clean, or still to clean', () => {
  expect(wrong(`
    mark 118 to clean => chooses: Is it clean now, or still to be cleaned? [Clean now] [To be cleaned]
    mark 118 and 126 to clean => chooses: Are they clean now, or still to be cleaned? [Clean now] [To be cleaned]
    set 118 to clean => does: Mark 118 as "clean"
    set 118 to dirty => does: Mark 118 as "needs cleaning"
    change 118 to clean => does: Mark 118 as "clean"
    mark 118 for cleaning => does: Mark 118 as "needs cleaning"
    mark 118 as to clean => lost: I did not understand that. Try it in other words, for example like this.
    mark 118 to be cleaned => does: Mark 118 as "needs cleaning"
    118 to clean => lost: I did not understand that. Try it in other words, for example like this.
    118 is to clean => lost: I did not understand that. Try it in other words, for example like this.
    118 to be cleaned => does: Mark 118 as "needs cleaning"
    126 needs to be clean => lost: I did not understand that. Try it in other words, for example like this.
    126 has to be clean by 2 => says: 126 should be ready at 11:45 am.
    126 must be clean => lost: I did not understand that. Try it in other words, for example like this.
    put 126 to clean => chooses: Is it clean now, or still to be cleaned? [Clean now] [To be cleaned]
    move 118 to clean => lost: I understood "move 118", but not "to clean". So I did nothing.
    turn 118 to clean => lost: I did not understand that. Try it in other words, for example like this.
    status of 118 clean => lost: I understood "status of 118", but not "clean".
    118 status clean => lost: I did not understand that. Try it in other words, for example like this.
    118: clean => does: Mark 118 as "clean"
    118 = clean => does: Mark 118 as "clean"
    118 -> clean => offers: Mark 118 as "clean"
    118 clean now => does: Mark 118 as "clean"
    118 clean please => does: Mark 118 as "clean"
    clean 118 => says: 118 is being cleaned by Amira and should be ready at 11:40 am.
    clean 118 and 126 => says: 118 is being cleaned by Amira and should be ready at 11:40 am. 126 is being cleaned by Joel and should be ready at 11:45 am.
    118 not to be cleaned => lost: I did not understand that. Try it in other words, for example like this.
    118 cleaned? => offers: Mark 118 as "clean"
    118 should be clean => lost: I did not understand that. Try it in other words, for example like this.
    118 should be clean now => lost: I did not understand that. Try it in other words, for example like this.
    118 will be clean soon => lost: I did not understand that. Try it in other words, for example like this.
    118 is almost clean => lost: That does not sound certain, so I did nothing. Should I do it? [Mark 118 as "clean"]
    118 is nearly done => lost: That does not sound certain, so I did nothing. Should I do it? [Mark 118 as "clean"]
    118 clean except the bathroom => lost: I understood "118 clean", but I am not sure about "except the bathroom". So I did nothing.
    118 is clean but smells => offers: Mark 118 as "clean"; Tell the front desk about 118: Smells
    118 is clean but the light is broken => offers: Mark 118 as "clean"; Tell the front desk about 118: The light is broken
    126 dirty again => does: Mark 126 as "needs cleaning"
    126 is dirty again => does: Mark 126 as "needs cleaning"
    126 still dirty => says: 126 is being cleaned by Joel and should be ready at 11:45 am.
    126 is still dirty => says: 126 is being cleaned by Joel and should be ready at 11:45 am.
  `)).toEqual([])
})

test('what comes first', () => {
  expect(wrong(`
    clean 205 => chooses: 205 is on the list of Amira and should be ready at 12:30 pm. [Clean 205 next]
    clean 205 now => chooses: 205 is on the list of Amira and should be ready at 12:30 pm. [Clean 205 next]
    clean 205 first => says: 205 is already next.
    205 first please => says: 205 is already next.
    can 205 be cleaned first? => says: 205 is already next.
    205 is urgent => says: 205 is already next.
    prioritise 205 => says: 205 is already next.
    clean 215 before 205 => offers: Clean 215 next, by Amira
    clean 215 and 205 first => does: Clean 215 next, by Amira
  `)).toEqual([])
})

test('who cleans', () => {
  expect(wrong(`
    give 205 to joel => does: Give 205 to Joel
    assign 205 and 215 to joel => does: Give 205 to Joel; Give 215 to Joel
    205 goes to joel => does: Give 205 to Joel
    let joel clean 205 => does: Give 205 to Joel
    joel should clean 205 => does: Give 205 to Joel
    joel cleans 205 today => does: Give 205 to Joel
    move 205 from amira to joel => does: Give 205 to Joel
    reassign 205 to joel => does: Give 205 to Joel
    take 205 off amira's list => does: Take 205 off the cleaning lists
    nobody cleans 205 => does: Take 205 off the cleaning lists
    unassign 205 => does: Take 205 off the cleaning lists
    joel is sick => asks: Mark Joel as not here today, and give 7 rooms to Amira
    joel is sick today => asks: Mark Joel as not here today, and give 7 rooms to Amira
    amira went home => asks: Mark Amira as not here today, and give 7 rooms to Joel
    amira called in sick => asks: Mark Amira as not here today, and give 7 rooms to Joel
    split joel's rooms => offers: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    give joel's rooms to amira => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    give all of joel's rooms to amira => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    swap amira and joel => lost: Amira works here. I need a guest or a room for that.
    who cleans 205 => says: Amira has 205 on the list, ready at 12:30 pm.
    give 205 to amira and 215 to joel => does: Give 215 to Joel / Amira already has 205.
    give 205 to amira => says: Amira already has 205.
  `)).toEqual([])
})

test('something is broken', () => {
  expect(wrong(`
    109 ac broken until monday => offers: Move Elena Ruiz from 109 to 210; Close 109 until Mon 28 Dec: AC broken / [Only write it down]
    the ac in 109 is broken => offers: Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: AC is broken / No end was given, so 109 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    shower in 212 does not work => offers: Move … from 212 to 110; Close 212 until Fri 25 Dec: Shower does not work / No end was given, so 212 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    109 has no hot water => offers: Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: No hot water / No end was given, so 109 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    the toilet in 118 is blocked => offers: Move Priya Nair from 118 to 204; Close 118 until Fri 25 Dec: Toilet is blocked / No end was given, so 118 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    212 leaks => offers: Move … from 212 to 110; Close 212 until Fri 25 Dec: Leaks / No end was given, so 212 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    109 smells => offers: Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: Smells / No end was given, so 109 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    109 is broken => offers: Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: Repair / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    109 is broken until monday => offers: Move Elena Ruiz from 109 to 210; Close 109 until Mon 28 Dec: Repair
    the bathroom in 109 is flooded => offers: Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: Bathroom is flooded / No end was given, so 109 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
  `)).toEqual([])
})

test('closing', () => {
  expect(wrong(`
    close 104 => offers: Close 104 until Fri 25 Dec: Repair / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    close 104 today => does: Close 104 until Fri 25 Dec: Repair
    close 104 until monday => offers: Move … from 104 to 204; Close 104 until Mon 28 Dec: Repair
    close 104 tomorrow => offers: Move … from 104 to 204; Close 104 from Fri 25 Dec until Sat 26 Dec: Repair
    close 104 for 3 nights => offers: Move … from 104 to 204; Close 104 until Sun 27 Dec: Repair
    close 104 from 28 to 30 december => offers: Move … from 104 to 213; Close 104 from Mon 28 Dec until Wed 30 Dec: Repair
    close 105 from 11 to 15 january, new carpet => offers: Move … from 105 to 110; Close 105 from Mon 11 Jan until Fri 15 Jan: New carpet
    close 104 because of a water leak => offers: Close 104 until Fri 25 Dec: A water leak / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    close 104 for painting until sunday => offers: Move … from 104 to 204; Close 104 until Sun 27 Dec: Painting
    block 104 for repairs => offers: Close 104 until Fri 25 Dec: Repairs / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    take 104 out of service => offers: Close 104 until Fri 25 Dec: Repair / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    104 is out of order => offers: Close 104 until Fri 25 Dec: Repair / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    104 is out of order until friday => offers: Close 104 until Fri 25 Dec: Repair
    close 109 => offers: Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: Repair / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    close 104 and 110 => offers: Close 104 until Fri 25 Dec: Repair; Close 110 until Fri 25 Dec: Repair / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    close room 104 for good => chooses: Until when? A closed room needs an end date. [Tomorrow: Fri 25 Dec] [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    close 104, broken lamp => offers: Close 104 until Fri 25 Dec: Broken lamp / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    close 104 for good => chooses: Until when? A closed room needs an end date. [Tomorrow: Fri 25 Dec] [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    close 105 from 10 to 8 january => says: The last day must come after the first one.
    close 104 until today => says: The last day must come after the first one.
  `)).toEqual([])
})

test('opening', () => {
  expect(wrong(`
    open 122 => does: Open 122 again and have it cleaned
    reopen 122 => does: Open 122 again and have it cleaned
    122 is fixed => does: Open 122 again and have it cleaned
    122 works again => does: Open 122 again and have it cleaned
    122 can be sold again => does: Open 122 again and have it cleaned
    open 122 and 214 => does: Open 122 again and have it cleaned; Open 214 again and have it cleaned
    unblock all rooms => offers: Open 122 again and have it cleaned; Open 214 again and have it cleaned; Open 226 again and have it cleaned
    open 104 => opens: 104 is free and clean. … comes tomorrow.
  `)).toEqual([])
})

test('do not disturb', () => {
  expect(wrong(`
    do not disturb 109 => does: Turn on do not disturb for 109
    109 do not disturb => does: Turn on do not disturb for 109
    109 does not want to be disturbed => does: Turn on do not disturb for 109
    elena does not want to be disturbed => does: Turn on do not disturb for 109
    turn off do not disturb in 212 => does: Turn off do not disturb for 212
    212 can be cleaned again => offers: Turn off do not disturb for 212
    remove do not disturb from 212 => does: Turn off do not disturb for 212
    no cleaning in 109 today => says: 109 is on no cleaning list.
    skip 109 today => says: 109 is not on a cleaning list.
    109 do not disturb off => says: Do not disturb is already off for 109.
    turn off do not disturb for 109 => says: Do not disturb is already off for 109.
    212 does not want to be cleaned => says: Do not disturb is already on for 212.
    212 does not want cleaning => says: Do not disturb is already on for 212.
    no cleaning for 109 today => says: 109 is on no cleaning list.
  `)).toEqual([])
})

test('the rooms of a colleague, and days in a reason', () => {
  expect(wrong(`
    close 104 oct until sunday for painting => offers: Close 104 from Fri 1 Oct until Mon 1 Nov 2027: Until sunday for painting
    close 104 until friday sunday for painting => offers: Close 104 until Fri 25 Dec: Sunday for painting
    close 104 until sunday for painting => offers: Move … from 104 to 204; Close 104 until Sun 27 Dec: Painting
    close 104 because the painter comes on sunday => offers: Close 104 from Sun 27 Dec until Mon 28 Dec: The painter comes
    close 122 until sunday for painting => offers: Open 122 on Sun 27 Dec already, instead of Mon 11 Jan / 122 is closed until Mon 11 Jan so far.
    close 105 until sunday for painting => offers: Move … from 105 to 110; Close 105 until Sun 27 Dec: Painting
    close 105 for repair until sunday => offers: Move … from 105 to 110; Close 105 until Sun 27 Dec: Repair
    close 105 for painting from sunday to tuesday => offers: Move … from 105 to 110; Close 105 from Sun 27 Dec until Tue 29 Dec: Painting
    close 105 from sunday to tuesday for painting => offers: Move … from 105 to 110; Close 105 from Sun 27 Dec until Tue 29 Dec: Painting
    close 105 today for a repair => does: Close 105 until Fri 25 Dec: A repair
    close 105 for the repair today => does: Close 105 until Fri 25 Dec: The repair
    close 105 for a deep clean tomorrow => offers: Move … from 105 to 110; Close 105 from Fri 25 Dec until Sat 26 Dec: A deep clean
    amira takes the rooms of joel => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    amira takes joel's rooms => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    amira does all the rooms of joel => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    amira takes over from joel => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    give amira the rooms of joel => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    give the rooms of joel to amira => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    give joels rooms to amira => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    joel gets amiras rooms => does: Give 205 to Joel; Give 215 to Joel; Give 116 to Joel; Give 101 to Joel; Give 115 to Joel; Give 201 to Joel
    amira gets joels list => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    elena should be in 110 => offers: Move Elena Ruiz from 109 to 110
    elena should sleep in 110 => offers: Move Elena Ruiz from 109 to 110
    elena should stay in 109 => says: Elena Ruiz is already in 109.
    elena should not be in 110 => lost: I did not understand that. Try it in other words, for example like this.
    elena could go to 110 => offers: Move Elena Ruiz from 109 to 110
    give amira joels rooms => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    give amira all of joels rooms => lost: That is too much at once. Say who or which room you mean.
    give amira all the other rooms of joel => does: Give 220 to Amira; Give 227 to Amira; Give 203 to Amira; Give 107 to Amira; Give 127 to Amira; Give 213 to Amira
    close 105 for painting sunday to tuesday => offers: Move … from 105 to 110; Close 105 from Sun 27 Dec until Tue 29 Dec: Painting
    charge elena $20 for dinner tomorrow => asks: Add $20.00 for Dinner tomorrow to the bill of Elena Ruiz
    charge elena $20 for dinner on sunday => asks: Add $20.00 for Dinner on sunday to the bill of Elena Ruiz
    refund elena $20 for the noise last night => asks: Refund $20.00 to Elena Ruiz: Noise last night. The bill gets $20.00 smaller
  `)).toEqual([])
})

test('two at once, and one of them is already so', () => {
  expect(wrong(`
    clean 215 first => does: Clean 215 next, by Amira
    clean 205 and 215 first => does: Clean 215 next, by Amira; Clean 205 next, by Amira
    clean 215, 205 and 116 first => does: Clean 116 next, by Amira; Clean 205 next, by Amira; Clean 215 next, by Amira
    clean 118 first => says: 118 is already being cleaned.
    clean 118 and 215 first => does: Clean 215 next, by Amira / 118 is already being cleaned.
    clean 110 first => says: 110 is clean already.
    clean 110 and 215 first => does: Clean 215 next, by Amira / 110 is clean already.
    clean 220 and 215 first => does: Clean 215 next, by Amira / 220 is already next.
    clean 110 and 109 first => says: 110 is clean already. 109 is clean already.
    clean 126 and 118 first => says: 126 is already being cleaned. 118 is already being cleaned.
    mark 118 and 212 clean => does: Mark 118 as "clean" / 212 is already marked "clean".
    mark 118 and 212 and 110 clean => does: Mark 118 as "clean" / 212 and 110 are already marked "clean".
    mark 212 and 110 clean => says: 212 and 110 are already marked "clean".
    mark 205 and 215 dirty => says: 205 and 215 are already marked "needs cleaning".
    mark 109 and 205 dirty => does: Mark 109 as "needs cleaning" / 205 is already marked "needs cleaning".
    119 is clean => says: 119 is already marked "clean".
    give 205 and 220 to joel => does: Give 205 to Joel / Joel already has 220.
    give 220 and 203 to joel => says: Joel already has 220 and 203.
    give 205 and 215 to amira => says: Amira already has 205 and 215.
    take 205 and 110 off the list => does: Take 205 off the cleaning lists / 110 is not on a cleaning list.
    take 110 off the list => says: 110 is not on a cleaning list.
    do not disturb 109 and 212 => does: Turn on do not disturb for 109 / Do not disturb is already on for 212.
    do not disturb 212 => says: Do not disturb is already on for 212.
    no more do not disturb for 212 and 109 => does: Turn off do not disturb for 212 / Do not disturb is already off for 109.
    open 122 and 104 => does: Open 122 again and have it cleaned / 104 is not closed.
    check out nora and elena => chooses: Elena Ruiz still has $214.00 to pay. [Record $214.00 by card and check out] [Record $214.00 in cash and check out] [Only Nora Pelletier]
    check in mei and priya => says: Room 215 is ready at 1:30 pm. Room 118 is ready at 11:40 am.
    swap 109 and 110 => chooses: Nobody is in 110. [Move Elena to 110]
    close 122 and 105 => says: 122 is already closed from Mon 21 Dec.
    close 105 and 106 => offers: Close 105 until Fri 25 Dec: Repair; Close 106 until Fri 25 Dec: Repair / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    cancel elena and priya => chooses: Elena Ruiz is staying. If they never came, take back the check-in first. [Check out Elena Ruiz] [Take back the check-in, then cancel the booking] [Only Priya Nair]
    give callum and elena a room => does: Give Callum Reid room 110 / Elena Ruiz already has 109.
    move elena and nora to 110 => chooses: 110 is one room, for one booking. Who should get it? [Elena Ruiz: 109, until Sat 26 Dec] [Nora Pelletier: 116, until Thu 24 Dec]
  `)).toEqual([])
})

test('errands, and too much at once', () => {
  expect(wrong(`
    109 needs towels => offers: Tell the front desk about 109: Needs towels
    bring towels to 109 => lost: I cannot do that myself, but I can keep it as a note for Elena Ruiz. [Write the note: Bring towels to 109]
    send somebody to 109 => lost: I cannot do that myself, but I can keep it as a note for Elena Ruiz. [Write the note: Send somebody to 109]
    inspect 118 => opens: Amira is cleaning 118, ready at 11:40 am. Priya Nair comes today at 1:30 pm.
    118 is spotless => does: Mark 118 as "clean"
    clean everything on floor 2 => lost: That is too much at once. Say who or which room you mean.
    clean all rooms => lost: That is too much at once. Say who or which room you mean.
    all rooms are clean => lost: That is too much at once. Say who or which room you mean.
    mark all of joel's rooms as clean => offers: Mark 126 as "clean"; Mark 220 as "clean"; Mark 227 as "clean"; Mark 107 as "clean"; Mark 127 as "clean"; Mark 213 as "clean"
    amira finished all her rooms => offers: Mark 118 as "clean"; Mark 205 as "clean"; Mark 215 as "clean"; Mark 101 as "clean"; Mark 115 as "clean"; Mark 201 as "clean"
    move all guests from 109 to 110 => lost: That is too much at once. Say who or which room you mean.
    mark all rooms as clean => lost: That is too much at once. Say who or which room you mean.
    all rooms on floor 2 are clean => offers: Mark 201 as "clean"; Mark 205 as "clean"; Mark 213 as "clean"; Mark 215 as "clean"; Mark 220 as "clean"; Mark 227 as "clean"
    close all rooms on floor 2 => says: … is in 202 until Mon 28 Dec, and no other room is ready for them.
    close floor 2 => says: … is in 202 until Mon 28 Dec, and no other room is ready for them.
    clean everything => lost: That is too much at once. Say who or which room you mean.
    205 needs towels => offers: Tell the front desk about 205: Needs towels
  `)).toEqual([])
})

test('a whole floor', () => {
  expect(wrong(`
    amira does floor 1 => does: Give 103 to Amira; Give 107 to Amira; Give 124 to Amira; Give 127 to Amira / Amira already has 101, 115 and 116.
    joel cleans floor 2 => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    joel should clean the second floor today => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    give floor 2 to joel => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    give joel floor 2 => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    give all rooms on floor 2 to joel => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    give all dirty rooms on the second floor to joel => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    give the whole second floor to joel => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    let joel do floor 2 today => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    put joel on floor 2 => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    floor 2 goes to joel => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    floor 2 to joel => does: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    joel floor 2 => offers: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    joel is on floor 2 today => offers: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    joel works on floor 2 => offers: Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Joel already has 203, 213, 220 and 227.
    amira takes floor 1 and joel floor 2 => offers: Give 103 to Amira; Give 107 to Amira; Give 124 to Amira; Give 127 to Amira; Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Amira already has 101, 115 and 116. Joel already has 203, 213, 220 and 227.
    amira floor 1, joel floor 2 => offers: Give 103 to Amira; Give 107 to Amira; Give 124 to Amira; Give 127 to Amira; Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Amira already has 101, 115 and 116. Joel already has 203, 213, 220 and 227.
    amira takes the first floor and joel takes the second floor => does: Give 103 to Amira; Give 107 to Amira; Give 124 to Amira; Give 127 to Amira; Give 201 to Joel; Give 205 to Joel; Give 215 to Joel; Give 218 to Joel / Amira already has 101, 115 and 116. Joel already has 203, 213, 220 and 227.
    maybe joel does floor 2 => lost: That does not sound certain, so I did nothing. Should I do it? [Joel does floor 2]
    joel does not do floor 2 => lost: I did not understand that. Try it in other words, for example like this.
    does joel do floor 2 => lost: I understood "joel do floor 2", but not "does". So I did nothing.
    joel does floor 2 later => lost: I do things right away and not later. Should I do it now? [Joel does floor 2]
    joel does floor 2 tomorrow => lost: I do things right away and not later. Should I do it now? [Joel does floor 2]
    give floor 2 to peter => lost: I did not understand that. Try it in other words, for example like this.
    give floor 9 to joel => says: There are no rooms on floor 9.
    give floor 2 to joel and the lobby => lost: I understood "give floor 2 to joel", but not "and the lobby". Should I do the first part? [Give floor 2 to joel]
    floor 1 is clean => offers: Mark 101 as "clean"; Mark 107 as "clean"; Mark 115 as "clean"; Mark 118 as "clean"; Mark 126 as "clean"; Mark 127 as "clean"
    floor 1 is clean now => offers: Mark 101 as "clean"; Mark 107 as "clean"; Mark 115 as "clean"; Mark 118 as "clean"; Mark 126 as "clean"; Mark 127 as "clean"
    all rooms on floor 1 are clean => offers: Mark 101 as "clean"; Mark 107 as "clean"; Mark 115 as "clean"; Mark 118 as "clean"; Mark 126 as "clean"; Mark 127 as "clean"
    the first floor is done => offers: Mark 101 as "clean"; Mark 107 as "clean"; Mark 115 as "clean"; Mark 118 as "clean"; Mark 126 as "clean"; Mark 127 as "clean"
    the whole first floor is finished => offers: Mark 101 as "clean"; Mark 107 as "clean"; Mark 115 as "clean"; Mark 118 as "clean"; Mark 126 as "clean"; Mark 127 as "clean"
    mark floor 1 as clean => offers: Mark 101 as "clean"; Mark 107 as "clean"; Mark 115 as "clean"; Mark 118 as "clean"; Mark 126 as "clean"; Mark 127 as "clean"
    floor 1 is not clean => lost: I did not understand that. Try it in other words, for example like this.
    floor 1 is almost clean => lost: That does not sound certain, so I did nothing. Should I do it? [Floor 1 is clean]
    is floor 1 clean => says: Not yet. 9 rooms on floor 1 are still to be cleaned. Room 101: Amira, ready at 2:58 pm Room 103: When the guest has left Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 116: Amira, ready at 2:30 pm Room 118: Amira, ready at 11:40 am Room 124: When the guest has left Room 126: Joel, ready at 11:45 am +1
    is the first floor done yet => says: Not yet. 9 rooms on floor 1 are still to be cleaned. Room 101: Amira, ready at 2:58 pm Room 103: When the guest has left Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 116: Amira, ready at 2:30 pm Room 118: Amira, ready at 11:40 am Room 124: When the guest has left Room 126: Joel, ready at 11:45 am +1
    are all rooms on floor 2 ready => says: Not yet. 8 rooms on floor 2 are still to be cleaned. Room 201: Amira, ready at 3:50 pm Room 203: Joel, ready at 2:55 pm Room 205: Amira, ready at 12:30 pm Room 213: Joel, ready at 4:07 pm Room 215: Amira, ready at 1:30 pm Room 218: When the guest has left Room 220: Joel, ready at 12:45 pm Room 227: Joel, ready at 1:55 pm
    clean floor 1 => says: 4 rooms on floor 1 are on a cleaning list already. Room 101: Amira Room 107: Joel Room 115: Amira Room 127: Joel
    clean the whole second floor => says: 6 rooms on floor 2 are on a cleaning list already. Room 201: Amira Room 205: Amira Room 213: Joel Room 215: Amira Room 220: Joel Room 227: Joel
    the second floor needs cleaning => says: 6 rooms on floor 2 are on a cleaning list already. Room 201: Amira Room 205: Amira Room 213: Joel Room 215: Amira Room 220: Joel Room 227: Joel
    all rooms on floor 2 have to be cleaned => says: 6 rooms on floor 2 are on a cleaning list already. Room 201: Amira Room 205: Amira Room 213: Joel Room 215: Amira Room 220: Joel Room 227: Joel
    who cleans floor 2 => says: 8 rooms are still to be cleaned: 201, 203, 205, 213, 215, 218, 220 and 227. Room 201: Amira, ready at 3:50 pm Room 203: Joel, ready at 2:55 pm Room 205: Amira, ready at 12:30 pm Room 213: Joel, ready at 4:07 pm Room 215: Amira, ready at 1:30 pm Room 218: When the guest has left Room 220: Joel, ready at 12:45 pm Room 227: Joel, ready at 1:55 pm
    who does the second floor => says: 8 rooms are still to be cleaned: 201, 203, 205, 213, 215, 218, 220 and 227. Room 201: Amira, ready at 3:50 pm Room 203: Joel, ready at 2:55 pm Room 205: Amira, ready at 12:30 pm Room 213: Joel, ready at 4:07 pm Room 215: Amira, ready at 1:30 pm Room 218: When the guest has left Room 220: Joel, ready at 12:45 pm Room 227: Joel, ready at 1:55 pm
    who has floor 1 => says: 9 rooms are still to be cleaned: 101, 103, 107, 115, 116, 118, 124, 126 and 127. Room 101: Amira, ready at 2:58 pm Room 103: When the guest has left Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 116: Amira, ready at 2:30 pm Room 118: Amira, ready at 11:40 am Room 124: When the guest has left Room 126: Joel, ready at 11:45 am +1
    what is left on floor 1 => says: 9 rooms on floor 1 are still to be cleaned. Room 101: Amira, ready at 2:58 pm Room 103: When the guest has left Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 116: Amira, ready at 2:30 pm Room 118: Amira, ready at 11:40 am Room 124: When the guest has left Room 126: Joel, ready at 11:45 am +1
    what is still to do on floor 2 => says: 8 rooms on floor 2 are still to be cleaned. Room 201: Amira, ready at 3:50 pm Room 203: Joel, ready at 2:55 pm Room 205: Amira, ready at 12:30 pm Room 213: Joel, ready at 4:07 pm Room 215: Amira, ready at 1:30 pm Room 218: When the guest has left Room 220: Joel, ready at 12:45 pm Room 227: Joel, ready at 1:55 pm
    how many rooms are left to clean on floor 1 => says: 9 rooms on floor 1 are still to be cleaned. Room 101: Amira, ready at 2:58 pm Room 103: When the guest has left Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 116: Amira, ready at 2:30 pm Room 118: Amira, ready at 11:40 am Room 124: When the guest has left Room 126: Joel, ready at 11:45 am +1
    which rooms are still to be cleaned on floor 2 => says: 8 rooms are still to be cleaned: 201, 203, 205, 213, 215, 218, 220 and 227. Room 201: Amira, ready at 3:50 pm Room 203: Joel, ready at 2:55 pm Room 205: Amira, ready at 12:30 pm Room 213: Joel, ready at 4:07 pm Room 215: Amira, ready at 1:30 pm Room 218: When the guest has left Room 220: Joel, ready at 12:45 pm Room 227: Joel, ready at 1:55 pm
    how far are we with floor 1 => says: 9 rooms on floor 1 are still to be cleaned. Room 101: Amira, ready at 2:58 pm Room 103: When the guest has left Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 116: Amira, ready at 2:30 pm Room 118: Amira, ready at 11:40 am Room 124: When the guest has left Room 126: Joel, ready at 11:45 am +1
    how is floor 2 going => says: 8 rooms on floor 2 are still to be cleaned. Room 201: Amira, ready at 3:50 pm Room 203: Joel, ready at 2:55 pm Room 205: Amira, ready at 12:30 pm Room 213: Joel, ready at 4:07 pm Room 215: Amira, ready at 1:30 pm Room 218: When the guest has left Room 220: Joel, ready at 12:45 pm Room 227: Joel, ready at 1:55 pm
    what do we still have to clean on floor 1 => says: 9 rooms on floor 1 are still to be cleaned. Room 101: Amira, ready at 2:58 pm Room 103: When the guest has left Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 116: Amira, ready at 2:30 pm Room 118: Amira, ready at 11:40 am Room 124: When the guest has left Room 126: Joel, ready at 11:45 am +1
    what is left on floor 9 => says: There are no rooms on floor 9.
    which rooms does joel have on floor 2 => says: Joel has 4 rooms left on floor 2 and should be done at 4:07 pm. Room 220: 11:45 am to 12:45 pm, needed at 4:30 pm Room 227: 12:45 pm to 1:55 pm, needed at 5:00 pm Room 203: 1:55 pm to 2:55 pm, after Clara Voss leaves, needed at 7:30 pm Room 213: 3:43 pm to 4:07 pm, the guest stays
    which rooms on floor 2 does amira have => says: Amira has 3 rooms left on floor 2 and should be done at 3:50 pm. Room 205: 11:40 am to 12:30 pm, needed at 2:00 pm Room 215: 12:30 pm to 1:30 pm, needed at 1:00 pm, too late Room 201: 3:22 pm to 3:50 pm, the guest stays
    what does amira still have to do on floor 1 => says: Amira has 4 rooms left on floor 1 and should be done at 3:22 pm. Room 118: Being cleaned until 11:40 am, needed at 1:30 pm Room 116: 1:30 pm to 2:30 pm, after Nora Pelletier leaves, needed at 6:00 pm Room 101: 2:30 pm to 2:58 pm, the guest stays Room 115: 2:58 pm to 3:22 pm, the guest stays
    joel's rooms on floor 1 => says: Joel has 3 rooms left on floor 1 and should be done at 3:43 pm. Room 126: Being cleaned until 11:45 am, needed at 3:00 pm Room 107: 2:55 pm to 3:15 pm, the guest stays Room 127: 3:15 pm to 3:43 pm, the guest stays
    which rooms on floor 1 are mine => says: You have no rooms to clean on floor 1.
    what needs cleaning on floor 1 => says: 9 rooms are still to be cleaned: 101, 103, 107, 115, 116, 118, 124, 126 and 127. Room 101: Amira, ready at 2:58 pm Room 103: When the guest has left Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 116: Amira, ready at 2:30 pm Room 118: Amira, ready at 11:40 am Room 124: When the guest has left Room 126: Joel, ready at 11:45 am +1
    which rooms on floor 1 are dirty => says: 6 rooms are dirty or being cleaned: 101, 107, 115, 118, 126 and 127. Room 101: Amira, ready at 2:58 pm Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 118: Amira, ready at 11:40 am Room 126: Joel, ready at 11:45 am Room 127: Joel, ready at 3:43 pm
    which rooms on floor 2 need no cleaning => says: 18 rooms are clean. Room 202: Corner king Room 204: Two queens Room 206: King Room 207: King Room 208: King Room 209: King Room 210: King Room 211: King +10
    close floor 2 from 4 to 8 january => says: There is no other room for …, who comes on Sat 2 Jan.
    close the rooms on the second floor in january for painting => chooses: There is no other room for …, who comes on Sat 2 Jan. [Close them until Sat 2 Jan]
    close floor 1 tomorrow => says: There is no other room for …, who comes on Fri 25 Dec.
    close the ground floor => says: … is in 111 until Sat 26 Dec, and no other room is ready for them.
    close floor 9 => says: There are no rooms on floor 9.
    do not close floor 2 => says: All right. Nothing was changed.
    open floor 2 again => does: Open 214 again and have it cleaned; Open 226 again and have it cleaned
    reopen the first floor => does: Open 122 again and have it cleaned
    open floor 1 => says: 28 rooms are on floor 1. Occupied: 19 rooms: 101, 103, 107, 108, 109, 111, 112, 113, 114, 115, 116 and 8 more Available: 6 rooms: 102, 104, 105, 106, 110 and 117 Being prepared: 2 rooms: 118 and 126 Closed: 1 room: 122
    open floor 2 again tomorrow => lost: I do things right away and not later. Should I do it now? [Open floor 2 again]
    which floor has the most free rooms => lost: I did not understand that. Try it in other words, for example like this.
  `)).toEqual([])
})
