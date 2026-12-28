// The calendar and the fields around it, with the keyboard, the mouse and a finger. Today is Thursday 24 December 2026.
import type { Locator, Page } from 'playwright-core'
import { describe, expect } from 'vitest'
import { dayOf } from '@/core/days'
import { on, soon, still, withChrome } from './parts'

withChrome()

const at = (month: number, date: number, year = 2027) => `[data-day="${dayOf(year, month, date)}"]`
const keys = async (page: Page, ...all: string[]) => {
  for (const key of all) await page.keyboard.press(key)
}
/** What a calendar says about the days it has, for those who do not see it. */
const said = (calendar: Locator) => () => calendar.locator('[role=status]').textContent()

describe('Days', () => {
  on('computer', 'days', 'two presses choose, and Escape gives the old days back', async ({ page, ground, cursor }) => {
    const stay = ground.getByRole('group', { name: 'Days of the stay' })
    const says = said(stay)
    await stay.locator(at(1, 19)).focus()
    expect(await cursor()).toBe('Tuesday 19 January 2027, $98')
    // Who comes later stays as many nights as before, until they choose the last day.
    await keys(page, 'Enter')
    await soon(says).toBe('Tue 19 to Thu 21 Jan, 2 nights. Now choose the last day.')
    await keys(page, 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Escape')
    await soon(says).toBe('Mon 4 to Wed 6 Jan, 2 nights.')
    expect(await cursor()).toBe('Friday 22 January 2027, $112')
    await keys(page, 'Enter', 'ArrowRight', 'Enter')
    await soon(says).toBe('Fri 22 to Sat 23 Jan, 1 night.')
  })

  on('computer', 'days', 'every key moves as it should', async ({ page, ground, cursor }) => {
    const stay = ground.getByRole('group', { name: 'Days of the stay' })
    await stay.locator(at(1, 20)).focus()
    for (const [key, day] of [
      ['ArrowLeft', 'Tuesday 19 January 2027'],
      ['ArrowDown', 'Tuesday 26 January 2027'],
      ['ArrowUp', 'Tuesday 19 January 2027'],
      ['Home', 'Monday 18 January 2027'],
      ['End', 'Sunday 24 January 2027'],
      ['PageDown', 'Wednesday 24 February 2027'],
      ['PageDown', 'Wednesday 24 March 2027'],
      ['PageUp', 'Wednesday 24 February 2027'],
      ['Shift+PageDown', 'Thursday 24 February 2028'],
      ['Shift+PageUp', 'Wednesday 24 February 2027'],
    ] as const) {
      await page.keyboard.press(key)
      await soon(cursor).toMatch(new RegExp(`^${day}(,|$)`))
    }
  })

  on('computer', 'days', 'the keys stop at the first and at the last day', async ({ page, ground, cursor }) => {
    const stay = ground.getByRole('group', { name: 'Days of the stay' })
    await stay.locator(at(1, 4)).focus()
    for (const key of ['PageUp', 'PageUp', 'ArrowUp', 'ArrowLeft', 'Home']) {
      await page.keyboard.press(key)
      await soon(cursor).toMatch(/^Thursday 24 December 2026/)
    }
  })

  on('computer', 'days', 'a full day says why nobody can arrive, and they can still leave on it', async ({ page, ground }) => {
    const stay = ground.getByRole('group', { name: 'Days of the stay' })
    await stay.locator(at(1, 8)).focus()
    await keys(page, 'Enter')
    await soon(() => page.getByText('Fri 8 Jan: no Two queens room is free.').isVisible()).toBe(true)
    await soon(said(stay)).toBe('Mon 4 to Wed 6 Jan, 2 nights.')
    await keys(page, 'ArrowLeft', 'ArrowLeft', 'Enter', 'ArrowRight', 'Enter')
    await soon(said(stay)).toBe('Wed 6 to Thu 7 Jan, 1 night.')
  })

  on('computer', 'days', 'one stop for the Tab key in the days, and every day has a proper name', async ({ ground }) => {
    const stay = ground.getByRole('group', { name: 'Days of the stay' })
    expect(await stay.locator('[data-day][tabindex="0"]').count()).toBe(1)
    const names = await stay.locator('[data-day]').evaluateAll(l => l.map(e => e.getAttribute('aria-label')!))
    expect(names.length).toBeGreaterThan(55)
    // Once there was a space before the comma.
    for (const name of names) expect(name).toMatch(/^\p{Lu}\p{Ll}+day \d{1,2} \p{Lu}\p{Ll}+ \d{4}(, \S.*)?$/u)
    expect(names.join()).toContain('Friday 8 January 2027, no Two queens room is free')
  })

  on('computer', 'days', 'the name of the month opens a quick choice', async ({ page, ground, cursor }) => {
    const stay = ground.getByRole('group', { name: 'Days of the stay' })
    const months = () => stay.locator('[data-place]').allTextContents()
    expect(await months()).toEqual(['January 2027', 'February 2027'])
    await stay.getByRole('button', { name: 'Later', exact: true }).click()
    await soon(months).toEqual(['February 2027', 'March 2027'])
    await stay.locator('[data-place="0"]').click()
    await soon(cursor).toBe('February')
    await keys(page, 'ArrowDown', 'Enter')
    await soon(months).toEqual(['May 2027', 'June 2027'])
    await soon(cursor).toBe('May 2027')
    await keys(page, 'Enter', 'Escape')
    await soon(cursor).toBe('May 2027')
    expect(await months()).toEqual(['May 2027', 'June 2027'])
  })

  for (const device of ['computer', 'phone'] as const)
    on(device, 'days', 'every price can be read whole, also with five digits', async ({ ground }) => {
      const cut = await ground.getByRole('group', { name: 'Long prices' }).locator('[data-day] > :last-child').evaluateAll(all =>
        all.filter(e => {
          const words = document.createRange()
          words.selectNodeContents(e)
          const [box, text] = [e.getBoundingClientRect(), words.getBoundingClientRect()]
          return !e.textContent || text.top > box.bottom - 4 || text.width > box.width
        }).length,
      )
      expect(cut).toBe(0)
    })

  on('computer', 'days', 'two guests with one name are two lines, and a price stands under each of its nights', async ({ ground }) => {
    const longer = ground.getByRole('group', { name: 'How long they stay' })
    const texts = await longer.locator('[data-day] > :nth-child(2)').allTextContents()
    expect(texts.filter(t => t === 'Novak').length).toBe(2)
    expect(texts.filter(t => t === '$98').length).toBe(3)
    const begins = (date: number) => longer.locator(at(12, date, 2026)).evaluate(e => getComputedStyle(e, '::after').left)
    expect(await Promise.all([27, 28, 29, 30].map(begins))).toEqual(['0px', '0px', '6px', '0px'])
  })

  on('phone', 'days', 'weeks without a day to choose are left out, and a finger can hit every day', async ({ ground, press }) => {
    const stay = ground.getByRole('group', { name: 'Days of the stay' })
    const size = await stay.locator(at(1, 13)).evaluate(e => [e.clientWidth, e.clientHeight])
    expect(Math.min(...size)).toBeGreaterThanOrEqual(43)
    await press(stay.locator(at(1, 11)))
    await press(stay.locator(at(1, 14)))
    await soon(said(stay)).toBe('Mon 11 to Thu 14 Jan, 3 nights.')
  })
})

describe('DaysField', () => {
  on('computer', 'dayfield', 'typing, going on, and being asked', async ({ page, ground, cursor }) => {
    const arrives = ground.getByLabel('Arrives', { exact: true }).first()
    const leaves = ground.getByLabel('Leaves', { exact: true }).first()
    const both = async () => [await arrives.inputValue(), await leaves.inputValue()]
    const below = async () => (await ground.locator('[id$=says]').first().innerText()).replaceAll('\n', ' ')

    // The Tab key only passes through, no calendar jumps open.
    await arrives.focus()
    expect(await ground.locator('[data-day]').count()).toBe(0)
    await page.keyboard.type('8 jan')
    await soon(below).toBe('Arrives Fri 8 Jan')
    await keys(page, 'Tab')
    expect(await both()).toEqual(['Fri 8 Jan', ''])
    await page.keyboard.type('5 jan')
    await soon(below).toBe('Arrives Fri 8 Jan')
    await keys(page, 'Tab')
    await soon(below).toBe('Leaving must be after arriving.')
    await keys(page, 'Shift+Tab')
    await page.keyboard.type('10 jan')
    await soon(below).toBe('Fri 8 to Sun 10 Jan, 2 nights')

    // Two possible days are two buttons.
    await arrives.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('01/02')
    await soon(below).toBe('Which one? Mon 1 Feb Sat 2 Jan')
    await ground.getByRole('button', { name: 'Mon 1 Feb' }).click()
    await soon(below).toBe('Mon 1 to Wed 3 Feb, 2 nights')
    expect(await cursor()).toBe('Arrives')

    // What cannot be read stays as it is, and is said when they leave.
    await arrives.fill('31 feb')
    await soon(below).toBe('Leaves Wed 3 Feb')
    await leaves.focus()
    await soon(below).toBe('That date does not exist.')
    expect((await both())[0]).toBe('31 feb')
    await arrives.fill('3 feb')
    await soon(below).toBe('Wed 3 to Fri 5 Feb, 2 nights')
  })

  on('computer', 'dayfield', 'a last day that was typed is never thrown away', async ({ page, ground }) => {
    const arrives = ground.getByLabel('Arrives', { exact: true }).first()
    const leaves = ground.getByLabel('Leaves', { exact: true }).first()
    const both = async () => [await arrives.inputValue(), await leaves.inputValue()]
    // The day they leave first, then the one they arrive with a press in the calendar.
    await leaves.click()
    await page.keyboard.type('10 jan')
    await page.keyboard.press('Enter')
    await ground.locator(at(1, 4)).first().click()
    await soon(both).toEqual(['Mon 4 Jan', 'Sun 10 Jan'])
    // On its way to something nobody can read it is tomorrow, which moves the last day along.
    await arrives.focus()
    await page.keyboard.type('+1')
    await soon(both).toEqual(['+1', 'Thu 31 Dec'])
    await page.keyboard.type('x')
    await page.keyboard.press('Tab')
    await soon(both).toEqual(['+1x', 'Sun 10 Jan'])
  })

  on('computer', 'dayfield', 'after Enter, and with the first press into the field, the next letters take the place of the day', async ({ page, ground, marked }) => {
    const leaves = ground.getByLabel('Leaves', { exact: true }).first()
    await ground.getByLabel('Arrives', { exact: true }).first().fill('8 jan')
    await leaves.focus()
    await page.keyboard.type('12 jan')
    await page.keyboard.press('Enter')
    expect([await leaves.inputValue(), await marked()]).toEqual(['Tue 12 Jan', 'Tue 12 Jan'])
    // The cursor came with the Tab key. A press only says "here", a second one goes between the letters.
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    const box = (await leaves.boundingBox())!
    await page.mouse.click(box.x + 30, box.y + 18)
    expect(await marked()).toBe('Tue 12 Jan')
    await page.waitForTimeout(600)
    await page.mouse.click(box.x + 30, box.y + 18)
    expect(await marked()).toBe('')
    // The same for a time.
    const time = ground.getByLabel('Arrives at')
    await time.focus()
    await page.keyboard.type('4 pm')
    await page.keyboard.press('Enter')
    await page.keyboard.type('5 pm')
    await page.keyboard.press('Enter')
    expect(await time.inputValue()).toBe('5:00 pm')
  })

  on('computer', 'dayfield', 'the calendar opens in place, Escape goes back one step at a time', async ({ page, ground, cursor }) => {
    const arrives = ground.getByLabel('Arrives', { exact: true }).first()
    const leaves = ground.getByLabel('Leaves', { exact: true }).first()
    const both = async () => [await arrives.inputValue(), await leaves.inputValue()]
    await arrives.fill('11 jan')
    await leaves.fill('13 jan')
    await arrives.click()
    await soon(() => ground.locator(at(1, 11)).count()).toBe(1)
    await keys(page, 'ArrowDown')
    await soon(cursor).toMatch(/^Monday 11 January 2027/)
    await keys(page, 'ArrowDown', 'Enter')
    await soon(both).toEqual(['Mon 18 Jan', 'Wed 20 Jan'])
    await keys(page, 'Escape')
    await soon(both).toEqual(['Mon 11 Jan', 'Wed 13 Jan'])
    expect(await ground.locator(at(1, 11)).count()).toBe(1)
    await keys(page, 'Escape')
    await soon(() => ground.locator('[data-day]').count()).toBe(0)
    expect(await both()).toEqual(['Mon 11 Jan', 'Wed 13 Jan'])
    await soon(cursor).toBe('Arrives')
  })

  on('phone', 'dayfield', 'with a finger the page stays where it is', async ({ page, ground, press, wait }) => {
    const arrives = ground.getByLabel('Arrives', { exact: true }).first()
    await arrives.scrollIntoViewIfNeeded()
    await press(arrives)
    await wait(500)
    const days = [ground.locator(at(1, 4)).first(), ground.locator(at(1, 6)).first()]
    await days[0]!.scrollIntoViewIfNeeded()
    await still(days[0]!)
    const y = await page.evaluate(() => scrollY)
    // With the bare finger: Playwright would scroll by itself.
    for (const day of days) {
      const box = (await day.boundingBox())!
      await page.touchscreen.tap(box.x + 20, box.y + 20)
      await wait(100)
      expect(await page.evaluate(() => scrollY)).toBe(y)
    }
    await soon(() => ground.locator('[id$=says]').first().innerText()).toBe('Mon 4 to Wed 6 Jan, 2 nights')
    await wait(400)
    expect(await page.evaluate(() => scrollY)).toBe(y)
  })
})

describe('TimeField', () => {
  on('computer', 'dayfield', 'a time in any words, and a question when it can be two', async ({ page, ground }) => {
    const time = ground.getByLabel('Arrives at')
    for (const [typed, then] of [['15:00', '3:00 pm'], ['half past three', null], ['4 pm', '4:00 pm']] as const) {
      await time.fill(typed)
      if (then) {
        await time.press('Tab')
        await soon(() => time.inputValue()).toBe(then)
      } else {
        await soon(() => ground.getByText('Which one?').isVisible()).toBe(true)
        await ground.getByRole('button', { name: '3:30 pm' }).click()
        await soon(() => time.inputValue()).toBe('3:30 pm')
      }
    }
    await time.fill('soon')
    await page.keyboard.press('Tab')
    expect(await time.inputValue()).toBe('soon')
    await soon(() => time.getAttribute('aria-invalid')).toBe('true')
  })

  on('computer', 'dayfield', 'nothing below jumps while a time is typed', async ({ page, ground, wait }) => {
    await ground.getByLabel('Arrives at').focus()
    // Where the next field stands, in every picture.
    await ground.getByLabel('Woken at').evaluate(e => {
      const seen: number[] = ((window as unknown as { seen: number[] }).seen = [])
      const look = () => (seen.push(Math.round(e.getBoundingClientRect().top)), requestAnimationFrame(look))
      look()
    })
    await page.keyboard.type('15:00', { delay: 90 })
    const way = () => page.evaluate(() => [...new Set((window as unknown as { seen: number[] }).seen)].length)
    expect(await way()).toBe(1)
    await soon(() => ground.getByText('3:00 pm', { exact: true }).isVisible()).toBe(true)
    await wait(300)
  })
})
