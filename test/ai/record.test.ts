// The record: what was done, by whom, and taking it back. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import type { Entry } from '@/core/types'
import { demo, LENA, MARCO } from '../core/kit'
import { history, wrong } from './kit'

const past = history(demo(), [
  ['move elena to 110', LENA],
  ['close 104 until friday, broken tap', LENA],
  ['charge elena $12 for lunch', MARCO],
  ['205 is clean', MARCO],
  ['tell elena that the repair comes at 3', LENA],
  ['set king to $120 tomorrow', LENA],
  ['priya comes at 5 pm', LENA],
])

test('what was done', () => {
  expect(wrong(`
    what did you do today => says: Guest AI made 7 changes today. Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Closed 104 until Fri 25 Dec: Broken tap: Guest AI for Lena Ortiz, 11:21 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    what did guest ai do today => says: Guest AI made 7 changes today. Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Closed 104 until Fri 25 Dec: Broken tap: Guest AI for Lena Ortiz, 11:21 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    what did you do for elena => says: 3 changes, the newest first. Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    what did marco do today => says: Marco Diaz made 2 changes today. Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am
    what did i do today => says: You made 5 changes today. Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Closed 104 until Fri 25 Dec: Broken tap: Guest AI for Lena Ortiz, 11:21 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    what did amira do yesterday => says: Amira changed nothing yesterday.
    what changed today => says: There were 7 changes today. Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Closed 104 until Fri 25 Dec: Broken tap: Guest AI for Lena Ortiz, 11:21 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    what happened today => says: There were 7 changes today. Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Closed 104 until Fri 25 Dec: Broken tap: Guest AI for Lena Ortiz, 11:21 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    what happened in 109 => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110
    what happened with elena => says: 3 changes, the newest first. Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    who moved elena => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110
    who changed the price of king => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    who closed 122 => says: I cannot find that among the last changes. The record shows everything.
    who cancelled lena olsen => says: I cannot find that among the last changes. The record shows everything.
    show the record => opens: Here is the record.
    last changes => says: Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am
    latest changes => says: Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am
    when was elena moved => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110
    when did elena check in => says: Elena Ruiz arrived on Tue 22 Dec at 4:00 pm.
    who checked in elena => says: I cannot find that among the last changes. The record shows everything.
    what did you change => says: Guest AI made 7 changes today. Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Closed 104 until Fri 25 Dec: Broken tap: Guest AI for Lena Ortiz, 11:21 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    why did you do that => says: You said at 11:26 am: "priya comes at 5 pm"
    what was done yesterday => says: Nothing was changed yesterday.
    who did that => says: Guest AI, asked by you, at 11:26 am: Changed Priya Nair's booking: arriving about 5:00 pm
    who closed 104 => says: Guest AI, asked by you, at 11:21 am: Closed 104 until Fri 25 Dec: Broken tap
    who changed the king price => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    what happened in 205 => says: Guest AI, asked by Marco Diaz, at 11:23 am: Marked 205 as "clean"
    what did marco do => says: Marco Diaz made 2 changes today. Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am
    what was changed in 104 => says: Guest AI, asked by you, at 11:21 am: Closed 104 until Fri 25 Dec: Broken tap
    history of elena => says: 3 changes, the newest first. Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    last 5 changes => says: Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am
    what happened to priya => says: Guest AI, asked by you, at 11:26 am: Changed Priya Nair's booking: arriving about 5:00 pm
    who raised the price of king => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    who set the price of king => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    who changed elena => says: 3 changes, the newest first. Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    who has raised prices => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    when was the price of king changed => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    was the price of king changed => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    who has changed rooms => says: 1 change of room today. Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
  `, past)).toEqual([])
})

test('taking back', () => {
  expect(wrong(`
    undo => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo that => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo the last change => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    take that back => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo the move of elena => undoes: Taking back: Moved Elena Ruiz from 109 to 110
    undo the last two changes => chooses: One thing after the other, please. I can take back one change at a time. [Take back the last one: Changed Priya Nair's booking: arriving about 5:00 pm]
    undo everything => chooses: One thing after the other, please. I can take back one change at a time. [Take back the last one: Changed Priya Nair's booking: arriving about 5:00 pm]
    undo everything guest ai did today => chooses: One thing after the other, please. I can take back one change at a time. [Take back the last one: Changed Priya Nair's booking: arriving about 5:00 pm]
    revert => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    redo => says: What should I do again? Say it once more.
    can you undo that => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo the last 3 changes => chooses: One thing after the other, please. I can take back one change at a time. [Take back the last one: Changed Priya Nair's booking: arriving about 5:00 pm]
    undo the closing of 104 => undoes: Taking back: Closed 104 until Fri 25 Dec: Broken tap
    undo the charge => offers undo: Marco Diaz did this at 11:22 am: Added $12.00 for Lunch to the bill of Elena Ruiz
    undo the lunch charge => offers undo: Marco Diaz did this at 11:22 am: Added $12.00 for Lunch to the bill of Elena Ruiz
    undo what marco did => offers undo: Marco Diaz did this at 11:23 am: Marked 205 as "clean"
    undo the message to elena => says: This cannot be taken back: Sent a message to Elena Ruiz
    undo 205 => offers undo: Marco Diaz did this at 11:23 am: Marked 205 as "clean"
    undo the price of king => offers undo: Taking back: Priced King on Fri 25 Dec: $120.00
    undo the price change => offers undo: Taking back: Priced King on Fri 25 Dec: $120.00
    undo priya => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo the move of tomas => lost: I cannot find that among the last changes. The record shows everything.
    do it again => says: What should I do again? Say it once more.
    take back the move of elena => undoes: Taking back: Moved Elena Ruiz from 109 to 110
  `, past)).toEqual([])
})

test('regret, and asking who and why', () => {
  expect(wrong(`
    undo marcos change => lost: I cannot find that among the last changes. The record shows everything.
    undo marco's last change => offers undo: Marco Diaz did this at 11:23 am: Marked 205 as "clean"
    last change => says: Guest AI, asked by you, at 11:26 am: Changed Priya Nair's booking: arriving about 5:00 pm
    undo the last thing => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo it please => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    take back the charge => offers undo: Marco Diaz did this at 11:22 am: Added $12.00 for Lunch to the bill of Elena Ruiz
    take back the lunch => offers undo: Marco Diaz did this at 11:22 am: Added $12.00 for Lunch to the bill of Elena Ruiz
    please undo that => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo that please, it was wrong => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo the undo => says: What should I do again? Say it once more.
    undo again => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    who changed the price => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    when did elena move => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110
    that was wrong => offers undo: Should I take this back? Changed Priya Nair's booking: arriving about 5:00 pm
    that was a mistake => offers undo: Should I take this back? Changed Priya Nair's booking: arriving about 5:00 pm
    oops => offers undo: Should I take this back? Changed Priya Nair's booking: arriving about 5:00 pm
    wrong => offers undo: Should I take this back? Changed Priya Nair's booking: arriving about 5:00 pm
    no that is wrong => offers undo: Should I take this back? Changed Priya Nair's booking: arriving about 5:00 pm
    sorry, undo => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo, sorry => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo that, it was wrong => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo that, it was a mistake => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    that was wrong, undo it => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    that was a mistake, take it back => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    undo what you undid => says: What should I do again? Say it once more.
    bring it back => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    put it back => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    did you clean 215 => says: I cannot find that among the last changes. The record shows everything.
    did you close 104 => says: Guest AI, asked by you, at 11:21 am: Closed 104 until Fri 25 Dec: Broken tap
    did marco close 104 => says: I cannot find that among the last changes. The record shows everything.
    did marco charge elena => says: Guest AI, asked by Marco Diaz, at 11:22 am: Added $12.00 for Lunch to the bill of Elena Ruiz
    did anyone move elena => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110
    did elena pay => says: Not everything. Elena Ruiz owes $226.00. The bill is $419.00, and $193.00 is paid. Paid by card: $193.00, Tue 22 Dec Lunch: $12.00, Thu 24 Dec
    did elena move => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110
    when did you close 104 => says: Guest AI, asked by you, at 11:21 am: Closed 104 until Fri 25 Dec: Broken tap
    when did priya change => lost: I did not understand that. Try it in other words, for example like this.
    who did it => says: Guest AI, asked by you, at 11:26 am: Changed Priya Nair's booking: arriving about 5:00 pm
    who made the last change => says: Guest AI, asked by you, at 11:26 am: Changed Priya Nair's booking: arriving about 5:00 pm
    who moved elena and why => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110. The words were: "move elena to 110"
    why did you move elena => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110. The words were: "move elena to 110"
    why was elena moved => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110. The words were: "move elena to 110"
    why is 104 closed => says: 104 is closed from Thu 24 Dec to Fri 25 Dec: broken tap.
    was elena moved => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110
    was 104 closed => says: Guest AI, asked by you, at 11:21 am: Closed 104 until Fri 25 Dec: Broken tap
    has 104 been closed => says: Guest AI, asked by you, at 11:21 am: Closed 104 until Fri 25 Dec: Broken tap
    has elena been moved => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110
    has elena paid => says: Not everything. Elena Ruiz owes $226.00. The bill is $419.00, and $193.00 is paid. Paid by card: $193.00, Tue 22 Dec Lunch: $12.00, Thu 24 Dec
    did you tell elena => says: Lena Ortiz wrote to Elena Ruiz at 11:24 am: "Hello Elena. The repair comes at 3."
    did you write to elena => says: Lena Ortiz wrote to Elena Ruiz at 11:24 am: "Hello Elena. The repair comes at 3."
    did you send the message to elena => says: Lena Ortiz wrote to Elena Ruiz at 11:24 am: "Hello Elena. The repair comes at 3."
    what did you write to elena => says: Lena Ortiz wrote to Elena Ruiz at 11:24 am: "Hello Elena. The repair comes at 3."
    what did you tell elena => says: Lena Ortiz wrote to Elena Ruiz at 11:24 am: "Hello Elena. The repair comes at 3."
    no, undo that => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    wait, undo => undoes: Taking back: Changed Priya Nair's booking: arriving about 5:00 pm
    no => offers undo: Should I take this back? Changed Priya Nair's booking: arriving about 5:00 pm
    cancel that => offers undo: Should I take this back? Changed Priya Nair's booking: arriving about 5:00 pm
    never mind => says: All right.
    that is not right => offers undo: Should I take this back? Changed Priya Nair's booking: arriving about 5:00 pm
    my mistake => offers undo: Should I take this back? Changed Priya Nair's booking: arriving about 5:00 pm
    did elena write => says: Elena Ruiz wrote: "The air conditioning in my room stopped again. Can someone help?"
    did elena answer => says: Elena Ruiz wrote: "The air conditioning in my room stopped again. Can someone help?"
    did you answer elena => says: Lena Ortiz wrote to Elena Ruiz at 11:24 am: "Hello Elena. The repair comes at 3."
    did we reply to samuel => says: Nobody has written to Samuel Osei yet.
    what did we write to samuel => says: Nobody has written to Samuel Osei yet.
    what did i tell priya => says: Nobody has written to Priya Nair yet.
    did you send the message to priya => says: Nobody has written to Priya Nair yet.
    was the message to elena sent => says: Lena Ortiz wrote to Elena Ruiz at 11:24 am: "Hello Elena. The repair comes at 3."
    move elena back => offers undo: Taking back: Moved Elena Ruiz from 109 to 110
    put elena back in 109 => chooses: 109 is not clean yet. It should be ready at 2:30 pm. [109 is ready now, move them there] [Clean 109 first] [210 instead]
    move elena back to 109 => chooses: 109 is not clean yet. It should be ready at 2:30 pm. [109 is ready now, move them there] [Clean 109 first] [210 instead]
    who changed the arrival of priya => says: Guest AI, asked by you, at 11:26 am: Changed Priya Nair's booking: arriving about 5:00 pm
    who gave elena another room => says: Guest AI, asked by you, at 11:20 am: Moved Elena Ruiz from 109 to 110
    who moved in today => says: Nobody has arrived today yet. 8 bookings are still to come. Mei Tanaka: 215, 1:00 pm, 3 people Jonah Whitlock: 205, 2:00 pm, 1 person Hannah …
    did you check out nora => says: I cannot find that among the last changes. The record shows everything.
    did you do anything => says: Guest AI made 7 changes today. Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Closed 104 until Fri 25 Dec: Broken tap: Guest AI for Lena Ortiz, 11:21 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    did you change the price => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    did you change the price of king => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    when was the price changed => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00
    who was in 109 => says: …, from Wed 16 Dec to Mon 21 Dec.
    who has 109 => says: Nobody. 109 is dirty, on the list of Amira, ready at 2:30 pm.
    was nora checked out => says: I cannot find that among the last changes. The record shows everything.
    why did marco charge elena => says: Guest AI, asked by Marco Diaz, at 11:22 am: Added $12.00 for Lunch to the bill of Elena Ruiz. The words were: "charge elena $12 for lunch"
    why did you change the price => says: Guest AI, asked by you, at 11:25 am: Priced King on Fri 25 Dec: $120.00. The words were: "set king to $120 tomorrow"
    why did you close 104 => says: Guest AI, asked by you, at 11:21 am: Closed 104 until Fri 25 Dec: Broken tap. The words were: "close 104 until friday, broken tap"
    move her back => offers undo: Taking back: Moved Elena Ruiz from 109 to 110
    move marco back => lost: Marco Diaz works here. I need a guest or a room for that.
    move nora back => says: Nora Pelletier had no other room before.
    bring elena back => offers undo: Taking back: Moved Elena Ruiz from 109 to 110
    have you changed anything today => says: Guest AI made 7 changes today. Changed Priya Nair's booking: arriving about 5:00 pm: Guest AI for Lena Ortiz, 11:26 am Priced King on Fri 25 Dec: $120.00: Guest AI for Lena Ortiz, 11:25 am Sent a message to Elena Ruiz: Guest AI for Lena Ortiz, 11:24 am Marked 205 as "clean": Guest AI for Marco Diaz, 11:23 am Added $12.00 for Lunch to the bill of Elena Ruiz: Guest AI for Marco Diaz, 11:22 am Closed 104 until Fri 25 Dec: Broken tap: Guest AI for Lena Ortiz, 11:21 am Moved Elena Ruiz from 109 to 110: Guest AI for Lena Ortiz, 11:20 am
    who moved out today => says: 13 guests have left today. 5 bookings are still to leave. …: 104 …: 110 Daniel Reyes: 118 Ingrid Moe: 126 Paul Castell: 205 …: 210 Rosa Lindgren: 215 …: 216 +5
    who is moving in today => says: 8 bookings arrive today, 17 people. Mei Tanaka: 215, 1:00 pm, 3 people Jonah Whitlock: 205, 2:00 pm, 1 person Hannah Boyd: 126, 3:00 pm, 2 …
    who is moving out tomorrow => says: 7 bookings leave tomorrow. …: 101, Fri 25 Dec, $402.00 to pay …: 112, Fri 25 Dec, $12.00 to pay …: 127, Fri 25 Dec …: 128, Fri 25 Dec, $284.00 to pay …: 206, Fri 25 Dec, $34.00 to pay …: 213, Fri 25 Dec Jonah Whitlock: 205, Fri 25 Dec, $98.00 to pay
    who moves in tomorrow => says: 18 bookings arrive tomorrow, 37 people. …: 223, 3:15 pm, 2 people Callum Reid: No room yet, 4:00 pm, 2 people …: 117, 4:00 pm, 3 people …: 221, 4:00 pm, 2 people …: 213, 4:15 pm, 2 people …: 102, 4:30 pm, 3 people …: 128, 4:30 pm, 3 people …: 124, 4:45 pm, 1 person +10
    undo undo => says: What should I do again? Say it once more.
    who changed the arrival of priya and why => says: Guest AI, asked by you, at 11:26 am: Changed Priya Nair's booking: arriving about 5:00 pm. The words were: "priya comes at 5 pm"
  `, past)).toEqual([])
})

const work = history(demo(), [
  ['joel is ill today', LENA],
  ['report 109: the lamp is broken', LENA],
  ['check out nora', LENA],
  ['take 205 off the list', LENA],
  ['move elena to 110', LENA],
  ['elena pays 90 a night', LENA],
])
test('the last change of a kind, without a name', () => {
  expect(wrong(`
    undo the check-out => undoes: Taking back: Checked out Nora Pelletier from 116
    undo the check-in => lost: I cannot find that among the last changes. The record shows everything.
    undo the report => undoes: Taking back: Told the front desk about 109: The lamp is broken
    undo the lamp => undoes: Taking back: Told the front desk about 109: The lamp is broken
    undo joel being ill => offers undo: Taking back: Joel is not here today
    undo the list => undoes: Taking back: Took 205 off the cleaning lists
    undo the price of elena => offers undo: Taking back: Changed Elena Ruiz's price to $90.00 a night, takes off $47.00
    undo the move => undoes: Taking back: Moved Elena Ruiz from 109 to 110
    the move was a mistake => offers undo: Taking back: Moved Elena Ruiz from 109 to 110
    the check-in was a mistake => lost: …
    undo the refund => lost: I cannot find that among the last changes. The record shows everything.
    put elena back => offers undo: Taking back: Moved Elena Ruiz from 109 to 110
    move tomas back => says: Tomas Lindqvist had no other room before.
    bring nora back => offers undo: Taking back: Checked out Nora Pelletier from 116
    nora is still here => offers: Take back Nora Pelletier's check-out from 116. They leave today
  `, work)).toEqual([])
})

test('somebody who joined, or has a new password, changed nothing', () => {
  const joined: Entry = { id: 'j1', version: 99, at: work.now, by: LENA.name, via: 'hand', asked: '', lines: ['Chose a new password'], jobs: ['signIn'], undo: 'final', undoes: null }
  expect(wrong(`
    undo => undoes: Taking back: Told the front desk about 109: The lamp is broken
    undo the password => lost: …
    what did i do today => says: You made 1 change today. Told the front desk about 109: The lamp is broken…
    last change => says: Guest AI, asked by you, at 11:20 am: Told the front desk about 109: The lamp is broken
    oops => offers undo: Should I take this back? Told the front desk about 109: The lamp is broken
  `, { ...history(demo(), [['report 109: the lamp is broken', LENA]]), entries: [joined, ...history(demo(), [['report 109: the lamp is broken', LENA]]).entries] })).toEqual([])
  expect(wrong(`
    undo => says: There is nothing to take back.
    what changed today => says: Nothing was changed today.
  `, { entries: [joined] })).toEqual([])
})

const dirty = history(demo(), [['102 is dirty', LENA]])

test('right after it was done', () => {
  expect(wrong(`
    stop => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    stop, wrong room => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    stop wrong room => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    stop, 103 => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    stop, the wrong guest => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    stop stop => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    stop, cancel that => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    stop, clean 103 => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    stop, who arrives today => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    stop, message Elena => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    stop cleaning 102 => chooses: 102 is on the list of Amira. [Take it off the list]
    stop, do not clean it => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    wrong room => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    no wrong room => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    no the other one => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    no, the other room => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    not that one => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    no way => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    no, wait => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    wait no => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    no no => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    oops => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    my mistake => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    cancel that => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    take it back => undoes: Taking back: Marked 102 as "needs cleaning"
    take it back (looking at 102) => undoes: Taking back: Marked 102 as "needs cleaning"
    bring it back (looking at 102) => undoes: Taking back: Marked 102 as "needs cleaning"
    put it back (looking at 102) => undoes: Taking back: Marked 102 as "needs cleaning"
    take 102 back (looking at 102) => says: 102 is not closed.
    open it again (looking at 102) => says: 102 is not closed.
    no the other one (looking at 102) => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    no wrong room (looking at 102) => offers undo: Should I take this back? Marked 102 as "needs cleaning"
    do not undo that => says: All right. Nothing was changed.
    do not stop => says: All right. Nothing was changed.
    stop not => lost: I did not understand that. Try it in other words, for example like this.
    never mind => says: All right.
  `, dirty)).toEqual([])
})
