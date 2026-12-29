# Guest AI

A hotel platform: calendar, bookings, rooms, housekeeping, messages, prices and reports, with a 3D model of every hotel and an AI that does the work when you ask it.

## Start it

```bash
pnpm start
```

Then open http://localhost:3700. The first start builds the site, which takes about a minute. It brings its own database in `.data/`, so nothing else has to run. "Open the demo hotel" shows one with 56 rooms and a busy morning, and "Set up your hotel" makes your own.

- Stop it with Ctrl+C.
- To open it on a phone in the same network: `NETWORK=1 pnpm start`.
- Everything that can be set stands in `.env.example`.

## Put it on Vercel

1. On [vercel.com/new](https://vercel.com/new), import this repository and press **Deploy**. Nothing has to be filled in. The page that opens says that a database is missing.
2. In the project, open **Storage**, choose **MongoDB Atlas**, create a database in the region "Virginia (us-east-1)", and connect it to the project. Vercel then knows its address by itself, as `MONGODB_URI`. With a prefix, such as `SHOP_MONGODB_URI`, it works too. The free size is enough to try it. For a hotel that works with it, choose one with backups. If the log of the site ever says that the database user may not change rules, give that user the role "Atlas admin" in MongoDB Atlas under **Database Access**, and redeploy.
3. Open **Deployments** and choose **Redeploy** for the newest one. Guest AI sets up its database at the first visit.

What can be added under **Settings, Environment Variables** (then redeploy):

| Name | Value | What it does |
| --- | --- | --- |
| `CLAUDE` | `on` | Sentences that Guest AI does not understand by itself go to Claude, and so do lists of guests as a PDF or a picture. |
| `ANTHROPIC_API_KEY` | your key | The Claude Console account that pays for it. Mark it as sensitive. |
| `CLAUDE_MODEL` | `opus`, `sonnet`, `haiku` or `fable` | Which Claude answers. Without it, `opus`. `sonnet` costs half as much, `haiku` the least, `fable` twice as much. |
| `CLAUDE_PER_DAY` | such as `300` | The most questions of one hotel in a day. |
| `GOOGLE_TTS_KEY` | your key | The welcome speaks with a voice from Google in every browser. |

Keys belong only there, never into the code: this repository may be public.

On Vercel nothing runs between two visits, so open screens ask every few seconds what is new instead of being called. A change by a colleague shows after about four seconds there, and at once on a server of your own.

## Book a whole list

Drop a list of guests on the page, or paste it into the box, and say how: "all on floor 2, near each other". Guest AI makes the bookings, gives everybody a room and shows them to you before anything is saved. Excel, CSV, Word and text work without any service. A PDF or a picture needs Claude.

## Ask Claude as well

Guest AI understands plain orders by itself, at once and without any service. What it does not understand can go to Claude. That costs money on your Claude Console account, so it is off until you switch it on in `.env.local`:

```
CLAUDE=on
```

Sign in once with `ant auth login`, or put `ANTHROPIC_API_KEY=` into the same file. The ant program: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart

## Your data

It is in `.data/mongo` on this computer. To keep a copy, stop the site and copy the folder `.data`. On Vercel it is in your MongoDB Atlas account instead. Whether copies are made there depends on the size you choose: the free one has none.

The site on your own computer needs MongoDB 7 or newer (`brew install mongodb/brew/mongodb-community`). Up to December 2026 it kept its data in PostgreSQL. If `.data/pg` is still there, the first start brings everything over and leaves that folder as it was. There is no email service yet, so keep your recovery code: it is the only way back in when a password is lost.

## Go on building

[docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) first, then [docs/LOOK.md](docs/LOOK.md) and [docs/team/pages.md](docs/team/pages.md). `pnpm check` runs types, lint and all tests.

The outline of the demo building is from OpenStreetMap, © OpenStreetMap contributors.
