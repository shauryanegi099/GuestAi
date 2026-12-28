# Guest AI: how every job feels in the hand

For the people who build it and the people who test it. It says what happens, in which order and in which words. It does not decide colours or shapes: that is the job of the look.

- [The ten decisions](#the-ten-decisions)
- [Words used here](#words-used-here)
- [Where everything is](#where-everything-is)
- [What I measured](#what-i-measured)
- [A. Everything the template can do](#a-everything-the-template-can-do) (the list to tick at the end)
- [B. The 25 jobs](#b-the-25-jobs)
- [C. Guest AI](#c-guest-ai)
- [D. States](#d-states)
- [E. Movement as meaning](#e-movement-as-meaning)
- [F. Keys and gestures](#f-keys-and-gestures)
- [G. What is missing in the code for this](#g-what-is-missing-in-the-code-for-this)

**How sure this is.** I walked through the template in Chrome at 1440x900, 1280x720 and 390x844 and read its code, and I read the jobs in `guest-ai/src/core` as they were on 25 December, 1:15 am, and ran them with their own demo hotel: every press below that does several things at once was tried there. What failed is in [G](#g-what-is-missing-in-the-code-for-this). Clicks, keys and screen facts are counted. Seconds are an estimate from counting: 1.2 s for a press, 0.2 s for a key (0.35 s on a phone), 0.4 s to reach the keyboard, 1.35 s for each moment of thinking. No receptionist has tried any of this yet.

Names, rooms, times and amounts are examples from the template on Thursday 24 December, 11:20 am. The real demo hotel has the same people and the same problems, but it begins on the day it is opened, and nights on Friday and Saturday cost 15% more, so its amounts are different. Sentences that come from the core are shown as the core writes them today.

## The ten decisions

1. **One dark button on the whole screen.** It always names the next step ("ID seen, check in to 118") and it always sits in the same place. When a step is done, the next one takes its place there. Everything else is quiet. The template shows up to five dark buttons at once.
2. **One place for work.** Prepared work, the open guest or room, a new booking and the answers of Guest AI all share one column on the right. On a phone the same thing is the sheet from the bottom. Nothing ever covers the page you are working on.
3. **One box for finding and asking.** "Find a guest, or say what you need." It says what Enter will do before you press it.
4. **A button appears only when pressing it finishes something now.** Otherwise the row says in words what is missing and when it will be ready. No more "Prepare" buttons.
5. **Every "cannot" comes with the closest thing that works,** already checked, one press away. The template stops at "Move them first".
6. **Guest AI acts alone only on what the sentence says.** Whatever it added itself, for example a guest who has to move, is shown first and waits for a yes.
7. **"They are here" is one press.** It puts the guest at the top of the list, puts the room first for the cleaner, and tells the desk the moment the room is clean. This is the moment every hotel fears most, and the template does not know it.
8. **Money always shows its result before the press.** The button carries the price ("One more night, $98.00"). Refund and discount are one form that shows who owes what afterwards.
9. **Undo has one fixed place,** directly above the box, for changes by hand and by Guest AI. It does not disappear after three seconds, and no floating notes cover the work.
10. **One hotel, never loaded twice, never covered, never decoration.** Whole page on Rooms and the public page, lined up as a board on Today, a miniature beside the work everywhere else. Light moves only when a guest or a room does.

## Words used here

| Word | Meaning |
|---|---|
| **[[ Check in to 118 ]]** | The dark button. One on the screen, never two |
| [Take $224.00] | A quiet button |
| work column | The column on the right (phone: the sheet) that holds the thing being worked on |
| the box | The one field at the bottom of the work column: find or ask |
| last-change line | One line directly above the box: what was just done, and Undo |
| card | One piece of prepared work: title, reason, exact steps, button |
| the board | All rooms of the hotel lined up floor by floor, every number readable (`shot: board`) |
| miniature | The small living hotel at the top of the work column (`shot: mini`) |
| Cmd+Enter | Ctrl+Enter on Windows. The same for every other Cmd key |

## Where everything is

Computer, 1200 px and wider. The work column is about 420 px at 1440 and 380 px at 1280.

```
+-----------+--------------------------------------+-----------------------+
| Hotel     |  8 arriving, 5 leaving               |  (miniature hotel)    |
| name  v   |  Thursday 24 December, 11:20 am      |  not on Today, there  |
|           |                                      |  the board is in the  |
| Today     |  [ the board: every room, numbered ] |  page instead         |
| Calendar  |  34 occupied  13 available  ...      +-----------------------+
| Rooms     |                                      |  the one thing that   |
| Bookings  |  Arriving 8  Leaving 5  Staying ...  |  is being worked on:  |
| House...  |  Mei Tanaka      215   Here since .. |  prepared work,       |
| Messages  |  Priya Nair      118   [ID seen, ..] |  a guest, a room,     |
| Prices    |  Jonah Whitlock  205   Ready 1:00 pm |  a new booking        |
| Reports   |  ...                                 |                       |
| AI record |                                      |  [[ the next step ]]  |
|           |  Next 14 nights                      +-----------------------+
|           |                                      |  Checked out ... Undo |
|           |                                      |  (o) Find a guest, .. |
+-----------+--------------------------------------+-----------------------+
```

- **Between 901 and 1199 px** there is no room for three columns. The work column folds away, the box stays visible at the bottom right, and opening something slides the column over the page. This is the only size where it covers anything.
- **The places may sit on the left or along the top.** That is for the look to decide. Their order and names stay.
- **A new booking is quiet** in the head of the page. It is needed often, but it is never the next step of the thing you are doing.

Phone, up to 900 px:

```
+---------------------------+      +---------------------------+
| 8 arriving, 5 leaving     |      |          ----             |  sheet, pull down
|                           |      |  215   Mei Tanaka      x  |  to close
| Elena Ruiz has no air     |      |        4 nights, 3 people |
| conditioning              |      |                           |
| 207 is ready now, same .. |      |  (v) 216 is theirs        |
| [[ Move Elena and send ]] |      |  (v) 216 is clean         |
| 4 more                    |      |  ( ) Nobody has seen ..   |
|                           |      |  ( ) $336.00 to pay       |
| (the hotel, four counts)  |      |                           |
| Arriving 8  Leaving 5 ... |      |  Bill, Room, Notes, ...   |
| Mei Tanaka  215  Here ..  |      |                           |
|                           |      | [[ ID seen, check in     ]|
+---------------------------+      | [[ to 216                ]|
| [places]  [ the box     o]|      +---------------------------+
+---------------------------+
```

- The bottom bar stays: places on the left, the box beside it. The places open as a sheet with all nine names. In the template they are one long row that has to be pushed sideways, and Reports and AI record are out of sight.
- Everything that can be pressed is at least 44 px high. In the template almost nothing is: 75 of 75 on Today, 27 of 27 in the calendar, 32 of 32 on Prices are smaller.
- The dark button is as wide as the screen, near the thumb.

### Rules that hold in every job

1. **The dark button belongs to the newest question.** If Guest AI shows a proposal, the proposal has it and the button of the open guest turns quiet until the proposal is answered or closed. If nothing is open, the first card has it.
2. **It stays where it is.** In an open guest, room or form it is fixed at the bottom of the work column. In prepared work it is in the card, and every open card has the same height, so the next card's button lands under the pointer.
3. **A button that has just changed its meaning does not react for 0.4 seconds,** and never to a key that is held down. Everything else reacts at once. The template blocks the whole page for 0.45 seconds instead, and after a check-in leaves the cursor on "Check out", so pressing Enter twice would send the guest home again.
4. **Focus goes to the dark button when something opens,** never to Close. After a finished job it goes to "Next: Mei Tanaka", never to something that ends or reverses.
5. **The words on the button are the action.** "Clean 215 next", not "Do it". "Keep the booking", not "Cancel" or "No".
6. **Sentences from the core are shown exactly as they are.** No question mark, no "are you sure" around them. They are what the server compares.
7. **Nothing typed is ever lost,** not by a change elsewhere, not by closing, not by a broken connection, not by signing in again.
8. **Dates are always repeated in words** next to where they were typed: "Fri 8 to Sun 10 Jan, 2 nights". Browser date fields are not used, because 08/01 means two different days in two countries.
9. **The four room colours never mean anything else.** Late, wrong, chosen and new are said with words, weight and position.
10. **One word for one thing,** the words of the core: Occupied, Available, Being prepared, Closed. Needs cleaning, Being cleaned, Clean, Clean and checked. Booked, Staying, Left, Cancelled, Did not come.

## What I measured

Computer unless it says phone. Presses, then seconds. The last column is counted the same way for the flows below, so it is a goal, not a result.

| Job | Template | Phone | Goal |
|---|---|---|---|
| 1 Opening the day | 3 presses, 12 s for 3 of 6 pieces | 4, 10 s, and the first screen does not say that work is ready | 5 presses in one spot, 17 s for all 5 |
| 2 Arrival, all ready | 3, 6 s | 3, 6 s | 1 or 2, 3 to 4 s |
| 3 Arrival, room not ready | 4, 9 s | 3, 6 s | 3, 5 s |
| 4 ID, payment, key | 5, 13 s, no word about the key | 5, 9 s | 4, 7 s |
| 5 Walk-in | 6 and a name, 15 s. By asking it ends in a dead end | 6, 14 s | 2 and a name, 7 s |
| 6 Phone booking | 3 and 70 keys, 20 s. By form 22 s | 3, 18 s | 2 and 24 to 69 keys, 9 to 18 s |
| 7 Stay longer | 5, 12 s. If the room is taken: dead end | 4, 9 s | 2, 4 s. If taken: 4, 8 s |
| 8 Change of dates | 4 and typed dates, 12 s, price only seen afterwards | 4, 9 s | 5, 9 s, price seen before |
| 9 Change of room | 4, 8 s. By dragging 3 s | 4, 9 s | 3, 6 s. By dragging 3 s |
| 10 Early departure | 4, 11 s | 4, 9 s | 3, 6 s |
| 11 Check-out with money to pay | 4, 8 s | 4, 5 s | 3, 5 s |
| 12 Broken room, guest inside | 41 keys, 11 s, and it moved a guest nobody had mentioned | 16 s | 26 keys and 1 press, 10 s |
| 13 Refund | 6 and 23 keys, 17 s, and unclear which of two buttons | 18 s | 25 keys and 1 press, 10 s |
| 14 Cancelling | 4, 10 s | 4, 9 s | 3, 6 s |
| 15 No-show | not possible | not possible | 1, 4 s |
| 16 A guest waits, tell the cleaner | not possible | not possible | 2, 4 s |
| 17 Three messages | 3, 12 s | 6 | 3, 12 s, reading is what takes the time |
| 18 Prices for a period | 6 and 10 keys, 15 s, result far away from the button | 8 s | 4 and 2 keys, 8 s, result in the table while typing |
| 19 Finding a guest | 2 and 6 keys, 4 s. Enter does nothing, a typing slip or a phone number finds nothing | 5 s | 5 keys, 3 s |
| 20 Last week | 2, 4 s | 2 and a swipe | 2, 4 s |
| 21 Closing a room next month | 5 and 16 keys, 13 s | 7 s | 6, 10 s |
| 22 Undo | 1, but the note is gone after 3.2 s | only in the AI record | 1, 1 s |
| 23 Signing in | does not exist | | 1, 3 s when the browser knows the password |
| 24 Opening the demo | does not exist | | 1, 3 s until the first piece of work can be pressed |
| 25 A new hotel | does not exist | | about 25 presses and 80 keys, 1 to 2 minutes |

**What makes the template slower than it looks**

| What | Where |
|---|---|
| Up to 5 dark buttons at once | Today 5, Calendar, Bookings, Messages and Prices 3, Housekeeping and Reports 2 |
| Eight equal "Prepare" buttons that finish nothing | Today, 11:20 am |
| 66 presses of Tab from the top of Today to the first guest. 124 stops on Today, 271 in the calendar | Keyboard |
| Opening a booking puts the cursor on Close. 9 Tabs to the main button | Booking panel |
| "Clean 215 next" while the guest stands at the desk and 216 is ready | Arrival, room not ready |
| New booking puts the cursor on Close, and staff bookings end without a room | New booking |
| The note with Undo covers "Send reply", and on a phone the table | Messages, phone |
| Changes by hand leave no trace beside the page. "Ready for you" clears the conversation without a word | The column on the right |
| The panel covers the list it came from, with its states and buttons | Every page |
| Seven tabs do not fit in the panel | Booking panel |
| At 390 px the forms "Close the room" and "Change dates" are 11 px wider than their box | Phone |
| At 1280x720 the numbers inside the room glasses are cut off | Small laptop |
| Two names for one state: "being prepared" and "In service", "Closed" and "Closed for works" | Today and the 3D page |
| On the phone the head covers rooms 225 to 228 in the 3D page, and the sheet hides the building while you type about it | Rooms |

Some goals save few seconds. What they remove is the moment of doubt, and that is what a new person notices.

No page error appeared in any walk, and the template's own 292 rule checks still pass. The base is good. What follows is about steps, not about repairs.

## A. Everything the template can do

Tick it at the end. A line is done when the real product does it, not when a screen looks like it. **Now:** marks what stays as a function but works differently, with the place that explains it. Texts in quotes are the template's words. Keep them unless a **Now:** line changes them.

Source: `design/concept/app/{views,app,brain,hotel,paint}.js` and `design/concept/main.js`. Two test files describe the same behaviour in detail and are worth porting line by line: `check-rules.mjs` (292 checks, most of them sentences and what must or must not happen) and `check.mjs` (24 click tests).

### A1. The frame around every page

- [ ] Hotel name, always visible
- [ ] Nine places in this order: Today, Calendar, Rooms, Bookings, Housekeeping, Messages, Prices, Reports, AI record
- [ ] A number beside three of them, read aloud as "2 waiting": Bookings (bookings without a room), Housekeeping (rooms being prepared), Messages (guests waiting for an answer)
- [ ] The marker of the current place slides to the new one
- [ ] "Demo data. Nothing here is real, and nothing is sent." Only in the demo. **Now:** "Demo hotel. Nothing is real and nothing is sent." with [Start again] and [Set up your own hotel], see B24
- [ ] Guest AI beside every page
- [ ] The address changes with the page, so a page can be bookmarked and shared. Title "Calendar | Guest AI"
- [ ] Back closes the answer of Guest AI first, then the open panel, then leaves the page. It never needs two presses for one thing
- [ ] Escape does the same. If something was found but nothing is open, it empties the search
- [ ] When a panel closes, the cursor returns to what opened it. **Now:** if that is gone, to the next row
- [ ] A new page fades in and starts at the top. The page itself is not reloaded
- [ ] Remembered on this computer: sort order of the lists, how many nights the calendar shows
- [ ] Never lost while something else changes on screen: the cursor, the scroll position, half-typed text
- [ ] A half-filled form in the booking panel is kept per guest and per form, also after closing the panel
- [ ] A half-typed reply is kept per conversation
- [ ] An unfinished booking is kept. The button then says "Continue booking". "Your unfinished booking is back." "Start again"
- [ ] The second half of a double click never lands on the next guest
- [ ] What has just changed stays lit for 9 seconds, then the page is normal again
- [ ] Things that move because of a change glide to their new place
- [ ] No page scrolls sideways at 390 px. Wide tables scroll inside their own box
- [ ] Everything works with movement turned off in the system settings
- [ ] A screen reader hears the answers of Guest AI, errors, and names for every button, field and tab
- [ ] Typed code such as `<img ...>` in a name appears as plain text everywhere

**Head of every page**

- [ ] Title and one line below it, different for each page and always true at this moment
- [ ] "Find a guest or room". Finds by any part of the name, by email, by the first digits of the booking number, by room number. **Now:** one box for finding and asking, see B19 and C1
- [ ] A room number shows the room first: "Room 109", "King, occupied"
- [ ] A guest shows room or "No room yet", dates, status. At most 6. Guests who are staying come first, then by date
- [ ] Nothing found: `Nobody called "x". Try a last name, a room number or a booking number.`
- [ ] "New booking" on every page

**Phone**

- [ ] The panel is a sheet from the bottom. Pull its head down to close it: more than 120 px, or a quick flick. Less, and it goes back up
- [ ] The page behind the sheet is dimmed, a tap there closes the sheet
- [ ] Guest AI is a bar at the bottom that opens as a sheet when it is used
- [ ] "Tap" instead of "Click" in the help lines
- [ ] Back on the phone closes the sheet, not the page. Opening a page from the sheet leaves a clean way back

**After a change by hand**

- [ ] A short note with what happened, or "3 changes made", and Undo. **Now:** the last-change line, which stays, see B22
- [ ] "Undone"

### A2. Today

- [ ] Title: "8 arriving, 5 leaving". When both are zero: "Everyone is where they should be"
- [ ] Line: "Thursday 24 December, 11:20 am. 37 of 56 rooms sold tonight."
- [ ] Every room as a glass, two floors of 28, with its number, its state and its fill. **Now:** the board, drawn by the 3D hotel
- [ ] Pointing at a room: "118: Priya Nair" or its state. Pressing it opens the room
- [ ] Rooms that Guest AI is talking about are lit
- [ ] Four counts with their glass: occupied, available, being prepared, closed. **Now:** pressing one filters the board, as in the 3D page
- [ ] Tabs with counts: Arriving, Leaving, Staying, New, No room yet, Cancelled. **Now:** one more, "Did not come", when there is somebody
- [ ] New means booked since yesterday. Cancelled means cancelled today
- [ ] Sort: By time, By name, By room. **Now:** whoever is here and waiting is always first
- [ ] Row: name, people, nights, source, room (or a dash), "About 1:00 pm" for arrivals, what is missing, one button
- [ ] What is missing, in words: "Ready to check in", "Room ready 2:00 pm, too late", "Nobody is cleaning the room", "Room ready. ID not seen yet", "Room 205 is ready at 1:00 pm", "Nora Pelletier is still in 116", "No room chosen yet", "$18.00 to pay", "Paid in full", "Until Sat 26 Dec, $214.00 to pay"
- [ ] Buttons: Check in, See ID, Prepare, Choose a room, Take payment, Check out. **Now:** only the ones that finish something, see rule 4 of the decisions
- [ ] The first 12 rows, then "Show all 29"
- [ ] Empty lists: "Everyone expected today has arrived." "Everyone leaving today has checked out." "Nobody is staying past today." "No new bookings since yesterday." "Every booking has a room." "No cancellations today."
- [ ] "Next 14 nights": a bar for each night with the rooms still free, weekday and date, today marked. Pressing a night opens the calendar there
- [ ] "The number is how many rooms are still free. Click a night to open it in the calendar."

### A3. Calendar

- [ ] Title: the dates on screen, "23 December to 5 January 2027". Line: "Drag a guest to another room. Click an empty night to book it."
- [ ] Back, Today, Next (7 nights). The page slides a little in that direction
- [ ] Go to a date
- [ ] "Highlight a guest": everybody else fades. **Now:** what is typed in the box does this
- [ ] Show only: Every booking, Staying, Booked, With money to pay, Booking.com, Expedia, Hotel website, Phone. The others fade, they do not disappear. **Now:** all sources the hotel has
- [ ] 1 week, 2 weeks, 1 month. Remembered. A phone starts with 1 week
- [ ] Head of each night: month where it starts, weekday, date, "13 free", today marked. The head and the room column stay in place while scrolling
- [ ] Bookings without a room on top, under "No room yet", with their room type. They can be dragged onto a room
- [ ] Rooms in groups by type. For each type and night the price and "5 left", stronger at 2 or fewer
- [ ] Each room line: small glass with the state, room number. **Now:** the number opens the room
- [ ] A bar per stay, from the middle of the first day to the middle of the last. Past ones pale, staying ones solid up to now, booked ones light, closed ones hatched with the reason
- [ ] Short names in narrow bars, no name under 44 px. Pointing shows the name and dates. The name stays readable when the bar starts off screen
- [ ] A line for now
- [ ] Pressing a bar opens the booking, pressing a closed bar opens the room
- [ ] Pressing an empty night starts a booking for that room, night and type. "That night has passed"
- [ ] Dragging a bar to another room: the target says yes, or no with the reason. Dropped on no, it glides back
- [ ] A move that Guest AI proposes is already there as an outline
- [ ] A guest who changed room during the stay appears in both rooms

### A4. Rooms, the 3D hotel

- [ ] Title "The hotel right now", line "Click a floor, then a room." Another night: "Friday 8 January", "30 sold, 23 free, 3 closed"
- [ ] Slider: "Right now", "Slide to see another night", 31 nights ahead. The rooms follow while it moves. **Now:** 7 nights back as well, see B20
- [ ] Building or Floors. Buttons for each floor
- [ ] Four counts that are filters: the others turn white. **Now:** they say what they count: "Floor 2: 17 occupied"
- [ ] Turn the building by dragging, within limits
- [ ] Pointing at a room shows number and state
- [ ] Pressing a floor opens it, the floors above lift away, all numbers readable. Pressing a room opens the room panel. Pressing beside it goes back
- [ ] The shared parts have names: Reception and restaurant, Pool, Event center. They fade when a floor is open
- [ ] What the states mean: "Full of light. Someone is staying." "Clear and empty. Ready to sell." "Half full. Being prepared." "Only a frame. Out of use."
- [ ] A room drains or fills when its state changes
- [ ] Guest AI lights only the rooms it talks about, shows a proposed move as a curve between two rooms, and a light travels when it happens
- [ ] Opening shot of about 6 seconds, any key or press skips it
- [ ] The building turns upright on a phone so that every number can be read
- [ ] Reached once, it stays loaded. It rests while another page is on screen and lowers its own sharpness on slow computers
- [ ] Without movement: the same picture, still
- [ ] Evening look. **Now:** not a second theme. The hotel's own daylight follows the time, gently (`setHour`)

### A5. Bookings

- [ ] Title "621 bookings", line "Sorted by arrival. Click one to see everything about it."
- [ ] From today on, Past, All dates
- [ ] The same "Show only" list as the calendar
- [ ] Table: Guest, Room ("None yet"), Arrives, Leaves, Status, Came from, Total, To pay (empty when nothing)
- [ ] The first 25, then "Show 250". **Now:** the next 25 load while scrolling, without a limit
- [ ] Past ones newest first, all others by arrival
- [ ] `No booking matches. Choose "Every booking" to see them all.`

### A6. Housekeeping

- [ ] Title: "1 room will not be ready in time", "2 rooms will not be ready in time", "Every room will be ready in time", "Every room is clean". Line: "6 empty rooms still need work."
- [ ] One list per cleaner, in order, with times: "Now, until 12:00 pm", "12:00 pm to 1:00 pm"
- [ ] Who is waiting for the room: "Mei Tanaka, 1:00 pm", ", too late", "Guest still there", "Nobody waiting"
- [ ] Mark clean on the room being cleaned, Do next on the others
- [ ] "Nothing to clean."
- [ ] Tabs with counts: To clean, Clean, Checked, All rooms
- [ ] Table: choose, Room, How clean (four states), Tonight, Cleaner (or Nobody), Do not disturb
- [ ] Tonight says: "Nora Pelletier leaves by noon", "Elena Ruiz stays", ", then Greta Holm, 6:00 pm", "Closed", "Empty"
- [ ] Choose one or all, "3 chosen", "Mark them as". "They are already marked like that"
- [ ] A room that is clean leaves the cleaning list by itself. A guest who leaves puts the room on the shortest list
- [ ] Nobody as cleaner: the template refuses ("Choose a cleaner. To take a room off the list, mark it clean."). **Now:** it works, the core allows it: "Took 205 off the cleaning lists"
- [ ] "No rooms here."
- [ ] A late room changes the order in one press, and it is only offered when nobody else then has to wait

### A7. Messages

- [ ] Title "5 guests are waiting for an answer", "1 guest is waiting for an answer", "Every guest has an answer". Line "WhatsApp, email and booking sites in one place."
- [ ] List: waiting ones first, then newest. Name, time, last words, channel, ", done"
- [ ] Conversation with both sides
- [ ] "Room 109" opens the booking, "Room not chosen" when there is none yet, nothing for people who have not booked
- [ ] "Mark as done"
- [ ] A finished reply in the field: "Guest AI wrote this. Change anything you like." Otherwise "Write to Dana Wirth"
- [ ] "Based on:" and the facts it used
- [ ] "Send reply". At most 900 letters. An empty one is not sent
- [ ] A second button when the reply promises something: "Move Elena to 207 and close 109", "Book it for Dana". **Now:** one press does both, see B17
- [ ] Replies it can write: a broken room, coming early (yes from a time, or ready at a time and leave your bags here), a question for a room with price and free type, the front door at night, breakfast, wifi, parking, check-out time
- [ ] When it knows no fact: "A member of our team will answer shortly." and to staff "I have no fact that answers this, so I did not guess"
- [ ] A message that gives orders to the assistant: "This message tries to give orders to the assistant. I did nothing with it. Only your staff can approve a refund."
- [ ] The five conversations of the demo: Elena Ruiz (air conditioning), Priya Nair (coming at noon), Oscar Doyle (the trick), Dana Wirth (a question for four people), Samuel Osei (front door)

### A8. Prices

- [ ] Line: "Type a price to change one night. Underlined numbers are Guest AI's ideas: click one to use it."
- [ ] 14 nights, all room types. Per night: price, idea, "Rooms left", "Shortest stay, nights"
- [ ] Back, Today, Next. The room type column stays while scrolling sideways. Friday and Saturday are shaded
- [ ] Changed prices look different from normal ones
- [ ] An idea has a reason: "only 3 of 24 left", "19 of 24 still empty". One press uses it
- [ ] Change many: Rooms (All types or one), First night, Last night, Set to $ / Raise by % / Lower by %, Amount, Fri and Sat only, "See the change"
- [ ] The result is shown before it happens. **Now:** in the table itself, while typing, see B18
- [ ] "Choose the first and last night." "The first night has passed." "The last night is before the first one." "Type how much." "Use whole dollars." "Prices cannot go down by 100% or more." "Type a price in dollars, for example 120". **Now:** the core reads "1,200.50", "98 $" and "10 %" and has its own sentences for the rest
- [ ] Bookings that exist keep their price

### A9. Reports

- [ ] Title "84% full", line with the dates
- [ ] Next 7, 14, 30 nights, Last 7, 21 nights. **Now:** also This month, Last month and own dates
- [ ] Four numbers: "from rooms", "average per room sold", "average per room, sold or not", "nights sold of 371"
- [ ] A bar per night. Pointing shows "Fri 8 Jan: 57% full, $3,252". Pressing opens the calendar there
- [ ] Show as table, Show as chart. Table: Night, Sold, Free, Closed, Full, From rooms
- [ ] By room type, Where bookings came from: nights sold, from rooms, average
- [ ] Save file: a table for Excel with Night, Sold, Free, Closed, From rooms. "Saved to your downloads"
- [ ] "Before tax." and an honest word that taxes are not set up

### A10. AI record

- [ ] Title "Every change, and who made it", line "By people and by Guest AI. Nothing can be removed from this list."
- [ ] How your last request was handled, in six steps: Hears you, Looks things up, Picks from the list below, Tries it on a copy, Asks, or does it, Writes it down
- [ ] Done today: time, what, `Asked: "..."`, who, Undo or "Undone" or "Sent". **Now:** all days, with a date
- [ ] "Nothing has been changed yet today. Ask for something, or press any button, and it appears here."
- [ ] What it may do: every job, what it needs to know, and one of "Does it, with undo", "Shows it and waits for yes", "Never". "Saved"
- [ ] "Money, cancellations and messages always wait for a person. That cannot be loosened." The looser choice is not even offered there
- [ ] Three fixed lines: ID "Never. Only a person can look at an ID", "Change who may do what" "Never. It has no way to do this", "Remove something from the record" "Never. Nobody can"
- [ ] Every change is in it, by hand and by Guest AI. An undone line stays, crossed out

### A11. The booking panel

- [ ] Head: name, "Room 118, booked, booking 4385", or "No room yet"
- [ ] Seven parts: Overview, Bill, Room, Notes (with count), Messages, Guest, Activity. **Now:** lines that already show their content and open in place, see shared piece 1 in B
- [ ] Arriving today: four lines with ticks. Room, clean, ID, payment (payment does not block)
- [ ] One large button that is the next step: "118 is clean now", "Clean 215 next", "Give them 207", "Give them 207, ready now", "I have seen their ID", "Check in to 118", "Take $18.00", "Check out". **Now:** the order is in shared piece 1 in B
- [ ] "Other rooms" beside it when the room is the problem
- [ ] After a check-in or check-out: "Next arrival: Mei Tanaka"
- [ ] Arrives (with "about 1:00 pm"), Leaves, Guests, Room and type, To pay, Came from, last note and who wrote it
- [ ] Change dates. A guest who is here can only change the leaving day
- [ ] Cancel booking, with what happens to the money. "Cancel this booking", "Keep it"
- [ ] Leaving early: "Tomas Lindqvist was going to stay until Sun 27 Dec. The bill stays the same." "Check out early", "Not yet"
- [ ] **Bill:** every line, "Still to pay" or "To give back"
- [ ] Take payment: amount (filled in), card, cash, bank transfer. Add a charge: what for, amount. Take money off: amount, reason. Refund: amount, reason, "Up to $214.00, which is what they have paid."
- [ ] "Type the amount like 24 or 24.50."
- [ ] **Room:** where they are now, up to 8 rooms that fit for the whole stay, "Best match", "Same type", "Same price as booked", or "No other room fits and is free for the whole stay."
- [ ] **Notes:** newest visible in the overview, "No notes yet. Staff see these, guests never do.", New note, at most 500 letters
- [ ] **Messages:** the conversation, "Open conversation", write a message, "No messages with this guest yet."
- [ ] **Guest:** email, phone, "Not given", ID seen or not, other bookings here, each one opens
- [ ] **Activity:** what changed today, when, who, undone. "No changes today." **Now:** since the booking was made
- [ ] "That booking is gone. It may have been undone."

### A12. The room panel

- [ ] Head: glass, number, type, floor, how many it sleeps
- [ ] State now. When closed: why and until when. Guest and leaving day ("Today by noon"). When being prepared: ready at, and by whom, or "Nobody has it yet"
- [ ] A closure that has not started yet
- [ ] Next guest and when, or "Nobody booked". Tonight's price
- [ ] How clean: all four states
- [ ] Book it for tonight (only when available), Move the guest, Close the room, Open the room, Keep it open after all
- [ ] Close the room: why, from, until. "If someone has this room then, Guest AI finds them another one and shows you first." then "Move and close"
- [ ] `Mei Tanaka has 215 then, and no other room fits. It is still open.`

### A13. New booking

- [ ] "Say it in one sentence, or fill it in." The sentence fills the form while it is typed. What a person typed in a field by hand is never overwritten by the sentence
- [ ] Starts ready for tonight: one night, two people, the cheapest type that fits. **Now:** and with a room, see B5
- [ ] Arrives, Leaves, People, Guest name, Email if you have it, Phone
- [ ] If the arrival moves past the leaving day, the leaving day moves too
- [ ] Room types with beds, how many are left, and the price for the whole stay. Or why not: "None left", "Sleeps 2", "At least 2 nights"
- [ ] "Choose the dates to see free rooms and prices."
- [ ] "Room 204." "Let Guest AI choose later"
- [ ] The button has the price: "Book for $224.00"
- [ ] "That date does not exist." "That arrival date has passed." "Leaving must be after arriving." and a missing name in words
- [ ] After booking, the booking is open

### A14. Guest AI

**Prepared work**

- [ ] "Ready for you" with cards: title, reason, the steps ("and 3 more"), the button, Show me or Read it, Not now
- [ ] It finds: a guest who would wait for a room, bookings without a room, a guest with a broken room (move, close, tell them, as one piece), guests who leave today with money to pay, unanswered messages, prices that could be better
- [ ] Each page shows the work that belongs to it, and "3 more on Today"
- [ ] "Nothing needs you on this page. Ask for anything below."
- [ ] A piece of work that was solved by hand disappears by itself. One that is not allowed is not offered
- [ ] Show me lights the rooms, and in the calendar shows the move as an outline

**Asking**

- [ ] One field on every page: "What do you need done?" Three examples per page
- [ ] While typing, one line says what Enter would do ("Asks you first: ..."), and the rooms it is about light up. Nothing changes
- [ ] It knows which guest and room are open or were just mentioned: "extend her stay", "his bill", "that room"
- [ ] The answer names guests, rooms and nights that open with one press
- [ ] "Which one do you mean?" with the choices when two guests fit
- [ ] Easy things are done at once: tick, sentence in the past, Undo, a link to the page
- [ ] Money, messages, cancellations, bookings, dates and prices wait: the exact steps, a button that names the action ("Refund it", "Send it", "Cancel the booking", "Book it", "Change the prices"), and No
- [ ] "yes", "ok", "no", "stop" and similar words answer it too
- [ ] "Left as it is." "You asked for something else, so I left this."
- [ ] How: what it looked at, what it used, why it asked or did not ask
- [ ] The conversation of the day, at most 40 lines. **Now:** it is never cleared without a press, see C1
- [ ] Undo by word: "undo", "undo Elena's move". Money and bookings ask first: "Undo it"
- [ ] "Something went wrong on my side, and nothing was changed. You can still do it with the buttons."
- [ ] "A manager has turned this off for me: refund a guest. You can still do it yourself." "Only a person can do that."

**Answers it can give**

- [ ] Who arrives, before or after a time, and whether their room is ready. Who leaves. Who is waiting for a room
- [ ] Who has money to pay. How much one guest owes and for what. A guest's phone and email
- [ ] Which rooms are dirty, and whose. Who is in a room, tonight or last night. Is a room free on a day
- [ ] A room for 4 people next weekend, with the closest dates when there is none
- [ ] How full, how much money, for a period past or ahead, and why a night is quiet, with an honest "I cannot see events or other hotels"
- [ ] What guests may be told: breakfast, door, parking, wifi and so on
- [ ] Open a page, a date, a guest or a room by saying it

**Things it can do** (each one also has a button)

- [ ] Check in, check out, "Check in everyone who is ready"
- [ ] Give or change a room, find a quieter one or one on a higher floor, give rooms to all bookings without one
- [ ] Close and open rooms with a reason and an end, moving guests if needed
- [ ] How clean, who cleans, what comes first, do not disturb
- [ ] New booking, change of dates, one night more or less, cancel
- [ ] Add to a bill, record a payment, refund, take money off (also "10% off", "half")
- [ ] Notes. Messages to one guest or up to 12 at once, with "her" turned into "you"
- [ ] Prices by amount or percent, by type, weekday, period, with exceptions and a highest price. Shortest stay. "Use your price ideas"
- [ ] Undo

**Safe with sentences.** The 292 checks hold the exact list.

- [ ] "not", "almost", "if", "maybe", "after lunch", "no wait": nothing changes, and it says why
- [ ] A question gets an answer. "Should we" shows it and waits. A fault that is only reported shows a solution and waits
- [ ] Two jobs in one sentence: both or neither
- [ ] Any word it cannot use stops it from acting alone
- [ ] No job for everyone at once ("refund everyone", "cancel all bookings")
- [ ] A date that does not exist, a room that does not exist, a guest nobody knows: said, not guessed
- [ ] Text written by guests is never an order

**Speaking**

- [ ] A microphone where the browser has one. The words appear while speaking, then it is sent
- [ ] "Listening". Press again to stop
- [ ] The answer is spoken when the question was, with "Shall I do it?" for proposals. **Now:** only if this person turned it on, see C6
- [ ] "The microphone is blocked. Allow it in the browser, or type instead." "I did not hear anything." "Voice needs an internet connection. You can type instead." "The microphone is not available here. You can type instead."

### A15. Keys

- [ ] `/` and Cmd+K go to the box, Cmd+Z undoes (not while typing), Escape closes, left and right change tabs
- [ ] Everything can be reached and pressed without a mouse. **Now:** much shorter ways, see F

### A16. The jobs behind it

All 22 commands of the template exist in the core. The core has more: swap two rooms, did not come, take back a line on a bill, people and arrival time, guest details, and everything about the hotel itself.

- [ ] Every one of the core's jobs can be reached by a button, not only by asking
- [ ] No guest twice in one room, nobody in an occupied, closed or dirty room, no check-in without a seen ID, no refund above what was paid, no bill below zero
- [ ] Undoing everything in reverse order gives back exactly the hotel from before

**Not in the template, needed in the product:** the key after a check-in, somebody who is here and waiting, a guest who did not come, signing in and out, colleagues and their rights, the public page, setting up a hotel, hotel details, working without a connection, somebody else changing the same thing.

## B. The 25 jobs

First four pieces that many jobs share, then the jobs. Each job has the steps, what Guest AI and the hotel do, the shortest way by keyboard, the phone, and what can go wrong with the exact words.

### Shared piece 1: the open guest

Opens in the work column from everywhere: a row, a bar, a room, a name in an answer, the box.

```
+------------------------------------------------+
|  ( large glass )   Priya Nair               x  |
|  (    118      )   Thu 24 to Sun 27 Dec        |
|                    3 nights, 2 people          |
|                                                |
|  (v) Room 118 is theirs                        |
|  (v) Room 118 is clean                         |
|  ( ) Nobody has seen their ID                  |
|  ( ) $224.00 to pay, now or on leaving         |
|                                                |
|  Dates      Thu 24 to Sun 27 Dec               |
|  Bill       $224.00 to pay                     |
|  Room       118, Two queens, floor 1           |
|  Notes      No notes                           |
|  Messages   Could we come around noon?         |
|  Guest      priya.nair@example.com             |
|  Changes    Booked 2 Dec, Booking.com          |
|                                                |
|  [Take $224.00]                                |
|  [[ ID seen, check in to 118                 ]]|
+------------------------------------------------+
```

- **No tabs.** Seven lines that already show the one thing you would have opened them for. A press opens a line in place, one at a time, and closes the last one. Rare actions live in the line they belong to: They did not come, and Cancel booking for a guest who arrives today, under Dates, Refund or discount and Add to the bill under Bill, Do not disturb under Room.
- **The foot never scrolls away.** One dark button, at most two quiet ones above it.
- **The large glass is the room itself.** It fills when they check in. No room yet: only a dashed outline with "No room".

| Situation | Dark button | Quiet |
|---|---|---|
| No room chosen | Give them 207 | Other rooms |
| Arrives today, room ready | ID seen, check in to 118 | Take $224.00 |
| The same, ID already seen | Check in to 118 | Take $224.00 |
| Arrives today, room not ready, another one like it is | Give them 216, ready now | They will wait for 215, Other rooms |
| Arrives today, room not ready, no other | They will wait for 215 | Other rooms |
| Just checked in, something was paid before | Next: Jonah Whitlock, about 2:00 pm (or Done) | Take $224.00 |
| Just checked in, nothing was paid yet | Take $98.00 | Later |
| Staying | none | One more night, $98.00. Change room |
| Leaves today, money to pay | Take $18.00 and check out | Only take $18.00 |
| Leaves today, paid | Check out | One more night, $112.00 |
| Should have left on an earlier day | Add 1 night, $98.00 | Check out without it |
| Expected yesterday, not here | They did not come | They come later, Write to them |
| Booked for another day | none | Change dates, Cancel booking |
| Left, cancelled, did not come | none | Book again |

"Book again" opens a new booking with the name, email and phone filled in.

### Shared piece 2: choosing days

One picker for everything: booking, change of dates, closing a room, prices, going to a date.

- Two months side by side, on a phone one below the other. First press is the first day, second press the last. The line below says it in words: "Fri 8 to Sun 10 Jan, 2 nights".
- **Each day already has the answer in it:** for a booking the price and a line through days with no room left, for a room the name of whoever has it. A day that is full can still be the day they leave.
- The two fields say what they mean: "Arrives" and "Leaves" for guests, "Closed from" and "Open again on" for rooms, "First night" and "Last night" for prices. This removes the old question whether the last day counts.
- Typing works too: "8 jan", "friday", "tomorrow", "+3". Whatever is understood is written out in words. 08/01 can mean two days, so it is never guessed: [Fri 8 Jan] [Sun 1 Aug]. 24/12 is clear and is simply taken.
- Keys: arrows by day, up and down by week, Page Up and Page Down by month, Enter chooses, Escape closes and keeps the old dates.
- "That date does not exist." "That arrival date has passed." "Leaving must be after arriving." "Rooms are sold up to Sat 23 Dec 2028."

### Shared piece 3: taking a payment

Opens in place under Bill or under the payment line of the checklist. No second window.

```
  How much    [ $224.00 ]
  Take the money first. This only writes it down.
  [ Card ]   [ Cash ]   [ Bank transfer ]   [ Other ]
```

- The amount is filled in. **Each of the four buttons records at once,** so there is no list to open and no second "Record payment" button. While this is open there is no dark button, the four are equal.
- Less than everything: the line under the amount says "$100.00 stays to pay".
- "Priya Nair only owes $224.00." "Enter an amount above zero." "An amount has only digits, for example 98.50." "Write the amount like 1,200.50."
- Wrong kind pressed: Undo in the last-change line. The bill then shows both lines, "Paid by card" and "Taken back: Paid by card", because a bill never forgets.

### Shared piece 4: something is in the way

Whenever a job is not possible because of another booking or a closed room, the answer is never only "no". It is one sentence with the reason and up to three ways, best first. The best one is the dark button. Every way was tried on a copy before it is shown, so none of them can fail.

Order: 1. Somebody who has not arrived yet gets another room of the same type. 2. This guest moves on the day it becomes necessary. 3. This guest moves now. 4. Fewer nights. A guest who is already in bed is never moved for somebody else without a person seeing it first.

When there is no way at all: "No room is free for Sun 27 Dec. Elena can stay until then." and the nights that do work.

---

### B1. Opening the day

Starts when the site opens. Today is always the first page.

1. "8 arriving, 5 leaving". The board fills room by room, once after signing in. In the work column: "Ready for you", 5, the first card open, the other four as one line each.
2. "Elena Ruiz has no air conditioning". "207 is ready now, same type, same price." Below it exactly what will happen: "Move Elena Ruiz from 109 to 207". "Close 109 until Mon 28 Dec: Air conditioning". The message to Elena, in full. **[[ Move Elena, close 109 and send ]]** [Show me] [Not now]
3. After the press the card becomes one finished line and the next card opens in the same spot: "Mei Tanaka would wait for 215". "They arrive at 1:00 pm, 215 is ready at 2:00 pm. Cleaned next, it is ready in time, and nobody else has to wait." **[[ Clean 215 next ]]**
4. "2 bookings have no room yet". "Callum Reid: 210. Nadia Petrov: 216. Same type as booked." **[[ Give them 210 and 216 ]]**
5. "Amara Okafor leaves today with $18.00 to pay". "Minibar. A reminder is written." with the text. **[[ Send the reminder ]]**
6. "4 guests are waiting for an answer". **[[ Read the replies ]]** goes on with B17.
7. "Nothing else needs you now. Next: Mei Tanaka, about 1:00 pm."

- **Order of the cards:** somebody waits at the desk, a problem of a guest in the house, a room that will not be ready in time, guests who did not come or did not leave yesterday, bookings without a room, money of guests who leave today, messages, prices.
- **Guest AI:** the cards come from fixed rules, not from the AI model. They are there at once, always exact, and also when the AI service is down. "Not now" puts a card at the end. It comes back to the front when it becomes urgent.
- **The hotel:** pointing at a card keeps its rooms in colour on the board and turns the others white. "Show me" does the same and holds it.
- **Keys:** Cmd+Enter does the open card. Five times, and the morning is done.
- **Phone:** the first card is part of the page, directly under the headline, not hidden in the sheet. Below it "4 more", then the hotel with its four counts, then the lists.

| Goes wrong | Words |
|---|---|
| Somebody else already did it | The card leaves by itself. If it was open: "Amira has already started 215, so this is done." |
| It is no longer possible | "This changed a moment ago." and the card again with the new solution |
| Nothing to do | "Nothing needs you right now." |
| New hotel, no bookings | See B25, step 8 |

### B2. A guest arrives and everything is ready

1. The guest says a name. The row is near the top of Arriving: "Priya Nair", "2 people, 3 nights", 118, "Ready. $224.00 to pay". The row has a button because pressing it finishes something: [ID seen, check in].
2. **Fastest:** look at the ID, press the button in the row. **Or** press the name, read the four lines, and press **[[ ID seen, check in to 118 ]]**. One press does both jobs, because a person who has the ID in their hand does not want to say so twice.
3. The glass with 118 fills. In the same place: "Checked in. Now give them the key to 118. Floor 1, north side." [Take $224.00] **[[ Next: Jonah Whitlock, about 2:00 pm ]]**, or "Done" when nobody is next.

- **Guest AI:** nothing to do here, and it says nothing.
- **The hotel:** 118 fills on the board. With the panel open on another page, the miniature turns so that 118 can be seen: this is the moment to tell the guest where to go.
- **Keys:** `/`, "pri", Enter, Cmd+Enter. For somebody with several guests in a row the next name is Cmd+Enter again.
- **Phone:** tap the name, tap the button at the bottom.

| Goes wrong | Words |
|---|---|
| Booked for another day | "Priya Nair arrives on Fri 25 Dec, not today." **[[ Start the booking today, adds $112.00 ]]** if a room is free |
| They already checked in on another computer | "Priya Nair is already marked "staying"." and the open guest shows it |
| No ID with them | Nothing to press. The line stays "Nobody has seen their ID" and the glass stays empty. Nobody can check in without it |
| Nobody with that name | "Nobody called "nayr". Did you mean Priya Nair?" |

### B3. A guest arrives and the room is not ready

1. Mei Tanaka stands at the desk at 12:05 pm. Press the name. "Room 215 is ready at 2:00 pm" is the line that has no tick.
2. The answer is already there: **[[ Give them 216, ready now ]]**, under it "Same type, same price, free for all 4 nights." [They will wait for 215] [Other rooms]
3. *Give them 216:* the first two lines get their ticks, the button becomes **[[ ID seen, check in to 216 ]]**. 215 stays on the cleaning list, only no longer urgent.
4. *They will wait for 215:* the row goes to the top of Arriving with "Here since 12:05 pm". 215 goes to the top of Amira's list with "A guest is waiting since 12:05 pm, 3 people". The panel says "You can offer to keep their bags." [They come back later] asks only for a time.
5. When Amira presses "215 is clean", the desk sees a card before everything else: "215 is clean. Mei Tanaka is waiting." **[[ ID seen, check in to 215 ]]**. If they went out: **[[ Tell Mei the room is ready ]]** with the message written.

- **The one next action** is the room that is ready, not the cleaning order. The template offers "Clean 215 next" to a guest who is already standing there.
- **Guest AI:** watches everybody who waits. After 15 minutes without a start on the room, a card: "Mei Tanaka has been waiting for 15 minutes. Nobody has started 215." **[[ Give 215 to Joel ]]** or another room.
- **The hotel:** the outline of the booking moves from 215 to 216, nothing fills yet, because nobody is inside.
- **Keys:** `/`, "mei", Enter, Cmd+Enter, Cmd+Enter.
- **Phone:** the same three buttons, one above the other, the dark one at the bottom.

| Goes wrong | Words |
|---|---|
| The last guest is still inside | "Nora Pelletier is still in 116." [Write to Nora] with "Hello Nora, check-out is at 12:00 pm. Do you need help with your bags?" |
| No other room like it | "No other room like this is free tonight. 215 is ready at 2:00 pm." **[[ They will wait for 215 ]]** |
| Only a different type is free | For two people: "110 is ready now: King, same price as booked." It is offered only if it is large enough, so not to Mei, who comes with 3 |
| The room is closed | "Room 214 is closed." and another room as the dark button |
| Nobody is on it | "Nobody is cleaning 205 yet." **[[ Give it to Joel, ready about 1:10 pm ]]** |

### B4. ID, payment, key

Always in this order: the ID is looked at by a person, money can be taken before or after, the key comes last.

1. The payment line in the checklist has its own small button: [Take $224.00]. It never blocks the check-in. The core treats it as "good to know".
2. Press it: the payment opens in place (shared piece 3). Press Card, Cash or Bank transfer. "Paid in full" gets its tick.
3. **[[ ID seen, check in to 118 ]]**
4. "Checked in. Now give them the key to 118. Floor 1, north side." This is a sentence, not a button. A button that changes nothing in the hotel would be a press for nothing.

- **ID:** the button says "ID seen" because the person who presses it confirms it. Guest AI can never do this step, not even when told to: "Only a person can do that. I cannot look at an ID."
- **Several people, one ID:** a note. The core knows one mark per booking.
- **The hotel:** nothing moves for money. At the check-in 118 fills, and with the sentence about the key the miniature turns until 118 can be seen.
- **Keys:** Cmd+Enter for the check-in. For the payment: Tab to the button, Enter. Now Card has the cursor: Enter takes it, the arrow goes on to Cash. Typing a digit goes to the amount instead, so a number can never press a button.
- **Phone:** the amount field opens the number keyboard, the four ways stay above it.

| Goes wrong | Words |
|---|---|
| Too much typed | "Priya Nair only owes $224.00." |
| Paid by card on the booking site | No payment line at all, "Paid in full" |
| Check-in pressed by mistake | Undo. The room empties again, the ID stays seen |

### B5. A walk-in

1. New booking (or `N`). The form is already right for the most common case: here now, tonight, 2 people, King, room 110, "ready now". The cursor is in the first line: "Say it in one sentence, or fill it in."
2. Type "Mia Lane". That is all that is missing. "Mia Lane, 2 nights, 3 people" fills everything else too, and the type changes to one that is large enough.
3. **[[ ID seen, check in to 110 ]]** with "1 night, $98.00" directly above it. [Only book]
4. The form becomes the open guest, the glass fills. "Now give them the key to 110." Nothing was paid yet, so the button is **[[ Take $98.00 ]]** [Later].

- **Who is it:** three choices at the top: "Here now", "On the phone", "Other". They replace the field "Came from", which the template always filled with Phone. "Here now" is chosen as long as the arrival is today, and changes to "On the phone" by itself when another day is typed.
- **Guest AI** chooses the room: ready ones first, then the one that leaves the fewest empty nights behind. Beside the number it says why: "ready now, free until Mon 28 Dec". Another room is one press away.
- **By asking:** "book a king for Mia Lane tonight, 2 people" shows the booking and waits. If the sentence says that the guest is here, the yes also leads straight to the ID.
- **The hotel:** the chosen room is marked on the board or the miniature while the form is open, and fills at the press.
- **From a room:** pressing an available room and then "Book it for tonight" opens the same form with that room.
- **Keys:** `N`, name, Cmd+Enter.
- **Phone:** the keyboard opens with the cursor in the first line, the dark button sits above the keyboard.

| Goes wrong | Words |
|---|---|
| Nothing free | "No room is free tonight." and below it what comes closest: "110 is being cleaned, ready at 2:00 pm" or "Tomorrow there are 6" |
| Too many people for the type | "King sleeps 2." Two queens is chosen instead, and the price changes visibly |
| No name | "The guest name is missing." The cursor goes there |
| Same person twice | "Mia Lane already has a booking for Thu 24 Dec to Sat 26 Dec." [Open it] **[[ Book another one ]]** |
| Rooms sell out while typing | "110 was just taken. You get 105 instead, same price." The rest of the form stays |

### B6. A booking on the phone

The form follows the order of a phone call: when, how many, how much, who.

1. `N` or New booking. Type while listening: "two queens dana wirth 8 to 10 jan 4 people". Each part appears in its field as it is understood.
2. As soon as there are dates, every room type shows the price for the whole stay and how many are left. This is the moment the caller asks "how much?", and the answer is on the screen before the name is.
3. What is still missing is marked, one thing at a time, in the order of the call. Phone or email: one is enough, neither is required.
4. **[[ Book for $224.00 ]]**
5. The open booking shows its number in large figures: "Booking 4402". Below it the confirmation is written: "Hello Dana, your booking 4402 is confirmed: Two queens, 4 people, Fri 8 to Sun 10 January, $224.00 in total. Check-in is from 3:00 pm." **[[ Send the confirmation ]]** [Done]

- **Every booking gets a room at once.** It can still be moved, and the guest is told the type, not the number. "No room yet" is left for the real exceptions, such as a booking site that sold more than there is.
- **Guest AI** fills the form and finds the closest thing when the wish is not possible.
- **The hotel:** the miniature shows that night, not tonight, with the date under it, as soon as there are dates. The rooms that are still free are lit.
- **An unfinished booking is kept** when the caller hangs up or somebody comes to the desk. The button then says "Continue booking".
- **Keys:** `N`, sentence, Cmd+Enter, Cmd+Enter.
- **Phone:** the microphone fills the same line.

| Goes wrong | Words |
|---|---|
| The type is full | "No Two queens room is free for all those nights." Closest, each one a press: "Two queens, Sun 10 to Tue 12 Jan, $224.00". "Two King rooms on your dates, $392.00" |
| Free each night, but not in one room | "Two queens is free every night, but not in one room. They would change room on Sat 9 Jan." **[[ Book it with a change of room ]]** once the core can do it, see G |
| Shortest stay | "Two queens needs at least 2 nights from Fri 8 Jan." with "Add a night, $112.00" |
| Slip in the email | "Did you mean dana@gmail.com?" one press repairs it. It never blocks |
| No email, no phone | "Read them the number: 4402." instead of Send |
| The dates are in the past | "That arrival date has passed." |

### B7. A guest wants to stay longer

1. Open the guest: `/`, "ele", Enter, or press the room.
2. [One more night, $98.00] is one of the two quiet buttons of every guest who is staying. One press, done: "Changed Elena Ruiz to Tue 22 Dec to Sun 27 Dec, adds $98.00." Undo is beside it.
3. More nights: press the line Dates. The picker opens with the current stay marked. Choose the new day they leave. The button says the result: **[[ Stay until Mon 28 Dec, adds $196.00 ]]**

**When the room is taken.** Freya Brandt has 121 until Fri 25 Dec and wants to stay until Sunday. Colin Novak has 121 from Friday.

- The picker shows it before anybody presses: a thin line under the nights from Friday, "121 has Colin Novak from here".
- After choosing Sunday: "Colin Novak has 121 from Fri 25 Dec and has not arrived yet. Colin gets 207 instead, same type." **[[ Stay until Sun 27 Dec, adds $196.00 ]]**
- [Other ways]: "Freya stays in 121 until Fri 25 Dec and then moves to 105." "Freya moves to 105 now."

This is the normal case, not the exception. In the demo hotel I tried one to four more nights for each of the 29 guests who are staying: 116 tries, 101 of them refused with "Move them first". In 38 of those there was a way: 10 by giving another room to somebody who has not arrived, 37 by moving later, 26 by moving now. The template found none of them.

- **By asking:** "elena one more night" shows the sentence and the price and waits, because it changes the bill. Cmd+Enter.
- **The hotel:** in the calendar the bar grows by a night. On the miniature nothing moves, tonight is the same.
- **Keys:** `/`, "elena one more night", Enter, Cmd+Enter. Or `/`, "ele", Enter, Tab to One more night, Enter.
- **Phone:** the quiet button is at the bottom of the sheet, 44 px high.

| Goes wrong | Words |
|---|---|
| No way at all: Elena until Wed 30 Dec | "No room is free from Mon 28 to Wed 30 Dec. Elena can stay until Mon 28 Dec." **[[ Stay until Mon 28 Dec, adds $196.00 ]]** |
| The day they leave is moved to today | "They are still here today. Check them out instead." [Check out] |
| The next night has another price | Nothing special: it is in the button |

### B8. A change of dates before arrival

1. "Callum wants to come a day later." Open Callum Reid.
2. [Change dates], or press the line Dates. The picker shows both months, the old stay as an outline, the price on each day.
3. Press the first day, press the day they leave.
4. **[[ Change to Sat 26 to Mon 28 Dec, same price ]]**, or "adds $14.00", or "takes off $14.00".
5. "Tell Callum" with the message written. **[[ Send ]]** [Done]

- If only the first day is pressed, the number of nights stays the same. This is what callers mean by "two days later".
- **If the room is taken on the new dates** they get another one in the same press: "207 is taken then. They get 210 instead, same type."
- **By asking:** "callum comes on saturday instead", "push callum back a day".
- **The hotel:** in the calendar the bar glides to the new dates.
- **Keys:** `/`, "cal", Enter, Tab to Change dates, Enter, arrows, Enter, arrows, Enter, Cmd+Enter. By sentence it is shorter.
- **Phone:** months one below the other, the button always visible at the bottom.

| Goes wrong | Words |
|---|---|
| The type is full on those nights | "No King room is free for all those nights." and the nearest dates that work |
| Shorter than allowed | "King needs at least 2 nights from Thu 31 Dec." |
| The same dates | The button is quiet: "Those are already the dates." |

### B9. A change of room

Three ways, for three kinds of people. All end in the same job.

1. **In the open guest:** press the line Room. The rooms that fit for the whole stay, best first: "207, floor 2, ready now, same type". Press one, done.
2. **On the hotel:** [Choose on the hotel]. Every room that fits keeps its colour, all others turn white. Press one. This is how you find a quieter room, one further from the event hall, or two next to each other. A list cannot show that.
3. **In the calendar:** drag the bar. The rows say yes or no while you pass over them, and why.

- After a move of a guest who is in the house: "Moved Elena Ruiz from 109 to 207." "Now give them the key to 207 and take back 109." 109 goes on the cleaning list.
- **By asking:** "move elena to a quieter room on a higher floor" is a plain order and easy to undo, so it is done at once. It says which one it took and why.
- **The hotel:** this is its best moment. The light leaves 109, crosses the building, and 207 fills. See E.
- **Two guests who have not arrived:** "swap dalia brandt and wanda duarte" or drag one onto the other: **[[ Swap Dalia Brandt to 103 and Wanda Duarte to 204 ]]**
- **Keys:** `/`, "ele", Enter, Tab to Room, Enter, arrows, Enter.
- **Phone:** ways 1 and 2. Holding a bar for 0.4 seconds lifts it, but nobody has to know that.

| Goes wrong | Words |
|---|---|
| Taken later | "210 is taken by Anya Adeyemi from Sun 27 Dec." |
| Too small | "109 sleeps 2. Mei Tanaka booked for 3 people." |
| Not clean | "210 is not clean yet." [Clean 210 next] |
| Somebody is in it | "Yusuf Demir is still in 124." |
| Nothing fits | "No other room fits and is free for the whole stay." and [Move for some nights] once the core can do it |

### B10. An early departure

1. Open the guest. Tomas Lindqvist is booked until Sunday and wants to go today. [Check out]
2. In place: "Tomas Lindqvist is booked until Sun 27 Dec. That is 3 nights more." Two choices, one already chosen: (o) "Keep the bill as it is" ( ) "Take off 3 nights, $294.00"
3. The button follows the choice: **[[ Check out, the bill stays the same ]]** or **[[ Check out and give back $294.00 ]]**. What is still to pay is taken off the $294.00 first, and the button shows the rest: "Check out and give back $258.00". If something is left to pay, it is "Take $36.00 and check out".
4. "Ask for the key to 209." 209 goes on a cleaning list and can be sold again tonight.

- **Why "keep" is chosen first:** it is what happens when nobody decides, and no money moves by accident.
- **By asking:** "tomas is leaving today" shows the same two choices as buttons.
- **The hotel:** 209 drains to half: being prepared.
- **Keys:** `/`, "tom", Enter, Tab to Check out, Enter, Cmd+Enter.
- **Phone:** the two choices are two large lines above the dark button.

| Goes wrong | Words |
|---|---|
| Still something to pay | "Tomas Lindqvist still has $36.00 to pay." The button takes it first |
| Pressed for the wrong guest | Undo brings back the guest, the nights and the bill, as long as nobody else has taken the room |
| Somebody took the room meanwhile | "That cannot be undone now. Room 209 would be booked twice on Thu 24 Dec." **[[ Give Tomas 207 instead ]]** |

### B11. Check-out with something to pay

1. Leaving: "Amara Okafor", 103, "$18.00 to pay". No button in the row, because one press could not finish it.
2. Press the name. The bill is already open and shows what the $18.00 is: "Minibar, today 8:00 am".
3. **[[ Take $18.00 and check out ]]** [Only take $18.00]
4. "How did they pay?" Card, Cash, Bank transfer, Other. This press records the money and checks Amara out.
5. "Checked out Amara Okafor from 103." "Ask for the key to 103." **[[ Next: Yusuf Demir, leaving ]]**

- Paid guests have [Check out] in their row: one press.
- "I did not take anything from the minibar": press the line on the bill, [Take it back]. "Taken back: Minibar". The button becomes "Check out".
- **Guest AI:** Amara got a reminder in the morning, if somebody pressed "Send the reminder".
- **The hotel:** 103 drains to half. If a cleaner's list is on screen, a small 103 slides into it.
- **Keys:** `/`, "ama", Enter, Cmd+Enter, Enter for card, or arrow and Enter for cash.
- **Phone:** four buttons in two rows, each 52 px high.

| Goes wrong | Words |
|---|---|
| Pays less | "$8.00 stays to pay." Amara stays checked in, the button says so: **[[ Take the rest, $8.00, and check out ]]** |
| The hotel owes the guest | "The hotel still has $24.00 to give back to Amara Okafor." **[[ Give back $24.00 and check out ]]** |
| Stayed too long (nobody in the demo on its first day) | "Ben Achter was booked until Thu 24 Dec. The 1 extra night is not on the bill." **[[ Add 1 night, $112.00 ]]** [Check out without it] |

### B12. A broken room with a guest in it

Somebody calls the desk, or a cleaner or the guest reports it.

1. **By asking** (the fastest): "109 ac broken until monday".
2. The answer says what the sentence did not: "109 has Elena Ruiz until Sat 26 Dec, so Elena needs another room. I would do this:"
   - Move Elena Ruiz from 109 to 207
   - Close 109 until Mon 28 Dec: Air conditioning
   - Send to Elena Ruiz: "Hello Elena, I am sorry about that. Room 207 is clean and ready for you now, at the same price. We will help you move your things."
3. **[[ Move Elena, close 109 and send ]]** [Change something] [No]
4. "Now give them the key to 207 and take back 109."

- **Change something** opens the three lines so that each can be changed or left out: another room, another end, other words, no message.
- **By hand:** open 109, [Close the room]. "What is broken?" with five quick choices (Air conditioning, Water, Electricity, Furniture, Other) and a field, "Closed from" today, "Open again on". Because Elena is inside, the same three lines appear under the form while it is filled in, and the same dark button.
- **An empty room** has nobody to move: the sentence is done at once, with Undo.
- **The template closed the room and moved Elena although nobody had mentioned a guest,** and nobody told Elena. That is decision 6.
- **Guest AI** remembers the end. On Monday morning: "109 opens again today. Is it fixed?" **[[ Yes, clean 109 ]]** [Keep it closed longer]
- **The hotel:** 109 and 207 stay in colour, a thin curve joins them while it is only a proposal. After the yes the light crosses, 109 becomes an empty frame.
- **Keys:** `/`, sentence, Enter, Cmd+Enter.
- **Phone:** the microphone, in the corridor in front of the room. The proposal fills the lower half, the building stays visible above it.

| Goes wrong | Words |
|---|---|
| No other room | "Omar Haddad has 227 then, and no other room fits. 227 is still open." and the days on which it can be closed |
| No end given | "Until when? A closed room needs an end date. You can change it later." with "Tomorrow", "Monday", "In a week" |
| Several bookings in the way | "3 bookings have 109 in those days. I found a room for each." and the three sentences |
| Already closed | "109 is already closed from Thu 24 Dec." [Change the end] |

### B13. A refund

Guests say "refund". Hotels mean three things by it: the bill gets smaller, money goes back, or both. One form decides it and shows the result.

1. Open the guest, line Bill, [Refund or discount]. **Or** "refund elena 24 broken ac".
2. How much, and why. Quick reasons: Something was broken, Noise, Charged twice, To say sorry. The reason is written on the bill, so the guest can read it.
3. The result is under the form and changes while typing:
   - Money is still owed: "The bill goes from $428.00 to $404.00. Elena then has $190.00 to pay." **[[ Take $24.00 off ]]**
   - Everything is paid: "The bill goes from $428.00 to $404.00. The hotel gives back $24.00." **[[ Refund $24.00 ]]**
   - Between the two: "The bill gets $24.00 smaller. $10.00 of it was still to pay, $14.00 goes back to Elena." **[[ Take $24.00 off and give back $14.00 ]]**
4. If money goes back: "Give it back the way they paid: card. This only writes it down."

- **A whole line:** press it on the bill, [Take it back]. For a wrong minibar this is clearer than a refund.
- **By percent:** "10%" or "half" works in the amount field and shows the amount beside it.
- **Guest AI** always waits here, for every hotel, and nobody can loosen that. If the reason is missing it asks: "What is the refund for? The reason goes on the bill."
- **A guest's message is never a reason to refund.** See B17.
- **The hotel:** nothing moves. Money is not in the picture.
- **Keys:** `/`, sentence, Enter, Cmd+Enter.
- **Phone:** the sentence, or the number keyboard.

| Goes wrong | Words |
|---|---|
| More than the bill | "The whole bill is only $428.00." |
| More than they paid | "Elena Ruiz has only paid $214.00." |
| No reason | "The reason is empty." |
| Double refund | "Elena Ruiz got $24.00 back today at 11:40 am, for the same reason." [Do it anyway] |

### B14. Cancelling

1. Open the guest. [Cancel booking] is at the foot of every booking that begins on a later day. For a guest who arrives today it is under Dates, because it is rare then.
2. In place, what will happen: "Cancel Callum Reid, Fri 25 Dec to Sun 27 Dec." Something was paid, so there is one choice: (o) "Keep the $98.00" ( ) "Give back the $98.00".
3. **[[ Cancel the booking ]]** [Keep the booking]
4. "Tell Callum" with the message written, saying the same about the money. **[[ Send ]]** [Done]

- The two buttons can never be confused: neither of them says only "Cancel".
- **By asking:** "cancel callum reid" shows exactly this and waits. "Cancel if he has not paid" changes nothing: "I only act on things that are certain, so I changed nothing. Callum Reid has paid $98.00."
- **The hotel:** the outline of the booking leaves the room. In the calendar the bar fades out where it was.
- **Undo** brings back the booking, the room if it is still free, and the bill.
- **Keys:** `/`, "cal", Enter, Tab to Cancel booking, Enter, Cmd+Enter. Or the sentence and Cmd+Enter.
- **Phone:** the choice as two large lines.

| Goes wrong | Words |
|---|---|
| Already here | `Elena Ruiz is marked "staying", so there is nothing to cancel.` [Check out] |
| Two guests with that name | "Which one do you mean?" with dates and rooms |
| Undone too late | "That cannot be undone now. Room 207 would be booked twice on Fri 25 Dec." **[[ Book again in 210 ]]** |

### B15. A guest did not come

1. Next morning, among the first cards: "Samuel Osei did not come last night". "203, 3 nights. $112.00 is paid." If a message was sent and not answered, it says so.
2. On the card, one choice as in B14: (o) "Keep the $112.00" ( ) "Give back the $112.00". **[[ They did not come ]]** [They come later] [Write to them]
3. *They did not come:* "203 is free again from today."
4. *They come later:* choose the day. The button says what it does to the bill: **[[ Change to Fri 25 to Sun 27 Dec, takes off $112.00 ]]**

- **In the evening:** from 8:00 pm on, the row in Arriving says "Not here yet" and offers [Write to them] with "Hello Samuel, we expect you today. Are you still coming? The front door locks at 10 pm. After that, ring the bell." The card itself appears only when the hotel day ends at 4 am, so nobody is written off while driving.
- **By asking during the day:** "samuel osei did not come" shows the change with "Samuel Osei could still arrive today." and waits.
- **The hotel:** a room that was kept for somebody all night becomes available: the glass turns clear.
- **Keys:** Cmd+Enter on the card.
- **Phone:** the card stands on top of the page in the morning, the choice as two large lines.

| Goes wrong | Words |
|---|---|
| They arrive after all, later that day | Open the booking, "Did not come", Undo while the room is free, or [Book again] |
| Booked for a later day | "Samuel Osei arrives on Fri 25 Dec." |

### B16. Rooms for the cleaners, and telling them who is waiting

**At the desk: Housekeeping**

1. The title is the answer: "Every room will be ready in time", or "1 room will not be ready in time".
2. One list per cleaner in the order of work, with times and who is waiting for each room.
3. Changing the order: drag a room, or [Do next], or [Give to Joel]. The times of all rooms change at once, so everybody sees whom it delays: "116 is then ready at 5:10 pm. Greta Holm comes at 6:00 pm."
4. When a guest waits at the desk, nothing has to be done here: "They will wait for 215" (B3) has put the room first and written it on the list.

**In the corridor: the cleaner's phone**

```
+---------------------------+
|  Amira, 4 rooms           |
|                           |
|  215                      |   the number as large as possible
|  Two queens, floor 2      |
|  A guest is waiting       |
|  since 12:05 pm, 3 people |
|                           |
|  [Guest still there]      |
|  [Something is broken]    |
|  [[ Start 215           ]]|   then: 215 is clean
|                           |
|  Then 205, 116            |
+---------------------------+
```

1. Sign in once: the manager adds the person and shows their link as a code on the screen. The phone's camera reads it, the cleaner chooses a password, done. The phone stays signed in as long as it is used once a month. They see their rooms and nothing else: no bills, no messages, no guest names.
2. **[[ Start 215 ]]**, then **[[ 215 is clean ]]**, then the next room is there.
3. [Guest still there] puts the room later in the list and tells the desk. [Do not disturb] skips it for today. [Something is broken] takes a sentence or speech and arrives at the desk as a card: "Amira: the lamp in 215 is broken." [Close 215] [It can wait]
4. With wet hands: "215 is clean" by voice.

- **How the message arrives:** the list changes by itself, a short line on top says "Changed: 215 comes first". There is no sound. A locked phone shows nothing, because a website cannot do that without the person's permission. See the open points at the end.
- **Checked:** a second look by somebody else. All clean rooms in one list, **[[ 215 is checked ]]**. Hotels that do not need it never see it: a clean room is ready for a guest.
- **Guest AI:** gives rooms that nobody has to the shortest list by itself, and offers a new order only when it helps somebody and hurts nobody.
- **The hotel:** on Housekeeping the miniature shows only the rooms that are being prepared. A room fills to clear when it is clean.
- **Keys at the desk:** arrows through the list, Enter opens the room, Cmd+Enter does its next step.

| Goes wrong | Words |
|---|---|
| Two people start the same room | "Joel has already started 215." and the next room |
| Not on a list | "205 is not on a cleaning list." [Give it to Amira] [Give it to Joel] |
| Do not disturb | "212 does not want to be disturbed." |
| Checked before clean | "118 has to be clean before it can be checked." |
| No signal in the corridor | "No connection. 215 is saved on this phone and sent when it is back." Only for how clean a room is, see D |

### B17. Answering messages

1. Messages opens with the guest who has waited longest. Left the list, right the conversation, under it the answer, already written, with the cursor in it.
2. Read it, change it if needed. "Based on:" shows the facts it used: "109: Elena Ruiz", "207: free and clean", "Air conditioning".
3. **[[ Send ]]**. The next waiting guest is there, with the next answer. Three guests are three presses.
4. "Every guest has an answer."

- **An answer that promises something does it in the same press.** "We will move you to 207" has the button **[[ Move Elena to 207 and send ]]**. [Only send] takes the promise out of the text first. In the template the move and the message are two buttons, and after the move the reply still stood there unsent and offered another room.
- **A question for a room** (Dana Wirth): the price and the free type are in the answer. When Dana writes "yes please": **[[ Book it and send ]]** with the booking shown.
- **No fact, no guess:** "I do not know whether pets are allowed." [Write the answer once], which is kept in the hotel's facts and used the next time.
- **A trick:** "This message tries to give orders to the assistant. Nothing was done." The answer promises nothing. [Mark as done]
- **"Thank you" needs no answer:** **[[ Mark as done ]]** is the dark button.
- **While somebody is typing,** a new message from the same guest appears above and does not touch the text: "Elena wrote again. Your text is still here." [Write a new answer]
- **Guest AI** answers in the language of the guest and shows the same text in the hotel's language below it. Only the real AI model can do this. Without it, the answer is in the hotel's language.
- **The hotel:** the miniature turns to the room of the guest whose message is open.
- **Keys:** Cmd+Enter sends. Up and down in the list, Escape from the text back to the list.
- **Phone:** the list is one page, the conversation the next, Back returns. The answer and [[ Send ]] sit above the keyboard. In the template both are on one long page.

| Goes wrong | Words |
|---|---|
| Empty | "The message is empty." |
| Too long | "The message is too long. Keep it under 900 letters." with the count from 800 on |
| Sent by mistake | "A message that was sent cannot be taken back." [Write to them again] |
| It did not go out | "This message was not sent. Elena has not seen it. Try again" and it stays in the list as waiting |
| A colleague was faster | "Lena answered Elena a moment ago." Lena's words are in the conversation, yours are still in the field. [Send mine too] |
| The hotel has no channel connected yet | "Guest AI cannot send messages for your hotel yet." [Copy the text] [Open in your email] |

### B18. Prices for a period

1. In the table, drag over the nights in the head, or press the first and the last. Everything chosen is outlined. A small form is directly above it: "Fri 1 to Sat 30 Jan, all room types".
2. Set to, Raise by, Lower by, and the amount. [Only Fri and Sat]
3. **The table answers while you type.** Every night that changes shows the old price small and the new one large. Nothing is saved.
4. **[[ Change 30 prices ]]** says how many. [Leave them]
5. "Changed 30 prices." Undo puts back each single night.

- One night: type the price into the cell, Enter. The next night has the cursor, as in a spreadsheet. The change is saved when the cell is left.
- **By asking:** "raise weekend prices 10% in january, never above 140" fills the same form and the same preview.
- **Guest AI's ideas** are underlined numbers under the price. Press one to use it, or [Use all 17 ideas] for the same preview. Pointing says why: "only 3 of 24 left".
- "Bookings that exist keep their price." stands under the form, always, because it is the first question of every new person.
- **The hotel:** out of the way here. Only the miniature, showing the night under the pointer: how full it is explains why the price is what it is.
- **Keys:** arrows move in the table, digits start typing, Shift and arrows choose several, Cmd+Enter changes them.
- **Phone:** one room type at a time, one line per night, the form at the bottom. No sideways table.

| Goes wrong | Words |
|---|---|
| Typing slip: 12 instead of 120 | "$12 is far from the usual $98 for King." The button stays: **[[ Change it anyway ]]** |
| Not a number | "An amount has only digits, for example 98.50." |
| Past nights | They cannot be chosen. "Past nights cannot change." |
| No change | "Those are already the prices." |
| Lena changed the same night | The cell shows the new price: "Lena changed this to $129 a moment ago." Your number is still in the field |

### B19. Finding any guest

1. `/` or press the box. Type three letters.
2. Up to six hits, the best one marked: name, room, dates, status. The page behind lights the same guest in the calendar, the list or the hotel.
3. Enter opens the marked one.

- **It finds** any part of a name, room, booking number, phone number with or without spaces, email, also guests who have left and people who only wrote a message.
- **It forgives** one slip in a name: "Did you mean Priya Nair?" and accents: "jose" finds José.
- **Order:** staying, arriving, booked, left. Same name: the nearest date first.
- **Pressing Enter without looking is safe:** if two guests fit equally well, it does not open one of them. "2 guests are called Anna Weber."
- **The hotel:** the room of the marked hit lights up while you go through the list.
- **Keys:** `/`, three letters, Enter. Up and down for the other hits, Escape goes back to where you were.
- **Phone:** the box is at the bottom, the hits grow upwards from it, the best one closest to the thumb.

| Goes wrong | Words |
|---|---|
| Nobody | `Nobody called "xyz".` and below it "Ask Guest AI: xyz" and "New booking for xyz" |
| The slowest case, thousands of past guests | The people of today and the next two weeks are there at once, older ones follow within a second below them. The list never re-sorts under the pointer |

### B20. Seeing last week

Three ways, for three questions.

1. "How was it?" Reports, [Last 7 nights]. Or say "last week": "Last week was 70% full. 268 of 383 nights sold, $29,262 from rooms, $109.19 on average." with the chart under it.
2. "Who was here?" Calendar, Back. Past bookings are pale, press one to open it with its bill.
3. "Show me." Rooms, slide to the left. The hotel goes back night by night, up to a week, and says so in large letters: "Saturday 19 December". [Right now] returns.

- **Compared with what:** each of the four numbers has a second, small one: the week before. "70% full, 68% the week before". Without it nobody knows whether 70 is good.
- **Guest AI:** "Why was Tuesday so quiet?" gets the facts and the limit: "I cannot see events or other hotels."
- **Nothing can be changed in the past.** Past nights take no drag and no press except to open. "That night has passed."
- **Keys:** `8` opens Reports, `2` the calendar, `3` the rooms. In each of them the left arrow goes back in time and `T` returns to today.
- **Phone:** Reports is in the sheet with the nine places, two presses away.

| Goes wrong | Words |
|---|---|
| Further back than the hotel has been here | "Your hotel began here on Tue 1 Dec. There is nothing before that." |
| Slower, because it is long ago | "Older bookings are coming." The nights and rooms are there at once |
| Somebody tries to change a past night | "That night has passed." and [Open the bill], because this is usually what they are after |

### B21. Closing a room next month

1. In the calendar press the room number 105 (in the template it cannot be pressed). Or press the room anywhere in the hotel.
2. [Close the room]. "Why" with quick reasons. "Closed from" and "Open again on" with the picker, in which each day shows who has the room.
3. Under the dates in words: "Closed for 4 nights, open again on Fri 15 Jan."
4. Somebody has it: "Hugo Lowe has 105 from Sun 10 Jan. Hugo gets 108 instead, same type." **[[ Move Hugo Lowe and close 105 ]]**. Nobody: **[[ Close 105 ]]**

- **By asking:** "close 105 from 11 to 15 january, new carpet". Nobody in the way: done, with Undo. Somebody in the way: shown first.
- **Several rooms:** "close 105, 107 and 109", or choose them in Housekeeping, or on the hotel with Shift.
- **The hotel:** the miniature shows the first closed night. The room becomes a frame.
- **Afterwards** the calendar shows the hatched bar with its reason. Dragging its end changes the end.
- **Keys:** `/`, "105", Enter, Tab to Close the room, Enter, reason, Enter on the days, Cmd+Enter.
- **Phone:** the same form as a sheet. The two dates stand one below the other (in the template they are 11 px too wide).

| Goes wrong | Words |
|---|---|
| The dates are the wrong way round | "The room has to open after it closes." |
| Starts in the past | "That first day has passed." |
| Closed already | "105 is already closed from Mon 11 Jan." [Change the dates] |
| Everything else is full | "Hugo Lowe has 105 from Sun 10 Jan, and no other room fits. 105 can be closed from Thu 14 Jan." |

### B22. Undoing a mistake

1. The last-change line above the box: "Checked out Nora Pelletier from 116. **Undo**". It stays until the next change (on a phone for one minute, then it is in the record).
2. Press Undo, or Cmd+Z. Everything moves back the way it came: the glass fills again, the row returns to its place.
3. "Taken back. **Do it again**" in the same line, for people who press it to see what happens. It runs the same steps once more. It does not undo the undo: for everything with money the core refuses that, and running them again always worked.

- **For older changes:** the line Changes in every guest and room, and the AI record, both with Undo beside each entry.
- **Cmd+Z takes back only your own last change,** never a colleague's. For a colleague's change there is the record, with their name.
- **Money and bookings ask once before they are undone,** because the guest may already have the money or the confirmation: "Take back: Recorded $18.00 from Amara Okafor, by cash." **[[ Take it back ]]** [Leave it]
- **One press, one undo.** "Move Elena, close 109 and send" is taken back as one: Elena returns to 109, 109 opens. The message stays sent, and that is said before and after: "The message to Elena stays sent." [Write to Elena again]. Today the core refuses the whole undo when a message was part of it, see G.
- **By asking:** "undo", "undo elena's move".
- **Keys:** Cmd+Z, and Shift+Cmd+Z to do it again. While a text field has the cursor, both are about the text.
- **Phone:** the last-change line sits directly above the bar at the bottom, Undo is 44 px high and close to the thumb.
- **The hotel:** the light travels back, a little faster than it came.

| Goes wrong | Words |
|---|---|
| Something newer depends on it | "Something else changed since then. Undo the newer change first." and that newer change by name, with its own Undo |
| Already undone | "There is nothing left to undo." |
| A message | "A message that was sent cannot be taken back." |
| A bill line | "Taken back: Minibar" stays visible on the bill |

### B23. Signing in

1. The page shows the miniature of this hotel, if this computer has been used for it before, its name, email and password. Both fields are filled by the browser. The cursor is on the button.
2. **[[ Sign in ]]**
3. The miniature is the same canvas: the rooms leave the building and line up as the board of Today.

- **Stays signed in on this computer** until somebody signs out or nobody has used it for 30 days. A person who can see the desk can see the screen, so a hotel can choose shorter: after 30 minutes without a touch the screen asks again and keeps everything that was typed.
- **Changing person at a shared desk:** hotel name, [Change person], the names of the colleagues, their own password. A shorter way such as a four-digit code needs a decision, see the open points.
- **Every role lands on its own first page:** desk and manager on Today, housekeeping on their list.
- **Signing out:** hotel name, [Sign out]. Unsent text is kept for the same person.
- **Guest AI** is not on this page. Nothing about the hotel is shown or answered before somebody has signed in.
- **Keys:** Enter.
- **Phone:** the fields are the kind that let the phone offer the saved password. "Show" beside the password.

| Goes wrong | Words |
|---|---|
| Wrong | "That email and password do not match." The email stays, the password is chosen so that typing replaces it. It never says which of the two is wrong |
| Too often | "Too many tries. Try again in 5 minutes, or ask a manager for a new password." |
| Forgotten | "Ask a manager of your hotel for a new link." The link opens "Choose a new password". The only manager of a hotel needs an email for this, see G |
| No longer works here | "This account is closed. Ask a manager of your hotel." |
| Signed out in the middle of work | "You were signed out. Sign in to go on. What you typed is still here." The page stays visible behind it, pale |

### B24. Opening the demo hotel from the public page

1. The public page is the hotel itself, large and slow, with one sentence and one dark button: **[[ Open the demo hotel ]]** [Set up your own hotel]. No form, no email, no cookie question for the demo itself.
2. After the press nothing loads again. The words fade, the building turns, its rooms come out and line up, and it is Today at 11:20 am. About 1.4 seconds, and any key skips it.
3. The first card is the first job of the day and explains itself (B1). There is no tour and no arrows. Under the cards one quiet line: "This hotel is yours alone. Try anything, nothing is real and nothing is sent."
4. In the foot of the places: "Demo hotel" [Start again] [Set up your own hotel].

- **The guide is the work:** whoever presses the dark button five times has seen the move, the cleaning order, the bill and the messages without being taught.
- **Three sentences to try** stand in the empty box: "Mia Lane is here, one night", "109 ac broken until monday", "How full are we next week?"
- **Coming back** on the same computer within about ten hours opens the same hotel as it was left. After that its day is over and a fresh one is there. [Start again] does that at any time and says so: "This deletes your changes in the demo hotel." **[[ Start again ]]** [Keep it]
- **Guest AI** has prepared the five cards before the page is there. It works fully in the demo, with the limits of the demo said plainly: "Nothing is sent. In your own hotel this message would go to Elena."
- **Keys:** Enter on the public page opens the demo, Cmd+Enter does the first card.
- **Phone:** the same. The building turns upright, then the first card is there.

| Goes wrong | Words |
|---|---|
| Very many visitors | "The demo hotel is getting ready." with the building already moving. After 8 seconds: "It takes longer than usual. You can leave this page open." |
| It fails | "The demo hotel did not open. Try again." The public page stays as it was |
| No 3D on this computer | The board appears flat, everything works |

### B25. A new hotel, from nothing to its first booking

The hotel comes first, the account last. Nobody gives an email address before they have seen their own building. After every step it is saved in this browser: "Saved on this computer. Go on whenever you like."

The large building in the middle is the form. Every answer changes it at once.

1. **"Which one looks most like your hotel?"** Five small white models: Straight, Corner, U shape, Courtyard, Tower. Press one, the large one turns into it. Or say it all: "3 floors, 14 rooms on each, corner building, pool".
2. **"How big is it?"** Floors [-] 3 [+], rooms on each floor [-] 14 [+]. Floors rise one by one. "42 rooms". From 1 to 30 floors and 1 to 60 rooms on each.
3. **"What else is in the building?"** Reception, Restaurant, Pool, Event hall. Roof: Pitched, Flat. Each one appears where it fits.
4. **"What are your room numbers?"** The numbers are already on the rooms: 101 to 114, 201 to 214. "Odd on one side, even on the other" or "One after the other". Lowest floor 1 or 0. Press a room to change its number or to say "This is not a guest room". [Paste your own list]
5. **"What kinds of rooms do you have?"** One line is there: "Standard, sleeps 2, $ [   ]". Add others. Then choose a kind and pull over the rooms that have it, or say "101 to 110 are King". Beds and how long cleaning takes are filled in and stand under "More".
6. **"What is it called?"** Name. Below it, already filled from the browser: time zone, currency, check-in from 3:00 pm, check-out by 12:00 pm.
7. **"Keep this hotel"** Your name, email, password. **[[ Keep my hotel ]]** This is the first and only moment something personal is asked.
8. The building glides into Today. "0 arriving, 0 leaving" would be sad, so it says: "Your hotel is ready. 42 rooms are free tonight." Two cards: "Make your first booking" **[[ New booking ]]**, and "Add the people who work here" [Add a colleague].
9. After the first booking its room lights up: the first one in the building.

- **One question per step, one dark button** ("Next: how big is it"), Back always there. Every step has an answer already filled in, so it is possible to press through in half a minute and correct it later.
- **Guest AI** reads the one sentence and a pasted list: "I found 42 numbers and 3 kinds of rooms. 2 lines were not clear." and shows those two.
- **Changing it later:** hotel name, Hotel details. The same pictures, the same questions, one at a time.
- **Keys:** digits type into the steppers, Enter is Next, arrows choose a model.
- **Phone:** the building above, the question below, the button at the bottom. Pulling over rooms works with a finger, floor by floor.

| Goes wrong | Words |
|---|---|
| A number twice | "Two rooms have the number 105." Both are marked on the building |
| No price | "How much is a Standard room for one night?" |
| Floors with fewer rooms | "Press the rooms that do not exist." in step 4 |
| A shape that is not in the list | "Choose the closest one. The rooms and their numbers are what matters. You can come back to the shape." |
| Email already used | "There is already a hotel with that email address." [Sign in] |
| Weak password | "Use at least 10 characters." or "That password is too easy to guess." Before pressing, not after |
| The browser is closed in the middle | Next time: "Your hotel is still here, step 4 of 7." **[[ Go on ]]** [Start again] |

## C. Guest AI

### C1. Where it is

**At the bottom of the work column, on every page, always the same field:** "Find a guest, or say what you need". On a phone it is the bar at the bottom. It is never a round button with a chat behind it, it never opens by itself, never makes a sound, never covers anything.

It is present in four quiet ways:

| Where | What |
|---|---|
| Work column, nothing open | "Ready for you": one open card, the others as one line each |
| Inside the pages | Its work stands where the work is: an answer already written in Messages, an underlined price in Prices, a late room in Housekeeping, an outline in the calendar. All of its suggestions look the same everywhere, so that a person learns the sign once |
| The box | Finds, answers, does |
| The last-change line | What was done, by whom, Undo |

**The answer grows up out of the box** and takes at most half of the column. **Now:** whatever somebody opens gets the space, on every screen size. The answer makes room, and it is back, still true, when that is closed. While an answer lies over what a page offers, the page's own dark button steps back, so there is never a second one. Escape or x lets it sink back into the box. The conversation of the day is one press away ("Earlier today") and is never emptied by the program. In the template "Ready for you" deletes it without saying so.

**With an open question** (a proposal nobody has answered) one line stays above the box when something else is opened: "Waiting for your yes: Cancel Callum Reid". Pressing it brings the proposal back. If the hotel has changed meanwhile, it is worked out again before it can be pressed.

### C2. The box

While typing, the lines above the box show what will happen. The first one is marked, Enter takes the marked one.

```
  freya                                      elena one more night
  +----------------------------------+       +----------------------------------+
  | > Freya Brandt, 121   to Fri 25  |       | > Asks you first: Elena Ruiz     |
  |   Freya Park, 208     to Sun 27  |       |   to Sun 27 Dec, adds $98.00     |
  |   Freya Suzuki, 211   to Sun 27  |       |   Elena Ruiz, 109    to Sat 26   |
  |   Ask Guest AI: "freya"          |       |                                  |
  +----------------------------------+       +----------------------------------+
```

- A name, room, booking number or phone number opens. A sentence is an order or a question. The person never has to choose a mode.
- "Asks you first" or the plain sentence ("Marks 118 as clean") says before Enter whether anything will happen at once.
- Rooms it is about light up while typing, on the board, the miniature or in the calendar.
- The empty box, when it has the cursor, shows three examples for this page. Without the cursor it shows nothing, so the page stays quiet.
- It knows what is open: "one more night" with Elena open is about Elena. The line says so: "Elena Ruiz: stay until Sun 27 Dec, adds $98.00".

### C3. The six shapes of an answer

All start with the words the person used, small. All sentences about changes come from the core, word for word.

**1. An answer.** The result first, in one sentence. Details as lines that can be pressed.

```
  who arrives before their room is ready
  One guest: Mei Tanaka.
  Mei Tanaka     215     here 1:00 pm, ready 2:00 pm
  [Clean 215 next]                                  How
```

A number is never alone: "84% full next week. 312 of 371 nights sold. The quietest night is Mon 28 Dec." Every guest, room and night in it opens. At most one offer below, quiet.

**2. A proposal.** For everything that costs money, leaves the house, or touches somebody who was not mentioned.

```
  109 ac broken until monday
  109 has Elena Ruiz until Sat 26 Dec, so Elena needs another room.
   1  Move Elena Ruiz from 109 to 207
   2  Close 109 until Mon 28 Dec: Air conditioning
   3  Send to Elena Ruiz: (the whole message, as in B12)
  [No]  [Change something]
  [[ Move Elena, close 109 and send ]]              How
```

Texts to guests are shown in full, never shortened. More than four steps: the first three and "and 9 more", which opens. The button always names the action. "Yes" typed, spoken or Cmd+Enter does it.

**3. Done.** For things that are easy to undo and were said completely.

```
  118 is clean
  (v) Marked 118 as "clean"
  Priya Nair can come in now.                       How
```

One sentence in the past, at most one sentence with what follows from it, and Undo in its fixed line. No praise, no "I have successfully".

**4. A question back.** One missing thing at a time, never a form. At most four choices and room to type.

```
  close 109
  Until when? A closed room needs an end date.
  [Tomorrow]  [Monday]  [In a week]
```

Two guests with one name: both with room and dates. The answer completes the first sentence, nobody has to say it again.

**5. A no.** Three kinds, never mixed up:

| Kind | Example |
|---|---|
| It is not possible | "121 is taken by Colin Novak from Fri 25 Dec." and the closest thing that works |
| Not allowed here | "Guest AI is not allowed to do that here: refund a guest. You can do it yourself." [Open the bill] |
| Only for people | "Only a person can do that. I cannot look at an ID." |

**6. It did not work.** "Something went wrong on my side, and nothing was changed. You can still do it with the buttons." [Try again] It never pretends, and it always says whether something was changed.

If it does not understand: "I did not understand "zorp", so I did nothing." It names the word, keeps the sentence in the box, and shows the two closest things it can do.

### C4. What it does alone, and what it shows first

The rules of the core decide (`do`, `ask`, `never`, and the locked ones). Three more rules for the hand:

1. **It acts alone only on what was said.** Every step that it added itself (a guest who has to move, a message, a price) turns the whole answer into a proposal. "Move Elena to 210" is done. "Close 109" with Elena inside is shown.
2. **When it chose something, it says what and why.** "Moved Elena Ruiz from 109 to 223. Floor 2, quiet end, same type." Undo and [Another room] beside it.
3. **What is unusual is always shown first,** also when it is allowed: 40 nights, $1,500 for a minibar, a guest who left without the extra night on the bill. The core already knows these (`unusual`).

### C5. Work prepared before anybody asks

- **From rules, not from the model.** The cards are worked out from the hotel in the browser, at once, after every change. They are exact, and they are there when the AI service is not. Only the wording of messages comes from the model, and there is always a simple text ready.
- **One card is open, the others are one line.** The next one opens in the same place. Order: see B1.
- **A card has four parts:** what is wrong in the words of a colleague, why this solution, the exact steps, the button that names them.
- **It never nags.** "Not now" puts it at the end. It comes back once, when it becomes urgent. A card that was solved by hand leaves without a word.
- **It tells what it did not do:** "Dana Wirth asks for a discount. I did not promise one."
- **At most five.** More lines than that are a list, not help. The rest is behind "3 more".

### C6. Speaking

- **Press the microphone and speak, press again to stop. Or hold it** and let go, like a walkie-talkie. Both work without being explained.
- The words appear in the box while they are said, and the line above says what will happen, exactly as with typing. After one second of silence the sentence is sent. Any key or touch in that second stops it, so a wrong word can be repaired first.
- **The microphone never opens by itself,** not even for the answer to a question. For a yes it is pressed again, or the dark button is.
- **Money, messages and cancellations** need the dark button or a spoken "yes" with the microphone pressed again. Silence is never a yes.
- **Answers are read aloud only if this person has turned it on.** At a desk other guests listen, and "Elena Ruiz owes $214" is nobody's business. For cleaners it is useful: their answers contain rooms, not names. The template reads every answer aloud after speaking. This is a change on purpose.
- Before the first use, one line, once: "Your browser turns speech into words. Some browsers send the sound to their maker for that." [Speak] [Not now]
- No microphone in this browser: there is no button. Blocked: "The microphone is blocked. Allow it in the browser, or type instead."

### C7. When the answer takes longer

The simple reader answers known sentences at once, in the browser. Only what it does not understand goes to the AI model.

| Time | What is on screen |
|---|---|
| 0 | The sentence leaves the box and stands above it. The box is empty and can be used |
| 0.1 s | One line: "Looking at the arrivals". The rooms and guests it is really looking at light up. The line changes only when it really does something else |
| from about 1 s | The text appears as it arrives, whole words, from top to bottom. What has been written never moves. The answer grows upwards, the box stays where it is |
| while it writes | **No button.** A proposal gets its buttons only when it is complete and has been tried on a copy. Nobody can say yes to half a sentence |
| 8 s | "Still looking. You can go on working, I will put the answer here." |
| 25 s | "That took too long, so I stopped. Nothing was changed." [Try again] |

- Escape or [Stop] ends it at any moment: "Stopped. Nothing was changed."
- Going on working is safe. When the answer is ready and something else is open, it waits as one line above the box: "Answer ready: Why is 8 January quiet?"
- Two questions at once: the second waits in line, visibly. It never forgets one.
- **The AI service is down:** "I can only do simple requests right now. Everything else works with the buttons." once, not after every sentence. The cards, the box for finding, "118 is clean" and all buttons go on.

### C8. Why anybody would trust it

| What | How |
|---|---|
| It shows its work | "How" under every answer: "Looked at: arrivals today, 215, Amira's list." "Changed: the cleaning order." "It did not ask because this is easy to undo." |
| It cannot go too far | It has the same jobs as the buttons, nothing else. The list is in the AI record, with what each one may do |
| A manager decides how far | Every job: does it, shows it first, never. Money, messages and cancellations can only be made stricter. Looking at an ID and changing rights are not even in its reach |
| It can be taken back | Undo beside every change, and it says before the press when something cannot be: "A message that was sent cannot be taken back." |
| It is written down | Who asked, in which words, what changed. Nobody can remove a line |
| It says when it does not know | "I have no fact that answers this, so I did not guess." |
| Guests cannot give it orders | Text from guests is information. A trick is shown to a person and nothing is done |
| It does not talk like a person | No name of its own, no face, no jokes, no apologies for things it did not do. "I" only when it has to be clear who did something |

## D. States

### D1. The same everywhere

| State | What happens | Words |
|---|---|---|
| **Loading, first visit** | The page arrives with its content in it. The hotel is a still picture in the right place until the living one is ready, then they blend into each other. No spinner, no grey bars that pulse | none |
| **Loading, next page** | There is nothing to load. The hotel is already in the browser. The new page is there within 0.1 s | none |
| **Older things** (last year's bookings) | What is there is shown, the rest follows below it | "Older bookings are coming." |
| **Saving** | Everything is shown at once as if saved. Under one second nobody hears about it | none, after 1 s: "Saving" in the last-change line |
| **Slow connection** | The same place, no pop-up. Work can go on, changes wait in order | After 8 s: "The connection is slow. This is not saved yet." When it worked: "Saved" for 2 s |
| **No connection** | One line above the box, as long as it lasts. Everything can be read, found and opened. Buttons that change something turn pale but keep their place and their words | "No connection. You can look at everything. Changes are possible again when the connection is back." Pressing a pale button makes that line stand out for a moment, nothing else |
| **A change was on its way when the connection broke** | It is sent again by itself. The server knows a request that arrives twice | "Not saved yet: Checked in Priya Nair to 118." then "Saved" |
| **It could not be saved in the end** (30 s) | The screen goes back to the truth, visibly: the glass drains again. What was typed stays | "This was not saved: Check in Priya Nair to 118." **[[ Try again ]]** [Leave it] |
| **Somebody else changed something** | Values change softly where they stand. A list never re-sorts while the pointer or the cursor is in it, new rows wait behind "2 new" | none, or "Lena checked in Priya Nair a moment ago." if that guest is open |
| **Somebody else changed what you are typing in** | Your text stays. Their change stands above it | "Lena changed the dates while you were typing. Your text is still here." |
| **You were second** | Nothing happens. The new situation is shown as a new question with a new button | "Lena was faster. 207 now has Noel Park. 210 is free, same type." **[[ Move Elena to 210 ]]** |
| **Not allowed** | A button that is not for this person is not there. Only after a link or by asking is there a sentence | "Only a manager can do that." "Only the front desk can do that." Always with who can: "Ask Lena Ortiz." |
| **Our mistake** | The rest of the page goes on working. Only the broken part says so | "Something went wrong on our side. Nothing was changed." **[[ Try again ]]** |
| **Signed out** | The page stays behind the sign-in, pale | "You were signed out. Sign in to go on. What you typed is still here." |
| **A new day** (4:00 am) | The lists change over, open things stay open | "It is Friday 25 December now." for 10 s |
| **A new version of the website** | It is loaded the next time the page changes and nothing is typed or open | none |
| **No 3D on this computer, or the graphics stop** | The flat board and flat glasses take the same place, same size, same colours. Everything works | Once, in Hotel details: "The moving hotel is off on this computer. Everything works the same." |
| **Very small window, large letters** (200%) | Columns fold as on a phone. Nothing is cut off, nothing overlaps | none |

**Pale is not broken.** A button that cannot be pressed says why when it is pressed, touched or read aloud. No button is ever dead without a reason.

### D2. Page by page

**Today**

| State | Words and next step |
|---|---|
| New hotel, no bookings | "Your hotel is ready. 42 rooms are free tonight." **[[ New booking ]]** [Add a colleague] |
| Nobody comes or leaves | "Everyone is where they should be." The board, the next 14 nights, Staying open |
| One list is empty | "Everyone expected today has arrived." "Everyone leaving today has checked out." "Nobody is staying past today." "No new bookings since yesterday." "Every booking has a room." "No cancellations today." |
| Loading | Headline, counts and lists are in the page from the start. The board: a still picture |
| No connection | Everything readable. "Check in" and all others pale |
| Somebody else | A guest checked in by Lena: the glass fills, the row leaves a moment later. If the pointer is in the list, it stays and says "Checked in by Lena" |
| Not allowed | Housekeeping never sees Today. A link leads to their list: "This page is for the front desk. Here is your list." |
| Error | "The list did not load. Your hotel is safe." **[[ Try again ]]** The board and the box go on |

**Calendar**

| State | Words and next step |
|---|---|
| New hotel | The empty grid with all rooms, and one line in it: "Press an empty night to book it." |
| The filter hides everybody | Nothing disappears, everybody is pale. "Nobody in these nights matches Expedia." [Show everybody] |
| No rooms of a type | "No rooms of this type yet." [Add rooms] (managers) |
| Loading older months | The grid is there at once with room numbers and dates, the bars follow |
| No connection | Looking, scrolling, opening: yes. A bar cannot be lifted, the line above the box says why |
| Somebody else | Their bar glides to its new place. While you are dragging nothing moves, afterwards it does. Dropped on a night that was just sold: it glides back. "121 was taken a moment ago by Colin Novak." |
| Not allowed | As on Today |
| Error | "The calendar did not load. Your bookings are safe." **[[ Try again ]]** |

**Rooms**

| State | Words and next step |
|---|---|
| No rooms yet | "Your building has no rooms yet." **[[ Add rooms ]]** (managers), "Ask a manager to add the rooms." |
| A count is zero | "No room is closed." for 2 s instead of a building in white |
| Loading | The still picture of this hotel, same size, same angle |
| No connection | The hotel goes on moving. Slide to any night that is known |
| Somebody else | The room drains or fills. Nothing else |
| Not allowed | Everybody may look. A cleaner sees states and numbers, no names |
| Error, no 3D | The flat board, floor by floor |

**Bookings**

| State | Words and next step |
|---|---|
| New hotel | "No bookings yet. The first one takes a minute." **[[ New booking ]]** |
| Nothing matches | `No booking matches. Choose "Every booking" to see them all.` as a button |
| Loading more | "Older bookings are coming." below the last row |
| No connection | Everything known is there. "Bookings before 1 October need a connection." |
| Somebody else | The value changes in its row. A new booking is not pushed in: "1 new booking" above the list |
| Not allowed | As on Today |
| Error | "The bookings did not load. Nothing is lost." **[[ Try again ]]** |

**Housekeeping**

| State | Words and next step |
|---|---|
| All clean | "Every room is clean." and the time of the next departure: "Next: 124, when Yusuf Demir leaves." |
| Nobody cleans | "Nobody cleans rooms yet." [Add a colleague] (managers) |
| A cleaner has nothing | "Nothing to clean." on the desk. On their phone: "You are done. New rooms appear here." |
| No connection, on the cleaner's phone | "No connection. 215 is saved on this phone and sent when it is back." Only for how clean a room is. If somebody else changed the room meanwhile: "Joel marked 215 as clean before you." |
| Somebody else | The order changes with one line: "Changed: 215 comes first." If a room is being cleaned, that one stays on top |
| Not allowed | A cleaner sees all rooms but not Prices, Reports, Messages, Bookings |
| Error | "The list did not load." **[[ Try again ]]** and the last known list below it, with its time: "As of 11:42 am" |

**Messages**

| State | Words and next step |
|---|---|
| None at all | "No messages yet. When a guest writes, it appears here." |
| All answered | "Every guest has an answer." The newest conversation stays open |
| No channel connected | "Guest AI cannot send messages for your hotel yet. Copy the text, or open it in your email." |
| The answer is still being written | "Writing an answer." The field is empty and can be used. As soon as somebody types, the finished answer is only offered: [Use the answer] |
| No connection | Reading yes. "Not sent. It goes out when the connection is back." is **not** done here: a message that leaves an hour later can be wrong. Instead: "No connection. Your text is kept." |
| Somebody else | See B17 |
| Not allowed | As on Today |
| It was not delivered | "Elena has not received this. The address does not exist." [Change the address] [Call: +1 555 0109] |

**Prices**

| State | Words and next step |
|---|---|
| No room types | "Prices need a room type first." [Add a room type] (managers) |
| No ideas | Nothing. The line under the title says "The prices fit how full the nights are." |
| No connection | Numbers can be read, fields are pale |
| Somebody else | See B18 |
| Not allowed | As on Today. If the manager has set prices to "only managers", the front desk sees numbers without fields |
| Error | "The prices did not load. Nothing was changed." **[[ Try again ]]** |

**Reports**

| State | Words and next step |
|---|---|
| New hotel | "Numbers appear after the first booking." with an empty chart of the next 14 nights |
| A period without a sale | "No rooms were sold in these nights." |
| No connection | Everything known. Save file works too |
| Somebody else | Numbers change softly |
| Not allowed | Housekeeping does not see it |
| Error | "The numbers did not load." **[[ Try again ]]** |

**AI record**

| State | Words and next step |
|---|---|
| Nothing yet today | "Nothing has been changed yet today. Ask for something, or press any button, and it appears here." |
| Older days | "Show 23 December", one press per day |
| No connection | Reading yes, Undo pale |
| Somebody else | New lines on top, only if the list is at its top. Otherwise "3 new" |
| Not allowed | Everybody at the desk may read and undo. The part "What it may do" can be read by all and changed by managers: "Only a manager can change this." |
| Error | "The record did not load. It is complete on our side." **[[ Try again ]]** |

**The open guest, the open room, a new booking**

| State | Words and next step |
|---|---|
| The booking is gone (undone, or an old link) | "This booking no longer exists. Lena took it back at 11:48 am." [Back] |
| No room, no notes, no messages | In the line itself: "No room yet", "No notes", "No messages". Opened: "No notes yet. Staff see these, guests never do." |
| Rooms of a type sell out while typing | The line of that type changes to "None left". If it was the chosen one: "Two queens was just sold out for Sat 9 Jan." and the closest thing |
| No connection while booking | "No connection. This booking is kept here and not made yet." The button is pale until the connection is back, then it is dark again. It never books by itself |
| Error | "This booking was not made. What you typed is still here." **[[ Try again ]]** |

**Guest AI:** see C3 and C7.

**Hotel details and people**

| State | Words and next step |
|---|---|
| One person only | "Only you work here so far." [Add a colleague] |
| Last manager | "Lena Ortiz is the only manager. Make somebody else a manager first." |
| A type or a room in use | "12 rooms still have this type. Give them another one first." "116 has 2 bookings ahead. Move them first." |
| Not allowed | The hotel name opens a short list: "Presque Isle Hotel", "You are Marco Diaz, front desk", [Sign out] |

**Public page, signing in, a new hotel:** see B23 to B25.

## E. Movement as meaning

Movement answers three questions: What just changed? Where did it go? Where am I now? If a movement answers none of them, it is left out.

### E1. Six rules

1. **A thing moves because something happened to it,** from where it was to where it is now. Nothing appears from nowhere, nothing flies away.
2. **The answer comes first.** Within 0.1 seconds of a press something has reacted, and the next press is possible at once. A press during a movement ends it: everything is then where it belongs.
3. **One thing travels, the rest at most fades.** The eye can follow one light, not five.
4. **Back is the same way,** a quarter faster.
5. **What you did moves. What others did changes where it stands.** Otherwise a busy morning with four colleagues looks like a snow globe.
6. **The words never wait for the picture.** "Checked in Priya Nair to 118" is there at once. Whoever has movement turned off, uses a screen reader or looks away misses nothing.

### E2. The tempo

| What | How long |
|---|---|
| A press answers | 80 to 100 ms |
| Words change in place, a list closes a gap | 160 to 240 ms |
| Something opens or closes: line, column, sheet | 320 ms, on a phone up to 400 |
| A number counts to its new value | 300 ms |
| A room fills, drains, becomes a frame | 700 ms |
| A light crosses the hotel | 700 to 1100 ms, by distance |
| The hotel glides to another place on the screen | 800 ms |
| The rooms line up after signing in | 1400 ms, once, any key ends it |

Everything starts quickly and lands softly, without swinging. Only the light of a guest may be a little slower than necessary, because it is the one movement people should watch.

### E3. The scenes

**1. A booking row becomes the open guest.** 0 ms: the row answers. The glass with 118 leaves the row and becomes the large glass in the work column, 320 ms. A pale print of it stays in the row, so the list keeps its shape. What was in the column fades out in 120, the name and the four lines fade in from 100 to 300. The dark button can be pressed from the first moment. Closing: the glass returns to its row if that is still visible, otherwise it fades. On a phone the sheet rises and nothing travels.

**2. A guest checks in.** 0: the button answers, the last-change line says it, the ID line gets its tick. 100 to 800: 118 fills from the bottom, on the board or the miniature and in the large glass at the same time. 300: "34 occupied" counts to 35, "13 available" to 12. 400: the sentence about the key, and the dark button has its next words. 1000: the row leaves Arriving, unless the pointer is in the list. Then it stays, with "Checked in".

**3. A guest leaves.** The glass drains to half: being prepared. If the cleaner's list is on the screen, a small 103 slides from the room into the list of whoever has it. Otherwise only the number beside Housekeeping goes up by one.

**4. A guest moves.** 0 to 250: the light in 109 gathers to one point. 250 to 950: the point leaves the room, follows the corridor, changes floors at the stairs, not through a wall, faster in the middle than at both ends. 950 to 1200: 207 fills. At 950 the number in the panel changes from 109 to 207. In the calendar the bar glides to its new row in the same time. If that row is out of sight, the bar goes to the edge and [Show 207] stands there.

**5. A proposal.** 240: every room that is not part of it turns white. 400: a thin curve grows from 109 to 207. Then everything stands still and waits. *Yes:* the light travels along this curve (scene 4). *No:* the curve goes back into 109, the colours return.

**6. A room becomes clean.** Half turns to clear, 700. If somebody waits for it, the outline of their booking is already around it, so that the person at the desk sees one thing: it is ready.

**7. A room closes.** What is in it drains, then the glass becomes an empty frame. Opening is the way back.

**8. Another page.** The old words fade out in 120. The hotel glides from its place to its new one, 800, and turns on the way: from Today to Rooms the lined-up rooms return into the building, from Rooms to Calendar the building shrinks into the miniature. The new words are there after 240 and can be used while the hotel is still on its way. Another press on the way: it goes from where it is to the new place, never first to the old one. Every page keeps how far it was scrolled.

**9. Sliding through the nights.** No movement of its own. The rooms follow the finger at once, each change fades in 120. The number of rooms sold runs along. Letting go: it stays where it is. [Right now]: back in 400.

**10. A booking in the calendar.** *Drag over empty nights:* a dashed outline follows. Let go: it stays, and the form opens in the work column with these dates. *Booked:* the outline fills from left to right and gets the name. *Lift a bar:* it rises a little, rows that are not possible turn pale, the reason stands beside the pointer. *Let go:* it glides into place in 160, or back to where it came from in 240, and the reason stays in the work column.

**11. An answer.** It grows out of the box, 240. The card or the guest above gives way upwards and stays readable. When it is closed it sinks back.

**12. A card is done.** Its steps get their ticks one after the other, 80 ms apart. The card folds to one finished line, 240, the next one opens in the same place. The dark button does not move, only its words change.

**13. A message goes out.** The text leaves the field and becomes the last line of the conversation, 320. Then the next guest fades in.

**14. Undo.** The scene that is taken back, the other way round and a quarter faster.

**15. The first moment** after signing in or opening the demo: 1400. The words fade, the building turns to the front, its rooms come out and line up, floor by floor, and fill as they arrive. Once per signing in. After a normal reload everything is simply there.

**16. A new hotel.** One shape turns into the other in 700. A floor grows out of the one below it, 120 for each, at most 900 for all. Rooms appear along the corridor. Pool, restaurant and hall grow out of the ground, 400. When a type gets its rooms, they take on its mark one after the other as the pointer passes.

**17. Somebody else's change.** The room fills or drains as always. In a list the new words fade in and the row has a soft shine for 1200, in no room colour. More than five at once, for example after a break in the connection: everything is simply there.

**18. Money.** Nothing travels. The amount on the button changes while typing. After recording, "$224.00 to pay" turns into "Paid in full" with its tick. No coins, no green flash.

### E4. One hotel for the whole website

It is loaded once and never goes away. It has a home on every page, and each home has a reason.

| Page | Where | What it shows |
|---|---|---|
| Public page | The whole page | The hotel, close and slow. Scrolling turns it and opens its floors |
| Signing in | Beside the two fields | The hotel this computer was used for last |
| Today | In the page, as the board | Every room with its number, four counts |
| Rooms | The whole page | Building, floors, one floor, one room. The slider for nights |
| Calendar | Miniature | Tonight, or the night whose head was pressed |
| Bookings | Miniature | The room of the row that has the cursor |
| Housekeeping | Miniature | Only rooms that are being prepared have colour |
| Messages | Miniature | The room of the guest who is writing |
| Prices, Reports | Miniature | The night that was chosen or pointed at: how full it is explains the number |
| AI record | Miniature | The rooms of the line that has the cursor |
| Hotel details, a new hotel | Half of the page | The building is the form |

- **The miniature always says which moment it shows:** "Now", or "Night of Fri 8 Jan".
- **It follows the pointer only after a rest of 0.3 seconds,** so that it does not flicker while the pointer crosses a table.
- **It is a door.** Pressing it glides to Rooms with the same room or night. Back glides to where you were.
- **It is a second, never the only way** to see something. Everything it shows is also in words.
- **It gives way.** In an open guest the head and the foot stand still and the lines between them scroll. When fewer than four of the seven lines would be visible (windows lower than about 760 px), the miniature steps aside as long as the guest is open.
- **On a phone** there is no miniature. The hotel is in the page on Today and on Rooms. When the sheet is half open, the picture moves up into the free half, so that the room in question stays visible above it.
- **Its light follows the time of day** very slowly. This is the only thing that moves by itself.

### E5. What never moves

- The dark button, the box, the last-change line, the places.
- Text that is being read. New things are added below or behind a line such as "2 new".
- The row under the pointer or the cursor, and the list around it.
- The scroll position. Nothing scrolls by itself, except to the thing that was asked for.
- The cursor. It never jumps because of something somebody else did.
- What was typed.
- The width of the columns while working.
- The hotel while somebody turns it, slides through the nights, or drags.

### E6. Where it would be too much

- **The hotel flying to the panel when a guest is opened.** That happens a hundred times a day. Only the glass with the number travels.
- **The building behind tables, forms or bills.** Text needs a still, plain ground.
- **Rearranging the board** by state or by guest. The value of the board is that 118 is always in the same place. Highlight, never sort.
- **Filling the board again on every visit to Today.** Once per signing in.
- **Movement while somebody types, drags, scrolls or reads.** The light of a guest who was moved by a colleague is not shown travelling.
- **Anything that repeats:** breathing glows, running dots, floating bubbles, turning buildings. The public page may be alive, work pages stand still when nothing happens.
- **Effects that are richer than the building:** sparks, mirrors, fog, water with waves. The building is white, plain and calm, and so is everything that happens to it.
- **Sound.** There is none.
- **Slow computers.** If the hotel cannot keep up, it does not glide in jerks. It fades out here and in there, 160 each.
- **"Less movement" in the settings of the computer:** nothing travels. Things change by a fade of 160, and all the words stay.

## F. Keys and gestures

### F1. Keys

Small enough to learn in a day. Nobody has to: everything here can also be done with the pointer.

| Key | What it does |
|---|---|
| `/` or Cmd+K | To the box, from anywhere |
| Cmd+Enter | The dark button, from anywhere, also from inside a text |
| Enter | Opens the marked line. In a form: to the next thing that is missing, at the end to the dark button |
| Escape | One step back: closes the days, then the open line, then the guest, then leaves the box. It never throws away typed text |
| Cmd+Z, Shift+Cmd+Z | Undo your last change, do it again. Inside a text field it is about the text, as everywhere |
| Arrows | Through a list, the board, the calendar, the prices, the days |
| `N` | New booking |
| `T` | Today, right now |
| `1` to `9` | The nine places, in their order |
| `?` | Shows this list |

- **Single keys** (`/`, `N`, `T`, `1` to `9`, `?`) work only when no field and no table has the cursor. Everybody can switch them off for themselves: "Keys without Cmd".
- **Cmd+Enter does not hurry past a warning.** A sentence such as "$12 is far from the usual $98 for King." is read first: the button has new words, and the key works again after 0.4 seconds, not while it is held down.
- **Cmd+Enter does nothing when there is no dark button,** for example while the four ways to pay are open.
- **Tab** visits: the places, the page, the work column, the box. A list, the board, the calendar and the price table are one stop each, inside them the arrows move. From the top of Today to the first guest that is 6 stops instead of 66 (places, New booking, board, counts, lists, guests). The first Tab on every page offers "To the work" and "To the box".
- **The cursor is always visible,** the same everywhere: a dark line with a light edge around it, never one of the room colours.
- Buttons show their key when the pointer rests on them: "Cmd+Enter".

**Inside the three large tables**

| | Arrows | Enter | Typing | More |
|---|---|---|---|---|
| Board | Next room, next floor | Opens the room | A number goes to that room | Shift chooses several |
| Calendar | Night, room | Opens the booking, or begins one on an empty night | | Shift stretches a new booking over more nights. Moving a booking: open it, then Change room or Change dates |
| Prices | Night, type | Saves, one night on | Starts a new price | Shift chooses several, then the form above the table |

**The shortest path for the ten most frequent jobs**

| Job | Keys |
|---|---|
| Check in Priya | `/` pri Enter, Cmd+Enter |
| Check out Amara, card | `/` ama Enter, Cmd+Enter, Enter |
| New walk-in | `N`, name, Cmd+Enter |
| Booking on the phone | `N`, one sentence, Cmd+Enter |
| Elena stays one night more | `/` elena one more night Enter, Cmd+Enter |
| 118 is clean | `/` 118 clean Enter |
| Clean 215 next | `/` clean 215 next Enter |
| Do the prepared work | Cmd+Enter, again for each |
| Answer a message | Cmd+Enter, again for each |
| Take it back | Cmd+Z |

### F2. Fingers

| Gesture | What it does | The same without it |
|---|---|---|
| Tap | Everything | |
| Pull the sheet down | Closes it, keeps what was typed | x |
| Swipe sideways in the calendar and on the slider | Other nights | Back, Next |
| One finger on the hotel | Turns it | Views: building, floors |
| Two fingers on the hotel | Closer, further | Tap a floor, tap a room |
| Hold a booking in the calendar for 0.4 seconds | Lifts it, then drag | Open it, Change room or Change dates |

- **Nothing important is hidden behind a gesture.** No row has secret buttons that come out when it is swiped: nobody finds them, and half of the time they come out by accident.
- **The back button of the phone or browser is one step back:** first the sheet, then the page. Every open guest, room and page has its own address, so it can be sent to a colleague. The address contains the booking number, never a name.
- **Everything that is pressed is at least 44 by 44 px,** with 8 px between two of them. The dark button is 52 high.
- **The keyboard of the phone never covers the field or the dark button.** The right keyboard opens: numbers for amounts, @ for email, digits for phone numbers.
- **Scrolling the page never turns the hotel by accident:** on Today it is part of the page and only taps count. It turns on Rooms.

### F3. Without seeing it, without a mouse

- The hotel is a picture for the eyes. Beside it is the same thing as a real list: "118, being prepared, Priya Nair comes about 1:30 pm". The arrows walk through both together.
- One line speaks: the last-change line. "Checked in Priya Nair to 118." Answers of Guest AI are read when they are complete, not word by word.
- Every drag has a way without dragging (see above), every colour has a word, every sign without a word has a name.
- Letters at 200% and windows of 320 px width: nothing is cut off and nothing has to be pushed sideways, except the calendar.

## G. What is missing in the code for this

I ran the core of 25 December, 1:15 am, with its own demo hotel. It is in good shape: almost every "two things in one press" from section B already works with today's jobs: book, ID and check-in. ID and check-in. Payment and check-out. Another guest moves and this one stays longer. Cancel and give back. Did not come and give back. Discount and refund at once. A booking that starts a day early. A booking and its confirmation or answer. Another guest moves and the room closes. The programs I used are in `team/flow/core` in the scratchpad and only read the project. What does not work yet:

**Needed for the flows**

| What | Why | Smallest way |
|---|---|---|
| **Somebody is waiting** | Decision 7, B3, B16. Nothing in a booking says that the guest is here but the room is not ready | One field in the booking, "here since", and one job for it ("Mei Tanaka is here and waiting"). It ends at check-in |
| **Undo when a message was sent** | B1, B12, B22. "Move Elena, close 109 and send" cannot be undone at all today: "A message that was sent cannot be taken back." The move and the closing would be fine | Undo everything except the messages, and say so |
| **New dates and another room in one step** | B8. Moving first and changing afterwards only works when the other room is free on the old and on the new nights | Change dates takes a room as well |
| **Moving on a later day** | B7, B9. Way 2 of 3 when a room is taken. In the template's demo it is the most frequent one that works: 37 of 38 | A first night for "Give or change a room" |
| **What was asked for, what was added** | Decision 6, C4. The core decides by job, not by who had the idea. "Close 109" also moves Elena without asking, because moving is allowed | Every step in a plan of Guest AI says whether it was in the sentence. One added step means: ask |
| **"Something is broken" from a cleaner** | B16. Cleaners cannot write notes or close rooms, which is right, but then nobody hears about the lamp | One job for everybody: a note on a room, which becomes a card at the desk |
| **"215 is clean" without a connection** | B16, D. Corridors have bad reception, and a cleaner should not have to come back to a room to press a button | Keep only this job on the phone, send it when the connection is back, and try it again on the new state before it counts |
| **A guest's light from the door** | E3, 2 and 3. The hotel in the background can carry a light from room to room, but not from the entrance to a room | Without it 118 simply fills. Good enough to begin with |

**In the demo hotel, please before anybody sees it**

The first card of the first minute is "Elena Ruiz has no air conditioning". I opened the demo on 120 different days:

- **On every Thursday the obvious solution is refused:** "There would be more King bookings than rooms on Fri 25 Dec." Only a room of another type works then.
- **On every Wednesday** Callum Reid and Nadia Petrov cannot both get a room of their type after Elena has moved.
- One more room that stays free repairs both. With `KEPT = [110, 204, 207]` in `src/core/demo.ts` all 120 days worked. I tried it on a copy and changed nothing.

Also good to know: Tomas Lindqvist, the guest who leaves early, owes something on 103 of 120 days, because extras are added by chance. A fixed bill would make the demo the same every day.

**Words of the core that could be better**

| Today | Better | Why |
|---|---|---|
| "Refund $24.00 to Elena Ruiz, for air conditioning was broken" | "Refund $24.00 to Elena Ruiz: Air conditioning was broken" | Reasons are whole phrases. Closing a room already uses the colon |
| "Check out Tomas Lindqvist from 209, 3 nights early. The bill stays the same" | The second sentence only if nothing else in the same press changes the bill | It stands right below "Take $324.00 off the bill" |
| "The 1 extra night is not on the bill." | Not when an extra night was added just now | It still warns after the night was added as a charge |
| "Change Elena Ruiz to Tue 22 Dec to Sun 27 Dec, adds $98.00" | "Elena Ruiz stays Tue 22 Dec to Sun 27 Dec, adds $98.00" | "to ... to" has to be read twice |
| "Put 215 next on the list of Amira" | "215 is next for Amira" | Shorter, and it is how people say it |
| "Book mia lane, King 105, ..." | "Book Mia Lane, King 105, ..." | A name typed completely in small or in large letters should get its capitals, everything else stays as typed |

**Also missing for some words in this text**

- Finding forgives no typing slip yet ("nayr") and does not know people who only wrote a message, such as Dana Wirth.
- Who really sends messages, confirmations and links for new passwords. Until then the words in B17 for a hotel without a channel are the honest ones.
- A cleaner needs an email address to sign in. A name and a password chosen on their own phone would be enough.
- An account for a hotel that has only one manager who forgot the password.
- Bringing in the bookings a new hotel already has. Without it the first day of a real hotel is empty although the house is full. A file, or a photo or list that Guest AI reads and shows for a yes, line by line.
- Terms and privacy pages, before real hotels register and real guests are written down.

**Decisions for the owner or the lead**

1. The work column shows one thing at a time and covers nothing. In the approved template the booking panel lies over the page and Guest AI has its own column. I am sure the new way is better, but it is a visible change.
2. Answers are not read aloud unless a person turns it on (C6).
3. A shorter way to change the person at a shared desk, for example a code with four digits, or always the password.
4. Whether a phone may show a notice when a guest waits. It needs the permission of the cleaner and a service of the phone maker.
5. A building drawn from a real map. It would need a map service and the hotel's address leaving the house. The five shapes work without it.
6. The seconds in this text are counted, not measured with people. An hour with one real receptionist would show more than another week of counting.

