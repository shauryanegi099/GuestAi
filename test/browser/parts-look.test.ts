// Every part at once: what a screen reader is told, every width, less motion, and the parts that only show something.
import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from 'playwright-core'
import { describe, expect } from 'vitest'
import { NEXT, on, soon, still, withChrome } from './parts'

withChrome()

/** What the checker finds, in one line each. */
async function faults(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    // Days are called by their whole date and not by the "4" and "$98" on them, and actions by their first line.
    .disableRules('label-content-name-mismatch')
    .analyze()
  return violations.flatMap(v => v.nodes.map(n => `${v.id}: ${n.target.join(' ')} ${n.failureSummary?.split('\n').slice(1, 3).join(' ')}`))
}

describe('Screen readers', () => {
  for (const device of ['computer', 'phone'] as const) {
    on(device, '', 'every part in every state', async ({ page }) => {
      expect(await faults(page)).toEqual([])
    })
    for (const [part, name, role] of [
      ['float', 'More', 'menu'],
      ['float', 'How', 'dialog'],
      ['float', 'A long sheet', 'dialog'],
    ] as const)
      on(device, part, `open: ${name}`, async ({ page, press, count }) => {
        await press(page.getByRole('button', { name, exact: true }).first())
        await soon(() => count(role)).toBeGreaterThan(0)
        await still(page.locator(`[role=${role}]`).first())
        expect(await faults(page)).toEqual([])
      })
    on(device, 'pick', 'open: a long list', async ({ page, press, count }) => {
      await press(page.getByRole(device === 'phone' ? 'button' : 'combobox', { name: /^Room/ }).first())
      await soon(() => count('listbox')).toBe(1)
      await still(page.locator('[role=listbox]'))
      expect(await faults(page)).toEqual([])
    })
    on(device, 'dayfield', 'open: the calendar in its place', async ({ page, ground, press }) => {
      await press(ground.getByRole('button', { name: 'Open the calendar' }).first())
      await soon(() => ground.locator('[data-day]').count()).toBeGreaterThan(20)
      await still(ground.locator('[data-day]').first())
      expect(await faults(page)).toEqual([])
    })
  }
})

describe('Every width', () => {
  on('computer', '', 'nothing makes the page wider than its window, from 320 to 1440', async ({ page, wait }) => {
    for (const width of [320, 390, 600, 721, 820, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await wait(250)
      const out = await page.evaluate(() => {
        const edge = document.documentElement.clientWidth
        const hidden = (e: Element | null): boolean => !!e && (getComputedStyle(e).overflowX !== 'visible' || hidden(e.parentElement))
        const far = [...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > edge + 1 && !hidden(e.parentElement) && !e.closest('.sr'))
        return { more: document.documentElement.scrollWidth - edge, far: far.slice(0, 3).map(e => `${e.tagName} ${e.textContent?.slice(0, 40)}`) }
      })
      expect({ width, ...out }).toEqual({ width, more: 0, far: [] })
    }
  })
})

describe('Less motion', () => {
  on(
    'phone',
    'float',
    'nothing moves for longer than a moment',
    async ({ page, press, wait }) => {
      for (const name of ['More', 'How', 'A short sheet']) {
        await press(page.getByRole('button', { name, exact: true }).first())
        await wait(40)
        const long = await page.evaluate(() => document.getAnimations().filter(a => a.timeline instanceof DocumentTimeline && Number(a.effect?.getComputedTiming().duration) > 1).length)
        expect([name, long]).toEqual([name, 0])
        await wait(700)
        await page.keyboard.press('Escape')
        await wait(500)
      }
    },
    { calm: true },
  )
})

describe('Lines', () => {
  on('computer', 'line', 'one at a time opens in its place, with the keyboard too, and keeps what was typed', async ({ page, ground, cursor, wait }) => {
    const line = (name: string) => ground.getByRole('button', { name: new RegExp(`^${name}`) })
    const open = () => ground.locator('button[aria-expanded=true]').allTextContents()
    await line('Notes').focus()
    await page.keyboard.press('Enter')
    await soon(open).toEqual([expect.stringContaining('Notes')])
    await page.keyboard.press('Tab')
    expect(await cursor()).toBe('Note')
    await page.keyboard.type('Allergic to nuts')
    await wait(400)
    await line('Bill').click()
    await soon(open).toEqual([expect.stringContaining('Bill')])
    await wait(400)
    // What is closed is not in the way of the Tab key.
    for (let i = 0; i < 3; i++) await page.keyboard.press(NEXT)
    expect(await cursor()).toContain('Messages')
    await line('Notes').click()
    await wait(400)
    expect(await ground.getByLabel('Note', { exact: true }).inputValue()).toBe('Allergic to nuts')
  })

  for (const device of ['computer', 'phone'] as const)
    on(
      device,
      'line',
      'the pressed line stays under the finger while the open one above it closes',
      async ({ ground, press, wait }) => {
        const line = (name: string) => ground.getByRole('button', { name: new RegExp(`^${name}`) })
        await press(line('Dates'))
        await wait(500)
        const guest = line('Guest')
        // So far down that the page can go back by as much as closes above.
        await guest.evaluate(e => scrollTo(0, scrollY + e.getBoundingClientRect().top - 200))
        await still(guest)
        const at = (await guest.boundingBox())!.y
        await press(guest)
        for (let i = 0; i < 8; i++) {
          await wait(60)
          expect(Math.abs((await guest.boundingBox())!.y - at)).toBeLessThan(3)
        }
      },
      { long: true },
    )
})

describe('Steps', () => {
  on('computer', 'steps', 'what is done, what is next and what is open is also said in words', async ({ ground }) => {
    const said = () => ground.getByRole('listitem').evaluateAll(all => all.map(e => (e.ariaCurrent === 'step' ? 'here' : e.querySelector('.sr')?.textContent?.trim())))
    expect(await said()).toEqual(['Done:', 'here', 'Still open:', 'Still open:'])
    await ground.getByRole('button', { name: 'Clean 215 next' }).click()
    await soon(said).toEqual(['Done:', 'Done:', 'here', 'Still open:'])
  })
})

describe('Glass, Tube', () => {
  on('computer', 'glass', 'a room changes through every state', async ({ page, ground, wait }) => {
    const change = ground.getByRole('button', { name: 'Change it' })
    // A button that has just appeared does not take the second half of a double click.
    await wait(450)
    for (const state of ['Available', 'Being prepared', 'Closed', 'No room yet', 'Occupied']) {
      await change.click()
      await soon(() => ground.getByRole('status').textContent()).toBe(state)
    }
    // Only a picture: the word beside it says it.
    expect(await page.locator('main svg:not([aria-hidden=true])').count()).toBe(0)
  })
})
