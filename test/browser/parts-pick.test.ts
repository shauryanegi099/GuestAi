// Pick, alone and in a form in a sheet, together with the days and the amounts.
import type { Locator, Page } from 'playwright-core'
import { describe, expect } from 'vitest'
import { on, soon, still, withChrome, type Look } from './parts'

withChrome()

const keys = async (page: Page, ...all: string[]) => {
  for (const key of all) await page.keyboard.press(key)
}
const place = (what: Locator) => what.evaluate(e => (({ top, bottom, left, right }) => ({ top, bottom, left, right }))(e.getBoundingClientRect()))

describe('Pick', () => {
  const pick = ({ page }: Look, name: string) => page.getByRole('combobox', { name }).first()

  on('computer', 'pick', 'whoever knows the list by heart never waits for it', async l => {
    const { page, cursor, marked, count } = l
    const [country, zone, room] = [pick(l, 'Country'), pick(l, 'Time zone'), pick(l, 'Room')]
    await country.focus()
    await page.keyboard.type('ger')
    await keys(page, 'Tab')
    expect(await country.inputValue()).toBe('Germany')
    await soon(cursor).toBe('Time zone')
    // In Firefox every letter once took the place of the one before, and in WebKit Backspace left the page.
    await page.keyboard.type('york')
    await keys(page, 'Backspace')
    await page.keyboard.type('k')
    await keys(page, 'Enter')
    expect(await zone.inputValue()).toBe('New York')
    await soon(async () => [await marked(), await count('listbox')]).toEqual(['New York', 0])
    await page.keyboard.type('zzz')
    await keys(page, 'Enter')
    await soon(() => page.getByText('Nothing found for "zzz".').count()).toBe(1)
    await keys(page, 'Escape')
    expect(await zone.inputValue()).toBe('New York')
    await keys(page, 'Tab', 'ArrowDown', 'ArrowDown', 'Enter')
    expect(await room.inputValue()).toBe('209')
    await keys(page, 'ArrowDown', 'End', 'Escape')
    expect(await room.inputValue()).toBe('209')
  })

  on('computer', 'pick', 'only one is left, or its whole name is there: leaving takes it. Otherwise the old one comes back', async l => {
    const country = pick(l, 'Country')
    const leave = () => l.page.getByRole('heading', { name: 'Parts' }).click()
    for (const [typed, then] of [['germ', 'Germany'], ['i', 'Germany'], ['curacao', 'Curaçao'], ['', 'Curaçao']] as const) {
      await country.click()
      await country.fill(typed)
      await leave()
      await soon(() => country.inputValue()).toBe(then)
      await soon(() => l.count('listbox')).toBe(0)
    }
  })

  on('computer', 'pick', 'a press on it always opens the list and marks its text, however often', async l => {
    const { page, marked, count, wait } = l
    const zone = pick(l, 'Time zone')
    for (const [typed, then] of [['paris', 'Paris'], ['tok', 'Tokyo'], ['lisb', 'Lisbon']] as const) {
      await zone.click()
      await soon(() => count('listbox')).toBe(1)
      await wait(80)
      expect(await marked()).toBe(await zone.inputValue())
      await page.keyboard.type(typed)
      await keys(page, 'Enter')
      expect(await zone.inputValue()).toBe(then)
      await soon(() => count('listbox')).toBe(0)
    }
    // With the list open, a press puts the cursor between the letters, as everywhere.
    await zone.click()
    await wait(80)
    const box = (await zone.boundingBox())!
    await page.mouse.click(box.x + 30, box.y + 18)
    await wait(80)
    expect(await marked()).toBe('')
    expect(await count('listbox')).toBe(1)
  })

  on('computer', 'pick', 'it opens with the chosen one in sight, and every key and the mouse mark one line', async l => {
    const { page, count } = l
    const zone = pick(l, 'Time zone')
    const mark = () => page.locator('[data-marked]').evaluateAll(all => all.map(e => e.firstElementChild!.firstChild!.textContent))
    const inSight = () => page.locator('[data-marked]').evaluate(e => (([a, b]) => a!.top >= b!.top && a!.bottom <= b!.bottom)([e, e.closest('[role=listbox]')!].map(x => x.getBoundingClientRect())))
    await zone.click()
    await soon(mark).toEqual(['Lisbon'])
    for (const [key, then] of [['ArrowDown', 'Ljubljana'], ['ArrowUp', 'Lisbon'], ['End', 'UTC'], ['PageUp', 'Nauru'], ['Home', 'Abidjan']] as const) {
      await page.keyboard.press(key)
      if (key !== 'PageUp') await soon(mark).toEqual([then])
      expect(await inSight()).toBe(true)
      expect(await zone.getAttribute('aria-activedescendant')).toBe(await page.locator('[data-marked]').getAttribute('id'))
    }
    // With the bare mouse: Playwright would scroll the page when it misses at first, and the list closes when the page moves.
    const third = page.getByRole('option').nth(2)
    await still(third)
    const box = (await third.boundingBox())!
    await page.mouse.move(box.x + 60, box.y + 90, { steps: 3 })
    await page.mouse.move(box.x + 30, box.y + 10, { steps: 3 })
    await soon(mark).toEqual(['Addis Ababa'])
    await page.mouse.down()
    await page.mouse.up()
    await soon(() => count('listbox')).toBe(0)
    expect(await zone.inputValue()).toBe('Addis Ababa')
    await soon(l.cursor).toBe('Time zone')
  })

  on('computer', 'pick', 'Enter belongs to the page as long as the list is closed', async l => {
    await l.page.evaluate(() => {
      const w = window as unknown as { kept: string[] }
      w.kept = []
      addEventListener('keydown', e => setTimeout(() => w.kept.push(`${e.key} ${e.defaultPrevented}`)), true)
    })
    await pick(l, 'Country').focus()
    await keys(l.page, 'Enter', 'Escape')
    await l.page.keyboard.type('i')
    await keys(l.page, 'Enter')
    await l.wait(50)
    expect(await l.page.evaluate(() => (window as unknown as { kept: string[] }).kept)).toEqual(['Enter false', 'Escape false', 'i false', 'Enter true'])
  })

  on('phone', 'pick', 'on a phone it is a sheet: the chosen one in the middle, a field to find, no keyboard by itself', async ({ page, press, cursor, count, wait }) => {
    const zone = page.getByRole('button', { name: /^Time zone/ }).first()
    await press(zone)
    await wait(1000)
    expect((await place(page.getByRole('dialog', { name: 'Time zone' }))).top).toBeLessThan(40)
    const [list, chosen] = [await place(page.getByRole('listbox')), await place(page.locator('[role=option][aria-selected=true]'))]
    expect(Math.abs((chosen.top + chosen.bottom) / 2 - (list.top + list.bottom) / 2)).toBeLessThan(40)
    expect(await cursor()).not.toBe('Find')
    await press(page.getByRole('combobox', { name: 'Find' }))
    await page.keyboard.type('sao p')
    await soon(() => count('option')).toBe(1)
    await press(page.getByRole('option'))
    await soon(() => count('dialog')).toBe(0)
    await soon(cursor).toBe('Time zone Sao Paulo')
  }, { coarse: true })

  on('computer', 'pick', 'a list that a press has asked for is open at once, and Escape leaves its field there', async ({ page, ground, press, cursor, marked, count }) => {
    await press(ground.getByRole('button', { name: 'Another room' }))
    await soon(async () => [await cursor(), await marked(), await count('listbox')]).toEqual(['Their room', '110', 1])
    await keys(page, 'Escape')
    await soon(() => count('listbox')).toBe(0)
    expect(await cursor()).toBe('Their room')
    await page.keyboard.type('204')
    await keys(page, 'Enter')
    await ground.getByText('They get 204').waitFor()
    expect(await count('listbox')).toBe(0)
  })

  on('phone', 'pick', 'a page may take the field away with the choice: the sheet still goes down softly, and nothing of it stays', async ({ page, ground, press, count }) => {
    const layers = () => page.locator('body > *').count()
    const before = await layers()
    await press(ground.getByRole('button', { name: 'Another room' }))
    await soon(() => count('dialog')).toBe(1)
    await still(page.getByRole('dialog'))
    await page.evaluate(() => {
      const seen: { top: number; chosen?: string }[] = []
      Object.assign(window, { seen })
      const look = () => {
        const sheet = document.querySelector('[role=dialog]')
        if (sheet) seen.push({ top: sheet.getBoundingClientRect().top, chosen: sheet.querySelector('[aria-selected=true]')?.textContent.slice(0, 3) })
        requestAnimationFrame(look)
      }
      look()
    })
    await press(page.getByRole('option', { name: /^204/ }))
    await ground.getByText('They get 204').waitFor()
    await soon(() => count('dialog')).toBe(0)
    const way = (await page.evaluate(() => (window as unknown as { seen: { top: number; chosen?: string }[] }).seen)).filter(({ top }) => top > 40 && top < 840)
    expect(way.length).toBeGreaterThan(2)
    expect(new Set(way.map(w => w.chosen))).toEqual(new Set(['204']))
    expect(way.map(w => w.top)).toEqual(way.map(w => w.top).sort((a, b) => a - b))
    expect(await layers()).toBe(before)
  })

  on('phone', 'pick', 'sheets open and close again and again, and none closes by itself', async ({ page, press, count, wait }) => {
    for (let i = 0; i < 9; i++) {
      await press(page.getByRole('button', { name: [/^Room/, /^Who cleans it/, /^Time zone/][i % 3]! }).first())
      await wait(850)
      expect(await count('dialog')).toBe(1)
      if (i % 2) await page.keyboard.press('Escape')
      else await press(page.getByRole('option').nth(2))
      await soon(() => count('dialog')).toBe(0)
      await wait(150)
    }
  })

  on('tablet', 'pick', 'on a tablet it stands beside the field', async ({ page, press, count, cursor, wait }) => {
    const zone = page.getByRole('button', { name: /^Time zone/ }).first()
    await press(zone)
    await wait(450)
    const [field, pop] = [await place(zone), await place(page.getByRole('dialog', { name: 'Time zone' }))]
    expect(pop.top).toBeGreaterThan(field.bottom)
    expect(pop.top).toBeLessThan(field.bottom + 20)
    await press(page.getByRole('option', { name: 'London' }))
    await soon(() => count('dialog')).toBe(0)
    await soon(cursor).toBe('Time zone London')
  }, { coarse: true })
})

describe('A form in a sheet', () => {
  const open = async ({ page, press }: Look) => {
    await press(page.getByRole('button', { name: 'New booking' }).first())
    const sheet = page.getByRole('dialog', { name: 'New booking' })
    await sheet.waitFor()
    return sheet
  }

  on('computer', 'together', 'a whole booking with the keyboard alone', async l => {
    const { page, count, cursor } = l
    const sheet = await open(l)
    await soon(cursor).toBe('Guest name')
    await page.keyboard.type('Ada Lovelace')
    await keys(page, 'Tab')
    await page.keyboard.type('8 jan')
    await keys(page, 'Tab')
    await page.keyboard.type('10 jan')
    // Past the button of the calendar.
    await keys(page, 'Tab', 'Tab')
    await page.keyboard.type('4 pm')
    await keys(page, 'Tab')
    await page.keyboard.type('20')
    await keys(page, 'ArrowDown', 'Enter', 'Tab')
    await page.keyboard.type('port')
    await soon(() => count('listbox')).toBe(1)
    // One step back is the list and not the sheet.
    await keys(page, 'Escape')
    await soon(() => count('listbox')).toBe(0)
    expect(await sheet.count()).toBe(1)
    await page.keyboard.type('port')
    await keys(page, 'Tab', 'ArrowUp', 'Tab')
    await page.keyboard.type('98')
    const all = ['Guest name', 'Arrives', 'Leaves', 'Comes at', 'Room', 'Country', 'People', 'Each night']
    expect(await Promise.all(all.map(name => sheet.getByLabel(name, { exact: true }).inputValue()))).toEqual(['Ada Lovelace', 'Fri 8 Jan', 'Sun 10 Jan', '4:00 pm', '204', 'Portugal', '3', '98'])
  })

  on('computer', 'together', 'a list opens also right after the sheet was scrolled, and closes when its field moves away', async l => {
    const { page, count, wait } = l
    const sheet = await open(l)
    const last = sheet.getByRole('combobox', { name: 'Who cleans it' })
    // The browser tells of a scroll only a moment later, here after the press.
    await last.evaluate((e: HTMLElement) => {
      const rest = e.closest<HTMLElement>('[class*=rest]')!
      rest.scrollTop = rest.scrollHeight
      e.focus({ preventScroll: true })
      e.click()
    })
    await wait(300)
    expect(await count('listbox')).toBe(1)
    const box = await place(sheet)
    await page.mouse.move(box.left + 60, box.top + 130)
    await page.mouse.wheel(0, -300)
    await soon(() => count('listbox')).toBe(0)
    expect(await sheet.count()).toBe(1)
  })

  on('computer', 'together', 'a press on the page closes the list first, and then the sheet', async l => {
    const { page, count, wait } = l
    const sheet = await open(l)
    await sheet.getByRole('combobox', { name: 'Room' }).click()
    await soon(() => count('listbox')).toBe(1)
    await page.mouse.click(40, 500)
    await soon(() => count('listbox')).toBe(0)
    expect(await sheet.count()).toBe(1)
    await wait(450)
    await page.mouse.click(40, 500)
    await soon(() => sheet.count()).toBe(0)
  })

  on('phone', 'together', 'the days open in their place, and a list is a second sheet above the first', async l => {
    const { page, press, count, cursor, wait } = l
    const sheet = await open(l)
    await still(sheet)
    await press(sheet.getByLabel('Arrives'))
    await press(sheet.getByRole('button', { name: 'Later', exact: true }))
    await wait(450)
    await press(sheet.getByRole('button', { name: 'Friday 8 January 2027' }))
    await press(sheet.getByRole('button', { name: 'Sunday 10 January 2027' }))
    await soon(() => sheet.getByLabel('Leaves').inputValue()).toBe('Sun 10 Jan')
    for (const [close, then] of [
      [() => press(page.getByRole('option', { name: 'Mei' })), 'Mei'],
      [() => page.keyboard.press('Escape'), 'Mei'],
      [() => page.touchscreen.tap(195, 330), 'Mei'],
    ] as const) {
      const who = sheet.getByRole('button', { name: /^Who cleans it/ })
      await press(who)
      await soon(() => count('dialog')).toBe(2)
      await still(page.getByRole('dialog', { name: 'Who cleans it' }))
      await close()
      await soon(() => count('dialog')).toBe(1)
      await soon(cursor).toBe(`Who cleans it ${then}`)
      await wait(450)
    }
    expect(await sheet.getByLabel('Arrives').inputValue()).toBe('Fri 8 Jan')
  })
})
