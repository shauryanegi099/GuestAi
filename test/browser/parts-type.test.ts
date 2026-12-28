// Fields, amounts, choices and days, as somebody uses them.
import { describe, expect } from 'vitest'
import { on, soon, withChrome } from './parts'

withChrome()

describe('Field', () => {
  on('computer', 'field', 'an email stays exactly as it was typed', async ({ page }) => {
    const email = page.getByLabel('Email if you have it').first()
    await email.fill(' ada@hotel.com ')
    // Browsers clean a field of type "email".
    expect(await email.inputValue()).toBe(' ada@hotel.com ')
    expect(await email.getAttribute('inputmode')).toBe('email')
  })

  on('computer', 'field', 'an error is said below the field, and goes as soon as it is right', async ({ page, ground }) => {
    const name = ground.getByLabel('Guest name').first()
    await ground.getByRole('button', { name: 'Show what is missing' }).click()
    expect(await name.getAttribute('aria-invalid')).toBe('true')
    const said = () => name.evaluate(e => e.getAttribute('aria-describedby')?.split(' ').map(id => document.getElementById(id)?.textContent).join(' ') ?? null)
    expect(await said()).toBe('The guest name is missing.')
    await name.fill('Ada Lovelace')
    expect(await name.getAttribute('aria-invalid')).toBe(null)
    expect(await said()).toBe(null)
    await page.keyboard.press('Tab')
    expect(await name.getAttribute('aria-invalid')).toBe(null)
  })

  on('computer', 'field', 'a password can be shown, and the cursor stays where it was', async ({ page, ground, cursor }) => {
    const secret = ground.getByLabel('Password', { exact: true })
    await secret.fill('longer than twelve')
    await secret.evaluate((e: HTMLInputElement) => e.setSelectionRange(6, 6))
    await ground.getByRole('button', { name: 'Show the password' }).click()
    expect(await secret.evaluate((e: HTMLInputElement) => [e.type, e.selectionStart])).toEqual(['text', 6])
    expect(await cursor()).toBe('Password')
    await page.keyboard.type('!')
    expect(await secret.inputValue()).toBe('longer! than twelve')
    await ground.getByRole('button', { name: 'Hide the password' }).click()
    expect(await secret.getAttribute('type')).toBe('password')
  })

  on('computer', 'field', 'locked capitals are said before the password is wrong', async ({ ground }) => {
    const secret = ground.getByLabel('Password', { exact: true })
    const lock = (on: boolean) => secret.evaluate((e, on) => e.dispatchEvent(new KeyboardEvent('keydown', { key: 'A', modifierCapsLock: on, bubbles: true })), on)
    await secret.focus()
    await lock(true)
    await soon(() => ground.getByText('Caps lock is on.').isVisible()).toBe(true)
    await lock(false)
    await soon(() => ground.getByText('Caps lock is on.').isVisible()).toBe(false)
  })

  on('computer', 'field', 'locked capitals are said beside what is wrong', async ({ page, ground }) => {
    const secret = ground.getByLabel('Password', { exact: true })
    await secret.fill('ABC')
    await page.keyboard.press('Tab')
    await soon(() => secret.getAttribute('aria-invalid')).toBe('true')
    await secret.focus()
    await secret.evaluate(e => e.dispatchEvent(new KeyboardEvent('keydown', { key: 'A', modifierCapsLock: true, bubbles: true })))
    await soon(() => ground.getByText(/\. Caps lock is on\.$/).isVisible()).toBe(true)
  })

  on('computer', 'field', 'a note grows with its text, and scrolls only when it is as high as it can be', async ({ page, ground }) => {
    const note = ground.getByLabel('Note', { exact: true })
    const size = () => note.evaluate(e => ({ high: e.clientHeight, more: e.scrollHeight - e.clientHeight }))
    await note.fill('One line')
    const least = await size()
    await note.press('End')
    for (let i = 0; i < 7; i++) {
      await page.keyboard.press('Enter')
      await page.keyboard.type('and another one')
      expect((await size()).more).toBeLessThanOrEqual(1)
    }
    expect((await size()).high).toBeGreaterThan(least.high)
    await note.fill('line\n'.repeat(40))
    const most = await size()
    expect(most.more).toBeGreaterThan(100)
    expect(most.high).toBeLessThan(400)
  })
})

describe('A field that wants the cursor, in a line that opens', () => {
  for (const calm of [false, true])
    on(
      'computer',
      'line',
      `has it at once, each time, and keeps what was typed${calm ? ', with less motion too' : ''}`,
      async ({ page, ground, cursor, wait }) => {
        const line = (name: string) => ground.getByRole('button', { name: new RegExp(`^${name}`) })
        for (const word of ['yes ', 'of course']) {
          await line('Messages').click()
          expect(await cursor()).toBe('Answer')
          await page.keyboard.type(word)
          await wait(400)
          await line('Bill').click()
          await wait(400)
          expect(await cursor()).toContain('Bill')
        }
        await line('Messages').click()
        expect(await ground.getByLabel('Answer').inputValue()).toBe('yes of course')
        await page.keyboard.press('Escape')
        await soon(() => ground.locator('[aria-expanded=true]').count()).toBe(0)
        expect(await cursor()).toContain('Messages')
      },
      { calm },
    )
})

describe('MoneyField, CountField', () => {
  on('computer', 'amount', 'the whole amount is marked when the cursor enters, and a second press puts it between the digits', async ({ page, ground, marked }) => {
    const amount = ground.getByLabel('Amount')
    await amount.click()
    expect(await marked()).toBe('224')
    await page.keyboard.type('100')
    expect(await amount.inputValue()).toBe('100')
    const box = (await amount.boundingBox())!
    await page.mouse.click(box.x + 45, box.y + 18)
    expect(await marked()).toBe('')
    await page.keyboard.press('Tab')
    expect(await marked()).toBe('1248000.50')
  })

  on('computer', 'amount', 'arrows and buttons count, stop at the limits and say why', async ({ page, ground, marked }) => {
    const nights = ground.getByLabel('Nights', { exact: true })
    const [less, more] = [ground.getByRole('button', { name: 'One less, Nights' }), ground.getByRole('button', { name: 'One more, Nights' })]
    await nights.focus()
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    expect([await nights.inputValue(), await marked()]).toEqual(['4', '4'])
    await more.click()
    expect(await nights.inputValue()).toBe('5')
    await nights.fill('1')
    await less.click({ force: true })
    expect(await nights.inputValue()).toBe('1')
    await soon(() => ground.getByText('Nights must be at least 1.').count()).toBe(1)
    await more.click()
    await soon(() => ground.getByText('Nights must be at least 1.').count()).toBe(0)
    // Words are read, too much comes back to the most, and out of nothing comes the least.
    for (const [typed, button, then] of [['three', more, '4'], ['95', less, '90'], ['', more, '1'], ['abc', more, '1']] as const) {
      await nights.fill(typed)
      await button.click()
      expect(await nights.inputValue()).toBe(then)
    }
  })

  on('computer', 'amount', 'a number that cannot be changed stays, whatever is pressed', async ({ ground }) => {
    const sleeps = ground.getByLabel('Sleeps', { exact: true })
    for (const name of ['One more, Sleeps', 'One less, Sleeps']) {
      const button = ground.getByRole('button', { name })
      expect(await button.getAttribute('aria-disabled')).toBe('true')
      await button.click({ force: true, delay: 600 })
      expect(await sleeps.inputValue()).toBe('2')
    }
  })

  on('computer', 'amount', 'a press of a screen reader counts, also after a button was held', async ({ page, ground }) => {
    const nights = ground.getByLabel('Nights', { exact: true })
    const more = ground.getByRole('button', { name: 'One more, Nights' })
    await more.click({ delay: 700 })
    const held = Number(await nights.inputValue())
    expect(held).toBeGreaterThan(2)
    for (const more_ of [1, 2]) {
      await more.evaluate((e: HTMLElement) => e.click())
      expect(await nights.inputValue()).toBe(String(held + more_))
    }
    // Somebody holds it, and another window comes to the front.
    const box = (await more.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await soon(async () => Number(await nights.inputValue()) > held + 2).toBe(true)
    await page.evaluate(() => dispatchEvent(new Event('blur')))
    const stopped = await nights.inputValue()
    await page.waitForTimeout(400)
    expect(await nights.inputValue()).toBe(stopped)
    await page.mouse.up()
  })

  on('computer', 'amount', 'a sentence that comes and goes within one frame leaves nothing behind', async ({ page, ground }) => {
    await ground.getByLabel('Nights', { exact: true }).fill('1')
    const came = await page.evaluate(async () => {
      const press = async (name: string) => {
        document.querySelector<HTMLElement>(`[aria-label="${name}, Nights"]`)!.click()
        for (let i = 0; i < 3; i++) await Promise.resolve()
        return document.body.textContent.includes('Nights must be at least 1.')
      }
      const there = await press('One less')
      await press('One more')
      return there
    })
    expect(came).toBe(true)
    await soon(() => ground.getByText('Nights must be at least 1.').count()).toBe(0)
  })

  for (const device of ['computer', 'phone'] as const)
    on(device, 'amount', 'holding a button goes on, and letting go does not count once more', async ({ page, context, ground, wait }) => {
      const adults = ground.getByLabel('Nights', { exact: true })
      const box = (await ground.getByRole('button', { name: 'One more, Nights' }).boundingBox())!
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      const cdp = device === 'phone' ? await context.newCDPSession(page) : null
      if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
      else {
        await page.mouse.move(at.x, at.y)
        await page.mouse.down()
      }
      await wait(900)
      if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      else await page.mouse.up()
      const then = Number(await adults.inputValue())
      expect(then).toBeGreaterThan(4)
      await wait(500)
      expect(Number(await adults.inputValue())).toBe(then)
    }, { fingers: device === 'phone' })

  on('phone', 'amount', 'the right keys come up, and a button brings up none', async ({ ground, press, cursor }) => {
    expect(await ground.getByLabel('Amount').getAttribute('inputmode')).toBe('decimal')
    expect(await ground.getByLabel('Adults', { exact: true }).getAttribute('inputmode')).toBe('numeric')
    const more = ground.getByRole('button', { name: 'One more, Adults' })
    expect(await more.evaluate(e => Math.min(e.clientWidth, e.clientHeight))).toBeGreaterThanOrEqual(44)
    await press(more)
    expect(await cursor()).toBe('nowhere')
    expect(await ground.getByLabel('Adults', { exact: true }).inputValue()).toBe('3')
  })
})

describe('Choice, Checks, Switch', () => {
  on('computer', 'choice', 'one of several: the words are the button, arrows go on, and what cannot be chosen says why', async ({ page, ground }) => {
    const room = ground.getByRole('radiogroup', { name: 'Which room' })
    const chosen = () => room.locator('input:checked').evaluateAll(l => l.map(e => (e as HTMLInputElement).labels![0]!.textContent))
    await ground.getByRole('button', { name: 'Give them this room' }).click()
    await soon(() => ground.getByText('No room is chosen yet.').count()).toBe(1)
    await room.getByText('118, Two queens').click()
    expect((await chosen())[0]).toMatch(/^118/)
    await page.keyboard.press('ArrowDown')
    expect((await chosen())[0]).toMatch(/^216/)
    // Playwright waits for ever until it can be chosen. People just press.
    await room.getByText('305, Two queens').click({ force: true })
    expect((await chosen())[0]).toMatch(/^216/)
    expect(await room.getByText('Closed until Fri 15 Jan. The shower leaks.').count()).toBe(1)
  })

  on('computer', 'choice', 'on and off with the space bar and by its words', async ({ page, ground }) => {
    const quiet = ground.getByRole('switch', { name: 'Do not disturb' })
    expect(await quiet.isChecked()).toBe(true)
    await quiet.focus()
    await page.keyboard.press(' ')
    expect(await quiet.isChecked()).toBe(false)
    await ground.getByText('Do not disturb').click()
    expect(await quiet.isChecked()).toBe(true)
    const box = ground.getByRole('checkbox', { name: 'Fridays' })
    await ground.getByText('Fridays').click()
    expect(await box.isChecked()).toBe(true)
    await ground.getByText('Guest AI answers messages').click({ force: true })
    expect(await ground.getByRole('switch', { name: 'Guest AI answers messages' }).isChecked()).toBe(false)
  })
})
