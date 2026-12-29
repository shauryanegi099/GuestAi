# What to know about these exact versions

Checked on 25 December 2026. Only things that older habits get wrong. Where it comes from stands behind every fact:
- **N/** = guest-ai/node_modules/next/dist/docs/app/ (number = line)
- **M** = measured in a copy of this project under `next start`, in the installed Chrome
- other paths start at guest-ai/node_modules/, web pages are written out

## Next 16.5.3: moving between pages (decides how the app feels)

- **`history.pushState` and `replaceState` belong to the router.** `usePathname` and `useSearchParams` follow them. Use them for everything that is only another view of the same screen: open room, open booking, week, floor. In one catch-all page `[[...view]]` this takes about 1 ms, sends no request and keeps all state; Back and Forward send none either. N/getting-started/linking-and-navigating.md, N/guides/single-page-applications.md, M
- The address changes at once, the two hooks a moment later (they update in a React transition). In a click handler read `window.location`, not the hook. N/getting-started/linking-and-navigating.md
- pushState does not scroll and does not move the focus. Do both yourself. M
- **`<Link>` and `router.push` to the same catch-all page with another param ask the server and mount the page anew: its state is gone.** So does `router.refresh()` after a pushState to another param. State that must live on belongs into the layout above or into the store. M
- After a full reload at such an address, the first Back asks the server once. M
- **A layout stays mounted, with its state, while the pages under it change.** The 3D stage, the AI column and the live line belong there, never into a page. N/getting-started/layouts-and-pages.md:43, M
- Pages do unmount here. Keeping them hidden in `<Activity>` (up to 3) happens only with `cacheComponents`, which is off (see security). N/guides/preserving-ui-state.md:17
- A click on a plain `<Link>` waits for the server every time (105 ms for a page that takes 100 ms): dynamic pages are neither prefetched nor kept. `<Link prefetch>` loads the whole page as soon as the link is visible, and the click takes 1 to 2 ms. `loading.tsx` gives an instant half-way state. N/getting-started/linking-and-navigating.md:87, N/api-reference/config/next-config-js/staleTimes.md:28, M
- `<Link transitionTypes={['forward']}>` names the kind of move for view transitions. N/api-reference/components/link.md:508
- `scroll-behavior: smooth` on `<html>` is no longer switched off by Next while it changes pages. Do not set it there. N/guides/upgrading/version-16.md:990
- `<title>` in a client component loses against the title from `metadata`. For views opened with pushState set `document.title` in an effect. M

## Next 16.5.3: server side

- `params`, `searchParams`, `cookies()`, `headers()` are promises, always. Types without import: `PageProps<'/h/[id]'>`, `LayoutProps<'/h/[id]'>`, `RouteContext<'/api/x/[id]'>`. N/guides/upgrading/version-16.md:263, N/api-reference/config/typescript.md:106
- `typedRoutes` is on: a wrong address in `<Link>` is a type error. An address put together while running needs `as Route`. N/api-reference/config/typescript.md:237
- **Nothing is cached unless asked for**: not `fetch`, not GET route handlers. N/getting-started/route-handlers.md:60
- **`middleware.ts` is now `src/proxy.ts`** with a function `proxy`. Node only; a `runtime` setting in it throws. N/getting-started/proxy.md
- Ours does not run for `/api`, static files and prefetch requests. **Never use it as the only check of who is signed in.** Check in every route handler, page and server function. N/api-reference/file-conventions/proxy.md:251, N/guides/data-security.md
- Server Actions of one tab run one after the other, and one that sets a cookie draws the whole page again. Bookings, rooms and AI go through route handlers and `fetch`. N/guides/server-actions.md:26 to :50
- `redirect()` works by throwing: never inside `try`. N/api-reference/functions/redirect.md:51
- In a route handler `request.url` holds the name the server was started with, not the address of the visitor. `NextResponse.redirect(new URL('/x', request.url))` sends people to the wrong place; `redirect('/x')` is right. M
- `x-forwarded-for`, `-host` and `-proto` are taken from the visitor if they come with the request. Without a reverse proxy in front anybody can write them. next/dist/server/base-server.js:617
- `revalidateTag(tag)` needs a second argument (`'max'`). Parallel routes need a `default.tsx`, otherwise the build fails. N/guides/upgrading/version-16.md:426, :921
- `error.tsx` gets `retry()`, which loads the part again from the server. The older `reset()` only draws again with what is already there: use `retry` for "Try again". N/api-reference/file-conventions/error.md:117, next/dist/client/components/error-boundary.js:39
- `global-error.tsx` replaces the whole document: own `<html>`, `<body>`, styles, font and `<link rel="icon" href="/icon.svg">`. The built-in 404 and 500 pages are in Next's own words and look. N/api-reference/file-conventions/error.md:163, M
- An error in `register()` of `src/instrumentation.ts` does not end the server: it stays and answers 500 to everything. Ours prints one sentence and ends. M
- When it is stopped, the server waits for open answers. A long answer of ours (live updates, AI text) must watch `request.signal` for a visitor who left, and must end by itself on SIGTERM and SIGINT, as src/server/live.ts does. N/guides/self-hosting.md:277, M
- A streamed answer sends its headers only with its first piece, so send something at once. `Cache-Control: no-transform` keeps gzip from holding it back. When the visitor leaves, `cancel()` of the stream is called. N/guides/streaming.md:760, M

## Next 16.5.3: building

- Turbopack is used for dev and build; a `webpack` setting makes the build fail. N/guides/upgrading/version-16.md:130
- `next lint` is gone and `next build` does not lint, but it checks the types of every file in the project, tests included. N/guides/upgrading/version-16.md:1135, M
- Two `next dev` or two `next build` cannot run in one folder. **To run a second site next to somebody else's: `COPY=name PORT=3301 pnpm dev`** (own build folder, own database). N/guides/upgrading/version-16.md:893, next.config.ts
- `next-env.d.ts` points at the build folder used last, and without `.next` plain `tsc` finds no route types. `pnpm check` or `next typegen` puts both right. M
- `next dev` does not notice new files in `db/`: restart it, or `pnpm db migrate`. M

## Security policy (src/proxy.ts)

- Scripts run only with the number (nonce) of this one visit. Next puts it on its own scripts. A page made at build time cannot know it, so **every page is dynamic** (`await connection()` in the root layout). Do not add `dynamic = 'force-static'`, `use cache` pages or `cacheComponents`. N/guides/content-security-policy.md:181, :397
- An inline script of our own needs `nonce={(await headers()).get('x-nonce') ?? ''}`. `onclick="..."` in HTML never runs. M
- Inline styles are allowed, because React, Motion and React Aria write them. Pictures: own site, `blob:`, `data:`. `fetch`: own site only. **Nothing from another site**: no font, picture, map or script service. src/proxy.ts
- Checked without a single violation: WebGL, n8ao, workers, blob pictures, zod, Motion, `<ViewTransition>`, React Aria. M

## React (App Router brings its own 19.3.0-canary-89d7b2b4-20261123; tests use 19.3.1)

Source where nothing else is written: https://react.dev/blog/2026/09/09/react-19-3
- Stable and present in both: `Activity`, `ViewTransition`, `addTransitionType`, `useEffectEvent`, `useOptimistic`, `useActionState`, `use`, and `browser` from `react-dom`. Not `unstable_ViewTransition`; no flag is needed in next.config. M
- `<ViewTransition>` moves only for updates in a transition, `<Suspense>` or `useDeferredValue`. A plain `setState` does not animate. N/guides/view-transitions.md:61, M
- **pushState and replaceState do animate. Back and Forward never do** (React skips them on purpose). A design that needs movement on Back must use Motion or CSS. N/guides/view-transitions.md:360, M
- With `<Link>` and `router.push`, enter and exit work only if the `<ViewTransition>` is the outermost thing in the `page.tsx`, not in the layout and not deeper inside. N/guides/view-transitions.md:268, M
- `default="none"` on every named one, otherwise it fades at every unrelated transition; then give `share`, `enter` or `exit` by name. N/guides/view-transitions.md:124
- While it runs, clicks are lost unless the CSS says `::view-transition { pointer-events: none }`. Reduced motion must be written by hand. N/guides/view-transitions.md:360 to :393
- A canvas in the layout goes on moving during a view transition, so panels over the 3D stage may use one. M
- `<Activity mode="hidden">` keeps state and DOM but cleans up effects: a hidden view gets no live updates and starts its effects again when it comes back. https://react.dev/reference/react/Activity
- What can exist only in the browser: `use(browser())` inside `<Suspense>` gives the fallback on the server and no hydration warning. M
- After an `await` inside `startTransition`, state updates need another `startTransition`. https://react.dev/reference/react/useTransition
- **`<form action={fn}>` empties its uncontrolled fields when the action ends, also when it gave back an error message**, so what somebody typed is lost. Controlled fields keep it, `onSubmit` with `preventDefault()` too. An action that throws replaces the form with the nearest error boundary. M
- `ref` is a normal prop, `forwardRef` is not needed. A ref function may return its clean-up, so write `ref={el => { x = el }}` with braces. https://react.dev/blog/2024/12/05/react-19

## React Compiler: off, but its rules are on as errors

- Off because `reactCompiler: true` needs the package babel-plugin-react-compiler, which is not installed, and the version written in Rust is experimental. N/api-reference/config/next-config-js/reactCompiler.md, turbopackRustReactCompiler.md
- So `memo`, `useMemo` and `useCallback` are still ours to write where they matter: room grid, calendar, everything next to the 3D stage.
- Errors in `pnpm check` (eslint-plugin-react-hooks 7.1.1): `setState` directly in an effect; `Date.now()`, `Math.random()` or a ref's `.current` while rendering; changing props, state or values from outside; a component defined inside a component; `useMemo` without a returned value.
- The way out is nearly always: work it out while rendering, `key` to start afresh, `useSyncExternalStore` (or the store) for things outside React, `useEffectEvent` for the newest value inside an effect.

## TypeScript 6.0.3 and lint

- `types` is empty by default: only `node` is listed in our tsconfig. `baseUrl` is on its way out, so paths are written from the tsconfig folder. https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html
- `lib` is es2023 on purpose. `Object.groupBy`, `Promise.withResolvers` and `Set.prototype.union` are type errors, because browsers that we support do not have them. tsconfig.json
- `noUncheckedIndexedAccess` is on: `list[0]` may be undefined. A side-effect import of a file that does not exist is an error. tsconfig.json
- n8ao has no types: `declare module 'n8ao'`. Importing a `.woff2` gives its address (src/app/files.d.ts).
- `guest/borders` in eslint.config.mjs guards the folders: core imports only core and zod, of ours stage imports only core, and never React or Next. A promise that nobody waits for is an error; write `void` if that is meant. Warnings count as errors.
- `pnpm db migrate` lets Node run src/server/migrate.ts directly. Node only leaves the types out (22.18 or newer), so in that file no `enum`, `namespace` or `constructor(private x)`. https://nodejs.org/api/typescript.html

## zod 4.6.7 (all M, by running it)

- `z.email()`, `z.uuid()`, `z.iso.date()`, `z.int()` stand on their own. `z.iso.date()` refuses 2026-02-30. `z.uuid()` is strict about the version digit; `z.guid()` is not.
- `z.object` drops unknown keys without a word, `z.strictObject` refuses them, `z.looseObject` keeps them. Use strict for everything that changes the hotel.
- **`required_error` and `invalid_type_error` are ignored without a word.** Write `{ error: 'Write a name' }` or `{ error: i => i.input === undefined ? '...' : '...' }`.
- `error.errors` is gone: `error.issues`, `z.flattenError(error)`, `z.treeifyError(error)`.
- `z.record(z.enum([...]), x)` wants every key; `z.partialRecord` does not.
- **`z.coerce.number()` makes 0 of an empty field, `z.coerce.boolean()` makes true of `'false'`.** Never use them on what somebody typed. `z.stringbool()` reads words.
- `.default(x)` gives x as the result, after a transform; `.prefault(x)` puts x in before it.
- `z.number()` refuses Infinity and NaN. `z.int()` allows only safe integers.
- `.refine()` runs although an earlier check such as `.min(5)` failed, so two messages can come back: show the first.
- `z.toJSONSchema(schema, { io: 'input' })` is built in. **For AI tools `io: 'input'` is needed**: without it a field with a default counts as required, and a schema with a transform throws. With it only `z.strictObject` says `additionalProperties: false`.
- `z.iso.datetime()` takes only times ending in Z, `{ offset: true }` also `+05:30`.
- zod tries `new Function` once, which our security policy reports. src/instrumentation-client.ts turns that off (`jitless`), before any schema is made. zod/v4/core/util.js

## Motion 15.0.3

Source where nothing else is written: https://motion.dev/docs/react-upgrade-guide
- Import from `motion/react`. `framer-motion` is not installed as a package of ours. motion/README.md
- **Reduced motion is not followed by itself.** Put `<MotionConfig reducedMotion="user">` around the app. M
- Children that are leaving in `<AnimatePresence>` get `inert` at once, in every mode: no focus, no click. M
- SVG values such as `fill` and `cx` end up as inline style, so an attribute that React writes later has no effect. Drawn lines: `pathLength` is enough, the gap fills the rest by itself. M
- Layout and drag code is loaded when first needed. In tests wait for `preloadFeatures()`; a small file that only needs hooks can use `motion/react-sync`. motion/README.md
- `AnimateView` (Motion's timing on React's view transitions) comes from `motion/react-animate-view`. motion/README.md
- `opacity`, `transform` (also as `x`, `y`, `scale`, also as a spring), `clipPath` and `filter` are run by the browser itself and stay smooth while three.js draws. Colours, sizes and SVG values are not. motion-dom/dist/es/animation/waapi/utils/accelerated-values.mjs, M

## React Aria Components 1.23.0

Sources: react-aria-components/dist/types/src/*.d.ts, https://react-aria.adobe.com/releases/v1-23-0 and v1-22-0
- Every part has its own file: `import { Button } from 'react-aria-components/Button'`. The package root works as well. react-aria-components/package.json
- `Sheet` is here: `SheetTrigger > SheetOverlay > SheetBackdrop + Sheet > SheetContent`, with `position`, `snapPoints`, swiping and stacking. Closing is prevented with `preventDismissal`, not with `isDismissable`. Do not build one from Modal. Sheet.d.ts
- `restoreFocus` on Modal, Popover and SheetOverlay says where the focus goes when it closes. Needed when the thing that opened it is gone, such as a booking that was just cancelled. Modal.d.ts:48
- Toast is still `UNSTABLE_Toast`, `UNSTABLE_ToastRegion`, `UNSTABLE_ToastQueue`. `ProgressList`, `Wizard`, `NavigationTree`, `TokenField` are new and stable.
- `onPress` (`onClick` is only another name for it); `isDisabled`, not `disabled`; states are `[data-hovered]`, `[data-pressed]`, `[data-focus-visible]` in CSS, not `:hover`. It is unstyled.
- Dates are `CalendarDate` from `@internationalized/date`, not `Date`: `parseDate('2026-12-25')` and `.toString()` give and take the text that src/core uses. **That package cannot be imported here**: it is not in package.json, and pnpm shows our code only what is. Date fields and calendars with a value need it added first. M
- Two items with the same key are now reported. An `Input` must be inside a `TextField` to get its label and its error text.

## vitest 5.1.2 and fast-check 5

- Calls of mocks are cleared before each test (`clearMocks` is on); what they return stays. vitest/dist/chunks/defaults, M
- An `expect(...).resolves` or `.rejects` without `await` fails the test, even if it is true. `vi.mock` anywhere but at the top of a file stops the whole file. `.sequential` is gone. https://vitest.dev/guide/migration.html, M
- fast-check has no default export: `import * as fc from 'fast-check'`. **`fc.assert` and `fc.sample` return promises, also for plain properties. Without `await` a false property passes.** fast-check/lib/fast-check.d.ts, M
- Database tests: `ownDatabase()` (test/server/database.ts) makes a database and drops it. Wait with `until(() => ...)` from the same file: `vi.waitUntil` gives up after one second, which is too soon on a busy computer. Browser tests in test/browser need Google Chrome.

## mongodb 8.0.0 (src/server/db.ts hides most of it)

- Use `db.of(name)` and `tx`, never the driver itself. `raw(name)` goes past every guard and is for tests and for setting up. src/server/db.ts
- `tx(fn)` runs `fn` again after a conflict: nothing in it may send mail, call the AI or write to memory outside. Only use the `db` it gives you, one call after the other. src/server/db.ts
- Inside a transaction an error ends it for good, also one that was caught. `tx` says so instead of looking like success. M
- A transaction lives for a minute at most, and MongoDB holds everything it writes in memory until then. Many demo hotels at once took all of it, so they are made one after the other. src/server/demo.ts, M
- `undefined` is left out (`ignoreUndefined`), `null` is kept.
- The database starts by itself with `pnpm dev`, `pnpm start` and the tests, and stops with the last program that uses it. `pnpm db start` keeps it running until `pnpm db stop`. scripts/db.mjs, M

## Browser

- `navigator.locks` and `crypto.randomUUID` exist only on https and localhost, not on `http://192.168...`. The live line works there too, with one connection for each tab. MDN, src/hotel/live-client.ts
- Next builds for Chrome, Edge and Firefox 111 and Safari 16.4 or newer. next/dist/shared/lib/modern-browserslist-target.js
