# The look: Living light

**Colour says what a room is. Light says where you are needed.**

The room that needs something lights up in the building, and its light falls onto the words about it. Light rests on one thing at a time. When that is solved, it moves to the next. This is the one thing people should remember about Guest AI, so nothing else may shout: no cards, no borders, no lines between things, no second effect.

The pictures in `design/images`, one folder up, show it. This page is what counts. What happens in which order and in which words stands in `docs/team/flows.md`. Where the two differ about a place or a shape, this page is right.

## 1. The rules that hold everywhere

1. **One light, one dark button.** Both are in the same place: at the thing to do next. Everything else is quiet.
2. **The lit surface** (`#FBF6F3`) is the only surface. What lies in it is what you are working on: the lit row on Today, an open booking, the row you drag to in the calendar. Everything else stands directly on the ground (`#E3DEE1`). The calendar is the one exception: it is a sheet, see section 5.
3. **The light always comes from a room of the real 3D hotel.** On Today and Rooms the room is on the left and its light falls to the right. On every other page, and on a phone, the room is on top and its light falls down. If nothing concerns a room, there is no beam, only the surface.
4. **Amber, green, blue and dark grey mean room states, never anything else.** Late, wrong, chosen, new, focus and links are said with words, weight and place. There is no red.
5. **Full colour only where the light is.** Rooms in the light are strong, everything else is calm (the pale tones below).
6. **Words first.** Every state, every colour and every movement is also said in words. The picture never has to be understood.
7. **Nothing jumps.** What was there keeps its place. See section 6.
8. **Left out on purpose:** shadows under things that lie flat, outlines around groups, zebra stripes, icons beside words that are clear, badges, gradients as decoration, glass blur, glowing edges, confetti, emoji. The only lines are those of the calendar, because there a place means a night and a room.

## 2. Colours

All of them are in `src/ui/tokens.css`. Never write a colour in a page.

| Name | Value | For |
|---|---|---|
| `--ground` | `#E3DEE1` | The page. The 3D picture has exactly this colour around it |
| `--light` | `#FBF6F3` | The lit surface |
| `--ink` | `#2A1A22` | Text, the dark button, the focus ring. 12.5 : 1 on ground, 15.4 : 1 on light |
| `--soft` | `#65515A` | Second text. 5.5 : 1 on ground, 6.8 : 1 on light. Never lighter than this |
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
| Lit line on Today | 92 | 84 | as high as needed | as high as needed |
| Row in a list | 34 | 30 | 34 | 60, two lines |

- **Alignment is the only frame.** Everything on a page stands on at most four vertical lines, and the same things on two pages stand on the same line. Text begins exactly at `--edge`. A button that needs room around its words hangs over the edge by its own padding, so that its words stand on the line.
- **Distance is the only divider:** 4 inside a thing, 12 between lines that belong together, 28 between groups, 44 before something new.
- Round: buttons and tabs are half their height, the ask box 24, bars 5, tubes 5, a floating sheet 22.
- Buttons are 36 high, 48 on the public page and as the dark button on a phone, 44 everything else on a phone. Between two things to press on a phone: 8.
- **Shadows only under what floats:** a bar in the hand `0 14px 26px /.3, 0 3px 6px /.24`, a menu `0 24px 60px /.26, 0 4px 14px /.12`, an answer over a page `0 14px 34px /.2`. All in `--shade`.
- The only outline is the ask box (1 px, shade at 20%). A field in the light has a ground of shade at 6.5% and no outline, with the cursor in it 1.5 px of ink.

## 5. The shell

```
 Presque Isle Hotel   Today  Calendar  Rooms  Bookings 2  Housekeeping 6  Messages 5  Ask AI  More v      Find   New booking
```

- **Head:** the name of the hotel (opens who is signed in, change person, sign out), seven pages in one line, the other five (Prices, Payments, Reports, Record, Settings) under More, which has the name of the page while one of them is open, Find, New booking. The current page is ink and 600, the others soft. Numbers beside three pages say how much waits there. Up to 1190 px the pages move into a menu, on a phone the button for it sits at the bottom left beside the box.
- **The box** is always at the bottom right, on every page, in every state: 48 high, as wide as `--ai`. With a booking open it grows to the width of the booking. On a phone it is the bottom of the screen. Its words change with the place: "Find a guest, or say what you need", "Ask about Mei Tanaka".
- **The line** sits directly above the box: what was just done, and Undo. It stays until the next change.
- **The answer** of Guest AI grows up out of the box: the lit surface, floating, at most 60% of the height, closed with Escape.
- **The mark** is an open door with light falling out of it. Guest AI speaks with it, and with nothing else: no name, no face, no chat bubbles.

### Two kinds of pages

**Today and Rooms: the hotel is the page.** The building stands large on the right (Today) or in the middle (Rooms), comes out of the ground without an edge, and the words stand beside and below it. Opening a booking or a room is a journey: the view travels into that room, the room is then large on the left, its light falls to the right, and the booking stands in it. What was a list becomes a short list at the bottom left, so the next guest is one press away. Closing travels back.

**Today reads from top to bottom and has nothing at its side:** the hotel with the headline and four small numbers, then one line of light with the one thing that needs somebody (what it is, what the button does, the button, Details, Not now, and the others in a menu), then the lists as large numbers to press, then a table with rows of 60 px (56 on a laptop): guest, time, room, what is missing.

**The chat (Ask AI) is a page of its own:** a column of 760 px in the middle, the box below it, what a person said at the right, what Guest AI says without a frame. Papers stand in it as white sheets with a button that prints them. Before the first sentence it shows sentences that work right now.

**All others: the work is the page.** The headline stands at the top left (52 / 54), one line or the controls under it, and the hotel is a strip at the top right, 186 high with the head, fading into the ground. The work begins at the same height on all of them (y = 206 at 1440, 192 on a laptop). The strip shows the night and the room the work is about. Opening a booking or a room there: the strip travels into the room, its light falls down, and the panel stands in it, over the right part of the page (40% of the width, 460 to 600). The left part of the page stays as it was, with the pressed thing still visible. In windows lower than 760 px the strip gives its place to the panel.

**The calendar is a sheet** (`--sheet`, corners 14, lines of shade at 11%) with a day in every column and a room in every row. It takes the whole window: one line of 52 px above it, 16 px beside it, one line with the box below it, and no strip of the hotel. Its head has the weekday and the date, and every type has a line with the rooms that are left and a price that can be pressed. The type whose rooms are in view stays below the days, and its name folds its rooms away. A stay is a bar with leaning ends from midday to midday, so that whoever leaves and whoever comes fit into one day. The line of now runs behind the names and never through a price. While a guest is in the hand, the sheet steps back and only the room below them is white.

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
| Light falls, light moves on | 1300, 1100 ms | `--glide` |
| A room fills or empties | 700 ms | in the engine |
| The view travels | 1000 ms | in the engine |

- **Everything can be used from its first moment.** Nobody ever waits for a movement. A second press takes over from wherever things are.
- What you did moves. What a colleague did changes where it stands.
- Only `transform`, `opacity` and `clip-path` move, never `width`, `height`, `top` or `left` of things with many parts. A closing gap in a list is a `transform`.
- With "reduce motion" everything is at its end at once, fades of 160 ms are allowed.
- **Never moves by itself:** the box, the line, the dark button, the head, text that is being read, the row under the pointer, the scroll position, the cursor.

## 7. The parts

Use these. If a page needs something that is not here, build it in `src/ui` first, with every state, and show it on `/parts` (only while developing).

| Part | What it is |
|---|---|
| `Button` | `kind`: `go` (dark, at most one on the screen), `quiet` (default, shade at 6.5% in the light, white at 44% on the ground), `bare` (only words). `why`: it cannot be pressed now, and this is the reason; it stays readable and says it when pressed. `keys`: shown when the pointer rests |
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
| `Menu`, `Popover`, `Sheet` | Float above the page. Escape and a press beside them close, the cursor goes back to where it was |
| `Say` | The mark and a sentence of Guest AI |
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
