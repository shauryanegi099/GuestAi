// Opens the page /parts in Chrome for the tests beside it. It needs a site that runs: COPY=parts PORT=3241 pnpm dev, and then SITE=http://localhost:3241 for the tests.
import { createRequire } from 'node:module'
import { chromium, firefox, webkit, type Browser, type BrowserContext, type Locator, type Page } from 'playwright-core'
import { afterAll, beforeAll, expect, test } from 'vitest'

export const SITE = process.env.SITE
/**
 * ENGINE=webkit or ENGINE=firefox: the same tests in the engine of Safari or Firefox, on a computer where Playwright has installed them.
 * PLAYWRIGHT=/a/folder/playwright-core: when they were installed by another version, because each version starts only its own.
 * What only Chrome can be told, such as a finger that pulls, is left out in the other two. Firefox cannot pretend to be a phone, so whatever asks for a finger is left out there.
 */
const from = process.env.PLAYWRIGHT ? (createRequire(import.meta.url)(process.env.PLAYWRIGHT) as { webkit: typeof webkit; firefox: typeof firefox }) : { webkit, firefox }
export const OTHER = { webkit: from.webkit, firefox: from.firefox }[process.env.ENGINE ?? '']
export const isFirefox = process.env.ENGINE === 'firefox'
/** The key that goes to the next button. In Safari the Tab key alone passes over buttons. */
export const NEXT = process.env.ENGINE === 'webkit' ? 'Alt+Tab' : 'Tab'
const DEVICES = {
  computer: { viewport: { width: 1280, height: 900 } },
  tablet: { viewport: { width: 820, height: 1100 }, hasTouch: true, isMobile: true },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
}
export type Device = keyof typeof DEVICES
export interface Look {
  page: Page
  context: BrowserContext
  /** The first of the two examples, on the ground. */
  ground: Locator
  wait(ms: number): Promise<void>
  /** Presses with the mouse or with a finger, as soon as it stands still, like people do. */
  press(what: Locator): Promise<void>
  /** Where the cursor is, in the words a screen reader would say. */
  cursor(): Promise<string>
  /** What is marked in the field with the cursor. */
  marked(): Promise<string>
  count(role: string): Promise<number>
  /** A slow computer, in Chrome. */
  slow(): Promise<void>
}

/** What the development site tells the page when somebody saves a file. It would load the page again in the middle of a test. */
const SAVED = /"type":"(turbopack-message|reloadPage|serverComponentChanges|staticParamsChanged)"/

let chrome: Browser
/** Call it once in every file. */
export function withChrome() {
  beforeAll(async () => void (chrome = await (OTHER?.launch() ?? chromium.launch({ channel: 'chrome' }))))
  afterAll(() => chrome?.close())
}

/** One part in Chrome. A test fails as well when the page complains about anything in its console. fingers: it needs gestures that only Chrome can be told to make. coarse: it asks whether there is a finger or a mouse. */
export function on(device: Device, part: string, what: string, body: (look: Look) => Promise<void>, { calm = false, long = false, fingers = false, coarse = false } = {}) {
  test.skipIf(!SITE || (fingers && !!OTHER) || (coarse && isFirefox))(`${device}: ${what}`, async () => {
    const context = await chrome.newContext({ ...DEVICES[device], ...(isFirefox && { isMobile: undefined }), reducedMotion: calm ? 'reduce' : 'no-preference' })
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(8000)
      const wrong: string[] = []
      // Safari says the first one when a menu learns its size and its place in the same frame. The rest comes with the next frame, and nothing is wrong.
      page.on('pageerror', e => /^ResizeObserver loop/.test(e.message) || wrong.push(e.message))
      page.on('console', m => m.type() === 'error' && wrong.push(m.text()))
      let alive = false
      await page.routeWebSocket(/hmr/, ws => {
        const server = ws.connectToServer()
        server.onMessage(m => alive || SAVED.test(String(m)) || ws.send(m))
        ws.onMessage(m => server.send(m))
      })
      // A development site that has to build it first needs its time.
      const lives = () => page.waitForFunction(() => document.fonts.status === 'loaded' && Object.keys(document.querySelector('main') ?? {}).some(k => k.startsWith('__reactProps')), null, { timeout: 25_000 })
      await page.goto(`${SITE}/parts${part && `?only=${part}`}`, { timeout: 25_000 })
      // When somebody saves a file at this moment, the scripts of the page are gone. Then it loads once more.
      await lives().catch(async () => {
        wrong.length = 0
        await page.reload()
        await lives()
      })
      alive = true
      await page.addStyleTag({ content: `nextjs-portal { display: none !important } ${long ? 'main { padding-bottom: 2000px !important }' : ''}` })
      const wait = (ms: number) => page.waitForTimeout(ms)
      await body({
        page,
        context,
        ground: page.locator('[data-on=ground]').first(),
        wait,
        press: async what => {
          await still(what)
          await (device === 'computer' ? what.click() : what.tap())
        },
        cursor: () =>
          page.evaluate(() => {
            const e = document.activeElement as HTMLInputElement
            const by = e.getAttribute('aria-labelledby')?.split(' ').map(id => document.getElementById(id)?.textContent).join(' ')
            return e === document.body ? 'nowhere' : (e.getAttribute('aria-label') ?? by ?? e.labels?.[0]?.textContent ?? e.textContent).trim()
          }),
        marked: () => page.evaluate(() => (({ value, selectionStart, selectionEnd }) => value.slice(selectionStart!, selectionEnd!))(document.activeElement as HTMLInputElement)),
        count: role => page.locator(`[role=${role}]`).count(),
        slow: async () => void (OTHER || (await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 }))),
      })
      expect(wrong).toEqual([])
    } finally {
      await context.close()
    }
  })
}
/** Waits until it no longer moves. Playwright itself tries again by scrolling everything, also the page behind a sheet. */
export async function still(what: Locator) {
  let same = 0
  for (let last = ''; same < 3; ) {
    await what.page().waitForTimeout(80)
    const now = JSON.stringify(await what.boundingBox())
    same = now === last ? same + 1 : 0
    last = now
  }
}
/** Waits until it is so. */
export const soon = <T>(what: () => Promise<T>, timeout = 4000) => expect.poll(what, { timeout, interval: 30 })
