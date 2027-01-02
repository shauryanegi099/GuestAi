# The look: Living light

**Colour says what a room is. Light says where you are needed.**

The room that needs something lights up in the building, and its light falls onto the words about it. Light rests on one thing at a time. When that is solved, it moves to the next. This is the one thing people should remember about Guest AI, so nothing else may shout: no borders, no lines between things, no second effect.

Three things carry the look: **the hotel is the star, the golden ball is Guest AI, and everything else stays quiet.**

The pictures in `design/images`, one folder up, show it. This page is what counts. What happens in which order and in which words stands in `docs/team/flows.md`. Where the two differ about a place or a shape, this page is right.

## 1. The rules that hold everywhere

1. **One light, one dark button.** Both are in the same place: at the thing to do next. Everything else is quiet.
2. **White** (`#FFFFFF`) is the only surface. What lies on it is what you are working on: the one card on Today, an open booking, the conversation with a guest, the box. Everything else stands directly on the ground (`#F6F4F3`). A white card has corners of 24 and the soft shadow `--card`. There is one on a page, never a grid of them. Two pages are exceptions: Today is a dashboard and the calendar is a sheet, see section 5.
3. **The light always comes from a room of the real 3D hotel.** On Rooms the room is on the left and its light falls to the right. In a panel on every other page, and on a phone, the room is on top and its light falls down. If nothing concerns a room, there is no beam, only the surface.
4. **Amber, green, blue and dark grey mean room states, never anything else.** Late, wrong, chosen, new, focus and links are said with words, weight and place. There is no red.
5. **Full colour only where the light is.** Rooms in the light are strong, everything else is calm (the pale tones below).
6. **Words first.** Every state, every colour and every movement is also said in words. The picture never has to be understood.
7. **Nothing jumps.** What was there keeps its place. See section 6.
8. **Left out on purpose:** outlines around groups, zebra stripes, icons beside words that are clear, badges, gradients as decoration, glass blur, glowing edges, confetti, emoji. The only lines are those of the calendar, because there a place means a night and a room.

## 2. Colours

All of them are in `src/ui/tokens.css`. Never write a colour in a page.

| Name | Value | For |
|---|---|---|
| `--ground` | `#F6F4F3` | The page. The 3D picture has exactly this colour around it |
| `--light` | `#FFFFFF` | What somebody is working on: the card, a panel, the box |
| `--ink` | `#2A1A22` | Text, the dark button, the focus ring. 15.1 : 1 on ground, 16.6 : 1 on white |
| `--soft` | `#65515A` | Second text. 6.6 : 1 on ground, 7.3 : 1 on white. Never lighter than this |
| `--occupied` | `#EB9514` | Somebody lives in it. Calm: `#F2C98A` |
| `--available` | `#1E9A61` | Clean and free. Calm: `#A6D5BC` |
| `--preparing` | `#2F66D2` | Being prepared. Calm: `#AEC2F0` |
| `--closed` | `#5F555C` | Closed. Calm: `#B7ADB3` |
| `--shade` | `74 45 56` | The colour of every shadow and of every quiet button, with an alpha: `rgb(var(--shade) / .065)` |
| `--sheet`, `--sheet-head` | `#FFFDFC`, `#F7F3F4` | The sheet of the calendar, and the lines on it that are no rooms: the days and the types |
| Bars in the calendar | `#F9D9A8`, `#F2AE4A`, `#E9DFD8` | to come, in the house, already gone |

Text on a room colour is always `--ink`, never white on green or blue. A strip of colour without text needs a word next to it.

## 3. Type

One family: Geologica, with figures of equal width everywhere (`tabular-nums`). Six voices, and no others:

| Class | Size / line | Weight | Spacing | For |
|---|---|---|---|---|
| `.answer` | 72 / 70 (public page 80, inside a panel and on the other pages 52 / 54, laptop 62 and 46, phone 50, 42, 34) | 170 | -.046em | The one sentence a page says: "8 arriving, 5 leaving" |
| `.name` | 28 / 32 | 250 | -.028em | The person or room in the light, large numbers |
| `.say` | 20 / 27 | 300 | -.016em | What Guest AI says |
| (body) | 15 / 20 | 400, strong 500, the current thing 600 | 0 | Everything that is read or pressed |
| `.small` | 13 / 18 | 400 | 0 | Second line, units, heads of columns |

Never bold a whole sentence. Numbers in columns end at the same edge. A headline breaks where it makes sense, never one word alone on the last line (`text-wrap: balance`). Fields have 16 px on a phone, otherwise the phone zooms.

## 4. Space and shape

| | 1440 | laptop: up to 1380 wide or 850 high | up to 1140 | phone: up to 720 |
|---|---|---|---|---|
| `--edge` beside the page | 40 (more than 1800: the middle stays 1720 wide) | 36 | 28 | 20 |
| `--gap` between columns | 40 | 32 | 24 | 20 |
| `--ai` the column of Guest AI | 400 | 372 | 320 | full |
| Head of the page | 64 | 64 | 64 | 52 |
| Row in a list | 34 | 30 | 34 | 60, two lines |

- **Alignment is the only frame.** Everything on a page stands on at most four vertical lines, and the same things on two pages stand on the same line. Text begins exactly at `--edge`. A button that needs room around its words hangs over the edge by its own padding, so that its words stand on the line.
- **Distance is the only divider:** 4 inside a thing, 12 between lines that belong together, 28 between groups, 44 before something new.
- Round: buttons and tabs are half their height, the ask box 24, bars 5, tubes 5, a floating sheet 22.
- Buttons are 36 high, 48 on the public page and as the dark button on a phone, 44 everything else on a phone. Between two things to press on a phone: 8.
- **Shadows only under the white card, the box (`--card`) and what floats:** a bar in the hand `0 14px 26px /.3, 0 3px 6px /.24`, a menu `0 24px 60px /.26, 0 4px 14px /.12`, an answer over a page `0 14px 34px /.2`. All in `--shade`.
- Nothing has an outline. A field on white has a ground of shade at 6.5%, a field on the ground is white. With the cursor in it, a field and the box have 1.5 px of ink.

## 5. The shell

```
 Presque Isle Hotel   Today  Calendar  Rooms  Bookings 2  Housekeeping 6  Messages 5  More v      o Ask AI   + New booking
```

- **Head:** the name of the hotel (opens who is signed in, change person, sign out), six pages in one line, five more (Prices, Payments, Reports, Record, Settings) under More, which has the name of the page while one of them is open. At the right Ask AI with its ball, and New booking. Finding is what the box does, and "/" leads there. The current page is ink and 600, the others soft. Numbers beside three pages say how much waits there. Up to 1190 px the pages move into a menu, on a phone the button for it sits at the bottom left beside the box.
- **The box** is always at the bottom right, on every page, in every state: 48 high, as wide as `--ai`. With a booking open it grows to the width of the booking. On a phone it is the bottom of the screen. Its words change with the place: "Find a guest, or say what you need", "Ask about Mei Tanaka".
- **The line** sits directly above the box: what was just done, and Undo. It stays until the next change.
- **The answer** of Guest AI grows up out of the box: the lit surface, floating, at most 60% of the height, closed with Escape.
- **The golden ball** is Guest AI: before everything it says (22 px), beside what it did in a list (14 px), and alive in the box (30 px). There it breathes while it waits, swirls while it thinks, listens while somebody speaks, and glows once when something was done. No name, no face, no chat bubbles. The open door is the sign of the company and stands only on the public pages and on papers.

### Two kinds of pages

**Rooms: the hotel is the page.** The building stands large in the middle, comes out of the ground without an edge, and the words stand beside and below it. Opening a booking or a room is a journey: the view travels into that room, the room is then large on the left, its light falls to the right, and the booking stands in it. What was a list becomes a short list at the bottom left, so the next guest is one press away. Closing travels back.

**The hotel is a precious model, lit as in a photographer's studio:** white lacquer, roofs of polished copper with one long soft gleam, clear windows, rooms like polished blocks of coloured glass, slender trees of clear glass, and a floor that shows the house as polished stone does: clear at the foot of a wall, softer with every metre, gone before the picture ends. No lawn, no shingles, nothing that plays "real house". The gleams slide when somebody turns it. On the board and on slow computers the floor shows nothing. The four colours of the rooms stay the strongest thing in the picture.

**Today is a dashboard** (since 2 January 2027, because the hotel's owner finds the order of Cloudbeds simpler). It has no 3D hotel. At the left the date and a ring with tonight's occupancy, beside them a card with one number for arrivals, departures, in-house, stayovers, bookings, cancellations and bookings without a room, and below the numbers the guests behind the chosen one: guest, room and whether it is clean, stay, and one button. Under it the one thing that Guest AI suggests, as a calm line, and then the next two weeks. The arrows at the top show another day. It is the one page with several white cards, thin outlines, and a blue (`--blue` in `today.module.css`) for what can be pressed and what is chosen. A filled button does it at once. An outlined one means that something is missing, and opens the booking that says what.

**The chat (Ask AI) is a page of its own:** a column of 760 px in the middle, the box below it, what a person said at the right, what Guest AI says without a frame. Papers stand in it as white sheets with a button that prints them. Before the first sentence it shows sentences that work right now.

**All others: the work is the page.** The headline stands at the top left (52 / 54), one line or the controls under it, and nothing beside it: a cropped piece of the hotel says less than an empty corner. The work begins at the same height on all of them (y = 190 at 1440, 178 on a laptop). Opening a booking or a room there: the hotel comes and shows the room at the top of the panel, its light falls down, and the panel stands in it, over the right part of the page (40% of the width, 460 to 600). The left part of the page stays as it was, with the pressed thing still visible.

**The calendar is a sheet** (`--sheet`, corners 14, lines of shade at 11%) with a day in every column and a room in every row. It takes the whole window: one line of 52 px above it, 16 px beside it, and one line with the box below it. Its head has the weekday and the date, and every type has a line with the rooms that are left and a price that can be pressed. The type whose rooms are in view stays below the days, and its name folds its rooms away. A stay is a bar with leaning ends from midday to midday, so that whoever leaves and whoever comes fit into one day. The line of now runs behind the names and never through a price. While a guest is in the hand, the sheet steps back and only the room below them is white.

**A phone** is always the second kind: the room on top, the light below it, the work in it, the box under the thumb.

## 6. Movement

Movement answers: what changed, where did it go, where am I. Otherwise it is left out.

| | Time | Curve |
|---|---|---|
| Pressing | 60 ms, `scale(.97)` | |
| Hover, colour | 200 ms | |
| Words change, a list closes a gap | 200 ms | `--settle` |
| A line or a menu opens | 320 ms | `--settle` `cubic-bezier(.2,.8,.2,1)` |
| A panel opens | words out 160, in 320 after 120 | `--settle` |
| A room lights | 800 ms | `--glide` `cubic-bezier(.45,0,.15,1)` |
| Light falls, light moves on | 1100, 1000 ms | `--glide` |
| A room fills or empties | 700 ms | in the engine |
| The view travels | 1000 ms | in the engine |

- **Everything can be used from its first moment.** Nobody ever waits for a movement. A second press takes over from wherever things are.
- What you did moves. What a colleague did changes where it stands.
- **A room that was just changed here lights up:** for 1.7 seconds only it has colour in the hotel. At most six at once, and never while something else is shown.
- **The opening** is played once for each hotel in a tab: the roofs rise, the rooms fill one after another from 0.6 to 2.3 seconds, and the camera arrives after 4.2. Any press ends it.
- **The ball in the box** is the only thing that moves without a reason. While it waits it is drawn about twenty times a second, and not at all when nobody sees the page.
- Only `transform`, `opacity` and `clip-path` move, never `width`, `height`, `top` or `left` of things with many parts. A closing gap in a list is a `transform`.
- **The hotel sets the pace.** Whatever moves together with it starts in the same frame and has its curve: `--with` and `--with-for` in `tokens.css`, made from the spring of its camera (`CAMERA` in `stage.ts`). Change one, change the other.
- **Nothing leaves in one cut.** The old page or sheet stays as a picture and fades in 170 ms (`frame/leave.ts`). An open booking brings its white sheet first and its words after it, so no word ever stands on the moving hotel. The first page does the same.
- After a page without the hotel it appears in its place and never flies in from where it was.
- With "reduce motion" everything is at its end at once, fades of 160 ms are allowed.
- **Never moves by itself:** the box, the line, the dark button, the head, text that is being read, the row under the pointer, the scroll position, the cursor.

## 7. The parts

Use these. If a page needs something that is not here, build it in `src/ui` first, with every state, and show it on `/parts` (only while developing).

| Part | What it is |
|---|---|
| `Button` | `kind`: `go` (dark, at most one on the screen), `quiet` (default, shade at 6.5%), `bare` (only words). `why`: it cannot be pressed now, and this is the reason; it stays readable and says it when pressed. `keys`: shown when the pointer rests |
| `Tabs` | Words in a row, the current one ink and 600, with counts. Arrow keys move |
| `Field`, `TextArea` | Label above in 13, value 15, error below in ink with 500, never in a colour. Errors come after leaving the field or pressing the button, and go while typing |
| `MoneyField`, `CountField` | Read with `src/core/read.ts`. Never a browser number field |
| `DayField`, `Days` | The days, see flows, shared piece 2. Never a browser date field |
| `Pick` | One of a list. Up to four: `Choice`, all visible |
| `Choice` | Lines with a round mark. The words are the button |
| `Switch`, `Check` | On and off. Several of a list |
| `Glass` | A room as a sign: full, half, a little, only a frame. Always beside its number |
| `Tube` | The day of a room as a thin glass |
| `Lit` | The lit surface with its soft edge |
| `Ball` | The golden ball, the sign of Guest AI. `small` in a line of text |
| `Menu`, `Popover`, `Sheet` | Float above the page. Escape and a press beside them close, the cursor goes back to where it was |
| `Say` | The ball and a sentence of Guest AI |
| `Empty` | An empty list: one sentence and at most one button |

Icons are drawn on 20 px with a line of 1.5, round ends: find, plus, close, send, microphone, check, arrows, menu. A new one only if there is no word that fits.

## 8. Words

Plain, short, for somebody who has a guest standing in front of them. A button says what happens: "Clean 215 next", never "OK" or "Submit". No exclamation marks, no "please", no "successfully", no "Oops". Capital letter only at the beginning. Times "1:00 pm", days "Fri 8 Jan", tonight and tomorrow when that is clearer. People are "they" unless the hotel knows better. Sentences from the core are shown word for word.

## 9. When is it right?

- Squint: you see the hotel, the light, and one dark button. Nothing else stands out.
- Nothing is cut off, wraps badly or overlaps at 1440, 1920, 1280 x 720, 1024, 820, 390 and 360 wide, with a hotel called "The Grand Harbour Hotel and Conference Centre", a guest called "Maximiliana Wolfeschlegelsteinhausen-Bergerdorff" and an amount of $12,480.50.
- Every press answers within 100 ms, also with 300 rooms.
- Everything can be reached and done with the keyboard, the ring is always visible, and a screen reader says the same as the eyes see.
- The page is right with nobody arriving, with one guest and with forty.
- It looks like the page next to it.
