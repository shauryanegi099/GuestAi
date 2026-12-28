// How fast it is.
import { cpus, loadavg } from 'node:os'
import { close, must, open } from '../bench.mjs'

/** @type {Record<string, () => Promise<void>>} */
const checks = {
  /** How long a frame takes at 1440 x 900 with two pixels per CSS pixel. Sixty pictures a second leave 16 ms, and a good part of that belongs to the page. */
  async speed() {
    // Milliseconds for one frame. flow: everything changes, and frames follow each other as quickly as they can. glide: a real way from the building to the board or back, and every frame is waited for, so that nothing the processor does can hide behind the graphics card. colours: only the colours of rooms change.
    for (const [hotel, goal] of /** @type {const} */ ([['presque', { flow: 8, glide: 10, colours: 10.5 }], ['big', { flow: 10, glide: 13, colours: 12.5 }]]))
      for (const shot of ['building', 'board']) {
        const page = await open(`?shot=${shot}&building=${hotel}`, { scale: 2 })
        const measure = () =>
          page.evaluate(here => {
            const { s, run } = Reflect.get(window, 'tools')
            const gl = s.gl.getContext()
            const least = (/** @type {'all' | 'camera' | 'colours'} */ what) => Math.min(...[1, 2, 3].map(() => s.measure(50, what).flow))
            void s.setShot({ kind: here === 'board' ? 'building' : 'board' })
            const each = []
            for (let i = 0; i < 100 && s.raf; i++) {
              const start = performance.now()
              run(1)
              gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
              each.push(performance.now() - start)
            }
            each.sort((a, b) => a - b)
            void s.setShot({ kind: here }, { instant: true })
            run()
            return { glide: each[each.length >> 1] ?? 0, late: each[Math.floor(each.length * 0.95)] ?? 0, flow: least('all'), camera: least('camera'), colours: least('colours') }
          }, shot)
        // Other programs can only make it slower. So it gets some tries, and the best one counts.
        const r = await measure()
        const good = () => r.flow <= goal.flow && r.glide <= goal.glide && r.colours <= goal.colours
        for (let i = 0; i < 5 && !good(); i++) {
          await page.waitForTimeout(2000)
          const again = await measure()
          for (const k of /** @type {const} */ (['flow', 'glide', 'late', 'camera', 'colours'])) r[k] = Math.min(r[k], again[k])
        }
        const text = `${hotel} ${shot}: ${r.flow.toFixed(1)} ms when everything changes (goal ${goal.flow}), ${r.glide.toFixed(1)} in a real glide (goal ${goal.glide}; one frame in twenty ${r.late.toFixed(1)}), ${r.camera.toFixed(1)} when only the camera moves, ${r.colours.toFixed(1)} when only colours change (goal ${goal.colours})`
        console.log(`  ${text}`)
        const busy = loadavg()[0] ?? 0
        must(good(), busy > 2 * cpus().length ? `${text}. But other programs keep this computer very busy (load ${busy.toFixed(0)} on ${cpus().length} cores), so try again when it is quiet` : text)
        await close(page)
      }
  },
}
export default checks
