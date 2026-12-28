// What floats: menus, popovers and sheets.
import type { Locator, Page } from 'playwright-core'
import { describe, expect } from 'vitest'
import { on, soon, still, withChrome, type Look } from './parts'

withChrome()

const keys = async (page: Page, ...all: string[]) => {
  for (const key of all) await page.keyboard.press(key)
}
const place = (what: Locator) => what.evaluate(e => (({ top, bottom, left, right }) => ({ top, bottom, left, right }))(e.getBoundingClientRect()))
/** Buttons do not take a second press within 400 ms. */
const CALM = 450
/** Looks at it in every frame until it is gone. The answer is everything that it showed until then: one line, if nothing changed. */
async function watch(page: Page, role: 'dialog' | 'menu') {
  await page.evaluate(role => {
    const scroller = [...document.querySelectorAll('[role=dialog] *')].find(e => e.scrollHeight > e.clientHeight + 200)
    if (scroller) scroller.scrollTop = 300
    const seen = new Set<string>()
    Object.assign(window, { seen })
    const look = () => {
      const what = document.querySelector<HTMLElement>(`[role=${role}]`)
      if (what) seen.add(`${what.offsetWidth} x ${what.offsetHeight}, scrolled ${scroller?.scrollTop}: ${what.textContent}`)
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }, role)
  return async () => {
    await soon(() => page.locator(`[role=${role}]`).count()).toBe(0)
    return page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])
  }
}

describe('Whatever floats', () => {
  for (const device of ['computer', 'phone'] as const)
    on(device, 'float', 'a double click opens it and does not close it again', async ({ page, cursor, count, wait }) => {
      for (const name of ['More', 'How', 'A short sheet', 'A long sheet']) {
        const button = page.getByRole('button', { name, exact: true }).first()
        const box = (await button.boundingBox())!
        const press = () => (device === 'phone' ? page.touchscreen.tap : page.mouse.click).call(device === 'phone' ? page.touchscreen : page.mouse, box.x + 20, box.y + 15)
        await press()
        await wait(90)
        await press()
        await wait(900)
        expect(await count(name === 'More' ? 'menu' : 'dialog'), name).toBe(1)
        await page.keyboard.press('Escape')
        await soon(cursor).toBe(name)
        await wait(CALM)
      }
    })

  // The page forgets at once what it was about, and has nothing to show any more.
  for (const device of ['computer', 'phone'] as const)
    on(device, 'float', 'on its way out it shows what it showed until then, and as large', async ({ page, ground, press, count, wait }) => {
      for (const name of ['A long sheet', 'Callum Reid']) {
        await press(ground.getByRole('button', { name }))
        await soon(() => count('dialog')).toBe(1)
        await still(page.getByRole('dialog'))
        await wait(CALM)
        const seen = await watch(page, 'dialog')
        await page.keyboard.press('Escape')
        expect(await seen()).toEqual([expect.stringMatching(name === 'Callum Reid' ? /Fri 25 to Sun 27 Dec/ : /scrolled 300: .*Line 40 of/)])
        await wait(CALM)
      }
    })
})

describe('Menu', () => {
  const more = (l: Look) => l.page.getByRole('button', { name: 'More', exact: true }).first()
  const did = (l: Look) => () => l.ground.getByRole('status').first().textContent()

  on('computer', 'float', 'a menu with the keys: opens, finds by letters, and gives the cursor back', async l => {
    const { page, cursor, count, wait } = l
    await more(l).focus()
    for (const key of ['Enter', ' ', 'ArrowDown']) {
      await page.keyboard.press(key)
      await soon(() => count('menu')).toBe(1)
      await soon(cursor).toMatch(/^Change dates/)
      await page.keyboard.press('Escape')
      await soon(() => count('menu')).toBe(0)
      await soon(cursor).toBe('More')
      await wait(CALM)
    }
    await page.keyboard.press('Enter')
    await soon(cursor).toMatch(/^Change dates/)
    await page.keyboard.type('und')
    await soon(cursor).toMatch(/^Undo/)
    await page.keyboard.press('Enter')
    await soon(did(l)).toBe('Undo')
    await soon(cursor).toBe('More')
  })

  on('computer', 'float', 'holding Enter opens a menu and chooses nothing in it', async l => {
    await more(l).focus()
    for (let i = 0; i < 15; i++) {
      await l.page.keyboard.down('Enter')
      await l.wait(33)
    }
    await l.page.keyboard.up('Enter')
    expect(await did(l)()).toBe('Nothing yet')
    expect(await l.count('menu')).toBe(1)
  })

  on('computer', 'float', 'what cannot be done says why and does nothing, a page is a real link', async l => {
    await more(l).click()
    const dead = l.page.getByRole('menuitem', { name: 'Cancel booking' })
    expect(await dead.textContent()).toContain('They are here already. Check them out instead.')
    await dead.click({ force: true })
    await l.wait(200)
    expect([await l.count('menu'), await did(l)()]).toEqual([1, 'Nothing yet'])
    expect(await l.page.locator('a[role=menuitem]').getAttribute('href')).toBe('/parts?only=float')
    expect(await l.page.locator('[role=menuitem][aria-current]').count()).toBe(1)
  })

  on('computer', 'float', 'what is chosen changes the list, but not while it leaves', async ({ page, ground, press, wait }) => {
    const [button, rooms] = [ground.getByRole('button', { name: 'More', exact: true }), page.getByRole('menuitem', { name: 'Other rooms' })]
    await press(button)
    await still(rooms)
    const seen = await watch(page, 'menu')
    await press(rooms)
    expect(await seen()).toEqual([expect.stringContaining('Six are free for the whole stay')])
    await wait(CALM)
    await press(button)
    await soon(() => rooms.textContent()).toBe('Other rooms')
  })

  on('computer', 'float', 'a press beside it closes it and presses nothing else', async l => {
    await more(l).click()
    await soon(() => l.count('menu')).toBe(1)
    const box = (await l.page.getByRole('button', { name: 'A short sheet' }).nth(1).boundingBox())!
    await l.page.mouse.click(box.x + 20, box.y + 10)
    await soon(() => l.count('menu')).toBe(0)
    await l.wait(300)
    expect(await l.count('dialog')).toBe(0)
  })

  on('computer', 'float', 'a long list stays inside the window', async l => {
    await l.page.getByRole('button', { name: 'Pages' }).first().click()
    await l.wait(400)
    const { top, bottom } = await place(l.page.locator('[role=menu]'))
    expect(top).toBeGreaterThanOrEqual(0)
    expect(bottom).toBeLessThanOrEqual(900)
    await l.page.keyboard.press('End')
    await soon(l.cursor).toBe('Page 30')
    expect((await place(l.page.getByRole('menuitem', { name: 'Page 30' }))).bottom).toBeLessThanOrEqual(900)
  })
})

describe('Popover', () => {
  on('computer', 'float', 'it has a name, keeps the cursor inside, and gives it back', async ({ page, cursor, count }) => {
    const how = page.getByRole('button', { name: 'How', exact: true }).first()
    await how.click()
    await soon(() => page.getByRole('dialog', { name: 'How this was done' }).count()).toBe(1)
    await keys(page, 'Tab')
    await soon(cursor).toBe('Good')
    await keys(page, 'Enter')
    await soon(() => count('dialog')).toBe(0)
    await soon(cursor).toBe('How')
  })

  on(
    'computer',
    'float',
    'above what opened it, also on a page that is longer than the window',
    async ({ page, wait }) => {
      // React Aria measures from the window. When the body had a position, everything stood too low.
      await page.evaluate(() => scrollTo(0, 60))
      const callum = page.getByRole('button', { name: 'Callum Reid' }).first()
      await callum.click()
      await wait(450)
      const [button, pop] = [await place(callum), await place(page.getByRole('dialog'))]
      expect(Math.abs(button.top - pop.bottom - 8)).toBeLessThan(2)
      await callum.click({ force: true })
      await soon(() => page.getByRole('dialog').count()).toBe(0)
    },
    { long: true },
  )

  for (const device of ['computer', 'phone'] as const)
    on(device, 'float', 'a calendar in it has room for all of its days, and a day closes it', async ({ page, ground, press, cursor, count }) => {
      await press(ground.getByRole('button', { name: 'Go to a date' }))
      const dialog = page.getByRole('dialog')
      await still(dialog)
      const months = dialog.getByRole('grid')
      expect(await months.count()).toBe(device === 'phone' ? 1 : 2)
      const [first, last, around] = await Promise.all([months.first(), months.last(), dialog].map(place))
      expect(last!.top).toBe(first!.top)
      expect((first!.right - first!.left) / 7).toBeGreaterThan(38)
      expect(around!.left).toBeGreaterThanOrEqual(12)
      expect(around!.right).toBeLessThanOrEqual(page.viewportSize()!.width - 12)
      await press(dialog.getByRole('button', { name: /^Tuesday 29 December 2026/ }))
      await soon(() => count('dialog')).toBe(0)
      await soon(cursor).toBe('Go to a date')
      expect(await ground.locator('p[role=status]').textContent()).toBe('Tuesday 29 December 2026')
    })

  on('computer', 'float', 'a button that cannot do it now says why, above itself', async ({ page, wait }) => {
    const button = page.getByRole('button', { name: 'Check in' }).first()
    await button.click({ force: true })
    await wait(300)
    const why = page.getByText('Room 204 is not ready yet. Lena is in it, about 12 more minutes.').last()
    expect(await why.isVisible()).toBe(true)
    expect((await place(why)).bottom).toBeLessThanOrEqual((await place(button)).top)
  })
})

describe('Sheet', () => {
  for (const device of ['computer', 'phone'] as const) {
    on(
      device,
      'float',
      'a sheet keeps what was typed, however it is closed, and the page behind it stays still',
      async ({ page, press, cursor, count, wait }) => {
        const opener = page.getByRole('button', { name: 'A short sheet' }).first()
        const name = page.getByRole('dialog').getByLabel('Guest name')
        await page.evaluate(() => scrollTo(0, 40))
        await opener.scrollIntoViewIfNeeded()
        const y = await page.evaluate(() => scrollY)
        expect(y).toBeGreaterThan(0)
        const ways: (() => Promise<unknown>)[] = [
          () => page.keyboard.press('Escape'),
          () => press(page.getByRole('button', { name: 'Close' })),
          () => (device === 'phone' ? page.touchscreen.tap(200, 60) : page.mouse.click(200, 460)),
        ]
        for (const [i, close] of ways.entries()) {
          await press(opener)
          await soon(() => page.getByRole('dialog', { name: 'Who is it?' }).count()).toBe(1)
          await soon(cursor).toBe('Guest name')
          await still(page.getByRole('dialog'))
          expect(await page.evaluate(() => scrollY)).toBe(y)
          if (i === 0) await name.fill('Callum')
          else expect(await name.inputValue()).toBe('Callum')
          await close()
          await soon(() => count('dialog')).toBe(0)
          await soon(cursor).toBe('A short sheet')
          await wait(CALM)
        }
      },
      { long: true },
    )

    on(device, 'float', 'the cursor starts at the dark button, never at Close, and a menu in it closes alone', async ({ page, press, cursor, count, wait }) => {
      await press(page.getByRole('button', { name: 'A long sheet' }).first())
      await soon(cursor).toBe('Done')
      await wait(CALM)
      await press(page.getByRole('dialog').getByRole('button', { name: 'More' }))
      await soon(() => count('menu')).toBe(1)
      await wait(300)
      await page.keyboard.press('Escape')
      await soon(() => count('menu')).toBe(0)
      expect(await count('dialog')).toBe(1)
      await soon(cursor).toBe('More')
    })
  }

  on(
    'phone',
    'float',
    'letters typed before it is up do not move the page behind it',
    async ({ page, slow, press, cursor, count }) => {
      await slow()
      await page.evaluate(() => scrollTo(0, 40))
      await press(page.getByRole('button', { name: 'A short sheet' }).first())
      await soon(cursor).toBe('Guest name')
      await page.keyboard.type('Cal')
      await soon(async () => Math.round((await place(page.getByRole('dialog'))).bottom)).toBe(844)
      expect(await page.getByRole('dialog').getByLabel('Guest name').inputValue()).toBe('Cal')
      await page.keyboard.press('Escape')
      await soon(() => count('dialog')).toBe(0)
      expect(await page.evaluate(() => scrollY)).toBe(40)
    },
    { long: true },
  )

  on('phone', 'float', 'it stays when the browser says for a moment, while it rises, that it cannot be seen', async ({ page, press, count, wait }) => {
    // A busy Safari does this by itself.
    await page.evaluate(() => {
      const Own = IntersectionObserver
      window.IntersectionObserver = class extends Own {
        constructor(tell: IntersectionObserverCallback, how?: IntersectionObserverInit) {
          let told = false
          super((entries, me) => {
            tell(entries, me)
            if (told || !entries[0]!.isIntersecting) return
            told = true
            for (const intersectionRatio of [0.1, 0]) tell([{ intersectionRatio } as IntersectionObserverEntry], me)
          }, how)
        }
      }
    })
    for (const name of ['A short sheet', 'A long sheet']) {
      await press(page.getByRole('button', { name }).first())
      await soon(() => count('dialog')).toBe(1)
      await wait(1000)
      expect(Math.round((await place(page.getByRole('dialog'))).bottom)).toBe(844)
      await page.keyboard.press('Escape')
      await soon(() => count('dialog')).toBe(0)
      await wait(CALM)
    }
  })

  on(
    'phone',
    'float',
    'while it waits for the keyboard, a press beside it closes it and presses nothing under it',
    async ({ page, count, cursor, wait }) => {
      const button = page.getByRole('button', { name: 'A short sheet' }).first()
      const box = (await button.boundingBox())!
      const link = (await page.getByRole('link', { name: 'Choice, Checks, Switch' }).boundingBox())!
      for (const pause of [0, 150, 480, 560, 620]) {
        await page.touchscreen.tap(box.x + 20, box.y + 20)
        await wait(pause)
        await page.touchscreen.tap(link.x + 20, link.y + 10)
        await soon(() => page.locator('[data-sheet-scroll]').count()).toBe(0)
        await soon(cursor).toBe('A short sheet')
        await wait(CALM)
      }
      expect(page.url()).toContain('only=float')
      expect(await count('dialog')).toBe(0)
    },
  )

  on('phone', 'float', 'a finger pulls it down: a little brings it back, further or faster closes it', async ({ page, context, press, count, wait }) => {
    const cdp = await context.newCDPSession(page)
    const pull = (yDistance: number, speed: number, fling: boolean) => cdp.send('Input.synthesizeScrollGesture', { x: 200, y: 640, yDistance, speed, gestureSourceType: 'touch', preventFling: !fling })
    const open = async () => {
      await press(page.getByRole('button', { name: 'A short sheet' }).first())
      await soon(() => count('dialog')).toBe(1)
      await wait(900)
      return (await place(page.getByRole('dialog'))).top
    }
    const top = await open()
    await pull(60, 900, false)
    await wait(900)
    expect(Math.abs((await place(page.getByRole('dialog'))).top - top)).toBeLessThan(2)
    await pull(190, 900, false)
    await soon(() => count('dialog')).toBe(0)
    await wait(CALM)
    await open()
    await pull(90, 1200, true)
    await soon(() => count('dialog')).toBe(0)
    expect(await page.evaluate(() => scrollY)).toBe(0)
  }, { fingers: true })

  on('phone', 'float', 'with "reduce motion" it is there at once', async ({ page, press, wait }) => {
    await press(page.getByRole('button', { name: 'A short sheet' }).first())
    await page.getByRole('dialog').waitFor()
    await wait(60)
    const first = (await place(page.getByRole('dialog'))).top
    await wait(500)
    expect((await place(page.getByRole('dialog'))).top).toBeCloseTo(first, 0)
  }, { calm: true })

  // The short one has a field with the cursor, so on a phone it waits for the keyboard. The page answers the press at once with its dimmed layer.
  for (const name of ['A short sheet', 'A long sheet'])
    on('phone', 'float', `with "reduce motion" nobody sees it on its way: ${name}`, async ({ page, press, count }) => {
      const places = page.evaluate(
        () =>
          new Promise<number[]>(done => {
            const seen: number[] = []
            let there = 0
            const look = (now: number) => {
              const top = document.querySelector('[role=dialog]')?.getBoundingClientRect().top
              if (top !== undefined && Math.round(top) !== seen.at(-1)) seen.push(Math.round(top))
              if (top !== undefined && top < innerHeight) there ||= now
              if (there && now - there > 500) done(seen)
              else requestAnimationFrame(look)
            }
            requestAnimationFrame(look)
          }),
      )
      await press(page.getByRole('button', { name }).first())
      const [there, ...before] = (await places).reverse()
      expect(there).toBeLessThan(844)
      expect(before.filter(top => top < 844)).toEqual([])
      await press(page.getByRole('button', { name: 'Close' }))
      await soon(() => count('dialog')).toBe(0)
    }, { calm: true })
})
