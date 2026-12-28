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

## Ask Claude as well

Guest AI understands plain orders by itself, at once and without any service. What it does not understand can go to Claude. That costs money on your Claude Console account, so it is off until you switch it on in `.env.local`:

```
CLAUDE=on
```

Sign in once with `ant auth login`, or put `ANTHROPIC_API_KEY=` into the same file. The ant program: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart

## Your data

It is in `.data/pg` on this computer. To keep a copy, stop the site and copy the folder `.data`. There is no email service yet, so keep your recovery code: it is the only way back in when a password is lost.

## Go on building

[docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) first, then [docs/LOOK.md](docs/LOOK.md) and [docs/team/pages.md](docs/team/pages.md). `pnpm check` runs types, lint and all tests.

The outline of the demo building is from OpenStreetMap, © OpenStreetMap contributors.
