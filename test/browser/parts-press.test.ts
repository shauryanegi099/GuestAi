// Many people press everything twice. The second press must do nothing that nobody wanted, and presses that are meant must all count.
import type { Locator, Page } from 'playwright-core'
import { describe, expect } from 'vitest'
import { NEXT, on, soon, still, withChrome } from './parts'

withChrome()

const middle = async (what: Locator) => {
  await what.scrollIntoViewIfNeeded()
  const { x, y, width, height } = (await what.boundingBox())!
  return [x + width / 2, y + height / 2] as const
}
/** The second press does not wait for the answer to the first one, so a busy computer does not turn a double click into two calm ones. */
const twice = async (page: Page, at: readonly [number, number], gap: number, finger = false) => {
  const hit = () => (finger ? page.touchscreen.tap(...at) : page.mouse.click(...at))
  const first = hit()
  await new Promise(done => setTimeout(done, gap))
  await Promise.all([first, hit()])
}
/** What was pressed from now on, in words. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const heard: string[] = []
    document.addEventListener('click', e => heard.push(((e.target as Element).closest('button, [role=option]') ?? (e.target as Element)).textContent.trim()))
    Object.assign(window, { heard })
  })
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: string[] }).heard.splice(0))

describe('A double click', () => {
  on('computer', '', 'opens what opens in its place, and does not close it again', async ({ page, ground, wait }) => {
    const at = (part: string) => page.locator(`#${part} [data-on=ground]`)
    for (const what of [
      at('line').getByRole('button', { name: /^Bill/ }),
      at('dayfield').locator('button[aria-controls]').first(),
      at('days').locator('button[aria-expanded]').first(),
    ]) {
      await twice(page, await middle(what), 130)
      await soon(() => what.getAttribute('aria-expanded')).toBe('true')
      await wait(450)
      expect(await what.getAttribute('aria-expanded')).toBe('true')
    }
    const country = at('pick').getByRole('combobox', { name: 'Country' })
    await twice(page, await middle(at('pick').locator('button[aria-hidden]').first()), 130)
    await wait(300)
    expect(await country.getAttribute('aria-expanded')).toBe('true')
    expect(await ground.count()).toBe(1)
  })

  on('computer', 'days', 'on a month chooses no day', async ({ page, ground, wait }) => {
    const days = ground.getByRole('group').first()
    for (const gap of [120, 280]) {
      await days.locator('button[aria-expanded]').first().click()
      const june = await middle(days.getByRole('button', { name: 'June', exact: true }))
      await wait(450)
      await listen(page)
      await twice(page, june, gap)
      await wait(300)
      expect(await heard(page)).toEqual(['June'])
      expect(await days.locator('button[aria-expanded]').first().textContent()).toContain('June 2027')
    }
  })

  on('computer', 'days', 'on a day counts once, and in a span it means only this day', async ({ page, ground, wait }) => {
    const [stay, span] = [ground.getByRole('group', { name: 'Days of the stay' }), ground.getByRole('group', { name: 'Nights with another price' })]
    const press = async (days: Locator, name: string) => {
      await twice(page, await middle(days.getByRole('button', { name })), 140)
      await wait(450)
      return days.getByRole('status').textContent()
    }
    expect(await press(stay, 'Wednesday 20 January 2027')).toBe('Wed 20 to Fri 22 Jan, 2 nights. Now choose the last day.')
    expect(await press(stay, 'Monday 25 January 2027')).toBe('Wed 20 to Mon 25 Jan, 5 nights.')
    expect(await page.getByText('Leaving must be after arriving.').count()).toBe(0)
    expect(await press(span, 'Monday 28 December 2026')).toBe('Mon 28 Dec, 1 day.')
    await span.getByRole('button', { name: 'Tuesday 29 December 2026' }).click()
    expect(await press(span, 'Thursday 31 December 2026')).toBe('Tue 29 to Thu 31 Dec, 3 days.')
  })

  on('computer', 'pick', 'on a line of a list presses nothing that lies under the list', async ({ page, ground, wait }) => {
    const country = ground.getByRole('combobox', { name: 'Country' })
    for (const gap of [180, 280]) {
      await country.click()
      const line = await middle(page.getByRole('option').nth(3))
      await wait(450)
      await listen(page)
      await twice(page, line, gap)
      await wait(300)
      expect(new Set(await heard(page))).toEqual(new Set(['Germany']))
      expect(await country.inputValue()).toBe('Germany')
      await wait(450)
    }
  })

  on('computer', 'steps', 'on the first of a list does not press the next one, which has moved up', async ({ page, wait }) => {
    await page.evaluate(() => {
      const list = document.createElement('div')
      list.id = 'tasks'
      list.style.cssText = 'position: fixed; inset: 0 auto auto 0; z-index: 9; display: grid; background: #fff'
      for (const room of [101, 102, 103, 104]) {
        const done = document.createElement('button')
        done.textContent = `${room} is ready`
        done.style.cssText = 'height: 44px; width: 200px'
        done.onpointerdown = () => (done.dataset.touched = 'yes')
        done.onclick = () => done.remove()
        list.append(done)
      }
      document.body.append(list)
    })
    const left = () => page.locator('#tasks button').allTextContents()
    await twice(page, [60, 20], 150)
    expect(await left()).toEqual(['102 is ready', '103 is ready', '104 is ready'])
    // Menus open as soon as the mouse goes down, so it may not hear of that either.
    expect(await page.locator('#tasks [data-touched]').count()).toBe(0)
    await wait(450)
    // Calmly pressed at the same place, or quickly at another one, it is meant.
    await page.mouse.click(60, 20)
    expect(await left()).toEqual(['103 is ready', '104 is ready'])
    await page.mouse.click(60, 64)
    expect(await left()).toEqual(['103 is ready'])
  })
})

/** The rule of the pages, in small: when what had the cursor is gone, their next step gets it. */
const goesOn = (page: Page) =>
  page.evaluate(() => {
    const next = document.body.appendChild(document.createElement('button'))
    next.textContent = 'Next step'
    next.onclick = () => document.body.setAttribute('data-next', 'pressed')
    let at: Element | null = null
    let left = Infinity
    document.addEventListener('focusin', e => {
      at = e.target as Element
      left = Infinity
    })
    document.addEventListener('focusout', e => {
      if (e.relatedTarget) at = null
      else left = performance.now()
    })
    new MutationObserver(() => {
      if (!at || at.isConnected) return
      at = null
      if ((left === Infinity || performance.now() - left < 60) && document.activeElement === document.body) next.focus()
    }).observe(document.body, { childList: true, subtree: true })
  })
/** Where the sheet ends. On a phone 844 is the edge of the screen. */
const bottom = (page: Page) => page.getByRole('dialog').evaluate(d => Math.round(d.getBoundingClientRect().bottom))

describe('What is on its way out', () => {
  for (const device of ['computer', 'phone'] as const)
    on(device, 'float', 'does nothing a second time, neither by a double click nor by Enter twice', async ({ page, ground, press, wait, count }) => {
      const did = () => ground.getByRole('status').first().textContent()
      const open = (name: string) => press(ground.getByRole('button', { name, exact: true }).first())
      /** What it did, once nothing floats any more. */
      const then = async () => {
        await soon(async () => (await count('dialog')) + (await count('menu')) + (await page.locator('[data-exiting]').count())).toBe(0)
        await wait(450)
        return did()
      }
      const both = async (what: Locator) => {
        await still(what)
        await wait(450)
        await twice(page, await middle(what), 110, device === 'phone')
        return then()
      }
      // When it is gone, the cursor is on what opened it. The second Enter may not open it again.
      const enter = (gap: number) => async (what: Locator) => {
        await still(what)
        await what.focus()
        const first = page.keyboard.press('Enter')
        await wait(gap)
        await Promise.all([first, page.keyboard.press('Enter')])
        return then()
      }
      const [write, undo, good] = [page.getByRole('button', { name: 'Write it down' }), page.getByRole('menuitem', { name: /^Undo/ }), page.getByRole('button', { name: 'Good' })]
      for (const again of [both, enter(40), enter(250)]) {
        await open('A short sheet')
        await soon(() => page.evaluate(() => document.activeElement?.tagName)).toBe('INPUT')
        await page.keyboard.press('ControlOrMeta+a')
        await page.keyboard.type('Ann')
        expect(await again(write)).toBe('Ann is written down')
        await open('More')
        expect(await again(undo)).toBe('Undo')
        await open('How')
        expect(await again(good)).toBe('Good')
      }
    })

  on('computer', 'line', 'a line that closes sends once, and gives the cursor back to its head, in view', async ({ page, ground, cursor, wait }) => {
    await page.setViewportSize({ width: 1280, height: 240 })
    const [line, send] = [ground.getByRole('button', { name: /^Messages/ }), ground.getByRole('button', { name: 'Send' })]
    const open = async () => {
      await wait(450)
      await line.click()
      await soon(() => page.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA')
      await page.keyboard.type('One\nTwo\nThree\nFour\nFive\nSix\nSeven\nEight')
      await still(send)
    }
    const closed = async (answers: string) => {
      await soon(() => line.getAttribute('aria-expanded')).toBe('false')
      await wait(450)
      await still(line)
      expect([await cursor(), await line.getAttribute('aria-expanded')]).toEqual([`Messages ${answers}`, 'false'])
      expect(Math.round((await line.boundingBox())!.y)).toBeGreaterThanOrEqual(12)
    }
    await open()
    await twice(page, await middle(send), 110)
    await closed('1 answer sent')
    await open()
    await send.focus()
    await page.keyboard.press('Enter')
    await wait(40)
    await page.keyboard.press('Enter')
    await closed('2 answers sent')
  })

  on('computer', 'steps', 'a button that has done its work is gone, and the page goes on with its next step', async ({ page, ground, cursor, wait }) => {
    await goesOn(page)
    for (const name of ['Clean 215 next', 'Take payment']) {
      await ground.getByRole('button', { name }).focus()
      await page.keyboard.press('Enter')
      await soon(cursor).toBe('Next step')
      await wait(450)
    }
  })

  on('computer', 'fold', 'a question answered with Enter in its field counts once, and the page goes on with its next step', async ({ page, ground, cursor, wait }) => {
    await goesOn(page)
    const ask = ground.getByRole('button', { name: 'Another price' })
    for (const [i, gap] of [40, 120, 220].entries()) {
      await ask.focus()
      await page.keyboard.press('Enter')
      await soon(cursor).toBe('Price for a night')
      await wait(450)
      const first = page.keyboard.press('Enter')
      await wait(gap)
      await Promise.all([first, page.keyboard.press('Enter')])
      await soon(cursor).toBe('Next step')
      await wait(450)
      expect(await ground.getByText(/^Answered/).textContent()).toBe(['Answered 1 time', 'Answered 2 times', 'Answered 3 times'][i])
      // Neither the second Enter pressed it, nor the end of the first one: browsers finish a press on whatever has the cursor by then.
      expect(await page.locator('body').getAttribute('data-next')).toBeNull()
    }
  })

  on('computer', 'fold', 'what is gone answers nobody and no longer changes: only its picture folds away', async ({ page, ground, cursor, wait }) => {
    await ground.getByRole('button', { name: 'Another price' }).click()
    await soon(cursor).toBe('Price for a night')
    // It takes the place of the 129 that stands there.
    await page.keyboard.type('240')
    await wait(450)
    await page.evaluate(() => {
      const field = document.activeElement as HTMLInputElement
      const fold = field.closest<HTMLElement>('[class*=fold]')!
      const seen: unknown[] = []
      Object.assign(window, { seen })
      const look = () => {
        const now = fold.querySelector('input')
        seen.push({ alive: field.isConnected, shows: now?.value ?? null, reached: !!now && !now.closest('[inert]'), high: fold.offsetHeight })
        requestAnimationFrame(look)
      }
      look()
    })
    await page.keyboard.press('Enter')
    await wait(600)
    // This page has no next step for it.
    expect(await cursor()).toBe('Another price')
    type Seen = { alive: boolean; shows: string | null; reached: boolean; high: number }
    const after = (await page.evaluate(() => (window as unknown as { seen: Seen[] }).seen)).filter(x => !x.alive)
    const folding = after.filter(x => x.high > 0)
    expect(folding.length).toBeGreaterThan(3)
    expect(folding.every((x, i) => x.shows === '240' && !x.reached && x.high <= (folding[i - 1]?.high ?? Infinity))).toBe(true)
    expect(after.at(-1)).toEqual({ alive: false, shows: null, reached: false, high: 0 })
    // It opens again with what it holds, and once.
    await ground.getByRole('button', { name: 'Another price' }).click()
    await soon(cursor).toBe('Price for a night')
    expect(await ground.locator('input').evaluateAll(all => all.map(x => (x as HTMLInputElement).value))).toEqual(['240'])
  })

  on('computer', 'fold', 'what only folds away gives the cursor back to the button that opened it', async ({ page, ground, cursor }) => {
    const open = ground.getByRole('button', { name: 'Remove their details' })
    await open.focus()
    await page.keyboard.press('Enter')
    await soon(() => open.getAttribute('aria-expanded')).toBe('true')
    for (const then of ['Remove for good', 'Keep them']) {
      await page.keyboard.press(NEXT)
      await soon(cursor).toBe(then)
    }
    await page.keyboard.press('Enter')
    await soon(cursor).toBe('Remove their details')
    expect(await open.getAttribute('aria-expanded')).toBe('false')
  })

  on('computer', 'dayfield', 'a calendar that closes gives the cursor to its button', async ({ page, ground, cursor, wait }) => {
    const [button, day] = [ground.locator('button[aria-controls]').first(), ground.locator('[data-day][tabindex="0"]').first()]
    if ((await button.getAttribute('aria-expanded')) === 'false') await button.click()
    await still(day)
    await day.focus()
    await wait(450)
    await button.click()
    await soon(cursor).toBe('Open the calendar')
    // Open again with the mouse, and Escape closes it: also in Safari, which gives no cursor to a button that is pressed.
    await wait(450)
    await page.evaluate(() => (document.activeElement as HTMLElement).blur())
    await button.click()
    await soon(cursor).toBe('Close the calendar')
    await page.keyboard.press('Escape')
    await soon(() => button.getAttribute('aria-expanded')).toBe('false')
  })

  on('phone', 'float', 'takes no more letters, and the page behind it stays where it is', async ({ page, press, cursor, wait, count }) => {
    await page.evaluate(() => scrollTo(0, 40))
    const button = page.getByRole('button', { name: 'A short sheet' }).first()
    for (const pause of [0, 60, 120]) {
      await press(button)
      await soon(() => bottom(page)).toBe(844)
      await page.keyboard.press('Escape')
      await wait(pause)
      await page.keyboard.type('Bo')
      await soon(() => count('dialog')).toBe(0)
      await soon(cursor).toBe('A short sheet')
      expect(await page.evaluate(() => scrollY)).toBe(40)
      await wait(450)
    }
    await press(button)
    expect(await page.getByLabel('Guest name').inputValue()).toBe('')
  }, { long: true })

  on('phone', 'float', 'gets there, whatever is typed on its way up', async ({ page, press, cursor, wait, count }) => {
    const button = page.getByRole('button', { name: 'A short sheet' }).first()
    // The second time it opens is not like the first one: Safari then lost it below the screen.
    for (const pause of [0, 0, 100, 250]) {
      await press(button)
      await soon(cursor).toBe('Guest name')
      await wait(pause)
      await page.keyboard.type('Cal')
      await soon(() => bottom(page)).toBe(844)
      await page.keyboard.press('Escape')
      await soon(() => count('dialog')).toBe(0)
      await wait(450)
      // A letter and Escape at once.
      await press(button)
      await soon(cursor).toBe('Guest name')
      await page.keyboard.type('x')
      await page.keyboard.press('Escape')
      await soon(() => count('dialog')).toBe(0)
      await soon(cursor).toBe('A short sheet')
      await wait(450)
    }
  }, { long: true })
})

describe('Quick presses that are meant', () => {
  on('computer', 'line', 'a key that is held down presses once', async ({ page, ground, wait }) => {
    const line = ground.getByRole('button', { name: /^Dates/ })
    await line.focus()
    for (let i = 0; i < 9; i++) {
      await page.keyboard.down('Enter')
      await wait(100)
    }
    await page.keyboard.up('Enter')
    expect(await line.getAttribute('aria-expanded')).toBe('true')
  })

  on('computer', 'line', 'Enter on one line and at once on the next one opens the next one', async ({ page, ground }) => {
    await ground.getByRole('button', { name: /^Dates/ }).focus()
    for (const key of ['Enter', NEXT, 'Enter']) await page.keyboard.press(key)
    await soon(() => ground.getByRole('button', { expanded: true }).allTextContents()).toEqual([expect.stringContaining('Bill')])
  })

  on('computer', 'fold', 'Enter from field to field goes on each time, and the button after the last one waits for a calm press', async ({ page, wait }) => {
    await page.evaluate(() => {
      const form = document.body.appendChild(document.createElement('div'))
      form.innerHTML = '<input aria-label="One"><input aria-label="Two"><input aria-label="Three"><button>Book it</button>'
      const all = [...form.querySelectorAll<HTMLElement>('input, button')]
      form.onkeydown = e => {
        if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return
        e.preventDefault()
        all[all.indexOf(e.target) + 1]!.focus()
      }
      all.at(-1)!.onclick = () => (form.dataset.booked = String(Number(form.dataset.booked ?? 0) + 1))
    })
    const booked = () => page.locator('[data-booked]').getAttribute('data-booked')
    await page.getByLabel('One').focus()
    for (const key of ['Enter', 'Enter', 'Enter']) await page.keyboard.press(key)
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Book it')
    for (const key of ['Enter', 'Enter', 'Space']) await page.keyboard.press(key)
    expect(await page.locator('[data-booked]').count()).toBe(0)
    await wait(450)
    await page.keyboard.press('Enter')
    expect(await booked()).toBe('1')
    // Whoever goes there by themselves means it, however quick they are.
    await page.getByLabel('Three').focus()
    for (const key of ['a', NEXT, 'Enter']) await page.keyboard.press(key)
    expect(await booked()).toBe('2')
  })

  on('computer', 'choice', 'an arrow to the next choice and at once Enter: the page hears it', async ({ page, ground }) => {
    await page.evaluate(() => document.addEventListener('keydown', e => e.key === 'Enter' && document.body.setAttribute('data-heard', '')))
    const all = ground.getByRole('radiogroup').first().getByRole('radio')
    await all.first().focus()
    for (const key of ['Space', 'ArrowDown', 'Enter']) await page.keyboard.press(key)
    expect(await all.nth(1).isChecked()).toBe(true)
    expect(await page.locator('body[data-heard]').count()).toBe(1)
  })

  on('computer', 'amount', 'all count, one after the other', async ({ page, ground }) => {
    const more = await middle(ground.getByRole('button', { name: 'One more, Nights' }))
    const nights = ground.getByLabel('Nights', { exact: true })
    const was = Number(await nights.inputValue())
    for (let i = 0; i < 6; i++) await page.mouse.click(...more, { delay: 20 })
    expect(Number(await nights.inputValue())).toBe(was + 6)
  })

  on('phone', 'choice', 'by their words: each press on a switch turns it', async ({ page, ground }) => {
    const quiet = ground.getByRole('switch', { name: 'Do not disturb' })
    const words = await middle(ground.getByText('Do not disturb'))
    for (const then of [false, true, false]) {
      await page.touchscreen.tap(...words)
      expect(await quiet.isChecked()).toBe(then)
    }
  })
})
