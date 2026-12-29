// One browser and one server for all checks, and what they need to look into the engine.
import { chromium } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {{ width?: number, height?: number, scale?: number, touch?: boolean, said?: string[] }} Size said: collects what the page writes, instead of failing. */

/** The colour of the page, which the bench gives to the stage. @type {[number, number, number]} */
export const PAGE = [246, 244, 243]
/** One of every kind, and one with everything that a hotel can have. */
export const HOTELS = ['six', 'presque', 'corner', 'courtyard', 'tower', 'big', 'straight-5-4-pitched-reception.restaurant.pool.hall']
/** @type {string[]} */
export const failures = []
let part = ''
/** All that fails from now on belongs to this part. @param {string} name */
export const begin = name => void (part = name)
/** @param {unknown} good @param {string} text */
export const must = (good, text) => {
  if (good) return
  failures.push(`${part}: ${text}`)
  console.log(`  FAILED ${text}`)
}

const server = await createServer({ configFile: fileURLToPath(new URL('./vite.config.ts', import.meta.url)), server: { port: 5311, strictPort: false }, logLevel: 'error' })
await server.listen()
const address = server.resolvedUrls?.local[0] ?? 'http://localhost:5311/'
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })

/** @param {string} query @param {Size} [size] */
export async function open(query, { width = 1440, height = 900, scale = 1, touch = false, said } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch })
  const page = await context.newPage()
  page.on('console', m => {
    if (said) said.push(`${m.type()}: ${m.text()}`)
    else if (m.type() === 'error' || m.type() === 'warning') must(false, `${query} says: ${m.text().slice(0, 300)}`)
  })
  page.on('pageerror', e => must(false, `${query} broke: ${e.stack?.slice(0, 400)}`))
  await page.goto(`${address}${query}&bare`)
  await rest(page)
  await page.evaluate(() => {
    // Everything below may look inside the engine. Time can be driven by hand, so that every run is the same.
    const s = /** @type {any} */ (window.lab.stage)
    const gl = s.gl.getContext()
    let now = performance.now()
    const tools = {
      s,
      /** Draws frames without waiting for the screen, until nothing moves. Returns how many it took. @param {number} most @param {number} pause Milliseconds that go by before the first one. */
      run(most = 900, pause = 0) {
        let n = 0
        now = Math.max(now, performance.now(), s.last) + pause
        while (s.raf && n < most) {
          cancelAnimationFrame(s.raf)
          s.raf = 0
          now += 1000 / 60
          s.tick(now)
          n++
        }
        return n
      },
      /** The canvas as bytes, from the bottom up. */
      pixels() {
        const { width, height } = s.canvas
        const out = new Uint8Array(width * height * 4)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, out)
        s.gl.resetState()
        return { width, height, data: out }
      },
      /** A new picture that has come to rest, as bytes. */
      still() {
        s.wake()
        tools.run()
        s.paint('still')
        return tools.pixels()
      },
      /** A picture that has come to rest, with the water and its bubbles as they are at one moment, so that two of them can be compared. */
      calm() {
        s.wake()
        tools.run()
        s.water = 1
        s.stirred = 0
        s.paint('still')
        return tools.pixels()
      },
      /** Rooms that stand inside each other, deeper than so many metres: how many pairs, and the worst one. @param {number} deep @param {number} seen */
      clash(deep = 0.3, seen = 0.3) {
        const axes = (/** @type {number} */ t) => /** @type {const} */ ([[Math.cos(t), -Math.sin(t)], [Math.sin(t), Math.cos(t)]])
        const list = s.rooms.all.filter((/** @type {any} */ r) => r.now.fade > seen)
        let [pairs, worst, who] = [0, 0, '']
        for (let i = 0; i < list.length; i++)
          for (let j = i + 1; j < list.length; j++) {
            const [a, b] = [list[i].now, list[j].now]
            let least = Math.min(a.y + a.high, b.y + b.high) - Math.max(a.y, b.y)
            const [A, B, dx, dz] = [axes(a.turn), axes(b.turn), b.x - a.x, b.z - a.z]
            for (const [ux, uz] of [...A, ...B]) {
              const half = (/** @type {any} */ n, /** @type {typeof A} */ X) => (Math.abs(ux * X[0][0] + uz * X[0][1]) * n.wide + Math.abs(ux * X[1][0] + uz * X[1][1]) * n.deep) / 2
              least = Math.min(least, half(a, A) + half(b, B) - Math.abs(dx * ux + dz * uz))
            }
            if (least <= deep) continue
            pairs++
            if (least > worst) [worst, who] = [least, `${list[i].number} and ${list[j].number}`]
          }
        return { pairs, worst, who }
      },
      /** @param {Uint8Array} a @param {Uint8Array} b */
      differ(a, b) {
        let [sum, most] = [0, 0]
        for (let i = 0; i < a.length; i++) {
          const d = Math.abs(/** @type {number} */ (a[i]) - /** @type {number} */ (b[i]))
          sum += d
          if (d > most) most = d
        }
        return { mean: sum / a.length, most }
      },
    }
    Reflect.set(window, 'tools', tools)
  })
  return page
}
/** @param {Page} page */
export const rest = page => page.waitForFunction(() => window.lab?.stage.resting, null, { timeout: 25000, polling: 50 })
/** @param {Page} page */
export const close = page => page.context().close()
/** The end of all checks. */
export async function stop() {
  await browser.close()
  await server.close()
}
