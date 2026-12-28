# How Guest AI works inside

For everyone who builds or tests it. The look is in [LOOK.md](LOOK.md). The reasons behind the product are in `../PLAN.md`, `../DESIGN.md` and `../AI-TEMPLATE.md`.

## The one idea

**There is one list of jobs, and it is the only way to change a hotel.** A button, a drag on the calendar, a click in the 3D model and Guest AI all call the same jobs. A job checks itself, says in plain words what it will do, and does it. The rules are therefore written once.

```
 button / drag / 3D / AI
          │  steps: [{ job: 'moveGuest', args }]
          ▼
  src/core  jobs run on a hotel held in memory  ──►  a list of row changes
          │                                             │
   in the browser: shown at once             on the server: the same jobs run again
                                             on the true hotel, then the changes are
                                             written to PostgreSQL in one transaction
                                                          │
                                             every open screen receives the changes
```

One list of row changes does four things: it writes the database, updates every other screen, makes undo possible, and is the permanent record.

## Folders

| Folder | What is in it | May import |
|---|---|---|
| `src/core` | The hotel's rules: types, jobs, dates, money, words, building shapes, demo hotel. Plain TypeScript, runs in the browser and on the server | nothing but itself and `zod` |
| `src/ai` | Sentence → steps. `reader` works without any AI service. `claude` is server only | core |
| `src/server` | PostgreSQL, sign-in, `act`, live updates | core, ai |
| `src/stage` | The 3D hotel. A plain class, plus one React wrapper | core (types only), three |
| `src/ui` | Buttons, fields, panels, date picker, toasts: the design system | react, react-aria-components, motion |
| `src/hotel` | The client side of the hotel: the store and the pages' shared parts (booking panel, room panel, Guest AI) | core, ai/reader, ui, stage |
| `src/app` | Next.js routes. Thin: they load data and place components | everything |
| `scripts`, `db` | Local database, migrations in plain SQL | |

## Words used in the code

| Word | Meaning |
|---|---|
| `Day` | Whole days since 1 January 1970 in the hotel's own calendar. Never a `Date`. A stay is `from` (first night) to `to` (the morning they leave), so nights are `from <= d < to` |
| `Cents` | Money in whole smallest units. Never a fraction |
| `Minutes` | Minutes after midnight, hotel time |
| booking | A guest's reservation: dates, people, room type, price of every night |
| stay | A row that holds one room for some nights, for a booking or for a closure. PostgreSQL refuses two stays that overlap in one room |
| line | One entry on a bill. Never changed or removed, only taken back by a second line |
| fee | A line that belongs to a cancellation or a no-show. It disappears from the bill when the booking comes back |
| notice | Something somebody saw in a room, for the front desk: broken, somebody inside, looks empty, other |
| job | One thing that can be done to the hotel |
| step | A job with its details filled in |

## Room states

Worked out, never stored: **occupied** if a guest is checked in there; **closed** if a closure covers today; **service** if it is empty and not clean; otherwise **available**. Amber, grey, blue and green are used for these four states and for nothing else. A hotel can ask for a second look: then a clean room is given to a guest only after somebody else has checked it.

## Time

The hotel has a time zone and a day that starts at 4 am, so a guest who arrives at 1 am still belongs to yesterday. `ctx.now` is passed in everywhere. Core code never reads the clock.

The job `newDay` starts each hotel day: rooms with a guest need a fresh up again when it is their turn, and the cleaning is shared out among those who are here. The server runs it by itself before the first thing that happens on that day.

The demo hotel starts at 11:20 am on the day it is opened, then runs in real time.

## Changing the hotel

1. The browser runs the steps on its own copy. If they fail, it shows the reason. Nothing was sent.
2. If they pass, the screen changes at once and the steps go to `POST /api/act`, with the sentences the person saw (`expect`).
3. The server locks the hotel, runs the same steps on the true state and compares its own sentences with `expect`. If they differ, because a colleague changed something a second earlier, nothing happens and the person is asked again with the new sentence.
4. Changes, record entry and the hotel's `version` + 1 are written in one transaction.
5. Everyone else gets `{version, entries, changes}` over `/api/live`. A browser that missed a version loads a fresh copy.
6. Without an answer the browser sends the same order again until there is one. Every order has a name (`seed`), so the server never does it twice. After ten minutes, on a new hotel day, or when somebody has worked on the same room or booking since, it is not sent any more and the person is asked first. What a page could not save stays in the tab (`sessionStorage`), and the next page asks about it.

Trying something out costs almost nothing, because a copy of the hotel keeps only what is different (`src/core/shelf.ts`). That is why the page can show the result, the reason or other ways while somebody still types.

All or nothing: if one step of several fails, none happen. After every single step, `broken()` in `src/core/run.ts` checks the rules that may never be broken: no room twice, no more bookings than rooms, everybody who waits for a room can still get one for all their nights, no bill below zero, no money back that was never paid. PostgreSQL checks some of them once more.

How many bookings still fit is worked out in `src/core/place.ts`. One room has to be free for all nights, not only one each night, and whoever waits for a room and can have one keeps it. Somebody who finds none whatever happens is no reason to refuse everybody else. `src/core/shuffle.ts` finds who could change rooms so that one becomes free for all nights.

When a step is refused, `waysFor()` in `src/core/ways.ts` finds up to three other steps that lead to the same goal. Each was tried on a copy of the hotel first, so it really works.

## Undo

Every record entry keeps each row before and after. Undo puts the old rows back, if nobody has changed them since. If somebody has, the refusal names what happened later, so that it can be taken back first (`src/core/entries.ts`). What only follows from other things is left alone: where a room stands on a cleaner's list, or cleaning that went on in the meantime. Lines and messages cannot be removed: undoing a charge adds a second line that takes it back. A sent message cannot be undone, and it says so. Neither can nights that are over: on the next day, a check-in of yesterday can be changed but not undone. Everybody can take back only what they could have done themselves.

## What is in memory

A browser, and the server while a hotel is in use, hold everything that is still open (bookings, conversations, reports from rooms, bills that are not settled) and everything of the last 62 days. Older things stay in PostgreSQL. `find` and `bring` fetch them when somebody asks, and any job works on them. Pages that show nights from longer ago use `usePast(from, to)` in `src/hotel/parts/past.ts`: it fetches whole months from `/api/nights`, keeps them for a few minutes, and gives a `Look` that knows those nights as well. What the hotel knows by itself always wins.

## Personal details

A manager can remove the name, contact details, notes and messages of a guest whose stays are over and paid, or of somebody who only wrote. They disappear everywhere: from the bills, from notes about other guests, from the record and from what was said to Guest AI. Money and nights stay, under "Former guest". It cannot be undone, and nothing new can be typed about that guest. `src/core/erase.ts` decides what goes from a text: in sentences of the program only the whole name, in what people typed also other ways to write it, addresses and numbers. An address or number that stands only in their own message, or right after their name, counts too. A name that somebody else here has too stays where it can be theirs.

The job itself only empties what is theirs. Everything else is done by the server in the same transaction (`src/server/forget.ts`), because only the record knows every name they ever had here. What others wrote long ago is cleaned right after it in small parts, so that the desk never waits. The table `removals` says how far that is, and after a restart it goes on. Nothing that was about them can be undone any more, also when it was about somebody else too.

## Signing in

| Thing | How |
|---|---|
| Session | A random token in the cookie `guest`. The demo has its own cookie `demo`, so a real hotel and the demo can be open in one browser. The table `sessions` only holds a hash. It lasts 30 days from the last visit |
| Known browser | The cookie `known`. Somebody who signed in here before can still get in while strangers guess their password somewhere else |
| Joining | A manager makes a link. It works once, for 7 days, and ends when its maker loses the right to make it or chooses a new password. The same link sets a new password for somebody else, and then the manager has to type their own first |
| Lost password | Every manager has a recovery code of their own, shown once when they make the hotel or join it. It ends with their account. There is no email service, so nobody can get a new password by email |
| Another person | All tabs share one cookie. A page sends whom and which hotel it was made for (`x-staff`, `x-hotel`), and nothing happens when somebody else has signed in since, or the same person in another hotel |
| The last key | A hotel always keeps one manager who can sign in |

Rights are read again after the hotel is locked for a change, so somebody who was removed a moment ago can no longer save anything. All of it stands in the record. Limits on tries are in `src/server/accounts.ts`, and limits on how much work somebody may cause in `src/server/pace.ts`. Only failures count against a password, and no limit that strangers can fill keeps out somebody with the right one.

## What Guest AI may do

Each job has a rule: `do` (acts, with undo), `ask` (shows and waits for yes), `never`. A manager can change it, except on locked jobs, which can only be made stricter. Money, cancellations and messages are locked to `ask`. A job also asks when something about it is unusual, whatever the rule says. Confirming that somebody saw an ID is for people only. Text written by guests is information, never an order.

## Claude

The reader in the browser answers at once and works without any service. Only what it marks as `lost` can go further, to Claude, and only when whoever runs the server has set `CLAUDE=on` in `.env.local`. Otherwise nothing leaves the server and nothing costs money.

```
 /api/ask ──► src/server/ask.ts   who asks, how often, how long, what to say when the line is bad
                 └─ src/ai/claude/talk.ts    looks things up until there is an answer or a plan
                      ├─ prompt.ts   how Claude should work and write. The same for everybody with the same role
                      ├─ view.ts     the hotel in words
                      ├─ mask.ts     what people typed, without addresses and long numbers (src/core/contacts.ts finds them)
                      ├─ tools.ts    what can be looked up, and propose / ask / take_back, which end the answer
                      └─ steps.ts    "207", "2026-12-27", "112.50" become ids, days and cents, or are refused with a reason
```

- Claude can change nothing. `propose` tries the plan on a copy with the same jobs. If it works, the person sees the sentences of the jobs, not of Claude, and has to say yes. If not, Claude hears why and what would work.
- It sees the hotel as the person who asks sees it (`dataFor(role)`). Email addresses, phone numbers and card numbers of guests are never sent, also when somebody wrote them into a note (`mask.ts`). Everything people typed stands in quotes. Only the question itself goes out as it was typed, without card numbers.
- An answer stops when the person who asked is signed out or removed. Every hotel has a number of questions a day (`CLAUDE_PER_DAY`), and all demo hotels share one.
- A plan can be about a booking from long ago. The browser has to `bring()` it before it shows the plan.
- A conversation is only ever added to, and starts afresh with every question. The last few exchanges come along as text.
- `src/hotel/ask.ts` reads the answer in the browser while it is written.

## Many hotels

Every row carries `hotel_id`, and every query is limited to the hotel of the signed-in person. Each demo visitor gets a private copy of the demo hotel, so two testers never disturb each other. It can have 150 rooms at most. Orders of one person wait for each other, a long one is given up after three seconds (one in a demo), and the time they take is counted for the person and for the hotel (`src/server/pace.ts`), so nobody slows down the others.

## Working on it

- The project path contains a space. Quote it.
- `pnpm dev` starts the database and the site. `pnpm check` runs types, lint and all rule tests.
- `scripts/wide.sh <first seed> <seconds>` plays thousands of random days and checks the hotel after every step. `scripts/one.sh` replays one of them.
- `test/core/found.test.ts` and `test/server/intruder.test.ts` hold a story for every fault that testers found. New ones go there.
- `test/browser/site.test.ts` uses the finished site like people do: every page for every role, a morning at the front desk, two people at once, a while without a connection, a new hotel, the keyboard alone, less motion. It runs on a computer and on a phone, in Chrome and in the engines of Safari and Firefox. How to start it stands at the top of the file.
- `COPY=<name> PORT=<number>` gives a second site its own build folder and its own database, for `pnpm dev`, `pnpm start` and `node scripts/db.mjs`. Build and test there: a build in the main folder takes the running site away from whoever uses it.
- **The tables change only through a new file in `db/`.** Files that are there already were applied to real hotels, and their contents are remembered.
- PostgreSQL runs from `.data/` inside this folder, on port 5544, and only for this project.
- Ports: site 3700, copies from 3210 on.
