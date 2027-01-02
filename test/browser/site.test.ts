// The finished site in a real browser, seen by the people who use it. It needs a site that runs, best a finished one with a database of its own:
//   COPY=site PORT=3242 pnpm start
//   SITE=http://localhost:3242 pnpm vitest run --project browser test/browser/site.test.ts
// Whoever comes from Cloudbeds meets a pretended one. Give the site and the test the same address for it, such as CLOUDBEDS_API=http://127.0.0.1:3246, and the test opens it there.
// ENGINE=webkit or ENGINE=firefox: the same in the engine of Safari or Firefox, see parts.ts. Every run opens a few demo hotels, and a site allows only so many in an hour.
import { AxeBuilder } from '@axe-core/playwright'
import { chromium, type Browser, type Locator, type Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Role } from '@/core/types'
import { KEY, openCloudbeds, theirHotel } from '../cloudbeds'
import { NAMES, pagesFor } from '@/hotel/place'
import { isFirefox, OTHER, soon, still } from './parts'
import { pretend } from './person'

const SITE = process.env.SITE
const API = process.env.CLOUDBEDS_API
const DEVICES = {
  computer: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
}
type Device = keyof typeof DEVICES

let browser: Browser
let cloudbeds: { close(): Promise<void> } | null = null
beforeAll(async () => {
  if (!SITE) return
  // Another run may have opened it already.
  if (API) cloudbeds = await openCloudbeds(theirHotel(Math.floor((Date.now() - 5 * 3_600_000) / 86_400_000), { bookings: 600 }), Number(new URL(API).port)).catch(() => null)
  // Without the graphics card the hotel would be drawn by the processor, and everything else would wait for it.
  const mac = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : []
  browser = await (OTHER?.launch() ?? chromium.launch({ channel: 'chrome', args: mac }))
})
afterAll(async () => {
  await browser?.close()
  await cloudbeds?.close()
})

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
async function press(page: Page | Locator, name: string | RegExp, role: 'button' | 'link' | 'tab' | 'option' = 'button') {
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
      await press(page, /^Departures/, 'tab')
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
      await press(page, /^Arrivals/, 'tab')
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
      await press(page, 'Change the hotel details')
      await soon(newest).toMatch(/4:00 pm/)
    },
    90,
  )
  visit(device, 'a list of guests is chosen, dropped or pasted, and everybody gets a room', async v => {
    const { page, newest } = v
    const answer = answerOn(page)
    await v.demo()
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
    const list = `Guest,Arrival,Departure,Adults\nVera Klein,${day(40)},${day(42)},2\nBo Ek,${day(40)},${day(42)},1\nDan Fox,${day(-9)},${day(-7)},1`
    await page.getByLabel('Add a file with a list of guests').setInputFiles({ name: 'wedding.csv', mimeType: 'text/csv', buffer: Buffer.from(list) })
    await page.getByRole('button', { name: 'Take wedding.csv away' }).waitFor()
    await v.ask('all on floor 2')
    await soon(() => answer.innerText()).toMatch(/2 bookings for 3 people[^]*Dan Fox/)
    // What is said next is about the same list.
    await v.ask('on floor 1')
    await soon(() => answer.innerText()).toMatch(/Vera Klein, [^\n]* 1\d\d,/)
    await press(answer, 'Make 2 bookings')
    await soon(newest).toMatch(/Vera Klein/)
    // Whoever is not booked is one press away from the form.
    await press(answer, /Dan Fox/)
    expect(await open(page, 'New booking').getByRole('textbox', { name: 'Guest name' }).inputValue()).toBe('Dan Fox')
    await press(open(page, 'New booking'), 'Close')
    const drop = (kind: 'paste' | 'drop', text: string) => page.evaluate(([kind, text]) => {
      const data = new DataTransfer()
      if (kind === 'drop') data.items.add(new File([text!], 'bus.csv', { type: 'text/csv' }))
      else data.setData('text/plain', text!)
      const on = kind === 'drop' ? document.body : document.querySelector('#box')!
      on.dispatchEvent(kind === 'drop' ? new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }) : new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
    }, [kind, text] as const)
    await page.locator('#box').click()
    await drop('paste', 'Name\tRoom type\nGina Holt\tKing\nHugo Lind\tKing')
    await press(page, 'Take Pasted, 3 lines away')
    await drop('drop', list)
    await page.getByRole('button', { name: 'Take bus.csv away' }).waitFor()
    await page.getByLabel('Add a file with a list of guests').setInputFiles({ name: 'list.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
    await page.getByRole('alert').filter({ hasText: 'only be read when Claude is connected' }).waitFor()
  }, 90)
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
      await press(page, /^Departures/, 'tab')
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
      // A registered hotel is there as soon as its name is.
      await field('The name of the hotel').fill('Presque Isle Hotel')
      await soon(() => page.locator('main').innerText()).toMatch(/That is its own building/)
      expect(await page.getByRole('navigation', { name: 'The questions' }).getByRole('button').count()).toBe(6)
      await field('The name of the hotel').fill('Casa Prova')
      expect(await page.getByRole('navigation', { name: 'The questions' }).getByRole('button').count()).toBe(7)
      await press(page, /^Next/)
      await page.getByRole('radio', { name: 'U shape' }).check({ force: true })
      await press(page, /^Next/)
      await field('Floors').fill('3')
      for (let i = 0; i < 3; i++) await press(page, /^Next/)
      await field('A night').fill('90')
      await press(page, /^Next/)
      const [email, password] = [`rosa${Date.now()}${device}@example.com`, `A long one ${crypto.randomUUID()}`]
      await field('Your name').fill('Rosa Prova')
      await field('Your email address').fill(email)
      await page.getByLabel('A password', { exact: true }).fill(password)
      await press(page, 'Keep my hotel')
      await press(page, 'Go to the hotel')
      await page.waitForURL(/\/today/, { timeout: 20_000 })
      await soon(() => page.locator('body').innerText()).toMatch(/Casa Prova/)
      // They are shown around their own hotel, unless they do not want it.
      await soon(() => page.getByRole('dialog').innerText()).toMatch(/Your hotel, right now[^]*1 of 9/)
      await page.waitForTimeout(1500)
      expect(await trouble(v, 'The tour of a new hotel')).toEqual([])
      await press(page, 'Skip the tour')
      await soon(() => page.getByRole('dialog').count()).toBe(0)
      await page.waitForTimeout(800)
      expect(await trouble(v, 'Today of a new hotel')).toEqual([])
      // What is said a moment before somebody signs out is there again when they come back.
      await page.locator('#box').fill('what is free tonight')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(400)
      await v.go('/settings?part=you')
      await press(page, 'Sign out')
      await page.waitForURL(u => !/settings/.test(u.pathname))
      await v.go('/sign-in')
      await page.getByRole('textbox', { name: /email/i }).fill(email)
      await page.getByLabel(/password/i).first().fill(password)
      await press(page, 'Sign in')
      await page.waitForURL(/\/today/, { timeout: 20_000 })
      await soon(() => page.locator('body').innerText()).toMatch(/Casa Prova/)
      await v.go('/chat')
      if (device !== 'computer') return
      expect(await page.locator('[data-turn]').count()).toBe(0)
      await page.getByRole('navigation', { name: 'Your chats' }).getByRole('button', { name: 'what is free tonight', exact: true }).click()
      await soon(() => page.locator('[data-turn]').allInnerTexts().then(t => t.join())).toMatch(/what is free tonight[^]*free/)
    },
    120,
  )
  visit(
    device,
    'get started: the golden ball asks who is there, and then shows them around the hotel',
    async v => {
      const { page, go } = v
      const asks = (what: RegExp) => soon(() => page.locator('main').innerText()).toMatch(what)
      const say = async (text: string) => {
        await page.locator('#box').fill(text)
        await page.locator('#box').press('Enter')
      }
      await go('/')
      await page.locator('[data-scene="0"]').getByRole('link', { name: 'Get started' }).click()
      await page.waitForURL(/\/welcome/, { timeout: 20_000 })
      await asks(/What is your name\?/)
      await say('I am Maya Lind')
      await asks(/Maya[^]*What is your hotel called\?/)
      await say('What does it cost?')
      await asks(/agreed with the person[^]*What is your hotel called\?/)
      await say('Casa Prova')
      await asks(/Do you use Cloudbeds today\?/)
      // The words come one after the other. Only when the last one is there can all of them be read.
      await soon(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity).length)).toBe(0)
      expect(await trouble(v, 'The welcome')).toEqual([])
      await press(page, 'Yes, Cloudbeds')
      await asks(/Shall I bring it over\?/)
      await press(page, 'Back')
      await asks(/Do you use Cloudbeds today\?/)
      await press(page, 'Yes, Cloudbeds')
      await press(page, 'Later')
      await asks(/under Settings[^]*What takes most of your time\?/)
      await press(page, 'Cleaning')
      await press(page, 'A friend')
      await press(page, 'Show me around')
      await page.waitForURL(/\/demo\/today/, { timeout: 20_000 })
      const card = page.getByRole('dialog')
      await soon(() => card.innerText()).toMatch(/Your hotel, right now[^]*1 of 9/)
      await page.waitForTimeout(1500)
      expect(await trouble(v, 'The tour')).toEqual([])
      // The hotel behind it waits, and what they said takes most of their time comes first.
      expect(await page.locator('main').evaluate(el => !!el.closest('[inert]'))).toBe(true)
      const seen: string[] = []
      for (let i = 2; i <= 9; i++) {
        await card.getByRole('button', { name: 'Next' }).click()
        await soon(() => card.innerText()).toMatch(new RegExp(`${i} of 9`))
        seen.push(new URL(page.url()).pathname.replace('/demo/', ''))
        // What it talks about has to be in the window, also where the page is longer than that.
        if (i === 2 && device === 'computer') await soon(() => page.locator('[data-guide="first"]').evaluate(el => el.getBoundingClientRect().bottom < innerHeight && el.getBoundingClientRect().top > 0)).toBe(true)
      }
      expect(seen).toEqual(['today', 'today', 'housekeeping', 'calendar', 'messages', 'prices', 'record', 'today'])
      expect(await card.innerText()).toMatch(/That is all, Maya/)
      await card.getByRole('button', { name: 'Start' }).click()
      await soon(() => page.locator('[inert]').count()).toBe(0)
      expect(await card.count()).toBe(0)
      // It is over also after a reload, and it comes again for whoever asks.
      await page.reload()
      await page.waitForTimeout(900)
      expect(await card.count()).toBe(0)
      await press(page, 'Presque Isle Hotel')
      await press(page, 'Show me around')
      await soon(() => card.innerText()).toMatch(/1 of 9/)
      await page.keyboard.press('Escape')
      await soon(() => card.count()).toBe(0)
      // The page before fades for a moment, and nobody can press it.
      await soon(() => page.locator('[inert]').count()).toBe(0)
    },
    120,
  )
  visit(device, 'get started: whoever skips it is not asked again, and what was said is in the set-up already', async v => {
    const { page, go } = v
    await go('/welcome')
    await page.locator('#box').fill('Maya Lind')
    await page.locator('#box').press('Enter')
    await soon(() => page.locator('main').innerText()).toMatch(/What is your hotel called/)
    await page.locator('#box').fill('Casa Prova')
    await page.locator('#box').press('Enter')
    await press(page, 'Skip')
    await press(page, 'Set up my hotel')
    await page.waitForURL(/\/new/, { timeout: 20_000 })
    // The white goes away again, and nothing lies over the page.
    await page.waitForTimeout(1800)
    expect(await page.getByRole('textbox', { name: 'The name of the hotel' }).inputValue()).toBe('Casa Prova')
    await press(page, /^Next/)
    await page.getByRole('radio', { name: 'U shape' }).check({ force: true })
    for (let i = 0; i < 4; i++) await press(page, /^Next/)
    await page.getByRole('textbox', { name: 'A night' }).fill('90')
    await press(page, /^Next/)
    expect(await page.getByRole('textbox', { name: 'Your name' }).inputValue()).toBe('Maya Lind')
  })
  visit(device, 'get started: the button stands in the round end of its field, and what the browser fills in looks like everything else', async v => {
    const { page, go } = v
    await go('/welcome')
    const field = page.locator('#box')
    /** The room around the button that can be seen: above it, below it and behind it. */
    const around = () =>
      page.locator('form').evaluate(form => {
        const is = [...form.querySelectorAll('button')].find(b => getComputedStyle(b).visibility === 'visible' && getComputedStyle(b).opacity === '1')
        const [out, own] = [form.querySelector('#box')?.parentElement?.getBoundingClientRect(), is?.getBoundingClientRect()]
        return out && own ? [own.top - out.top, out.bottom - own.bottom, out.right - own.right].map(Math.round) : null
      })
    const even = async () => {
      // Measured once: a moment later the page may be on its way to the next question.
      await soon(async () => {
        const all = await around()
        return !!all && new Set(all).size === 1 && all[0]! > 3
      }).toBe(true)
    }
    await even()
    await field.fill('Maya')
    await even()
    if (OTHER) return
    await field.fill('')
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Autofill.enable')
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 })
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#box' })
    const { node } = await cdp.send('DOM.describeNode', { nodeId })
    await field.click()
    // The tool of the developers of Chrome does what a press on its suggestion does. Its description is older than that.
    const address = { fields: [{ name: 'NAME_FIRST', value: 'Maya' }, { name: 'NAME_LAST', value: 'Lind' }, { name: 'EMAIL_ADDRESS', value: 'maya@example.com' }, { name: 'ADDRESS_HOME_COUNTRY', value: 'US' }] }
    await cdp.send('Autofill.trigger', { fieldId: node.backendNodeId, address } as never)
    await soon(() => field.inputValue()).toBe('Maya')
    // Its blue cannot be taken away, but it can end where the letters end, and those have our colour.
    expect(await field.evaluate(el => [el.matches(':autofill'), getComputedStyle(el).backgroundClip, getComputedStyle(el).webkitTextFillColor === getComputedStyle(document.body).color])).toEqual([true, 'text', true])
    await even()
    await press(page, 'Send')
    await soon(() => page.locator('main').innerText()).toMatch(/Hey Maya/)
  })
  visit(
    device,
    'get started: a whole conversation, and the microphone is pressed once',
    async v => {
      const { page, go } = v
      await page.addInitScript(pretend)
      const says = (text: string) => page.evaluate(t => (window as unknown as { person(t: string): Promise<void> }).person(t), text)
      const told = () => page.evaluate(() => (window as unknown as { told(): { said: string[]; asked: number; on: number } }).told())
      const asks = (what: RegExp) => soon(() => page.locator('main').innerText(), 20_000).toMatch(what)
      const listens = () => page.locator('[data-line="on"][data-turn="listens"]').waitFor({ timeout: 20_000 })
      await go('/welcome')
      await press(page, 'Talk to me')
      await listens()
      await says('My name is Maya')
      await asks(/Hey Maya[^]*What is your hotel called\?/)
      // It is still explaining, and they do not want to hear it all.
      await soon(async () => (await told()).said.at(-1) ?? '', 20_000).toMatch(/I answer your guests/)
      await page.waitForTimeout(1200)
      await says('it is called Sea View Hotel')
      await asks(/Sea View Hotel, good[^]*Do you use Cloudbeds today\?/)
      expect((await told()).said).not.toContain('What is your hotel called?')
      await listens()
      await says('no my name is Noah')
      await asks(/Sorry, Noah[^]*Do you use Cloudbeds today\?/)
      await listens()
      // Typing in between, and then talking again.
      await page.locator('#box').fill('Yes, we do')
      await page.locator('#box').press('Enter')
      await asks(/Shall I bring it over\?/)
      await listens()
      await says('yes please')
      await asks(/Paste the key here/)
      await listens()
      await says('can I try the practice hotel')
      await asks(/I found The Practice Inn: 20 rooms of 3 kinds/)
      await listens()
      await says('skip everything')
      await asks(/Shall we set up The Practice Inn now/)
      await listens()
      expect(await told()).toMatchObject({ asked: 1, on: 1 })
      await says('show me around first')
      await page.waitForURL(/\/demo\/today/, { timeout: 25_000 })
      const card = page.getByRole('dialog')
      await soon(() => card.innerText(), 20_000).toMatch(/Microphone: on/)
      // It goes on by itself.
      await soon(() => card.innerText(), 30_000).toMatch(/2 of 9/)
      await says('stop the tour')
      await soon(() => card.count(), 10_000).toBe(0)
      expect((await told()).on).toBe(0)
    },
    150,
  )
  visit(
    device,
    'get started: the practice hotel comes over with everybody who is booked in it, and nobody has to have a key',
    async v => {
      const { page, go, server } = v
      const asks = (what: RegExp) => soon(() => page.locator('main').innerText()).toMatch(what)
      await go('/welcome')
      for (const text of ['Maya Lind', 'Casa Prova']) {
        await page.locator('#box').fill(text)
        await page.locator('#box').press('Enter')
        await soon(() => page.locator('#box').inputValue()).toBe('')
      }
      await press(page, 'Yes, Cloudbeds')
      await press(page, 'Yes, bring it over')
      await asks(/Paste the key here/)
      expect(await page.locator('#box').getAttribute('type')).toBe('password')
      await page.locator('#box').fill('hello')
      await page.locator('#box').press('Enter')
      await asks(/does not look like a key/)
      await press(page, 'Where do I find it?')
      await asks(/API Credentials/)
      await press(page, 'Try a practice hotel')
      await asks(/I found The Practice Inn/)
      await press(page, 'Skip')
      await press(page, 'Set up my hotel')
      await page.waitForURL(/\/new/, { timeout: 20_000 })
      await soon(() => page.locator('form').innerText()).toMatch(/The Practice Inn is filled in: 20 rooms of 3 kinds/)
      expect(await page.getByRole('textbox', { name: 'The name of the hotel' }).inputValue()).toBe('The Practice Inn')
      expect(await trouble(v, 'The set-up with a hotel that was found')).toEqual([])
      for (let i = 0; i < 6; i++) await press(page, /^Next/)
      await page.getByRole('textbox', { name: 'Your email address' }).fill(`maya.${Date.now().toString(36)}@example.com`)
      await page.locator('#new-password').fill('lemon tram over seven bridges')
      await press(page, 'Keep my hotel')
      await soon(() => page.locator('body').innerText(), 30_000).toMatch(/200 bookings came over from Cloudbeds/)
      await press(page, 'Go to the hotel')
      await page.waitForURL(/\/today/, { timeout: 20_000 })
      expect((await server<{ ok: boolean }>('/api/move/read', { what: 'dirty', key: 'practice-hotel' })).ok).toBe(true)
    },
    120,
  )
  if (API)
    visit(
      device,
      'coming from Cloudbeds: the set-up fills itself in, everybody who is booked follows, and later only what is new',
      async ({ page, go, wrong }) => {
        await go('/new')
        await press(page, 'Coming from Cloudbeds? It can fill this in')
        const key = page.locator('#new-key')
        await key.fill('cbat_wrong-key-0123456789')
        await press(page, 'Fill it in')
        await soon(() => page.locator('#new-key-error').innerText()).toMatch(/does not know this key/)
        // Enter means the key and not the next question.
        await key.fill(KEY)
        await key.press('Enter')
        await soon(() => page.locator('main').innerText()).toMatch(/Pine Lake Inn is filled in: 20 rooms of 3 kinds\./)
        expect(await page.getByRole('textbox', { name: 'The name of the hotel' }).inputValue()).toBe('Pine Lake Inn')
        for (let i = 0; i < 5; i++) await press(page, /^Next/)
        // Another name here does not lose the bookings that use the one from over there.
        await press(page, /^Corner King \(Lake View\)/)
        await page.getByRole('group', { name: /^Corner King/ }).getByRole('textbox', { name: 'Name', exact: true }).fill('Water side')
        await soon(() => page.getByRole('group', { name: /^Water side/ }).count()).toBe(1)
        await press(page, /^Next/)
        await page.getByLabel('Your name').fill('Ana Sousa')
        await page.getByLabel('Your email address').fill(`ana${Date.now()}${device}@example.com`)
        await page.getByLabel('A password', { exact: true }).fill(`A long one ${crypto.randomUUID()}`)
        await press(page, 'Keep my hotel')
        await soon(() => page.locator('main').innerText(), 30_000).toMatch(/600 bookings came over from Cloudbeds/)
        await press(page, 'Go to the hotel')
        await page.waitForURL(/\/today/, { timeout: 20_000 })
        await press(page, 'Skip the tour')
        await soon(() => page.locator('main').innerText()).toMatch(/1\d\s+occupied/)

        // Later somebody looks again. Nothing comes twice, also not from months ago.
        await go('/settings')
        await press(page, 'Bring your bookings over')
        await page.locator('#move-key').fill(KEY)
        await press(page, 'Look what is there')
        await soon(() => page.locator('main').innerText()).toMatch(/All of them are here already and stay as they are/)
        await press(page, 'Look for changes')
        await soon(() => page.locator('main').innerText()).toMatch(/Nothing new has come[^]*600 were here already/)
        // The way back leads to the line that led here.
        await press(page, 'Hotel')
        await soon(() => page.evaluate(() => document.activeElement?.id)).toBe('settings-move')

        // A list from any other program. A type that nobody here knows has to be said first.
        await press(page, 'Bring your bookings over')
        await page.getByRole('radio', { name: 'File from any program' }).check({ force: true })
        await page.getByRole('textbox', { name: 'It comes from' }).fill('My old list')
        const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
        await page.getByLabel('The file with the bookings').setInputFiles({ name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from(`Number,Guest,Room type,Arrival,Departure,Total\nF1,Mira Sand,Treehouse,${day(200)},${day(203)},300\n`) })
        const type = /Which type is "Treehouse" here\?/
        await page.getByRole('combobox', { name: type }).or(page.getByRole('button', { name: type })).first().click()
        await press(page, /^King Room/, 'option')
        await press(page, 'Bring 1 booking over')
        await soon(() => page.locator('main').innerText()).toMatch(/1 booking is here/)
        await go('/bookings')
        await page.locator('#box').fill('Mira Sand')
        await page.locator('#box').press('Enter')
        await soon(() => open(page, 'Mira Sand').innerText()).toMatch(/My old list F1/)
        expect(wrong).toEqual([])
      },
      120,
    )
  visit(device, 'still coming: the demo hotel has its outline while it is being made, and nothing of that is left in the hotel', async ({ page, wrong }) => {
    await page.route('**/api/demo', async r => {
      await new Promise(done => setTimeout(done, 900))
      await r.continue()
    })
    await page.goto(`${SITE}/demo?to=calendar`)
    await expect.poll(() => page.locator('[data-bones=sheet]').count()).toBe(1)
    expect(await page.getByRole('status').filter({ hasText: 'Opening the demo hotel' }).count()).toBe(1)
    // Nothing of it can be reached or heard.
    expect(await page.locator('[data-bones] :is(a, button, input)').count()).toBe(0)
    await page.waitForURL(/\/demo\/calendar/, { timeout: 20_000 })
    await page.locator('[role=grid] [data-bar]').first().waitFor()
    expect(await page.locator('[data-bones]').count()).toBe(0)
    expect(wrong).toEqual([])
  })
  visit(device, 'still coming: a slow page shows its outline, and Escape ends the waiting', async ({ page, go, wrong }) => {
    await go('/')
    await page.route('**/sign-in*', async r => {
      await new Promise(done => setTimeout(done, 1500))
      await r.continue()
    })
    await page.getByRole('link', { name: 'Sign in' }).click()
    await expect.poll(() => page.getByText('One moment').count(), { interval: 40 }).toBe(1)
    await page.keyboard.press('Escape')
    await expect.poll(() => page.getByText('One moment').count()).toBe(0)
    await page.waitForURL(/sign-in/)
    await page.getByLabel('Email').waitFor()
    expect(await page.getByText('One moment').count()).toBe(0)
    expect(wrong).toEqual([])
  })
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
    await watch('a tab', () => press(page, /^Departures/, 'tab'))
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
  visit('computer', 'an answer with a map, and the whole hotel leaves and comes back', async v => {
    const { page, newest } = v
    await v.demo()
    await v.go('/demo/chat')
    const say = async (words: string) => {
      await page.locator('#box').click()
      await page.keyboard.type(words)
      await page.keyboard.press('Enter')
    }
    await say('Where do most of our guests come from?')
    const map = page.getByRole('img', { name: /^A map of the US\. Most guests come from / })
    await map.waitFor()
    expect(await map.locator('span').count()).toBe(51)
    expect(await map.locator('[data-lit]').count()).toBeGreaterThan(5)
    // It is saved with the chat.
    await page.waitForTimeout(800)
    await page.reload()
    await map.waitFor()

    await say('Remove everyone from the hotel')
    await page.getByRole('button', { name: /^Check out \d+ guests$/ }).click()
    await soon(newest).toMatch(/^Checked out .+ Checked out /)
    await v.go('/demo/today')
    const inside = page.getByRole('tab', { name: /^In-house/ })
    await soon(() => inside.innerText()).toMatch(/\s0$/)
    await page.getByRole('button', { name: 'Undo' }).first().click()
    await soon(() => inside.innerText()).not.toMatch(/\s0$/)
    expect(await newest()).not.toMatch(/^Checked out .+ Checked out /)
  })

  visit('computer', 'other nights in the hand', async v => {
    const { page, newest } = v
    await v.demo()
    await v.go('/demo/calendar')
    const night = (await page.locator('[data-head]').first().boundingBox())!.width
    const of = (name: string) => page.locator('[data-bar]').filter({ hasText: name }).first()
    const carry = async (name: string, dx: number, dy: number, then?: () => Promise<void>) => {
      const bar = of(name)
      await still(bar)
      const box = (await bar.boundingBox())!
      await page.mouse.move(box.x + box.width - 30, box.y + 12)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width - 30 + dx, box.y + 12 + dy, { steps: 12 })
      await page.waitForTimeout(250)
      await then?.()
      await page.mouse.up()
      return box
    }
    const says = page.locator('[class*=says]').first()
    // One night later, without a room as before. The price of the new nights is said before anybody lets go.
    const was = await carry('Callum Reid', night, 3, () => soon(() => says.innerText()).toMatch(/ to .*(Adds|Takes off|Same price)/))
    await soon(newest).toMatch(/^Changed Callum Reid's dates/)
    await soon(async () => Math.round(((await of('Callum Reid').boundingBox())!.x - was.x) / night)).toBe(1)
    // A slip of the hand: one press takes it back.
    await press(page, /^Undo/)
    await soon(newest).toMatch(/^Undone: Changed Callum Reid's dates/)
    await soon(async () => Math.round(((await of('Callum Reid').boundingBox())!.x - was.x) / night)).toBe(0)
    // A hand that drifts a little changes no nights, and somebody who is here already has come.
    const before = await newest()
    await carry('Callum Reid', 25, 3)
    await carry('Elena Ruiz', 2 * night, 3, () => soon(() => says.innerText()).toMatch(/is here already, so the day they came stays/))
    await page.waitForTimeout(400)
    expect(await newest()).toBe(before)
  })
  visit('computer', 'the calendar gives everybody a room, and the chat makes a paper', async v => {
    const { page, newest } = v
    await v.demo()
    await v.go('/demo/calendar')
    // Nothing may lie on this button: the words about the last change stand right beside it.
    await press(page, /^Give 2 guests/)
    await soon(newest).toMatch(/room/)
    await press(page, /^Undo/)
    await soon(newest).toMatch(/^Undone/)
    // A page out of the menu opens without loading the site again.
    await page.evaluate(() => Object.assign(window, { same: true }))
    await press(page, 'More')
    await page.getByRole('menuitem', { name: 'Reports' }).click()
    await page.waitForURL('**/reports')
    expect(await page.evaluate(() => 'same' in window)).toBe(true)
    await page.keyboard.press('a')
    await page.waitForURL('**/chat')
    await page.locator('#box').fill('print the guest folio for elena')
    await page.keyboard.press('Enter')
    await page.getByText('Guest folio', { exact: true }).waitFor()
    await page.evaluate(() => Object.assign(window, { print: () => Object.assign(window, { printed: document.title }) }))
    await press(page, 'Print or save as PDF')
    await soon(() => page.evaluate(() => (window as { printed?: string }).printed)).toBe('Guest folio, Elena Ruiz, Presque Isle Hotel')
  })
  visit('computer', 'an answer from before is there again, and a chat can be deleted', async v => {
    const { page } = v
    await v.demo()
    await v.go('/demo/chat')
    const chats = page.getByRole('navigation', { name: 'Your chats' })
    const turns = page.locator('[data-turn]')
    const ask = async (text: string) => {
      await page.locator('#box').fill(text)
      await page.keyboard.press('Enter')
    }
    const first = chats.getByRole('button', { name: 'who arrives today', exact: true })
    await ask('who arrives today')
    await first.waitFor()
    await page.reload()
    await turns.first().waitFor()
    await chats.getByRole('button', { name: 'New chat' }).click()
    await soon(() => turns.count()).toBe(0)
    await ask('what is free tonight')
    await chats.getByRole('button', { name: 'what is free tonight', exact: true }).waitFor()
    // To open a page is done once. Whoever comes back stays here.
    await ask('open the calendar')
    await page.waitForURL('**/calendar')
    await page.goBack()
    await soon(() => turns.count()).toBe(2)
    await page.waitForTimeout(800)
    expect(page.url()).toMatch(/\/chat$/)
    await first.click()
    await soon(() => turns.first().innerText()).toMatch(/who arrives today/)
    expect(await turns.count()).toBe(1)
    await chats.getByRole('button', { name: 'Delete the chat who arrives today' }).focus()
    await page.keyboard.press('Enter')
    await soon(() => page.evaluate(() => document.activeElement?.textContent)).toBe('Keep')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await first.waitFor({ state: 'detached' })
    await soon(() => turns.count()).toBe(0)
    await page.reload()
    await chats.getByRole('button', { name: 'what is free tonight', exact: true }).waitFor()
    expect(await first.count()).toBe(0)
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
