// What moves: from picture to picture, the opening, and rooms that change.
import { close, must, open, rest } from '../bench.mjs'

/** @type {Record<string, () => Promise<void>>} */
const checks = {
  /** Nothing may ever jump or flash, also when it is sent somewhere else in the middle of a movement. */
  async moves() {
    const page = await open('?shot=building', { width: 960, height: 600 })
    const found = await page.evaluate(() => {
      const { s, run, pixels } = Reflect.get(window, 'tools')
      const { lab } = window
      const out = /** @type {string[]} */ ([])
      const full = { x: 0, y: 0, width: 960, height: 600 }
      const stories = /** @type {Record<string, [number, () => void][]>} */ ({
        'one shot after the other': [
          [0, () => void s.setShot({ kind: 'floor', floor: 2 })],
          [11, () => void s.setShot({ kind: 'board' })],
          [30, () => void s.setShot({ kind: 'room', id: 'r215' })],
          [46, () => void s.setShot({ kind: 'floor', floor: 1 })],
          [58, () => void s.setShot({ kind: 'floors' })],
          [80, () => void s.setShot({ kind: 'arrival' })],
          [95, () => void s.setShot({ kind: 'building' })],
        ],
        'another place on the page': [
          [0, () => (void s.setShot({ kind: 'mini' }), s.setRect({ x: 700, y: 400, width: 180, height: 130 }))],
          [16, () => (void s.setShot({ kind: 'building' }), s.setRect({ x: 40, y: 20, width: 400, height: 560 }))],
          [40, () => (void s.setShot({ kind: 'board' }), s.setRect(full))],
          [70, () => s.setRect({ x: 40, y: 20, width: 400, height: 560 })],
          [90, () => (void s.setShot({ kind: 'building' }), s.setRect(full))],
        ],
        'the page leads the camera': [
          [0, () => void s.setShot({ kind: 'floors' })],
          // Like a page that is scrolled: it starts softly.
          ...Array.from({ length: 50 }, (_, i) => /** @type {[number, () => void]} */ ([14 + i, () => s.setPose({ ...s.poseOf({ kind: 'arrival' }), azimuth: -0.9 + 0.6 * (1 - Math.cos((i / 49) * Math.PI)) / 2, lift: 0.4 * (1 - Math.cos((i / 49) * Math.PI)) / 2 })])),
          [70, () => void s.setShot({ kind: 'building' })],
        ],
        'one answer after the other': [
          [0, () => lab.load('straight-2-8-pitched-reception')],
          [14, () => lab.load('straight-3-16-pitched-reception.restaurant')],
          [30, () => lab.load('u-4-30-flat-reception.pool')],
          [44, () => lab.load('courtyard')],
          [60, () => lab.load('tower')],
          [80, () => lab.load('presque')],
        ],
        'turned by hand': [
          // To the right, back again, and larger, as a hand does it.
          ...Array.from({ length: 40 }, (_, i) => /** @type {[number, () => void]} */ ([i, () => (s.turnBy(22 * Math.sin((i / 40) * 2 * Math.PI), 7 * Math.sin((i / 40) * Math.PI)), i > 10 && s.zoomBy(1.015, 300, 300))])),
          [44, () => void s.setShot({ kind: 'floor', floor: 2 })],
          [60, () => void s.setShot({ kind: 'building' })],
        ],
        'time of day': [
          [0, () => s.setHour(18.7)],
          [40, () => s.setHour(22)],
          [70, () => s.setHour(11)],
        ],
      })
      for (const [name, story] of Object.entries(stories)) {
        run()
        s.wake()
        /** @type {Map<string, number[]>} */
        const track = new Map()
        /** @type {number[]} */
        const change = []
        /** @type {Uint8Array | null} */
        let before = null
        const end = (story.at(-1)?.[0] ?? 0) + 70
        for (let f = 0; f < end; f++) {
          for (const [at, act] of story) if (at === f) act()
          if (!s.raf) s.wake()
          run(1)
          const put = (/** @type {string} */ key, /** @type {number} */ value) => {
            const list = track.get(key) ?? []
            track.set(key, list)
            // Remember in which frame, so that a pause does not look like a jump.
            list[f] = value
          }
          const { target, eye } = { target: s.pose.at, eye: s.lens.eye }
          for (const [i, v] of [eye.x, eye.y, eye.z, target[0], target[1], target[2], s.area.px, s.area.py, s.area.pw, s.area.ph].entries()) put(`camera ${i}`, v)
          for (const r of s.rooms.all) if (r.now.high > 0.9 && r.now.fade > 0.3) for (const k of ['x', 'y', 'z']) put(`room ${r.number} ${k}`, r.now[k])
          const { data, width } = pixels()
          const small = new Uint8Array(120 * 75 * 3)
          for (let y = 0; y < 75; y++)
            for (let x = 0; x < 120; x++)
              for (let c = 0; c < 3; c++) {
                let sum = 0
                for (let q = 0; q < 16; q++) sum += data[((y * 8 + (q >> 2) * 2) * width + x * 8 + (q & 3) * 2) * 4 + c]
                small[(y * 120 + x) * 3 + c] = sum / 16
              }
          let d = 0
          if (before) for (let i = 0; i < small.length; i++) d += Math.abs(/** @type {number} */ (small[i]) - /** @type {number} */ (before[i]))
          change.push(d / small.length)
          before = small
        }
        for (const [key, list] of track) {
          const seen = list.filter(v => v !== undefined)
          const range = Math.max(...seen) - Math.min(...seen)
          for (let f = 2; f < end; f++) {
            const [a, b, c] = [list[f - 2], list[f - 1], list[f]]
            if (a === undefined || b === undefined || c === undefined) continue
            const bend = Math.abs(c - 2 * b + a)
            // Metres or pixels in one frame, beyond what the movement so far would do.
            if (bend > 0.045 * range + (key.startsWith('camera') ? 0.6 : 0.65)) {
              out.push(`${name}: ${key} jumps by ${bend.toFixed(2)} in frame ${f} (all of it moves by ${range.toFixed(1)})`)
              break
            }
          }
        }
        for (let f = 3; f < change.length; f++) {
          // A flash comes and goes, so it makes two large changes in a row. Compare with what is a little further away.
          const b = change[f] ?? 0
          const around = Math.max(...[-3, -2, 2, 3].map(k => change[f + k] ?? 0))
          if (b > 1.8 * around + 0.25) out.push(`${name}: the picture flashes in frame ${f} (changes by ${b.toFixed(2)}, around it by ${around.toFixed(2)})`)
        }
        if (Math.max(...change) < 0.05) out.push(`${name}: nothing moved`)
        run()
        if (s.raf) out.push(`${name}: does not come to rest`)
      }
      return out
    })
    for (const f of found.slice(0, 12)) must(false, f)
    if (found.length > 12) must(false, `and ${found.length - 12} more like this`)
    await close(page)
  },

  /** The rooms are dealt like cards: none passes through another, the building is out of the way first, and a number is only seen when its room lies there. */
  async deal() {
    for (const [hotel, width, height] of /** @type {const} */ ([['presque', 1440, 900], ['tower', 1440, 900], ['courtyard', 1440, 900], ['presque', 390, 844], ['straight-5-4-pitched-reception.restaurant.pool.hall', 1440, 900]])) {
      const page = await open(`?shot=building&building=${hotel}`, { width, height })
      const r = await page.evaluate(() => {
        const { s, run, clash } = Reflect.get(window, 'tools')
        const out = /** @type {string[]} */ ([])
        const said = /** @type {string[]} */ ([])
        for (const kind of ['board', 'building']) {
          run()
          void s.setShot({ kind })
          let [gone, still, worst, who, when, early] = [0, 0, 0, '', 0, '']
          /** Where every room is seen, in shares of the picture's height. */
          const spots = () => s.rooms.all.map((/** @type {any} */ r) => s.lens.project(r.now.x, r.now.y, r.now.z).map((/** @type {number} */ v) => v / s.canvas.height))
          let before = spots()
          for (let f = 1; f <= 240 && s.raf; f++) {
            run(1)
            const c = clash()
            // Less than half a metre for one moment is not seen: the rooms are 4 metres wide and fly.
            if (c.worst > Math.max(worst, 0.4)) [worst, who, when] = [c.worst, c.who, f]
            if (!gone && s.model.here < 0.03) gone = f
            const now = spots()
            // Two pixels of 900 in one frame: slower than that, nobody would call it a movement.
            if (now.some((/** @type {number[]} */ p, /** @type {number} */ i) => Math.hypot((p[0] ?? 0) - before[i][0], (p[1] ?? 0) - before[i][1]) > 0.0022)) still = f
            before = now
            // Letters that can be seen on a room that is still in the air.
            for (const { r, shown } of s.numbers.list) if (shown > 0.05 && r.now.board > 0.06 && r.now.board < 0.9) early ||= `${r.number} in frame ${f}`
          }
          const seconds = still / 60
          said.push(`to the ${kind} ${seconds.toFixed(2)} s`)
          if (worst) out.push(`on the way to the ${kind} the rooms ${who} stand ${worst.toFixed(1)} m inside each other in frame ${when}`)
          if (early) out.push(`on the way to the ${kind} the number of room ${early} is seen while it is in the air`)
          if (kind === 'board' && (gone === 0 || gone > 17)) out.push(`the building is still seen ${(gone / 60).toFixed(2)} s after the rooms have started`)
          if (seconds < 1.2 || seconds > 2.2) out.push(`the way to the ${kind} takes ${seconds.toFixed(2)} s`)
        }
        return { out, said }
      })
      for (const f of r.out) must(false, `${hotel} ${width}x${height}: ${f}`)
      console.log(`  ${hotel} ${width}x${height}: ${r.said.join(', ')}`)
      await close(page)
    }
  },

  /** The setup asks one question after the other, and the building answers. In the end there stands exactly what a new page would show, and on the way nothing flashes and nothing is stuck in something else. */
  async change() {
    const page = await open('?shot=building&building=six', { width: 900, height: 600 })
    for (const hotel of ['straight-2-8-pitched-reception', 'straight-5-4-pitched-reception.restaurant.pool.hall', 'u-4-30-flat-reception.pool', 'courtyard', 'tower', 'presque', 'six']) {
      const r = await page.evaluate(hotel => {
        const { s, run, pixels, calm, clash } = Reflect.get(window, 'tools')
        const out = /** @type {string[]} */ ([])
        run()
        window.lab.load(hotel)
        /** The last nine pictures, each as brightness of cells of 12 x 12 pixels. @type {number[][]} */
        const last = []
        let [flash, at, worst, who] = [0, 0, 0, '']
        for (let f = 1; f <= 90; f++) {
          if (!s.raf) s.wake()
          run(1)
          const { data, width, height } = pixels()
          const cells = /** @type {number[]} */ ([])
          for (let y = 0; y + 12 <= height; y += 12)
            for (let x = 0; x + 12 <= width; x += 12) {
              let sum = 0
              for (let i = 0; i < 36; i++) sum += data[((y + ((i / 6) | 0) * 2) * width + x + (i % 6) * 2) * 4 + 1] ?? 0
              cells.push(sum / 36)
            }
          last.push(cells)
          if (f % 2 === 0) {
            const c = clash(0.3, 0.15)
            if (c.worst > worst) [worst, who] = [c.worst, c.who]
          }
          if (last.length < 9) continue
          // A cell that is darker than it was before and than it is again a moment later. Some are, because everything moves. When many are, that is a flash.
          let dark = 0
          for (let i = 0; i < cells.length; i++) {
            const [a, b] = [last.slice(0, 4), last.slice(5)].map(l => Math.max(...l.map(p => p[i] ?? 0)))
            if (Math.min(a ?? 0, b ?? 0) - (last[4]?.[i] ?? 0) > 10) dark++
          }
          if (dark / cells.length > flash) [flash, at] = [dark / cells.length, f - 4]
          last.shift()
        }
        run(1500)
        if (s.raf) out.push('never comes to rest')
        if (worst) out.push(`rooms ${who} stand ${worst.toFixed(1)} m inside each other`)
        const { data } = calm()
        let text = ''
        for (let i = 0; i < data.length; i += 30000) text += String.fromCharCode(...data.subarray(i, i + 30000))
        return { out, flash, at, picture: btoa(text) }
      }, hotel)
      const fresh = await open(`?shot=building&building=${hotel}`, { width: 900, height: 600 })
      const d = await fresh.evaluate(text => {
        const { calm, differ } = Reflect.get(window, 'tools')
        return differ(calm().data, Uint8Array.from(atob(text), c => c.charCodeAt(0)))
      }, r.picture)
      await close(fresh)
      for (const f of r.out) must(false, `changed to ${hotel}: ${f}`)
      must(r.flash < 0.11, `changed to ${hotel}: ${(100 * r.flash).toFixed(1)} % of the picture gets dark for a moment in frame ${r.at}`)
      must(d.mean < 0.3 && d.most <= 14, `changed to ${hotel}: another picture than on a new page (${d.mean.toFixed(3)} on average, at most ${d.most})`)
      console.log(`  ${hotel}: at most ${(100 * r.flash).toFixed(1)} % dark for a moment, against a new page ${d.mean.toFixed(3)} on average, at most ${d.most}`)
    }
    await close(page)
  },

  /** A page that is scrolled leads the camera itself. Where it ends, there is exactly the picture that setShot makes. */
  async leads() {
    for (const [from, to] of /** @type {const} */ ([['building', 'floors'], ['building', 'board'], ['arrival', 'building'], ['floors', 'floor'], ['board', 'building']])) {
      const page = await open(`?shot=${from}&floor=2`, { width: 1000, height: 660 })
      const r = await page.evaluate(([from, to]) => {
        const { s, run, calm, differ } = Reflect.get(window, 'tools')
        const { lab } = window
        const goal = to === 'floor' ? { kind: 'floor', floor: 1 } : { kind: to }
        run()
        const [a, b] = [s.poseOf({ kind: from }), s.poseOf(goal)]
        for (let f = 1; f <= 90; f++) {
          s.setPose(lab.mixPose(a, b, f / 90))
          if (!s.raf) s.wake()
          run(1)
        }
        const led = calm()
        void s.setShot(goal)
        const frames = run()
        const shot = calm()
        // How much two pictures differ whose light was collected twice.
        s.light.forget()
        return { ...differ(led.data, shot.data), frames, usual: differ(shot.data, calm().data) }
      }, /** @type {const} */ ([from, to]))
      must(r.mean < r.usual.mean + 0.1 && r.most <= r.usual.most + 6, `led by the page from ${from} to ${to} it ends with another picture than setShot (${r.mean.toFixed(3)} on average, at most ${r.most}, usual are ${r.usual.mean.toFixed(3)} and ${r.usual.most})`)
      await close(page)
    }
  },

  /** While a guest is carried to another room, the page may learn something new. What it says last is what is shown. */
  async carry() {
    const page = await open('?shot=floor&floor=2', { width: 1100, height: 700 })
    const out = await page.evaluate(async () => {
      const { s, run } = Reflect.get(window, 'tools')
      const kinds = ['occupied', 'available', 'service', 'closed']
      const show = (/** @type {string} */ id) => kinds[s.rooms.byId.get(id).kind]
      const out = /** @type {string[]} */ ([])
      const reset = (/** @type {Record<string, string>} */ more = {}) => {
        s.setRooms({ ...window.lab.states(), r209: 'occupied', r223: 'available', ...more }, { instant: true })
        s.propose(null)
        run()
      }
      const told = (/** @type {string} */ name, /** @type {Record<string, string>} */ truth) => {
        for (const [id, state] of Object.entries(truth)) if (show(id) !== state) out.push(`${name}: ${id} shows ${show(id)} instead of ${state}`)
      }
      // Nothing said: the guest has moved, and the old room waits to be cleaned.
      reset()
      const plain = s.carry('r209', 'r223')
      run()
      await plain
      run()
      told('a guest is carried', { r209: 'service', r223: 'occupied' })
      const cases = /** @type {Record<string, Record<string, string>>} */ ({
        'the old room is already clean': { r209: 'available', r223: 'occupied' },
        'two guests swap': { r209: 'occupied', r223: 'occupied' },
        'the move was refused': { r209: 'occupied', r223: 'available' },
        'the new room was closed meanwhile': { r209: 'service', r223: 'closed' },
      })
      for (const [name, truth] of Object.entries(cases))
        for (const frame of [1, 20, 45]) {
          reset()
          const way = s.carry('r209', 'r223')
          run(frame)
          s.setRooms(truth)
          run()
          await way
          run()
          told(`${name}, said in frame ${frame}`, truth)
        }
      // Two that cross.
      reset({ r211: 'occupied' })
      const ways = [s.carry('r209', 'r211'), s.carry('r211', 'r209')]
      run()
      await Promise.all(ways)
      run()
      told('two carries that cross', { r209: 'occupied', r211: 'occupied' })
      return out
    })
    for (const f of out) must(false, f)
    await close(page)
  },

  /** The opening: it begins low in front of empty rooms, they fill from left to right, and nobody has to wait for it. */
  async opening() {
    for (const [hotel, width, height] of /** @type {const} */ ([['presque', 1200, 750], ['tower', 390, 844], ['courtyard', 1200, 750]])) {
      const page = await open(`?shot=building&building=${hotel}`, { width, height })
      const found = await page.evaluate(async () => {
        const tools = Reflect.get(window, 'tools')
        const { s, run } = tools
        const out = /** @type {string[]} */ ([])
        const say = (/** @type {unknown} */ good, /** @type {string} */ text) => void (good || out.push(text))
        const full = [1, 0.13, 0.5, 0]
        const building = { kind: 'building' }
        const usual = tools.calm().data
        // Light that is collected again is never the same to the last bit. This is how much it differs anyway.
        s.light.forget()
        const noise = tools.differ(usual, tools.calm().data)
        /** How much of its way a room has gone, from empty to what is in it. @param {any} r */
        const filled = r => r.fill.at / (full[r.kind] || 1)
        const rooms = s.rooms.all.filter((/** @type {any} */ r) => r.want !== 3 && s.states[r.id] !== 'closed')
        const seen = new Map(rooms.map((/** @type {any} */ r) => [r.id, s.where(r.id)]))
        const goal = [...s.pose.to]
        let arrived = 0
        void s.begin(building).then(() => void (arrived = performance.now()))
        const start = [...s.pose.at]
        const degrees = (180 / Math.PI) * start[4]
        say(degrees >= 3 && degrees <= 7, `it begins ${degrees.toFixed(1)} degrees above the ground`)
        /** The share of the way that the camera has left, from 1 to 0. Its distance does not count: it swings out a little, so that it sees the whole hotel. */
        const left = () => Math.max(...goal.map((v, i) => (i !== 5 && Math.abs(start[i] - v) > 1e-3 ? Math.abs(s.pose.at[i] - v) / Math.abs(start[i] - v) : 0)))
        const corners = [...s.model.boxes.values()].flatMap(({ at: { at: b } }) => [0, 3].flatMap(x => [1, 4].flatMap(y => [2, 5].map(z => [b[x], b[y], b[z]]))))
        /** How near the hotel comes to the edge of the picture, as a share of it. */
        const margin = () => {
          const [x, y, w, h] = s.rect.at
          return Math.min(...corners.map(p => {
            const [u, v] = s.fromPicture(...s.lens.project(...p))
            return Math.min((u - x) / w, (v - y) / h, 1 - (u - x) / w, 1 - (v - y) / h)
          }))
        }
        let [near, moment] = [1, 0]
        /** When each room is half full, and full. @type {Map<string, [number, number]>} */
        const when = new Map()
        const way = [1]
        let t = 0
        for (let f = 1; f < 600 && (s.opening || left() > 0.001); f++) {
          run(1)
          t = f / 60
          way.push(left())
          const m = margin()
          if (m < near) [near, moment] = [m, t]
          for (const r of rooms) {
            const k = filled(r)
            const at = when.get(r.id) ?? [0, 0]
            if (k > 0.02 && t < 0.6) say(false, `${r.number} fills after ${t.toFixed(2)} seconds`)
            if (!at[0] && k > 0.5) at[0] = t
            if (!at[1] && k > 0.95) at[1] = t
            when.set(r.id, at)
          }
        }
        say(t >= 3.7 && t <= 4.6, `it takes ${t.toFixed(1)} seconds`)
        say(near > 0.025, `after ${moment.toFixed(1)} seconds the edge of the picture ${near > 0 ? 'nearly touches' : 'cuts'} the hotel (${(near * 100).toFixed(1)} %)`)
        say((way[30] ?? 0) > 0.97, `after half a second the camera has gone ${((1 - (way[30] ?? 0)) * 100).toFixed(0)} % of its way, so it does not start slowly`)
        say((way[way.length - 31] ?? 1) < 0.03, `half a second before the end ${((way[way.length - 31] ?? 1) * 100).toFixed(0)} % of the way are left, so it does not end slowly`)
        for (let f = 1; f < way.length; f++) if ((way[f] ?? 0) > (way[f - 1] ?? 0) + 1e-6) say(false, `the camera goes back in frame ${f}`)
        const first = Math.min(...[...when.values()].map(v => v[0]))
        const last = Math.max(...[...when.values()].map(v => v[1] || 99))
        say(first < 1.3, `the first room is half full after ${first.toFixed(2)} seconds`)
        say(last <= 3.55, `the last room is full after ${last.toFixed(2)} seconds`)
        // From left to right as they are seen, and in a tower from below to above as well: nothing on the left is later than what is far to the right on the same floor.
        const xs = [...seen.values()].map(p => p?.x ?? 0)
        const wide = Math.max(...xs) - Math.min(...xs)
        for (const a of rooms)
          for (const b of rooms) {
            if (a.now.level !== b.now.level) continue
            const apart = ((seen.get(b.id)?.x ?? 0) - (seen.get(a.id)?.x ?? 0)) / wide
            if (apart > 0.3 && (when.get(a.id)?.[0] ?? 0) >= (when.get(b.id)?.[0] ?? 0)) say(false, `${a.number} on the left fills after ${b.number} on the right`)
          }
        run(2)
        await Promise.resolve()
        say(arrived, 'its promise is not kept when the picture is there')
        const after = tools.differ(usual, tools.calm().data)
        say(after.mean < noise.mean + 0.04 && after.most < noise.most + 8, `it does not end with the picture that setShot shows (${after.mean.toFixed(3)} on average and ${after.most} at most, usual are ${noise.mean.toFixed(3)} and ${noise.most})`)
        return out
      })
      for (const f of found.slice(0, 5)) must(false, `${hotel}: ${f}`)
      if (found.length > 5) must(false, `${hotel}: and ${found.length - 5} more like this`)
      await close(page)
    }

    // A press, a key, and everything that a page may do meanwhile.
    const page = await open('?shot=building', { width: 800, height: 500 })
    const begin = (seconds = 1.2) =>
      page.evaluate(seconds => {
        const { s, run } = Reflect.get(window, 'tools')
        ;(window.lab.seen.pick ?? []).length = 0
        Reflect.set(window, 'kept', false)
        void s.begin({ kind: 'building' }).then(() => Reflect.set(window, 'kept', true))
        run(Math.round(seconds * 60))
        // From here on the page's own clock goes on.
        s.wake()
        return !!s.opening
      }, seconds)
    /** Waits until the picture is there, and says how long that took. */
    const there = () =>
      page.evaluate(async () => {
        const { s } = Reflect.get(window, 'tools')
        const start = performance.now()
        const full = [1, 0.13, 0.5, 0]
        while (performance.now() - start < 4000) {
          const left = Math.max(...[3, 4, 7, 8, 9].map(i => Math.abs(s.pose.at[i] - s.pose.to[i])))
          if (!s.opening && left < 0.02 && s.rooms.all.every((/** @type {any} */ r) => Math.abs(r.fill.at - (full[r.kind] ?? 0)) < 0.05)) break
          await new Promise(requestAnimationFrame)
        }
        return (performance.now() - start) / 1000
      })
    const spot = await page.evaluate(() => window.lab.stage.where('r213'))
    for (const [name, act] of /** @type {[string, () => Promise<unknown>][]} */ ([
      ['a key', () => page.keyboard.press('Shift')],
      ['a press', () => page.mouse.click(spot?.x ?? 0, spot?.y ?? 0)],
    ])) {
      must(await begin(), 'the opening is over too early')
      await act()
      const time = await there()
      must(time < 1.3, `after ${name} the picture is there only after ${time.toFixed(1)} seconds`)
      await rest(page)
      must(await page.evaluate(() => Reflect.get(window, 'kept')), `after ${name} the promise is not kept`)
      must(!(await page.evaluate(() => window.lab.seen.pick?.length)), `${name} that ends the opening also chooses a room`)
    }
    await page.mouse.click(spot?.x ?? 0, spot?.y ?? 0)
    const picks = /** @type {{ floor?: number }[]} */ (await page.evaluate(() => window.lab.seen.pick ?? []))
    must(picks.length === 1 && picks[0]?.floor === 2, `the next press after the opening gives ${JSON.stringify(picks)} instead of the second floor`)
    await page.evaluate(() => void window.lab.stage.setShot({ kind: 'building' }, { instant: true }))
    await page.mouse.move(5, 5)

    const edges = await page.evaluate(async () => {
      const tools = Reflect.get(window, 'tools')
      const { s, run } = tools
      const { lab } = window
      const out = /** @type {string[]} */ ([])
      const wait = (/** @type {number} */ ms) => new Promise(ok => setTimeout(ok, ms))
      const building = /** @type {const} */ ({ kind: 'building' })
      const full = [1, 0.13, 0.5, 0]
      const settled = () => s.rooms.all.every((/** @type {any} */ r) => Math.abs(r.fill.at - (full[r.kind] ?? 0)) < 1e-3 && ['occupied', 'available', 'service', 'closed'][r.kind] === s.states[r.id])
      const lookOf = () => [...s.pose.at].map(v => Math.round(v * 1000) / 1000).join(' ')
      /** @param {string} name @param {() => unknown} act @param {string | null} goal the picture at the end @param {(kept: () => boolean) => void} [more] */
      const story = async (name, act, goal, more) => {
        void s.setShot(building, { instant: true })
        run()
        let kept = false
        void s.begin(building).then(() => void (kept = true))
        run(110)
        const before = [...s.pose.at]
        const speed = [...s.pose.speed]
        const answer = act()
        run(1)
        // Nothing may jump: the camera goes on from where it is.
        const jump = Math.max(...before.map((v, i) => Math.abs(s.pose.at[i] - v - speed[i] / 60) / (i < 3 || i === 6 ? 60 : 1)))
        if (jump > 0.03 && goal !== null) out.push(`${name}: the camera jumps by ${jump.toFixed(3)}`)
        run(1500)
        await Promise.resolve()
        if (!kept) out.push(`${name}: the promise of the opening is not kept`)
        if (!settled()) out.push(`${name}: not every room shows what is in it`)
        if (s.opening || s.rooms.asleep.size || s.rooms.slow) out.push(`${name}: something of the opening stays behind`)
        if (name !== 'a photograph' && s.raf) out.push(`${name}: it does not come to rest`)
        if (goal) {
          const is = lookOf()
          void s.setShot(JSON.parse(goal), { instant: true })
          run()
          if (is !== lookOf()) out.push(`${name}: the picture at the end is another one than ${goal}`)
        }
        more?.(() => kept)
        return answer
      }
      const text = JSON.stringify
      await story('the same shot again', () => void s.setShot(building), text(building), () => {})
      await story('another shot', () => void s.setShot({ kind: 'floor', floor: 1 }), text({ kind: 'floor', floor: 1 }))
      await story('the board', () => void s.setShot({ kind: 'board' }), text({ kind: 'board' }))
      await story('a shot at once', () => void s.setShot({ kind: 'floors' }, { instant: true }), null)
      await story('the page leads', () => s.setPose(s.poseOf({ kind: 'floors' })), text({ kind: 'floors' }))
      await story('a proposed move', () => s.propose({ from: 'r206', to: 'r221' }), text(building))
      s.propose(null)
      s.setRooms({ r206: 'occupied', r221: 'available' })
      await story('a guest who moves', () => void s.carry('r206', 'r221'), text(building))
      if (s.states.r221 !== 'occupied') out.push('a guest who moves during the opening does not arrive')
      await story('new states', () => s.setRooms(lab.statesOf(lab.rooms(), 9)), text(building))
      await story('new states at once', () => s.setRooms(lab.statesOf(lab.rooms(), 12), { instant: true }), text(building))
      await story('a choice', () => (s.select('r210'), s.hover('r104')), text(building))
      s.select(null)
      s.hover(null)
      await story('the evening comes', () => s.setHour(20), text(building))
      s.setHour(11)
      await story('the same hotel again', () => lab.load('presque'), text(building))
      await story('another hotel', () => lab.load('corner'), text(building))
      lab.load('presque', true)
      await story('another place on the page', () => s.setRect({ x: 200, y: 20, width: 330, height: 460 }), null)
      await story('back to the whole page', () => s.setRect({ x: 0, y: 0, width: 800, height: 500 }), text(building))
      await story('the page is scrolled', () => s.setRect({ x: 0, y: -80, width: 800, height: 500 }, { instant: true }), text(building))
      s.setRect({ x: 0, y: 0, width: 800, height: 500 }, { instant: true })
      await story('another size', () => s.resize(600, 500), null)
      s.resize(800, 500)
      // A photograph waits for the end: it never shows half of the rooms empty.
      let photo = null
      let empty = 0
      await story('a photograph', () => void s.picture(building, 300, 200).then((/** @type {Blob} */ b) => ((photo = b), (empty = s.rooms.asleep.size))), text(building))
      for (let i = 0; i < 40 && !photo; i++) await wait(100)
      if (!photo || empty) out.push('a photograph that is asked for during the opening does not wait for its end, or never comes')
      // A hidden page: no frames come, but the promise is kept, and the hotel is complete when it is seen again.
      void s.setShot(building, { instant: true })
      run()
      let kept = false
      void s.begin(building).then(() => void (kept = true))
      run(60)
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
      if (!kept) out.push('on a page that is hidden the promise is not kept')
      if (s.opening) out.push('it goes on when the page is hidden')
      let again = false
      void s.begin(building).then(() => void (again = true))
      await Promise.resolve()
      if (!again || s.opening) out.push('it begins on a hidden page')
      Reflect.deleteProperty(document, 'hidden')
      document.dispatchEvent(new Event('visibilitychange'))
      run()
      if (!settled()) out.push('rooms stay empty when the page was hidden')
      // Two times, on the board, for a room, without a building, and after the end of everything.
      void s.begin(building)
      run(30)
      void s.begin({ kind: 'board' })
      if (Math.abs(s.pose.at[9] - 1) > 1e-6) out.push('on the board the camera flies')
      if (s.rooms.all.some((/** @type {any} */ r) => r.fill.at > 0)) out.push('on the board the rooms are not empty at first')
      run(1500)
      if (!settled()) out.push('on the board not every room fills')
      void s.begin({ kind: 'floor', floor: 1 })
      run(1500)
      const is = lookOf()
      void s.setShot({ kind: 'floor', floor: 1 }, { instant: true })
      run()
      if (is !== lookOf() || s.floor !== 1) out.push('it does not lead to a floor')
      const canvas = document.createElement('canvas')
      document.body.append(canvas)
      const other = new lab.Stage({ canvas, background: '#F6F4F3' })
      const soon = await Promise.race([other.begin(building).then(() => 'there'), wait(300)])
      if (soon !== 'there') out.push('without a building the promise is not kept')
      // The page says the time for the first time after the first picture: there is nothing to glide from.
      other.load(lab.hotelFrom('six'), lab.roomsOf(lab.hotelFrom('six')))
      await wait(200)
      other.setHour(21)
      const o = /** @type {any} */ (other)
      if (o.hourNow.at.some((/** @type {number} */ v, /** @type {number} */ i) => v !== o.hourNow.to[i])) out.push('the first time of day glides')
      other.setHour(9)
      if (o.hourNow.at.every((/** @type {number} */ v, /** @type {number} */ i) => v === o.hourNow.to[i])) out.push('the next time of day jumps')
      const last = other.begin(building)
      other.destroy()
      if ((await Promise.race([last.then(() => 'there'), wait(300)])) !== 'there') out.push('when the stage is destroyed the promise is not kept')
      canvas.remove()
      dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
      return out
    })
    for (const f of edges) must(false, f)
    await close(page)

    // Whoever does not want movement sees the end of it at once.
    const still = await open('?shot=building&still', { width: 800, height: 500 })
    const moved = await still.evaluate(() => {
      const { s, run } = Reflect.get(window, 'tools')
      void s.begin({ kind: 'building' })
      const there = !s.opening && s.rooms.all.every((/** @type {any} */ r) => r.fill.at === r.fill.to)
      run()
      return !there
    })
    must(!moved, 'it moves for people who do not want movement')
    await close(still)
  },

  /** Somebody slides through the days: 200 changes in two seconds. */
  async states() {
    const page = await open('?shot=building')
    // With a nearly empty battery Chrome gives every page only 30 frames a second, so its own beat is the measure.
    const beat = await page.evaluate(() => new Promise((/** @type {(beat: number) => void} */ ok) => {
      let n = 0
      const start = performance.now()
      const next = () => {
        n++
        if (performance.now() - start < 600) requestAnimationFrame(next)
        else ok((1000 * n) / (performance.now() - start))
      }
      requestAnimationFrame(next)
    }))
    for (const hotel of ['presque', 'big']) {
      const r = await page.evaluate(async hotel => {
        const { lab } = window
        const { s } = Reflect.get(window, 'tools')
        lab.load(hotel, true)
        await new Promise(ok => setTimeout(ok, 500))
        const before = s.stats().frames
        const start = performance.now()
        let states = lab.states()
        for (let i = 0; i < 200; i++) {
          states = lab.statesOf(lab.rooms(), 5 + (i % 37))
          s.setRooms(states)
          await new Promise(ok => setTimeout(ok, 6))
        }
        const time = performance.now() - start
        const frames = s.stats().frames - before
        return { hotel, frames, time, states }
      }, hotel)
      await rest(page)
      const wrong = await page.evaluate(states => {
        const { s } = Reflect.get(window, 'tools')
        const names = ['occupied', 'available', 'service', 'closed']
        const full = [1, 0.13, 0.5, 0]
        return s.rooms.all.filter((/** @type {any} */ r) => names[r.kind] !== states[r.id] || Math.abs(r.fill.at - (full[r.kind] ?? 0)) > 1e-3 || r.bars.at !== (r.kind === 3 ? 1 : 0)).length
      }, r.states)
      must(wrong === 0, `${hotel}: ${wrong} rooms show the wrong state after 200 changes`)
      console.log(`  ${hotel}: 200 changes in ${(r.time / 1000).toFixed(1)} s, ${Math.round((r.frames / r.time) * 1000)} pictures a second of ${Math.round(beat)}`)
      must((r.frames / r.time) * 1000 > beat * 0.66, `${hotel}: only ${Math.round((r.frames / r.time) * 1000)} pictures a second`)
    }
    await close(page)
  },
}
export default checks
