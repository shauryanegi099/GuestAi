// Takes pictures of the bench. node lab/snap.mjs "out.png" "?query" [width] [height] [scale] [x,y,w,h] [script] and again for more pictures, separated by --
import { chromium } from 'playwright-core'
const jobs = process.argv.slice(2).join('\u0000').split('\u0000--\u0000').map(j => j.split('\u0000'))
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  for (const [out = 'out.png', query = '', width = '1440', height = '900', scale = '1', clip = '', js = ''] of jobs) {
    const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) }, deviceScaleFactor: Number(scale) })
    const said = new Map()
    page.on('console', m => {
      if (m.type() !== 'error' && m.type() !== 'warning') return
      const t = m.text().replace(/0x[0-9a-f]+/g, '').slice(0, 1600)
      said.set(t, (said.get(t) ?? 0) + 1)
      if (said.get(t) === 1 && said.size < 6) console.log(m.type(), t)
    })
    page.on('pageerror', e => console.log('pageerror', e.stack?.slice(0, 1500)))
    await page.goto(`http://localhost:5310/${query}${query.includes('?') ? '&' : '?'}bare`)
    await page.waitForFunction(() => Reflect.get(window, 'lab')?.stage.resting, null, { timeout: 25000, polling: 100 }).catch(() => console.log('still moving'))
    if (js) {
      await page.evaluate(js)
      await page.waitForTimeout(150)
      await page.waitForFunction(() => Reflect.get(window, 'lab')?.stage.resting, null, { timeout: 25000, polling: 100 }).catch(() => console.log('still moving'))
    }
    console.log(out.split('/').pop(), JSON.stringify(await page.evaluate(() => Reflect.get(window, 'lab')?.stage.stats() ?? null)))
    const [x, y, w, h] = clip.split(',').map(Number)
    await page.screenshot(w ? { path: out, clip: { x: x ?? 0, y: y ?? 0, width: w, height: h ?? w } } : { path: out })
    await page.close()
  }
} finally {
  await browser.close()
}
