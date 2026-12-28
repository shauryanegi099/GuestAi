// The finished site in a real browser, seen by the people who use it. It needs a site that runs, best a finished one with a database of its own:
//   COPY=site PORT=3242 pnpm start
//   SITE=http://localhost:3242 pnpm vitest run --project browser test/browser/site.test.ts
// ENGINE=webkit or ENGINE=firefox: the same in the engine of Safari or Firefox, see parts.ts. Every run opens a few demo hotels, and a site allows only so many in an hour.
import { AxeBuilder } from '@axe-core/playwright'
import { chromium, type Browser, type Locator, type Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Role } from '@/core/types'
import { NAMES, pagesFor } from '@/hotel/place'
import { isFirefox, OTHER, soon, still } from './parts'

const SITE = process.env.SITE
const DEVICES = {
  computer: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
}
type Device = keyof typeof DEVICES

let browser: Browser
beforeAll(async () => {
  if (!SITE) return
  // Without the graphics card the hotel would be drawn by the processor, and everything else would wait for it.
  const mac = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : []
  browser = await (OTHER?.launch() ?? chromium.launch({ channel: 'chrome', args: mac }))
})
afterAll(() => browser?.close())

interface Visit {
  page: Page
  /** Everything the page complained about in its console. */
  wrong: string[]
  go(path: string): Promise<void>
  /** Opens a demo hotel of its own. */
  demo(): Promise<void>
  /** Asks the server as the page does it. */
  server<T>(path: string, body?: object): Promise<T>
  /** The newest line of the record. */
  newest(): Promise<string>
  /** Types into the box of Guest AI and sends it. */
  ask(text: string): Promise<void>
  /** Complaints that belong to what the test did, such as taking the connection away. */
  forgive(what: RegExp): void
}
/** Somebody comes with a computer or a phone. */
function visit(device: Device, what: string, body: (v: Visit) => Promise<void>, seconds = 60) {
  test.skipIf(!SITE)(
    what,
    async () => {
      const context = await browser.newContext({ ...DEVICES[device], ...(isFirefox && { isMobile: undefined }) })
      try {
        const page = await context.newPage()
        page.setDefaultTimeout(8000)
        const wrong: string[] = []
        // The engines of Safari and Firefox say this of a request that ends because somebody goes to another page.
        const left = /due to access control checks|was interrupted while the page was loading/
        page.on('pageerror', e => /^ResizeObserver loop/.test(e.message) || left.test(e.message) || wrong.push(e.message))
        page.on('console', m => m.type() === 'error' && !left.test(m.text()) && wrong.push(m.text()))
        const server = <T>(path: string, body?: object): Promise<T> =>
          page.evaluate(
            async ([path, body]) => {
              const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined)
              return r.json()
            },
            [path, body] as const,
          )
        await body({
          page,
          wrong,
          server,
          // The light of the hotel, and everything else that comes in, has to stand still before a picture of it is judged.
          go: async path => {
            const r = await page.goto(SITE + path, { waitUntil: 'load', timeout: 30_000 })
            expect(r?.status(), path).toBe(200)
            await page.waitForFunction(() => document.fonts.status === 'loaded' && !!document.querySelector('h1, h2'))
            await page.waitForTimeout(900)
          },
          demo: async () => {
            await page.goto(`${SITE}/demo`)
            await page.waitForURL(/\/demo\/today/, { timeout: 20_000 }).catch(async () => {
              throw new Error(`No demo came. The page says: ${(await page.locator('body').innerText()).slice(0, 300)}`)
            })
            await page.waitForFunction(() => !!document.querySelector('h1'))
            // The page is there before it listens to keys.
            await page.waitForTimeout(700)
          },
          newest: async () => (await server<{ entries: { lines: string[] }[] }>('/api/log?demo')).entries[0]!.lines.join('. '),
          ask: async text => {
            await page.locator('#box').fill(text)
            await page.locator('#box').press('Enter')
          },
          forgive: what => void wrong.splice(0, wrong.length, ...wrong.filter(w => !what.test(w))),
        })
        expect(wrong).toEqual([])
      } finally {
        await context.close()
      }
    },
    seconds * 1000,
  )
}
/** Nobody has to scroll sideways, everything has a name, and everything can be read. What is wrong, in words. */
async function trouble({ page }: Visit, where: string): Promise<string[]> {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return [
    ...(wide > 0 ? [`${where}: ${wide} px wider than the screen`] : []),
    ...violations.map(v => `${where}: ${v.id}, ${v.help}. ${v.nodes.slice(0, 4).map(n => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`),
  ]
}
const ROLES: [string, Role][] = [['the manager', 'manager'], ['the front desk', 'desk'], ['somebody who cleans', 'cleaner']]

describe.each(['computer', 'phone'] as const)('on a %s', device => {
  describe.each(ROLES)('%s', (_, role) => {
    visit(
      device,
      'every page can be used',
      async v => {
        await v.demo()
        if (role !== 'manager') expect(await v.server('/api/demo/as', { role })).toMatchObject({ ok: true })
        const bad: string[] = []
        const look = async (path: string, where: string) => {
          await v.go(path)
          bad.push(...(await trouble(v, where)))
        }
        for (const page of pagesFor(role)) await look(`/demo/${page}`, NAMES[page])
        if (role === 'cleaner') await look('/demo/housekeeping?room=118', 'An open room')
        else {
          await look('/demo/today?new=1', 'A new booking')
          await look('/demo/rooms?room=118', 'An open room')
          await v.go('/demo/today')
          await v.ask('elena ruiz')
          await soon(async () => v.page.url()).toMatch(/[?&]b=\d+/)
          await v.page.waitForTimeout(900)
          bad.push(...(await trouble(v, 'An open booking')))
        }
        expect(bad).toEqual([])
      },
      180,
    )
  })
})

let pressed = 0
/** Presses a button or a link by its name, as soon as it stands still, like people do. Nobody presses twice within half a second, and the site takes a second press at the same place for a slip. */
async function press(page: Page | Locator, name: string | RegExp, role: 'button' | 'link' | 'tab' = 'button') {
  const it = page.getByRole(role, { name, exact: typeof name === 'string' }).first()
  await it.waitFor()
  await still(it)
  await new Promise(done => setTimeout(done, Math.max(0, pressed + 500 - Date.now())))
  await it.click()
  pressed = Date.now()
}
/** What is open beside the page, or over it on a phone. */
const open = (page: Page, name: string | RegExp) => page.getByRole('region', { name }).or(page.getByRole('dialog', { name }))
const answerOn = (page: Page) => page.getByRole('region', { name: 'Answer' })
/** For what needs a connection that was away, or somebody else's browser. */
const later = <T>(what: () => Promise<T>) => expect.poll(what, { timeout: 20_000, interval: 100 })

describe.each(['computer', 'phone'] as const)('on a %s', device => {
  visit(
    device,
    'a morning at the front desk',
    async v => {
      const { page, newest } = v
      await v.demo()
      // Somebody leaves, but it was the wrong one.
      await press(page, /^Leaving/, 'tab')
      await press(page, /Yusuf Demir/, 'link')
      await press(open(page, 'Yusuf Demir'), 'Check out')
      await soon(newest).toBe('Checked out Yusuf Demir from 124')
      await press(page, /^Undo/)
      await soon(newest).toBe('Undone: Checked out Yusuf Demir from 124')
      // Somebody comes without a booking.
      await v.go('/demo/today?new=1')
      await page.getByRole('textbox', { name: 'Guest name' }).fill('Vera Klein')
      await press(open(page, 'New booking'), /^Book for \$/)
      await soon(newest).toMatch(/^Booked Vera Klein/)
      await soon(async () => page.url()).toMatch(/[?&]b=\d+/)
      await press(open(page, 'Vera Klein'), 'Done')
      await press(page, /^Arriving/, 'tab')
      await press(page, /Vera Klein/, 'link')
      await press(open(page, 'Vera Klein'), /check in to \d+$/)
      await soon(newest).toMatch(/Checked in Vera Klein/)
      // Guest AI does what is simple, and asks before it cancels.
      await v.ask('note for vera klein: wants a late breakfast')
      await soon(newest).toBe('Added a note to Vera Klein')
      await v.ask('cancel the booking of mei tanaka')
      await press(answerOn(page), /^Cancel/)
      await soon(newest).toMatch(/^Cancelled .*Mei Tanaka/)
      await v.ask('undo')
      await press(answerOn(page), 'Take it back')
      await soon(newest).toMatch(/^Undone: Cancelled .*Mei Tanaka/)
    },
    90,
  )
  visit(
    device,
    'messages, prices and settings',
    async v => {
      const { page, newest } = v
      await v.demo()
      await v.go('/demo/messages?t=t1')
      if (!OTHER) {
        // On a phone in the hotel's own network the browser keeps its clipboard to itself.
        await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
        const answer = page.getByRole('textbox', { name: 'Your answer' })
        const written = await answer.inputValue()
        await press(page, 'Copy the text')
        await page.getByRole('button', { name: 'Copied' }).waitFor()
        await answer.fill('')
        await answer.press('ControlOrMeta+v')
        await soon(() => answer.inputValue()).toBe(written)
      }
      await press(page, 'Send')
      await soon(newest).toMatch(/^Sent .*Samuel Osei/)
      await v.go('/demo/prices')
      await page.locator(device === 'computer' ? '[data-cell]' : 'button[data-row]').nth(3).click()
      await page.getByRole('textbox', { name: /^New price/ }).fill('123')
      await press(page, /^Change the price/)
      await soon(newest).toMatch(/\$123/)
      await v.go('/demo/settings?part=hotel')
      await v.ask('check-in starts at 4 pm')
      await press(page, /^Yes|^Change|^Save/)
      await soon(newest).toMatch(/4:00 pm/)
    },
    90,
  )
  visit(
    device,
    'an answer steps aside for what is opened, and is back afterwards',
    async v => {
      const { page, newest } = v
      const answer = answerOn(page)
      await v.demo()
      // What the page itself offers steps back for as long as an answer lies over it. There is one dark button at a time.
      const offered = page.locator('#now [data-go]')
      await offered.waitFor()
      await v.ask('cancel the booking of mei tanaka')
      await answer.waitFor()
      if (device === 'computer') await offered.waitFor({ state: 'hidden' })
      await press(page, 'New booking')
      await answer.waitFor({ state: 'hidden' })
      await soon(() => page.locator('[data-line]').innerText()).toMatch(/^Waiting for your yes: Cancel Mei Tanaka/)
      await press(open(page, 'New booking'), 'Close')
      await answer.waitFor()
      await press(answer, 'No')
      await offered.waitFor()
      // From guest to guest, with the button of the browser and with Escape.
      await v.ask('who still has to pay')
      await press(answer, /Ben Achter/)
      await open(page, 'Ben Achter').waitFor()
      await answer.waitFor({ state: 'hidden' })
      await page.goBack()
      await answer.waitFor()
      await press(answer, /Amara Okafor/)
      await press(open(page, 'Amara Okafor'), /^Take \$/)
      await press(open(page, 'Amara Okafor'), /^Cash/)
      await soon(newest).toMatch(/Amara Okafor/)
      await page.keyboard.press('Escape')
      await answer.waitFor()
      expect(await answer.innerText()).toMatch(/Ben Achter/)
      expect(await answer.innerText()).not.toMatch(/Amara Okafor/)
    },
    90,
  )
  visit(
    device,
    'two people at the same time, and a while without a connection',
    async v => {
      const { page, newest } = v
      await v.demo()
      const other = await page.context().newPage()
      await other.goto(`${SITE}/demo/rooms?room=124`)
      const room = open(other, /124/)
      await soon(() => room.innerText()).toMatch(/Yusuf Demir/)
      await press(page, /^Leaving/, 'tab')
      await press(page, /Yusuf Demir/, 'link')
      await press(open(page, 'Yusuf Demir'), 'Check out')
      await later(() => room.innerText()).not.toMatch(/Yusuf Demir/)
      await other.close()
      // What is done meanwhile is not lost, and it is only done once.
      await page.context().setOffline(true)
      await v.ask('note for elena ruiz: wants a quiet room')
      await soon(() => page.locator('[data-line]').innerText()).toMatch(/not saved yet/i)
      await page.waitForTimeout(1500)
      await page.context().setOffline(false)
      await later(newest).toBe('Added a note to Elena Ruiz')
      const { entries } = await v.server<{ entries: { lines: string[] }[] }>('/api/log?demo')
      expect(entries.filter(e => e.lines.includes('Added a note to Elena Ruiz'))).toHaveLength(1)
      v.forgive(/ERR_INTERNET_DISCONNECTED|NetworkError|network connection|Could not connect|Load failed|internal error|offline/i)
    },
    120,
  )
  visit(
    device,
    'a new hotel, from the first question to the next sign-in',
    async v => {
      const { page } = v
      const field = (name: string) => page.getByRole('textbox', { name })
      await v.go('/new')
      await page.getByRole('radio', { name: 'U shape' }).check({ force: true })
      await press(page, /^Next/)
      await field('Floors').fill('3')
      for (let i = 0; i < 3; i++) await press(page, /^Next/)
      await field('A night').fill('90')
      await press(page, /^Next/)
      await field('The name of the hotel').fill('Casa Prova')
      await press(page, /^Next/)
      const [email, password] = [`rosa${Date.now()}${device}@example.com`, `A long one ${crypto.randomUUID()}`]
      await field('Your name').fill('Rosa Prova')
      await field('Your email address').fill(email)
      await page.getByLabel('A password', { exact: true }).fill(password)
      await press(page, 'Keep my hotel')
      await press(page, 'Go to the hotel')
      await page.waitForURL(/\/today/, { timeout: 20_000 })
      await soon(() => page.locator('body').innerText()).toMatch(/Casa Prova/)
      await page.waitForTimeout(1500)
      expect(await trouble(v, 'Today of a new hotel')).toEqual([])
      await v.go('/settings?part=you')
      await press(page, 'Sign out')
      await page.waitForURL(u => !/settings/.test(u.pathname))
      await v.go('/sign-in')
      await page.getByRole('textbox', { name: /email/i }).fill(email)
      await page.getByLabel(/password/i).first().fill(password)
      await press(page, 'Sign in')
      await page.waitForURL(/\/today/, { timeout: 20_000 })
      await soon(() => page.locator('body').innerText()).toMatch(/Casa Prova/)
    },
    120,
  )
  visit(device, 'nothing moves for somebody who asked for less motion', async v => {
    const { page } = v
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await v.demo()
    // A change of colour or light is no movement, and what is over at once has not moved.
    const moves = () =>
      page.evaluate(() =>
        document
          .getAnimations()
          .filter(a => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 1)
          .flatMap(a => (a.effect instanceof KeyframeEffect ? a.effect.getKeyframes().flatMap(k => Object.keys(k)) : []))
          .filter(k => /transform|translate|scale|rotate|clipPath|offset(Distance|Path)|^(top|left|width|height)$/.test(k)),
      )
    const seen: string[] = []
    const watch = async (what: string, f: () => Promise<void>) => {
      await f()
      for (let i = 0; i < 6; i++) {
        seen.push(...(await moves()).map(k => `${what}: ${k}`))
        await page.waitForTimeout(30)
      }
    }
    await watch('a page', () => press(page, device === 'computer' ? /^Bookings/ : 'New booking', device === 'computer' ? 'link' : 'button'))
    await v.go('/demo/today')
    await watch('a tab', () => press(page, /^Leaving/, 'tab'))
    await watch('a guest', () => press(page, /Yusuf Demir/, 'link'))
    await watch('closed', () => page.keyboard.press('Escape'))
    await watch('an answer', () => v.ask('who still has to pay'))
    expect([...new Set(seen)]).toEqual([])
  })
})

describe('on a computer', () => {
  visit('computer', 'the calendar in the hand', async v => {
    const { page, newest } = v
    await v.demo()
    await v.go('/demo/calendar')
    const bar = page.locator('[data-bar]').filter({ hasText: 'Callum Reid' }).first()
    await still(bar)
    const from = (await bar.boundingBox())!
    await page.mouse.move(from.x + 30, from.y + 8)
    await page.mouse.down()
    await page.mouse.move(from.x + 34, from.y + 30, { steps: 5 })
    // The rooms where it fits are lit as long as it is in the hand.
    const fits = page.locator('[class*=fit]').first()
    await still(fits)
    const to = (await fits.boundingBox())!
    await page.mouse.move(from.x + 34, to.y + to.height / 2, { steps: 8 })
    await page.waitForTimeout(300)
    await page.mouse.up()
    await soon(newest).toMatch(/Callum Reid/)
    await press(page, /^Undo/)
    await soon(newest).toMatch(/^Undone: .*Callum Reid/)
  })
  visit('computer', 'everything with the keyboard alone', async v => {
    const { page, newest } = v
    await v.demo()
    const on = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.textContent?.trim() || '')
    await page.keyboard.press('/')
    await soon(on).toBe('box')
    await page.keyboard.type('yusuf demir')
    await page.keyboard.press('Enter')
    await open(page, 'Yusuf Demir').waitFor()
    // The dark button from everywhere, and the way back.
    await page.waitForTimeout(500)
    await page.keyboard.press('ControlOrMeta+Enter')
    await soon(newest).toBe('Checked out Yusuf Demir from 124')
    await page.keyboard.press('Escape')
    await open(page, 'Yusuf Demir').waitFor({ state: 'hidden' })
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('ControlOrMeta+z')
    await soon(newest).toBe('Undone: Checked out Yusuf Demir from 124')
    await page.keyboard.press('3')
    await soon(async () => page.url()).toMatch(/\/demo\/rooms/)
    await page.keyboard.press('n')
    await soon(async () => page.url()).toMatch(/new=/)
    await page.keyboard.press('Escape')
    await page.keyboard.press('?')
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
  })
})
