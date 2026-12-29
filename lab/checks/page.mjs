// What a page and its people do with it: hands, people who want no movement, hidden pages, no graphics card, and an end without leftovers.
import { close, must, open, rest } from '../bench.mjs'

/** @type {Record<string, () => Promise<void>>} */
const checks = {
  /** Twenty times made and destroyed, on new canvases and on the same one. Nothing may stay behind. */
  async life() {
    const page = await open('?shot=building', { width: 800, height: 500 })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Performance.enable')
    const count = async () => {
      await cdp.send('HeapProfiler.collectGarbage')
      await page.waitForTimeout(200)
      await cdp.send('HeapProfiler.collectGarbage')
      const { metrics } = await cdp.send('Performance.getMetrics')
      const of = (/** @type {string} */ name) => metrics.find(m => m.name === name)?.value ?? 0
      return { listeners: of('JSEventListeners'), nodes: of('Nodes'), heap: of('JSHeapUsedSize') / 1e6 }
    }
    const cycle = (/** @type {boolean} */ same) =>
      page.evaluate(async same => {
        const { lab } = window
        const left = []
        let canvas = document.createElement('canvas')
        for (let i = 0; i < 20; i++) {
          if (!same || i === 0) {
            canvas = document.createElement('canvas')
            canvas.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:200px'
            document.body.append(canvas)
          }
          const stage = new lab.Stage({ canvas, background: '#F6F4F3' })
          const s = /** @type {any} */ (stage)
          const off = stage.bind(canvas, { turn: true, zoom: true })
          stage.on('move', () => {})
          stage.setRooms(lab.states())
          stage.load(lab.hotelFrom('presque'), lab.rooms())
          const arrived = stage.setShot({ kind: 'floor', floor: 2 })
          await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)))
          void stage.setShot({ kind: 'board' })
          await arrived
          if (i % 2) off()
          stage.destroy()
          stage.destroy()
          // Nothing may break when the page still calls it.
          stage.setRooms({})
          stage.load(lab.hotelFrom('six'), [])
          await stage.setShot({ kind: 'mini' })
          const m = s.gl.info.memory
          if (m.geometries || m.textures) left.push(`${m.geometries} shapes and ${m.textures} textures`)
          if (!same) canvas.remove()
        }
        canvas.remove()
        await new Promise(ok => setTimeout(ok, 100))
        return left
      }, same)
    await cycle(false)
    const before = await count()
    for (const same of [false, true]) {
      const left = await cycle(same)
      must(!left.length, `${left.length} of 20 stages leave ${left[0]} behind`)
    }
    const after = await count()
    must(after.listeners <= before.listeners + 2, `${after.listeners - before.listeners} listeners stay behind`)
    must(after.nodes <= before.nodes + 4, `${after.nodes - before.nodes} elements stay behind`)
    must(after.heap < before.heap + 4, `${(after.heap - before.heap).toFixed(1)} MB stay behind`)
    console.log(`  60 stages made and destroyed, listeners ${before.listeners} then ${after.listeners}, memory ${before.heap.toFixed(1)} then ${after.heap.toFixed(1)} MB`)
    // The first stage must not have noticed anything.
    await page.evaluate(() => void window.lab.stage.setShot({ kind: 'board' }))
    await rest(page)
    await close(page)
  },

  /** When nothing moves, nothing is drawn. When something happens, the next frame shows it. */
  async idle() {
    const page = await open('?shot=building')
    const quiet = async (/** @type {string} */ after) => {
      await rest(page).catch(() => must(false, `never comes to rest after ${after}`))
      const a = await page.evaluate(() => window.lab.stage.stats().frames)
      await page.waitForTimeout(400)
      const b = await page.evaluate(() => window.lab.stage.stats().frames)
      must(a === b, `draws ${b - a} frames while nothing moves, after ${after}`)
    }
    await quiet('the start')
    /** @type {Record<string, () => void>} */
    const acts = {
      setRooms: () => window.lab.stage.setRooms({ r203: 'closed' }),
      hover: () => window.lab.stage.hover('r215'),
      select: () => window.lab.stage.select('r215'),
      highlight: () => window.lab.stage.highlight(['r215']),
      setHour: () => window.lab.stage.setHour(18),
      setRect: () => window.lab.stage.setRect({ x: 20, y: 20, width: 700, height: 500 }),
      setShot: () => void window.lab.stage.setShot({ kind: 'floor', floor: 2 }),
      propose: () => window.lab.stage.propose({ from: 'r207', to: 'r223' }),
      'propose null': () => window.lab.stage.propose(null),
      carry: () => void window.lab.stage.carry('r207', 'r223'),
      load: () => window.lab.load('six'),
      show: () => window.lab.stage.show(false),
      'show again': () => window.lab.stage.show(true),
      resize: () => window.lab.stage.resize(1200, 800),
    }
    for (const [name, act] of Object.entries(acts)) {
      const woke = await page.evaluate(
        source =>
          new Promise(ok => {
            const { stage } = window.lab
            const before = stage.stats().frames
            const run = /** @type {() => void} */ (new Function(`return ${source}`)())
            requestAnimationFrame(() => {
              run()
              requestAnimationFrame(() => ok(stage.stats().frames - before))
            })
          }),
        act.toString(),
      )
      must(Number(woke) >= 1, `${name} does not wake it up within one frame`)
      await quiet(name)
    }
    await close(page)
  },

  /** The graphics card goes away and comes back. */
  async lost() {
    const page = await open('?shot=floor&floor=2')
    const r = await page.evaluate(async () => {
      const { s, still, differ, run } = Reflect.get(window, 'tools')
      const { lab } = window
      const tools = Reflect.get(window, 'tools')
      const before = still.call(tools)
      const context = s.gl.getContext()
      const card = context.getExtension('WEBGL_lose_context')
      const wait = (/** @type {number} */ ms) => new Promise(ok => setTimeout(ok, ms))
      card.loseContext()
      await wait(100)
      // The page goes on as if nothing had happened.
      const promise = s.setShot({ kind: 'board' })
      s.setRooms({ r201: 'available' })
      s.resize(1200, 800)
      s.setHour(12)
      const arrived = await Promise.race([promise.then(() => true), wait(500).then(() => false)])
      const frames = s.stats().frames
      await wait(200)
      const quiet = s.stats().frames === frames
      s.setRooms(lab.states(), { instant: true })
      s.setHour(11)
      s.resize(1440, 900)
      void s.setShot({ kind: 'floor', floor: 2 }, { instant: true })
      card.restoreContext()
      await wait(400)
      run()
      const after = still.call(tools)
      return { lost: lab.seen.lost, arrived, quiet, ...differ(before.data, after.data) }
    })
    must(JSON.stringify(r.lost) === '[true,false]', `tells ${JSON.stringify(r.lost)} instead of lost and back`)
    must(r.arrived, 'a shot that is asked for without a graphics card never arrives')
    must(r.quiet, 'goes on drawing without a graphics card')
    must(r.mean < 0.25, `the picture is another one afterwards (${r.mean.toFixed(2)} on average, ${r.most} at most)`)
    console.log(`  the picture afterwards differs by ${r.mean.toFixed(3)} of 255 on average`)
    await close(page)
  },

  /** People who do not want movement: every change is there at once, and it is the same picture. */
  async still() {
    const moving = await open('?shot=building', { width: 960, height: 600 })
    const still = await open('?shot=building&still', { width: 960, height: 600 })
    for (const shot of [{ kind: 'floor', floor: 2 }, { kind: 'board' }, { kind: 'arrival' }]) {
      const pictures = []
      for (const page of [moving, still]) {
        const r = await page.evaluate(async shot => {
          const tools = Reflect.get(window, 'tools')
          const { s } = tools
          void s.setShot(shot)
          s.setRooms(window.lab.statesOf(window.lab.rooms(), 'floor' in shot ? 9 : 3))
          s.setHour(15)
          tools.run(1)
          const there = s.pose.at.every((/** @type {number} */ v, /** @type {number} */ i) => Math.abs(v - s.pose.to[i]) < 1e-9) && s.rooms.all.every((/** @type {any} */ r) => r.fill.at === r.fill.to && r.kind === r.want)
          const frames = tools.run()
          const { data } = tools.still()
          let text = ''
          for (let i = 0; i < data.length; i += 4 * 97) text += String.fromCharCode(data[i], data[i + 1], data[i + 2])
          return { there, frames, text: btoa(text) }
        }, shot)
        pictures.push(r)
      }
      const [a, b] = pictures.map(p => Buffer.from(p.text, 'base64'))
      must(pictures[1]?.there, `${shot.kind} is not there at once`)
      must((pictures[1]?.frames ?? 99) < 60, `${shot.kind} needs ${pictures[1]?.frames} frames`)
      let sum = 0
      for (let i = 0; i < (a?.length ?? 0); i++) sum += Math.abs((a?.[i] ?? 0) - (b?.[i] ?? 0))
      const mean = sum / (a?.length || 1)
      must(mean < 0.6, `${shot.kind} without movement is another picture (${mean.toFixed(2)} on average)`)
    }
    const shown = await still.evaluate(() => {
      const { s, run, pixels } = Reflect.get(window, 'tools')
      const empty = () => {
        const { data } = pixels()
        for (let i = 0; i < data.length; i += 4) if (data[i] !== 246 || data[i + 1] !== 244 || data[i + 2] !== 243) return false
        return true
      }
      s.show(false)
      run(1)
      const gone = empty()
      s.show(true)
      run(1)
      return { gone, back: s.visible.at === 1 && !empty() }
    })
    must(shown.gone && shown.back, `without movement, show() does not work at once (${JSON.stringify(shown)})`)
    await close(moving)
    await close(still)
  },

  /** Mouse, wheel, fingers. The page can always be scrolled. */
  async hands() {
    const page = await open('?shot=building&long', { width: 1000, height: 700 })
    const hand = () => page.evaluate(() => [...Reflect.get(window, 'tools').s.hand.to].map(v => Math.round(v * 1000) / 1000))
    const scrolled = () => page.evaluate(() => scrollY)
    await page.mouse.move(500, 350)
    await page.mouse.wheel(0, 300)
    await page.waitForTimeout(400)
    must((await scrolled()) > 200, 'a wheel over the building does not scroll the page')
    must((await hand()).every(v => v === 0), 'a wheel moves the building')
    await page.evaluate(() => scrollTo(0, 0))
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -120)
    await page.keyboard.up('Control')
    must(((await hand())[2] ?? 0) > 0.1, 'the wheel with Ctrl does not make it larger')
    must((await scrolled()) === 0, 'the wheel with Ctrl scrolls the page')
    await page.evaluate(() => void window.lab.stage.setShot({ kind: 'building' }, { instant: true }))
    // Drag, let go with speed, and it rolls out within its limits.
    await page.mouse.move(300, 350)
    await page.mouse.down()
    for (let x = 300; x <= 500; x += 25) await page.mouse.move(x, 350)
    const held = await hand()
    await page.mouse.up()
    await page.waitForTimeout(500)
    const rolled = await hand()
    must((held[0] ?? 0) < -0.5, `a drag turns the building by ${held[0]}`)
    must((rolled[0] ?? 0) <= (held[0] ?? 0), 'it does not roll out after a drag')
    must((rolled[0] ?? 0) >= -1.2501, 'it turns further than allowed')
    must(!(await page.evaluate(() => window.lab.seen.pick?.length)), 'a drag counts as a click')
    await rest(page)
    await close(page)

    const phone = await open('?shot=building&long', { width: 390, height: 844, scale: 2, touch: true })
    const cdp = await phone.context().newCDPSession(phone)
    const at = (/** @type {number[][]} */ points) => points.map(([x = 0, y = 0], id) => ({ x, y, id }))
    /** @param {number[][][]} path */
    const swipe = async path => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(path[0] ?? []) })
      for (const p of path.slice(1)) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(p) })
        await phone.waitForTimeout(16)
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      // The page rolls on for a while after a swipe.
      await phone.waitForTimeout(700)
    }
    const turned = () => phone.evaluate(() => [...Reflect.get(window, 'tools').s.hand.to])
    const line = (/** @type {number} */ n, /** @type {(i: number) => number[][]} */ f) => Array.from({ length: n }, (_, i) => f(i))
    await swipe(line(16, i => [[200, 600 - i * 22]]))
    must((await phone.evaluate(() => scrollY)) > 150, 'a vertical swipe does not scroll the page')
    must(Math.abs((await turned())[0] ?? 0) < 0.12, 'a vertical swipe turns the building')
    await phone.evaluate(() => (scrollTo(0, 0), void window.lab.stage.setShot({ kind: 'building' }, { instant: true })))
    await phone.waitForTimeout(200)
    await swipe(line(12, i => [[80 + i * 18, 420]]))
    must(Math.abs((await turned())[0] ?? 0) > 0.4, 'a sideways swipe does not turn the building')
    must((await phone.evaluate(() => scrollY)) === 0, 'a sideways swipe scrolls the page')
    await phone.evaluate(() => void window.lab.stage.setShot({ kind: 'building' }, { instant: true }))
    await swipe(line(12, i => [[180 - i * 6, 420], [210 + i * 6, 420]]))
    must(((await turned())[2] ?? 0) > 0.6, 'two fingers do not make it larger')
    await phone.evaluate(() => {
      ;(window.lab.seen.pick ?? []).length = 0
      void window.lab.stage.setShot({ kind: 'floor', floor: 2 }, { instant: true })
    })
    await rest(phone)
    // The first finger of two is lifted. The other one goes on alone, from where the building is. Chrome cannot be told to lift one of two fingers, so the events are made here.
    const fingers = await phone.evaluate(() => {
      const { s, run } = Reflect.get(window, 'tools')
      void s.setShot({ kind: 'building' }, { instant: true })
      run()
      const e = /** @type {HTMLElement} */ (document.querySelector('#hand'))
      Object.assign(e, { setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false })
      const fire = (/** @type {string} */ type, /** @type {number} */ pointerId, /** @type {number} */ clientX) => e.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: 'touch', clientX, clientY: 420, button: 0, buttons: 1, bubbles: true, isPrimary: pointerId === 1 }))
      const hand = () => (run(2), [...s.hand.to])
      fire('pointerdown', 1, 120)
      fire('pointerdown', 2, 240)
      for (let i = 1; i <= 8; i++) fire('pointermove', 2, 240 + i * 6)
      const pinched = hand()
      fire('pointerup', 1, 120)
      const lifted = hand()
      for (let i = 1; i <= 8; i++) fire('pointermove', 2, 288 - i * 14)
      const alone = hand()
      fire('pointerup', 2, 176)
      run()
      Object.assign(e, { setPointerCapture: Element.prototype.setPointerCapture, releasePointerCapture: Element.prototype.releasePointerCapture, hasPointerCapture: Element.prototype.hasPointerCapture })
      return { pinched, lifted, alone }
    })
    const { pinched, lifted, alone } = fingers
    must(pinched[2] > 0.15, 'two fingers do not make it larger')
    must(lifted.every((v, i) => Math.abs(v - pinched[i]) < 0.01), `lifting the first of two fingers moves the building from ${pinched.map(v => v.toFixed(2)).join(' ')} to ${lifted.map(v => v.toFixed(2)).join(' ')}`)
    must(Math.abs(alone[0] - lifted[0]) > 0.1, 'the finger that stays does not turn the building')
    must(Math.abs(alone[2] - lifted[2]) < 0.01, 'one finger alone changes the size')
    await phone.evaluate(() => {
      ;(window.lab.seen.pick ?? []).length = 0
      void window.lab.stage.setShot({ kind: 'floor', floor: 2 }, { instant: true })
    })
    await rest(phone)
    const spot = await phone.evaluate(() => window.lab.stage.where('r213'))
    await phone.touchscreen.tap(spot?.x ?? 0, spot?.y ?? 0)
    const tapped = await phone.evaluate(() => window.lab.seen.pick)
    must(JSON.stringify(tapped) === '[{"room":"r213","floor":2}]', `a tap gives ${JSON.stringify(tapped)}`)
    // What the tap opens lies under the finger at once, and the same tap may not press it.
    const through = await phone.evaluate(
      () =>
        new Promise(done => {
          Reflect.set(window, 'through', [])
          const lid = Object.assign(document.createElement('button'), { id: 'lid', style: 'position:fixed;inset:0;z-index:99;opacity:0.01' })
          for (const kind of ['mousedown', 'click']) lid.addEventListener(kind, () => Reflect.get(window, 'through').push(kind))
          window.addEventListener('pointerup', () => document.body.append(lid), { once: true, capture: true })
          done(true)
        }),
    )
    must(through, 'the lid could not be laid')
    await phone.touchscreen.tap(spot?.x ?? 0, spot?.y ?? 0)
    await phone.waitForTimeout(300)
    const heard = await phone.evaluate(() => (document.getElementById('lid')?.remove(), Reflect.get(window, 'through')))
    must(!heard.length, `a tap on a room goes on to what it opens: ${heard}`)
    await close(phone)

    // The mouse rests on a room while somebody goes through the rooms with the keys: whichever was used last counts.
    const desk = await open('?shot=floor&floor=2', { width: 1100, height: 700 })
    const lit = () => desk.evaluate(() => (Reflect.get(window, 'tools').run(), Reflect.get(window, 'tools').s.rooms.all.filter((/** @type {any} */ r) => r.shine.to > 0).map((/** @type {any} */ r) => r.id).join()))
    const over = await desk.evaluate(() => window.lab.stage.where('r209'))
    await desk.mouse.move(over?.x ?? 0, over?.y ?? 0)
    await desk.waitForTimeout(100)
    must((await lit()) === 'r209', `with the mouse on 209, ${(await lit()) || 'nothing'} is lit`)
    await desk.evaluate(() => window.lab.stage.hover('r215'))
    must((await lit()) === 'r215', `the keys go to 215, but ${(await lit()) || 'nothing'} is lit`)
    await desk.evaluate(() => window.lab.stage.setRooms({ r101: 'service' }))
    must((await lit()) === 'r215', `another room changes, and ${(await lit()) || 'nothing'} is lit instead of 215`)
    await desk.mouse.move((over?.x ?? 0) + 6, (over?.y ?? 0) + 3)
    await desk.waitForTimeout(100)
    must((await lit()) === 'r209', `the mouse moves again on 209, but ${(await lit()) || 'nothing'} is lit`)
    // Hands taken off in the middle of a drag, and two pairs of hands on one element.
    const off = await desk.evaluate(() => {
      const { stage } = window.lab
      const e = document.createElement('div')
      document.body.append(e)
      const [a, b] = [stage.bind(e, { turn: true }), stage.bind(e, { zoom: true })]
      a()
      const between = e.style.touchAction
      b()
      const after = e.style.touchAction
      e.remove()
      return { between, after }
    })
    must(off.after === '', `an element that nobody listens to any more keeps touch-action "${off.after}"`)
    await close(desk)
  },

  /** What a page does at awkward moments. */
  async page() {
    const page = await open('?shot=building', { width: 1200, height: 800 })
    const r = await page.evaluate(async () => {
      const { s, run } = Reflect.get(window, 'tools')
      const { lab } = window
      const wait = (/** @type {number} */ ms) => new Promise(ok => setTimeout(ok, ms))
      const out = /** @type {string[]} */ ([])
      // The building comes long after the stage.
      const canvas = document.createElement('canvas')
      document.body.append(canvas)
      const late = new lab.Stage({ canvas, background: '#F6F4F3' })
      late.resize(300, 200)
      let ready = 0
      late.on('ready', () => void ready++)
      await wait(300)
      if (ready) out.push('ready without a building')
      late.load(lab.hotelFrom('six'), lab.roomsOf(lab.hotelFrom('six')))
      await wait(600)
      if (ready !== 1) out.push(`a building that comes late is ready ${ready} times`)
      late.destroy()
      canvas.remove()
      // The page is scrolled while the camera is on its way.
      const full = { x: 0, y: 0, width: 1200, height: 800 }
      run()
      void s.setShot({ kind: 'floor', floor: 2 })
      run(20)
      for (const [name, rect] of /** @type {const} */ ([['scrolled', { ...full, y: -90 }], ['made narrower', { ...full, width: 700 }]])) {
        const left = () => [...s.pose.at].map((v, i) => v - s.pose.to[i])
        const before = left()
        s.setRect(rect, { instant: true })
        const most = Math.max(...left().map((v, i) => Math.abs(v - (before[i] ?? 0))))
        if (Math.max(...before.map(Math.abs)) < 0.05) out.push('the camera was not on its way')
        if (most > 1e-6) out.push(`the camera jumps by ${most.toFixed(3)} when the page is ${name}`)
      }
      s.setRect(full, { instant: true })
      // Numbers that are none.
      const [pose, rect] = [[...s.pose.to], [...s.rect.to]]
      s.setRect({ x: NaN, y: 0, width: 1200, height: 800 })
      s.setPose({ ...s.poseOf({ kind: 'building' }), azimuth: NaN })
      s.resize(NaN, 800)
      if (JSON.stringify([pose, rect]) !== JSON.stringify([[...s.pose.to], [...s.rect.to]])) out.push('takes numbers that are none')
      // A room that was removed in the meantime.
      await s.setShot({ kind: 'room', id: 'nobody' }, { instant: true })
      const white = s.rooms.all.filter((/** @type {any} */ r) => r.white.to === 1).length
      if (white) out.push(`${white} rooms are white in front of a room that is not there`)
      // A photograph while the numbers turn with the building.
      s.bind(document.body, { turn: true })()
      void s.setShot({ kind: 'floor', floor: 2 }, { instant: true })
      run()
      s.textTurn.to += Math.PI / 2
      s.wake()
      run(6)
      const was = [s.textTurn.at, s.textTurn.to, s.textTurn.speed]
      await s.picture({ kind: 'board' }, 300, 200)
      if (JSON.stringify(was) !== JSON.stringify([s.textTurn.at, s.textTurn.to, s.textTurn.speed])) out.push('a photograph stops the numbers while they turn')
      return out
    })
    for (const f of r) must(false, f)
    await close(page)
  },

  /** What a page should never say, but one day will: words that are no states, rooms nobody has told about, hotels without rooms, buildings that make no sense, spaces without size. */
  async odd() {
    const said = /** @type {string[]} */ ([])
    const page = await open('?shot=building', { width: 1000, height: 660, said })
    said.length = 0
    const out = await page.evaluate(async () => {
      const { s, run, calm, differ, pixels } = Reflect.get(window, 'tools')
      const { lab } = window
      const out = /** @type {string[]} */ ([])
      const must = (/** @type {boolean} */ good, /** @type {string} */ text) => void (good || out.push(text))
      const kind = (/** @type {string} */ id) => s.rooms.byId.get(id)?.kind
      /** How much of the picture is something else than the page, in percent. */
      const seen = () => {
        const { data, width, height } = pixels()
        let n = 0
        for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - 246) + Math.abs(data[i + 1] - 244) + Math.abs(data[i + 2] - 243) > 12) n++
        return (100 * n) / (width * height)
      }

      const was = kind('r101')
      s.setRooms({ r101: 'dirty', r102: undefined })
      run()
      must(kind('r101') === was, 'a word that is no state changes a room')

      // Nobody has said anything about these rooms.
      const building = lab.hotelFrom('presque')
      const rooms = lab.roomsOf(building).map(r => ({ ...r, id: `x${r.number}` }))
      s.load(building, rooms, { instant: true })
      run()
      must(s.rooms.all.every((/** @type {any} */ r) => r.kind === 4), 'a room nobody has told about shows a state')
      s.setRooms({ x101: 'occupied' })
      run()
      must(kind('x101') === 0 && kind('x102') === 4, 'telling about one room changes another')

      // A floor without rooms, and a hotel without any.
      for (const [name, list] of /** @type {const} */ ([['a floor without rooms', rooms.filter(r => r.floor !== 2)], ['a hotel without rooms', []]])) {
        s.load(building, list, { instant: true })
        for (const shot of [{ kind: 'arrival' }, { kind: 'building' }, { kind: 'floors' }, { kind: 'floor', floor: 2 }, { kind: 'board' }, { kind: 'room', id: 'x101' }, { kind: 'mini' }]) {
          void s.setShot(shot)
          run()
          must(!s.raf, `${name}: ${shot.kind} never comes to rest`)
          must(seen() > 2, `${name}: ${shot.kind} is empty`)
          if (shot.kind === 'board' && list.length) must([...s.board.trays.keys()].join() === '1', `${name}: the board has trays for the floors ${[...s.board.trays.keys()].join(', ')}`)
        }
      }

      // A building that makes no sense is refused in plain words, and the one before stays.
      lab.load('presque', true)
      void s.setShot({ kind: 'building' }, { instant: true })
      const good = calm()
      for (const [name, wings] of Object.entries({ 'a wing at no place': building.wings.map((w, i) => (i ? w : { ...w, x: [NaN, 20] })), 'no wings': [] })) {
        let told = ''
        try {
          s.load({ ...building, wings }, lab.rooms())
        } catch (e) {
          told = /** @type {Error} */ (e).message
        }
        must(/cannot be shown/.test(told), `${name}: load says "${told}"`)
        const d = differ(good.data, calm().data)
        must(d.most < 14, `${name}: the building before does not stay as it was (${d.most})`)
      }

      // Spaces and canvases of impossible size.
      const rect = [...s.rect.to].join()
      for (const bad of [{ x: 0, y: 0, width: 0, height: 0 }, { x: 9, y: 9, width: -50, height: -50 }, { x: 0, y: 0, width: Infinity, height: 300 }]) s.setRect(bad)
      must([...s.rect.to].join() === rect, 'a space without size is taken for one')
      const gl = s.gl.getContext()
      gl.getError()
      for (const [w, h] of [[0, 0], [20000, 100], [100, 20000], [1000, 660]]) {
        s.resize(w, h)
        s.wake()
        run(3)
        must(gl.getError() === 0, `the graphics card complains about a canvas of ${w} x ${h}`)
        must(gl.drawingBufferWidth === s.canvas.width && gl.drawingBufferHeight === s.canvas.height, `a canvas of ${w} x ${h} is asked to be ${s.canvas.width} x ${s.canvas.height}, and the graphics card can only do ${gl.drawingBufferWidth} x ${gl.drawingBufferHeight}`)
      }
      run()

      // Photographs of impossible size.
      for (const [w, h] of [[NaN, 100], [0, 100], [-5, 100], [1e6, 1e6], [Infinity, 10]]) {
        const told = await s.picture({ kind: 'board' }, w, h).then(() => '', (/** @type {Error} */ e) => e.message)
        must(/cannot be/.test(told), `a photograph of ${w} x ${h} says "${told}"`)
      }
      const d = differ(good.data, calm().data)
      must(d.most < 14, `after all of this the building looks different (${d.mean.toFixed(3)} on average, at most ${d.most})`)
      return out
    })
    for (const f of out) must(false, f)
    const [lines, broken] = [said.filter(l => l.startsWith('warning')), said.filter(l => l.startsWith('error'))]
    must(lines.length === 2 && lines.every(l => /is not a state of a room/.test(l)), `two words that are no states should give two lines on the console, there are ${lines.length}: ${lines.join(' / ').slice(0, 300)}`)
    must(!broken.length, `the console shows ${broken[0]?.slice(0, 300)}`)
    await close(page)
  },

  /** Everything ten times: the graphics card keeps nothing of it. */
  async wear() {
    const page = await open('?shot=building', { width: 900, height: 600 })
    const out = await page.evaluate(async () => {
      const { s, run } = Reflect.get(window, 'tools')
      const { lab } = window
      const gl = s.gl.getContext()
      const held = /** @type {Record<string, number>} */ ({ Buffer: 0, VertexArray: 0, Texture: 0, Framebuffer: 0, Renderbuffer: 0 })
      for (const what of Object.keys(held)) {
        const [make, free] = [gl[`create${what}`].bind(gl), gl[`delete${what}`].bind(gl)]
        gl[`create${what}`] = () => ((held[what] = (held[what] ?? 0) + 1), make())
        gl[`delete${what}`] = (/** @type {unknown} */ o) => (o && (held[what] = (held[what] ?? 0) - 1), free(o))
      }
      const jobs = /** @type {Record<string, (i: number) => unknown>} */ ({
        'another shot': i => (void s.setShot({ kind: ['building', 'floor', 'board'][i % 3], floor: 1 }), run()),
        'another hotel at once': i => (lab.load(i % 2 ? 'six' : 'u', true), run()),
        'another hotel': i => (lab.load(i % 2 ? 'six' : 'corner'), run()),
        'a photograph': i => (i || lab.load('presque', true), s.picture({ kind: 'building' }, 200 + i, 120 + i)),
        'another size': i => (s.resize(600 + i * 10, 500 + i * 3), run()),
        'a move': async i => {
          const [a, b] = [lab.rooms()[i], lab.rooms()[i + 5]]
          s.propose({ from: a?.id, to: b?.id })
          run()
          const way = s.carry(a?.id, b?.id)
          run()
          await way
        },
        'off and on': () => (s.show(false), run(), s.show(true), run()),
      })
      const out = []
      for (const [name, job] of Object.entries(jobs)) {
        for (let i = 0; i < 4; i++) await job(i)
        const before = { ...held }
        for (let i = 0; i < 10; i++) await job(i)
        const more = Object.keys(held).filter(k => (held[k] ?? 0) > (before[k] ?? 0) + 1)
        if (more.length) out.push(`${name}, ten times, leaves behind: ${more.map(k => `${(held[k] ?? 0) - (before[k] ?? 0)} ${k}`).join(', ')}`)
      }
      return out
    })
    for (const f of out) must(false, f)
    await close(page)
  },

  /** A photograph for link previews. What is on the screen must not notice it. */
  async photo() {
    const page = await open('?shot=floor&floor=2', { width: 1000, height: 640 })
    const r = await page.evaluate(async () => {
      const tools = Reflect.get(window, 'tools')
      const { s } = tools
      const before = tools.still()
      // Light that is collected again is never the same to the last bit. This is how much it differs anyway.
      s.light.forget()
      const usual = tools.differ(before.data, tools.still().data)
      const out = []
      for (const shot of [{ kind: 'arrival' }, { kind: 'building' }, { kind: 'board' }, { kind: 'room', id: 'r213' }, { kind: 'mini' }]) {
        const [w, h] = shot.kind === 'mini' ? [360, 260] : [1200, 630]
        const blob = await s.picture(shot, w, h)
        const image = await createImageBitmap(blob)
        if (blob.type !== 'image/png' || image.width !== w || image.height !== h) out.push(`${shot.kind} is ${image.width}x${image.height} ${blob.type}`)
        if (blob.size < 15000) out.push(`${shot.kind} has only ${blob.size} bytes, so it is empty`)
      }
      return { out, usual, ...tools.differ(before.data, tools.still().data) }
    })
    for (const f of r.out) must(false, f)
    must(r.mean < r.usual.mean + 0.05 && r.most < r.usual.most + 6, `the screen shows another picture afterwards (${r.mean.toFixed(3)} on average, ${r.most} at most, usual are ${r.usual.mean.toFixed(3)} and ${r.usual.most})`)
    // In the middle of a movement: the next pictures are the same as without it.
    const glide = await page.evaluate(() => {
      const { s, run, pixels, differ } = Reflect.get(window, 'tools')
      const way = (/** @type {boolean} */ photo) => {
        void s.setShot({ kind: 'floor', floor: 2 }, { instant: true })
        run()
        void s.setShot({ kind: 'building' })
        run(20)
        const list = [pixels().data]
        if (photo) s.photograph({ kind: 'board' }, 320, 200)
        // Taking it needs some time, and nothing may leap because of that.
        for (let i = 0; i < 3; i++) list.push((run(1, photo && !i ? 160 : 0), pixels().data))
        run()
        return list
      }
      const [plain, taken] = [way(false), way(true)]
      return plain.map((p, i) => ({ ...differ(p, taken[i]), step: i ? differ(p, plain[i - 1]).mean : 0 }))
    })
    glide.slice(1).forEach((d, i) => must(d.mean < 0.2 * d.step + 0.15, `${i + 1} frames after a photograph in the middle of a movement the picture is ${d.mean.toFixed(2)} away from where it should be (one frame changes it by ${d.step.toFixed(2)})`))
    await close(page)
  },

  /** No graphics card, or a hidden page. */
  async edges() {
    const page = await open('?shot=building', { width: 800, height: 500 })
    const r = await page.evaluate(async () => {
      const { lab } = window
      const { s } = Reflect.get(window, 'tools')
      /** @type {Record<string, unknown>} */
      const out = {}
      const real = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = /** @type {any} */ (() => null)
      try {
        new lab.Stage({ canvas: document.createElement('canvas'), background: '#fff' })
      } catch (e) {
        out.none = /** @type {Error} */ (e).name
      }
      HTMLCanvasElement.prototype.getContext = real
      try {
        new lab.Stage({ canvas: s.canvas, background: '#fff' })
      } catch (e) {
        out.twice = /** @type {Error} */ (e).name
      }
      // The page is hidden: no frames come, but promises are kept.
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      const wait = (/** @type {number} */ ms) => new Promise(ok => setTimeout(ok, ms))
      out.shot = await Promise.race([s.setShot({ kind: 'board' }).then(() => 'there'), wait(300)])
      out.carry = await Promise.race([s.carry('r207', 'r223').then(() => 'there'), wait(300)])
      Reflect.deleteProperty(document, 'hidden')
      document.dispatchEvent(new Event('visibilitychange'))
      // An empty hotel, rooms that do not exist, nonsense numbers.
      s.load({ ...lab.hotelFrom('six') }, [])
      await s.setShot({ kind: 'board' }, { instant: true })
      await s.setShot({ kind: 'room', id: 'nowhere' }, { instant: true })
      await s.setShot({ kind: 'floor', floor: 99 }, { instant: true })
      s.setHour(NaN)
      s.setHour(-5)
      s.setHour(99)
      s.highlight(['nowhere'])
      s.select('nowhere')
      s.hover('nowhere')
      s.propose({ from: 'nowhere', to: 'r101' })
      await s.carry('nowhere', 'r101')
      s.setRooms({ nowhere: 'closed' })
      s.setRect({ x: 0, y: 0, width: 0, height: 0 })
      s.setRect({ x: -500, y: 9000, width: 300, height: 200 })
      out.where = s.where('nowhere')
      await wait(300)
      s.resize(0, 0)
      s.resize(800, 500)
      s.setRect({ x: 0, y: 0, width: 800, height: 500 })
      lab.load('presque')
      await s.setShot({ kind: 'building' })
      await wait(100)
      out.numbers = [...s.pose.at, ...s.rect.at, ...s.rooms.all.flatMap((/** @type {any} */ r) => [...r.at.at, r.fill.at])].every(Number.isFinite)
      return out
    })
    must(r.none === 'StageUnavailable', `without WebGL the constructor gives ${r.none}`)
    must(r.twice === 'StageUnavailable', `a second stage on the same canvas gives ${r.twice}`)
    must(r.shot === 'there', 'a shot on a hidden page never arrives')
    must(r.carry === 'there', 'a guest on a hidden page never arrives')
    must(r.where === null, 'a room that does not exist has a place')
    must(r.numbers, 'some numbers are broken after nonsense')
    await rest(page)
    await close(page)
  },
}
export default checks
