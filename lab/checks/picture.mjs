// What one sees: every picture in every size, the numbers, the colours, and a camera that rests.
import { close, HOTELS, must, open, PAGE, rest } from '../bench.mjs'

/** @type {Record<string, () => Promise<void>>} */
const checks = {
  /** Every shot in every size for very different hotels: borders, size, place, numbers. */
  async shots() {
    const page = await open('?shot=building')
    let count = 0
    for (const hotel of HOTELS) {
      const found = await page.evaluate(
        ([hotel, [red, green, blue]]) => {
          const { s, run, pixels } = Reflect.get(window, 'tools')
          const { lab } = window
          const out = []
          lab.load(hotel, true)
          const floors = lab.hotelFrom(hotel).floors
          const rooms = lab.rooms()
          for (const [w, h] of /** @type {[number, number][]} */ ([[1440, 900], [1024, 768], [390, 844], [180, 130]])) {
            const shots = [{ kind: 'arrival' }, { kind: 'building' }, { kind: 'floors' }, { kind: 'floor', floor: 1 }, { kind: 'floor', floor: floors }, { kind: 'room', id: rooms[Math.floor(rooms.length / 2)]?.id ?? '' }, { kind: 'board' }, { kind: 'mini' }]
            for (const shot of shots) {
              const name = `${hotel} ${shot.kind}${'floor' in shot ? ` ${shot.floor}` : ''} ${w}x${h}`
              // Sometimes the building has only a part of the canvas. Then the rest must be exactly the page.
              const inset = shot.kind === 'building' || shot.kind === 'board' ? 24 : 0
              s.resize(w + 2 * inset, h + 2 * inset)
              s.setRect({ x: inset, y: inset, width: w, height: h }, { instant: true })
              void s.setShot(shot, { instant: true })
              const frames = run()
              if (s.raf) out.push(`${name} never comes to rest`)
              // The numbers appear, the water comes to rest, and the picture gets finer: two seconds at most.
              if (frames > 120) out.push(`${name} needs ${frames} frames to come to rest`)
              const { width, height, data } = pixels()
              const scale = width / (w + 2 * inset)
              const edge = Math.round(inset * scale)
              let [x0, y0, x1, y1, wrong] = [Infinity, Infinity, -1, -1, 0]
              for (let y = 0; y < height; y++)
                for (let x = 0; x < width; x++) {
                  const i = (y * width + x) * 4
                  const far = Math.max(Math.abs(data[i] - red), Math.abs(data[i + 1] - green), Math.abs(data[i + 2] - blue))
                  if (far > 0 && (x <= edge || y <= edge || x >= width - 1 - edge || y >= height - 1 - edge)) wrong++
                  if (far > 13) {
                    x0 = Math.min(x0, x)
                    x1 = Math.max(x1, x)
                    y0 = Math.min(y0, y)
                    y1 = Math.max(y1, y)
                  }
                }
              if (wrong) out.push(`${name}: ${wrong} pixels at the border are not the colour of the page`)
              if (x1 < 0) {
                out.push(`${name} is empty`)
                continue
              }
              const [bw, bh] = [(x1 - x0) / (w * scale), (y1 - y0) / (h * scale)]
              const [cx, cy] = [((x0 + x1) / 2 - edge) / (w * scale), ((y0 + y1) / 2 - edge) / (h * scale)]
              if (Math.max(bw, bh) < 0.62) out.push(`${name} is small: ${bw.toFixed(2)} x ${bh.toFixed(2)} of the space`)
              if (shot.kind !== 'room' && shot.kind !== 'floor' && (Math.abs(cx - 0.5) > 0.12 || Math.abs(cy - 0.5) > 0.14)) out.push(`${name} is not in the middle: ${cx.toFixed(2)} ${cy.toFixed(2)}`)
              if (shot.kind === 'board' || (shot.kind === 'floor' && w > 200)) {
                // Every number is there, large enough, upright and in line with the picture.
                const wanted = rooms.filter(r => shot.kind === 'board' || r.floor === ('floor' in shot ? shot.floor : 0))
                const { data: d, count: glyphs } = s.numbers.copies
                let [low, faint, letters] = [Infinity, 0, 0]
                for (let g = 0; g < glyphs; g++) {
                  const x = d.iAt[g * 4], z = d.iAt[g * 4 + 2]
                  const room = s.rooms.all.find((/** @type {any} */ r) => Math.abs(r.now.x - x) < r.now.wide && Math.abs(r.now.z - z) < r.now.wide && Math.abs(r.now.y - d.iAt[g * 4 + 1]) < r.now.high + 0.1)
                  if (!room || !wanted.some(r => r.id === room.id)) continue
                  letters++
                  low = Math.min(low, d.iPart[g * 4 + 2])
                  if (d.iInk[g * 4 + 1] < 0.9) faint++
                }
                const should = wanted.reduce((n, r) => n + r.number.length, 0)
                if (letters !== should) out.push(`${name}: ${letters} letters instead of ${should}`)
                if (w > 200 && (low < 7 || faint)) out.push(`${name}: numbers are ${low.toFixed(1)} pixels high, ${faint} letters are faint`)
                const t = s.textTurn.at
                const a = s.lens.project(0, 0, 0)
                const b = s.lens.project(Math.cos(t), 0, -Math.sin(t))
                const lean = (Math.atan2(a[1] - b[1], b[0] - a[0]) * 180) / Math.PI
                if (Math.abs(lean) > 14) out.push(`${name}: numbers lean ${lean.toFixed(0)} degrees`)
              }
            }
          }
          return out
        },
        /** @type {const} */ ([hotel, PAGE]),
      )
      count += 32
      for (const f of found) must(false, f)
    }
    console.log(`  ${count} pictures of ${HOTELS.length} hotels`)
    await close(page)
  },

  /** A click on every room, and exact answers for rooms that are half hidden. */
  async picking() {
    let [clicks, points] = [0, 0]
    const page = await open('?shot=floor&floor=1&still')
    for (const hotel of HOTELS) {
      const r = await page.evaluate(hotel => {
        const { s, run } = Reflect.get(window, 'tools')
        const { lab } = window
        const out = []
        lab.load(hotel, true)
        const hand = /** @type {HTMLElement} */ (document.querySelector('#hand'))
        const floors = lab.hotelFrom(hotel).floors
        let clicks = 0
        // The bench goes close to a picked room. That is not wanted here, so its ears are closed for a while.
        const ears = s.listeners.get('pick')
        const picked = /** @type {any[]} */ ([])
        s.listeners.set('pick', new Set([(/** @type {any} */ p) => picked.push(p)]))
        for (const shot of [{ kind: 'floor', floor: 1 }, { kind: 'floor', floor: Math.ceil(floors / 2) }, { kind: 'floor', floor: floors }, { kind: 'board' }]) {
          void s.setShot(shot, { instant: true })
          run()
          for (const room of lab.rooms()) {
            if ('floor' in shot && room.floor !== shot.floor) continue
            const at = s.where(room.id)
            if (!at?.visible) {
              out.push(`${hotel}: ${room.number} cannot be seen in ${shot.kind}`)
              continue
            }
            picked.length = 0
            for (const type of ['pointerdown', 'pointerup']) hand.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: at.x, clientY: at.y }))
            clicks++
            if (picked.length !== 1 || picked[0].room !== room.id) out.push(`${hotel}: a click on ${room.number} in ${shot.kind} gives ${JSON.stringify(picked)}`)
          }
        }
        s.listeners.set('pick', ears)
        return { out, clicks }
      }, hotel)
      clicks += r.clicks
      for (const f of r.out) must(false, f)
    }
    for (const hotel of ['presque', 'courtyard', 'tower']) {
      const r = await page.evaluate(hotel => {
        const { s, run, pixels } = Reflect.get(window, 'tools')
        const { lab } = window
        const out = []
        let points = 0
        lab.load(hotel, true)
        for (const kind of ['building', 'arrival', 'floors'])
          for (let n = 0; n < 14; n++) {
            const room = lab.rooms()[(n * 37 + 5) % lab.rooms().length]
            if (!room) continue
            // Only this room has a colour, so every coloured pixel belongs to it.
            s.setRooms({ [room.id]: n % 2 ? 'service' : 'occupied' }, { instant: true })
            s.highlight([room.id])
            void s.setShot({ kind }, { instant: true })
            run()
            const { width, height, data } = pixels()
            const own = (/** @type {number} */ x, /** @type {number} */ y) => {
              const i = (y * width + x) * 4
              const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
              return n % 2 ? b - r > 70 : r - b > 110 && g < 215
            }
            const mine = []
            for (let y = 3; y < height - 3; y += 2) for (let x = 3; x < width - 3; x += 2) if (own(x, y) && own(x - 2, y) && own(x + 2, y) && own(x, y - 2) && own(x, y + 2)) mine.push([x, y])
            const scale = width / innerWidth
            for (let k = 0; k < Math.min(16, mine.length); k++) {
              const [x = 0, y = 0] = mine[Math.floor((k / 16) * mine.length)] ?? []
              const hit = s.pick((x + 0.5) / scale, (height - y - 0.5) / scale)
              points++
              if (hit?.room !== room.id) out.push(`${hotel} ${kind}: ${room.number} is seen at ${x},${height - y}, but ${hit?.room} is picked`)
            }
          }
        s.highlight(null)
        return { out, points }
      }, hotel)
      points += r.points
      for (const f of r.out.slice(0, 6)) must(false, f)
      if (r.out.length > 6) must(false, `and ${r.out.length - 6} more like this`)
    }
    must(points > 700, `only ${points} points could be compared`)
    // A few real clicks through the whole browser.
    await page.evaluate(() => {
      window.lab.load('presque', true)
      void window.lab.stage.setShot({ kind: 'floor', floor: 2 }, { instant: true })
    })
    await rest(page)
    for (const id of ['r201', 'r214', 'r228']) {
      const at = await page.evaluate(id => window.lab.stage.where(id), id)
      await page.mouse.click(at?.x ?? 0, at?.y ?? 0)
      const last = await page.evaluate(() => window.lab.seen.pick?.at(-1))
      must(JSON.stringify(last) === JSON.stringify({ room: id, floor: 2 }), `a real click on ${id} gives ${JSON.stringify(last)}`)
      await page.evaluate(() => void window.lab.stage.setShot({ kind: 'floor', floor: 2 }, { instant: true }))
      await rest(page)
    }
    console.log(`  ${clicks} rooms clicked, ${points} points compared with the picture`)
    await close(page)
  },

  /** Colour belongs to the rooms that are meant, in the picture as well as in the numbers. */
  async colour() {
    const page = await open('?shot=floor&floor=2', { width: 1200, height: 800 })
    const wrong = await page.evaluate(() => {
      const tools = Reflect.get(window, 'tools')
      const { s } = tools
      /** @type {string[]} */
      const out = []
      const second = s.list.filter((/** @type {any} */ r) => r.slot.level === 2).map((/** @type {any} */ r) => r.number)
      /** Rooms of the second floor that have colour on the screen. */
      const seen = () => {
        const { width, height, data } = tools.still()
        return second.filter((/** @type {string} */ n) => {
          const at = s.where(`r${n}`)
          const room = s.rooms.byId.get(`r${n}`)
          // A closed room has no colour, and one that dissolves at the edge of the picture tells nothing.
          const edge = Math.min(at.x / width, 1 - at.x / width, at.y / height, 1 - at.y / height)
          if (!at.visible || room.kind === 3 || edge < 0.21) return room.white.at < 0.5
          let [most, count] = [0, 0]
          for (let dx = -12; dx <= 12; dx++)
            for (let dy = -12; dy <= 12; dy++) {
              const [x, y] = [Math.round(at.x) + dx, height - 1 - Math.round(at.y) - dy]
              if (x < 0 || y < 0 || x >= width || y >= height) continue
              const o = (y * width + x) * 4
              const [r, g, b] = [data[o], data[o + 1], data[o + 2]]
              const top = Math.max(r, g, b)
              if (top > 0 && (top - Math.min(r, g, b)) / top > 0.3) most++
              count++
            }
          return most > count * 0.3
        })
      }
      const must = (/** @type {string} */ when, /** @type {string[]} */ numbers) => {
        tools.run()
        const now = seen().join(' ')
        if (now !== [...numbers].sort().join(' ')) out.push(`${when}: colour in ${now || 'none'} instead of ${numbers.join(' ')}`)
      }
      must('on the floor', second)
      void s.setShot({ kind: 'room', id: 'r213' })
      // Its neighbours are white, so that one sees at once which room it is about.
      must('close to 213', ['213'])
      s.hover('r217')
      must('with the pointer on 217', ['213', '217'])
      s.hover(null)
      s.propose({ from: 'r213', to: 'r211' })
      must('with a proposed move', ['211', '213'])
      s.propose(null)
      s.highlight(['r215'])
      must('with 215 highlighted', ['215'])
      s.highlight(null)
      must('close to 213 again', ['213'])
      void s.setShot({ kind: 'floor', floor: 2 })
      must('back on the floor', second)
      s.setPose(s.poseOf({ kind: 'floor', floor: 2 }))
      must('when the page leads', second)
      s.highlight(['r204', 'r227'])
      must('with two highlighted', ['204', '227'])
      return out
    })
    for (const f of wrong) must(false, f)
    await close(page)
  },

  /** How light everything is, at every hour: the roofs are champagne and not white, shadows are never black, the dormers stand out, at night the windows shine. */
  async light() {
    const page = await open('?shot=building')
    const r = await page.evaluate(() => {
      const { s, run, pixels } = Reflect.get(window, 'tools')
      const out = /** @type {string[]} */ ([])
      const said = /** @type {string[]} */ ([])
      /** Lightness L* of 3 x 3 pixels around a point of the building, in metres. @param {Uint8Array} data @param {number[]} p */
      const light = (data, p) => {
        const { width, height } = s.canvas
        const [x, y] = s.lens.project(...p).map(Math.round)
        const sum = [0, 0, 0]
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (data[((height - 1 - y - dy) * width + x + dx) * 4 + c] ?? 0) / 9
        const luminance = [0.2126, 0.7152, 0.0722].reduce((n, k, c) => {
          const v = (sum[c] ?? 0) / 255
          return n + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        }, 0)
        return luminance > 0.008856 ? 116 * Math.cbrt(luminance) - 16 : 903.3 * luminance
      }
      const middle = (/** @type {number[]} */ list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0
      const roofs = [...s.model.roofs.values()]
      const main = roofs.find((/** @type {any} */ r) => r.part.wing === 'front' && !r.part.dormer)
      const wall = s.model.boxes.get('front/2/walls')
      const event = s.model.boxes.get('event/1/walls')
      const turns = /** @type {number[]} */ ([])
      for (const hour of [7.5, 11, 13, 18.5, 21]) {
        s.setHour(hour)
        run()
        const { data } = pixels()
        const [x0, z0, x1, z1, y, high] = main.now
        /** Points on one side of the roof, between the dormers and the ridge. side: -1 west, 1 east. */
        const side = (/** @type {number} */ side) => middle([0.2, 0.4, 0.6, 0.8].map(k => light(data, [(x0 + x1) / 2 + side * 0.12 * (x1 - x0), y + high * 0.76, z0 + k * (z1 - z0)])))
        const [west, east] = [side(-1), side(1)]
        const [bright, dark] = [Math.max(west, east), Math.min(west, east)]
        /** The brighter side of every dormer's roof. */
        const small = middle(roofs.filter((/** @type {any} */ r) => r.part.dormer && r.part.wing === 'front').map((/** @type {any} */ r) => {
          const [a, b, c, d, foot, rise] = r.now
          return Math.max(...[0.28, 0.72].map(k => light(data, [a + 0.3 * (c - a), foot + rise * 0.6, b + k * (d - b)])))
        }))
        const box = wall.now
        const south = middle([0.1, 0.3, 0.5, 0.7, 0.9].map(k => light(data, [box[0] + k * (box[3] - box[0]), box[4] - 0.35, box[5] + 0.02])))
        const shadow = Math.min(...[1.5, 2.5, 3.5].map(d => light(data, [wall.now[3] + d, 0, box[5] - 6])))
        const faces = [south, ...[0.2, 0.5, 0.8].map(k => light(data, [event.now[0] - 0.02, event.now[1] + 1.2, event.now[2] + k * (event.now[5] - event.now[2])]))]
        const ground = light(data, [0, 0, 75])
        const text = `${hour} h: roof ${bright.toFixed(1)} and ${dark.toFixed(1)}, dormers ${small.toFixed(1)}, walls up to ${Math.max(...faces).toFixed(1)}, shadow ${shadow.toFixed(1)}, ground ${ground.toFixed(1)}`
        said.push(text)
        const must = (/** @type {boolean} */ good, /** @type {string} */ what) => void (good || out.push(`${what} (${text})`))
        must(Math.abs(ground - 96.3) < 0.3, 'the ground has another colour than the page')
        must(Math.max(...faces) <= 95.6, 'a wall is as white as paper')
        must(small - bright >= 6, 'the dormers do not stand out from their roof')
        must(shadow > 64, 'a shadow is too dark')
        if (hour < 20) {
          must(bright > 57 && bright < 68, 'the sunlit roof is not copper')
          // Metal is as bright as what it shows, so in the flat light of the morning its sides come close to each other.
          must(bright - dark > (hour === 7.5 ? 1 : 5), 'both sides of the roof look the same')
          must(ground - shadow > (hour === 7.5 ? 0.5 : 8), 'the building stands there without a shadow')
        } else {
          must(bright > 54 && bright < 63, 'the roof at night has another tone')
          must(bright - dark < 4, 'the sun shines at night')
          const lit = Math.max(...Array.from({ length: 120 }, (_, i) => light(data, [box[0] + (i / 119) * (box[3] - box[0]), (box[1] + box[4]) / 2, box[5] + 0.02])))
          must(lit > 93.5, `no window shines at night (${lit.toFixed(1)})`)
        }
        const sun = s.common.uSunDir.value
        turns.push((Math.atan2(sun.x, sun.z) * 180) / Math.PI)
      }
      const turned = Math.abs((turns[3] ?? 0) - (turns[0] ?? 0))
      if (Math.min(turned, 360 - turned) < 90) out.push(`from morning to evening the sun turns by only ${turned.toFixed(0)} degrees`)
      return { out, said }
    })
    for (const f of r.out) must(false, f)
    for (const t of r.said) console.log(`  ${t}`)
    await close(page)

    // The small houses on a roof leave no dark marks beside them, whatever else the hotel has.
    const roofs = await open('?shot=building', { width: 1200, height: 800 })
    const marks = await roofs.evaluate(() => {
      const { s, run, pixels } = Reflect.get(window, 'tools')
      const { lab } = window
      const out = /** @type {string[]} */ ([])
      const all = 'reception.restaurant.pool.hall'
      for (const hotel of ['presque', `straight-5-4-pitched-${all}`, `straight-3-60-pitched-${all}`, `tower-3-12-pitched-${all}`, `tower-5-4-pitched-reception.restaurant`]) {
        lab.load(hotel, true)
        run()
        const { data, width, height } = pixels()
        const wing = lab.hotelFrom(hotel).wings.find((/** @type {any} */ w) => w.dormers)
        const roof = [...s.model.roofs.values()].find((/** @type {any} */ r) => r.part.wing === wing?.id && !r.part.dormer)
        if (!roof) {
          out.push(`${hotel} has no roof with small houses`)
          continue
        }
        // The side of the roof they stand on, as it is seen.
        const [x0, z0, x1, z1, y, high] = roof.now
        const corners = [[x0, y, z0], [(x0 + x1) / 2, y + high, z0], [(x0 + x1) / 2, y + high, z1], [x0, y, z1]].map(p => s.lens.project(...p))
        const area = new Path2D(`M${corners.map(c => `${c[0]},${c[1]}`).join('L')}Z`)
        const c = /** @type {CanvasRenderingContext2D} */ (document.createElement('canvas').getContext('2d'))
        let [n, dark] = [0, 0]
        for (let y = Math.floor(Math.min(...corners.map(c => c[1]))); y <= Math.max(...corners.map(c => c[1])); y++)
          for (let x = Math.floor(Math.min(...corners.map(c => c[0]))); x <= Math.max(...corners.map(c => c[0])); x++) {
            if (!c.isPointInPath(area, x, y)) continue
            n++
            const o = ((height - 1 - y) * width + x) * 4
            // Copper, but darker than any shade on this roof.
            if ((data[o] ?? 0) < 100 && (data[o] ?? 0) - (data[o + 2] ?? 0) > 12) dark++
          }
        if (dark > 0.004 * n) out.push(`${hotel}: ${((100 * dark) / n).toFixed(1)} % of the roof with the small houses is covered with dark marks`)
      }
      return out
    })
    for (const f of marks) must(false, f)
    await close(roofs)

    // A quiet wood behind the building, on every screen.
    for (const [hotel, width, height, least, most] of /** @type {const} */ ([['presque', 1440, 900, 20, 48], ['presque', 390, 844, 16, 48], ['tower', 1440, 900, 12, 34], ['tower', 390, 844, 6, 34], ['courtyard', 1440, 900, 12, 40]])) {
      const page = await open(`?shot=building&building=${hotel}`, { width, height })
      const trees = await page.evaluate(() => Reflect.get(window, 'tools').s.model.trees.filter((/** @type {any} */ t) => t.grown.at > 0.5 && t.seen.at > 0.5).length)
      must(trees >= least && trees <= most, `${hotel} ${width}x${height} has ${trees} trees`)
      await close(page)
    }
  },

  /** Every room carries its own number, where() points at the room, and what is in a room does not change the size of its number. */
  async numbers() {
    for (const [query, width, height] of /** @type {const} */ ([['?shot=board', 1440, 900], ['?shot=board&building=tower', 1440, 900], ['?shot=floor&floor=2', 1440, 900], ['?shot=board', 390, 844]])) {
      const page = await open(query, { width, height, scale: 2 })
      const r = await page.evaluate(near => {
        const tools = Reflect.get(window, 'tools')
        const { s, run, pixels } = tools
        const out = /** @type {string[]} */ ([])
        const [W, H] = [54, 18]
        const face = `600 96px ${s.numbers.font}`
        const c = /** @type {CanvasRenderingContext2D} */ (Object.assign(document.createElement('canvas'), { width: 700, height: 200 }).getContext('2d', { willReadFrequently: true }))
        /** Brightness on a grid over a number, without its mean and with size 1. @param {number[]} list */
        const plain = list => {
          const mean = list.reduce((a, b) => a + b, 0) / list.length
          const size = Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0)) || 1
          return list.map(v => (v - mean) / size)
        }
        /** How a text would look. @param {string} text */
        const ideal = text => {
          c.font = face
          const wide = c.measureText(text).width
          const high = c.measureText('0').actualBoundingBoxAscent
          c.clearRect(0, 0, 700, 200)
          c.fillText(text, 20, 150)
          const { data } = c.getImageData(0, 0, 700, 200)
          return plain(Array.from({ length: W * H }, (_, i) => data[(Math.round(150 - high + (((i / W) | 0) + 0.5) / H * high) * 700 + Math.round(20 + ((i % W) + 0.5) / W * wide)) * 4 + 3] ?? 0))
        }
        const list = s.numbers.list.filter((/** @type {any} */ l) => s.floor === null || l.r.now.level === s.floor)
        const texts = new Map(list.map((/** @type {any} */ l) => [l.r.number, ideal(l.r.number)]))
        /** What is really drawn where the number of a room lies. @param {string} id @param {Uint8Array} data */
        const drawn = (id, data) => {
          const n = s.numbers.place(id)
          const [ct, st] = [Math.cos(s.textTurn.at), Math.sin(s.textTurn.at)]
          const { width, height } = s.canvas
          return plain(Array.from({ length: W * H }, (_, i) => {
            const [a, b] = [(((i % W) + 0.5) / W) * 2 - 1, 1 - ((((i / W) | 0) + 0.5) / H) * 2]
            const [x, y] = s.lens.project(n.x + ct * a * n.wide - st * b * n.high, n.y, n.z - st * a * n.wide - ct * b * n.high).map(Math.floor)
            const o = ((height - 1 - y) * width + x) * 4
            return 0.3 * (data[o] ?? 0) + 0.6 * (data[o + 1] ?? 0) + 0.1 * (data[o + 2] ?? 0)
          }))
        }
        const like = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.abs(a.reduce((n, v, i) => n + v * (b[i] ?? 0), 0))
        run()
        s.paint('still')
        const { data } = pixels()
        let read = 0
        for (const { r } of list) {
          const seen = drawn(r.id, data)
          const [best, by] = [...texts].map(([text, t]) => /** @type {const} */ ([text, like(seen, t)])).sort((a, b) => b[1] - a[1])[0] ?? ['', 0]
          if (best !== r.number) out.push(`room ${r.number} carries the number ${best} (${by.toFixed(2)} alike)`)
          else if (by < 0.6) out.push(`the number of ${r.number} is hard to read (${by.toFixed(2)} alike)`)
          read++
        }
        // One size, whatever is in the rooms.
        const by = new Map()
        for (const { r } of list) by.set(r.kind, [...(by.get(r.kind) ?? []), s.numbers.place(r.id).high])
        const sizes = [...by.values()].map(v => Math.max(...v))
        if (Math.max(...sizes) / Math.min(...sizes) > 1.12) out.push(`numbers have other sizes in other rooms (${sizes.map(v => v.toFixed(2)).join(' ')} metres)`)

        // where() against the picture: one free room in colour between white ones. Its water is seen as one coloured field, and where() is its middle.
        s.setRooms(Object.fromEntries(s.list.map((/** @type {any} */ r) => [r.id, 'available'])), { instant: true })
        const ratio = s.canvas.width / s.width
        let compared = 0
        for (const { r } of list.filter((/** @type {any} */ _, /** @type {number} */ i) => i % Math.ceil(list.length / 9) === 1)) {
          s.highlight([r.id])
          run()
          s.paint('still')
          const { data, width, height } = pixels()
          const p = s.where(r.id)
          const [x, y] = [Math.round(p.x * ratio), Math.round(p.y * ratio)]
          const green = (/** @type {number} */ x, /** @type {number} */ y) => {
            const o = ((height - 1 - y) * width + x) * 4
            return (data[o + 1] ?? 0) - (data[o] ?? 0) > 40
          }
          /** From the middle outwards until the colour ends. A number in the way does not count. */
          const reach = (/** @type {number} */ dx, /** @type {number} */ dy) => {
            let [last, n] = [0, 0]
            for (let gap = 0; gap < 30 * ratio; n++) {
              if (green(x + dx * n, y + dy * n)) [last, gap] = [n, 0]
              else gap++
            }
            return last
          }
          const [left, right, up, down] = [reach(-1, 0), reach(1, 0), reach(0, -1), reach(0, 1)]
          const [aside, high] = [(right - left) / 2 / ratio, (down - up) / 2 / ratio]
          if (left + right < 8 || up + down < 8) out.push(`where() does not point at ${r.number}`)
          else if (Math.abs(aside) > 3.5 || Math.abs(high) > 4.5) out.push(`where() is ${aside.toFixed(1)} and ${high.toFixed(1)} px beside the middle of ${r.number}`)
          // The colour is the water. The glass around it is a little wider, and seen from the side a room looks wider than its front.
          else if (p.half < (left + right) / 2 / ratio - 2 || p.half > (left + right) / ratio) out.push(`where() says that ${r.number} is ${(2 * p.half).toFixed(0)} px wide, it is ${((left + right) / ratio).toFixed(0)}`)
          compared++
        }
        s.highlight(null)
        run()

        // In front of a single room every number that is there can be read: none is cut by another room, by the bars of a closed one, or by the edge of the picture.
        let close = 0
        if (near) {
          s.setRooms(window.lab.states(), { instant: true })
          // Closed rooms, and every third of the others.
          for (const one of s.list.filter((/** @type {any} */ r, /** @type {number} */ i) => r.slot.level === 2 && (i % 3 === 0 || s.states[r.id] === 'closed'))) {
            void s.setShot({ kind: 'room', id: one.id }, { instant: true })
            s.select(one.id)
            run(45)
            s.paint('still')
            const { data } = pixels()
            const there = s.numbers.list.filter((/** @type {any} */ l) => l.ink > 0.3)
            if (!there.some((/** @type {any} */ l) => l.r.id === one.id)) out.push(`the picture of ${one.number} does not show its number`)
            if (s.rooms.byId.get(one.id).shine.at > 0.01) out.push(`the picture of ${one.number}: a white line around it strikes through the numbers behind it`)
            for (const { r } of there) {
              const by = like(drawn(r.id, data), ideal(r.number))
              if (by < 0.9) out.push(`the picture of ${one.number}: the number ${r.number} is struck through (${by.toFixed(2)} alike)`)
              close++
            }
          }
        }
        return { out, read, compared, close }
      }, query === '?shot=floor&floor=2')
      for (const f of r.out.slice(0, 5)) must(false, `${query} ${width}x${height}: ${f}`)
      if (r.out.length > 5) must(false, `${query} ${width}x${height}: and ${r.out.length - 5} more like this`)
      console.log(`  ${query} ${width}x${height}: ${r.read} numbers read, where() compared for ${r.compared} rooms${r.close ? `, ${r.close} numbers read close to single rooms` : ''}`)
      await close(page)
    }

    // The number of an empty room lies on its floor. While that dissolves, the number goes with it and never before it.
    const page = await open('?shot=floor&floor=2', { width: 1200, height: 750 })
    const lost = await page.evaluate(() => {
      const { s, run, pixels } = Reflect.get(window, 'tools')
      s.setRooms(Object.fromEntries(s.list.map((/** @type {any} */ r) => [r.id, 'closed'])), { instant: true })
      run()
      /** How clearly a number stands out: how much darker its ink is than what is around it. */
      const ink = (/** @type {string} */ id) => {
        const { data, width, height } = pixels()
        const n = s.numbers.place(id)
        if (!n) return 0
        const [x, y] = s.lens.project(n.x, n.y, n.z).map(Math.round)
        const list = []
        for (let dx = -16; dx <= 16; dx++) for (let dy = -7; dy <= 7; dy++) list.push(data[((height - 1 - y - dy) * width + x + dx) * 4 + 1] ?? 0)
        list.sort((a, b) => a - b)
        return (list[Math.floor(list.length * 0.9)] ?? 0) - (list[Math.floor(list.length * 0.1)] ?? 0)
      }
      const rooms = ['r205', 'r212', 'r219', 'r226']
      const before = rooms.map(ink)
      const out = /** @type {string[]} */ ([])
      void s.setShot({ kind: 'board' })
      let last = before
      for (let f = 1; f <= 6; f++) {
        run(1)
        const now = rooms.map(ink)
        // It may only fade, a little in every frame.
        now.forEach((v, i) => (last[i] ?? 0) - v > 0.45 * (before[i] ?? 0) && out.push(`the number of the empty room ${rooms[i]} is gone at once in frame ${f} (${(last[i] ?? 0).toFixed(0)} to ${v.toFixed(0)})`))
        last = now
      }
      return out
    })
    for (const f of lost) must(false, f)
    await close(page)
  },

  /** A room under the pointer steps out at once, a chosen one further and with a line around it. Its colour says its state and stays the same. */
  async chosen() {
    for (const query of ['?shot=floor&floor=2', '?shot=board']) {
      const page = await open(query, { scale: 2 })
      const r = await page.evaluate(() => {
        const { s, run, pixels } = Reflect.get(window, 'tools')
        const out = /** @type {string[]} */ ([])
        const room = s.rooms.byId.get('r209')
        const other = s.rooms.byId.get('r215')
        s.setRooms({ r209: 'occupied', r215: 'occupied' }, { instant: true })
        run()
        const ratio = s.canvas.width / s.width
        /** The colour of the lid beside the number: the middle of all that is seen there. */
        const lid = () => {
          const { data, width, height } = pixels()
          const n = room.now
          const list = /** @type {number[][]} */ ([])
          for (const a of [-0.42, 0.42]) for (const b of [-0.3, 0, 0.3]) {
            const [x, y] = s.lens.project(n.x + a * n.wide * Math.cos(n.turn) + b * n.deep * Math.sin(n.turn), n.y + n.top, n.z - a * n.wide * Math.sin(n.turn) + b * n.deep * Math.cos(n.turn)).map(Math.round)
            const o = ((height - 1 - y) * width + x) * 4
            list.push([data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0])
          }
          return [0, 1, 2].map(c => list.map(v => v[c] ?? 0).sort((x, y) => x - y)[3] ?? 0)
        }
        /** White pixels right around the room. */
        const white = () => {
          const { data, width, height } = pixels()
          const n = room.now
          const corners = [[-1, 0, -1], [1, 0, -1], [-1, 0, 1], [1, 0, 1], [-1, 1, -1], [1, 1, -1], [-1, 1, 1], [1, 1, 1]].map(([a = 0, h = 0, b = 0]) => s.lens.project(n.x + (a * n.wide * Math.cos(n.turn) + b * n.deep * Math.sin(n.turn)) / 2, n.y + h * n.high, n.z + (b * n.deep * Math.cos(n.turn) - a * n.wide * Math.sin(n.turn)) / 2))
          const [xs, ys] = [corners.map(c => c[0]), corners.map(c => c[1])]
          let count = 0
          for (let y = Math.floor(Math.min(...ys)) - 8; y <= Math.max(...ys) + 8; y++) for (let x = Math.floor(Math.min(...xs)) - 8; x <= Math.max(...xs) + 8; x++) {
            const o = ((height - 1 - y) * width + x) * 4
            if (Math.min(data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0) > 249) count++
          }
          return { count, around: 2 * (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)) }
        }
        const say = (/** @type {boolean} */ good, /** @type {string} */ text) => void (good || out.push(text))
        const [foot, high, colour, plain] = [room.now.y, room.now.high, lid(), white()]
        const lift = () => (room.now.y - foot) / high
        s.hover('r209')
        run(7)
        say(lift() > 0.16, `0.12 seconds after the pointer came, the room has risen by ${(100 * lift()).toFixed(0)} % of its height`)
        run()
        say(lift() > 0.17 && lift() < 0.25, `a room under the pointer rises by ${(100 * lift()).toFixed(0)} % of its height`)
        s.hover(null)
        s.select('r209')
        run()
        say(lift() >= 0.4 && lift() <= 0.5, `a chosen room rises by ${(100 * lift()).toFixed(0)} % of its height`)
        const line = white()
        // Two CSS pixels wide, on all sides that are seen.
        say(line.count - plain.count > line.around * ratio * 0.9, `the line around a chosen room has ${line.count - plain.count} white pixels for ${line.around.toFixed(0)} pixels of its outline`)
        const now = lid()
        say(Math.max(...now.map((v, i) => Math.abs(v - (colour[i] ?? 0)))) <= 9, `a chosen room changes its colour from ${colour.join(' ')} to ${now.join(' ')}`)
        say(other.now.y === other.at.at[1] + s.levels.lift[other.now.level] + s.levels.away[other.now.level] || Math.abs(other.up.at) < 1e-3, 'another room rises as well')
        s.select(null)
        run()
        say(Math.abs(lift()) < 2e-3 && white().count < plain.count + 40, 'something of the choice stays behind')
        return out
      })
      for (const f of r) must(false, `${query}: ${f}`)
      await close(page)
    }
  },

  /** While the camera rests, only what changes may change: no edge trembles, no number is cut by the water under it, nothing leaves a trail. */
  async calm() {
    for (const [query, scale] of /** @type {const} */ ([['?shot=floor&floor=1', 1], ['?shot=board', 2], ['?shot=building', 1]])) {
      const page = await open(query, { width: 1100, height: 700, scale })
      const r = await page.evaluate(([readable, onBoard]) => {
        const { s, run, pixels } = Reflect.get(window, 'tools')
        const { lab } = window
        const out = /** @type {string[]} */ ([])
        const [w, h] = [s.canvas.width, s.canvas.height]
        /** Share of the pixels that are clearly different, in percent. @param {Uint8Array} a @param {Uint8Array} b @param {number} by @param {(x: number, y: number) => boolean} [where] */
        const changed = (a, b, by, where = () => true) => {
          let [n, all] = [0, 0]
          const far = (/** @type {number} */ i) => Math.abs(/** @type {number} */ (a[i]) - /** @type {number} */ (b[i])) > by
          for (let y = 0, i = 0; y < h; y++)
            for (let x = 0; x < w; x++, i += 4) {
              if (!where(x, y)) continue
              all++
              if (far(i) || far(i + 1) || far(i + 2)) n++
            }
          return (100 * n) / Math.max(1, all)
        }
        // Without water, because that moves as long as something else does.
        s.setRooms(Object.fromEntries(lab.rooms().map((/** @type {any} */ r, /** @type {number} */ i) => [r.id, i % 7 === 6 ? 'closed' : 'occupied'])), { instant: true })
        run()
        // Woken without any reason.
        s.wake()
        run(1)
        const first = pixels().data
        run()
        const last = pixels().data
        const woken = changed(first, last, 10)
        if (woken > 0.05) out.push(`${woken.toFixed(2)} % of the picture trembles when it is drawn again`)
        // The pointer comes over a room: the picture far away from it stays as it is.
        const room = s.rooms.byId.get('r111')
        const spot = s.where('r111')
        const ratio = w / s.width
        const [cx, cy] = [spot.x * ratio, h - spot.y * ratio]
        const elsewhere = (/** @type {number} */ x, /** @type {number} */ y) => Math.hypot(x - cx, y - cy) > 130 * ratio
        s.hover('r111')
        let most = 0
        for (let f = 0; f < 24; f += 3) {
          run(3)
          most = Math.max(most, changed(last, pixels().data, 10, elsewhere))
        }
        if (most > 0.05) out.push(`${most.toFixed(2)} % of the picture trembles while the pointer is on another room`)
        if (room.shine.at < 0.5 && room.up.at < 0.5) out.push('the pointer has no effect')
        s.hover(null)
        run()
        // Rooms empty and fill again. A number that nothing may cover looks the same as one that is covered by nothing.
        const inks = [s.numbers.scene, s.numbers.fades].flatMap(g => g.children.map((/** @type {any} */ m) => m.material))
        let cut = 0
        if (readable)
          for (let round = 0; round < 4; round++) {
            s.setRooms(lab.statesOf(lab.rooms(), 5 + round * 7))
            for (let f = 0; f < 26; f += 2) {
              run(2)
              s.paint('still')
              const covered = pixels().data
              for (const m of inks) m.depthTest = false
              s.paint('still')
              const free = pixels().data
              for (const m of inks) m.depthTest = true
              cut = Math.max(cut, changed(covered, free, 12))
            }
            run()
          }
        if (cut > 0.002) out.push(`numbers are cut by what is in the rooms (${cut.toFixed(3)} % of the picture)`)
        // While something fades, the picture is the same as one that is drawn without a memory, apart from its finest edges.
        const [a, b] = ['r103', 'r117']
        /** @type {[string, () => void][]} */
        const stories = [['the pointer comes', () => s.hover(a)], ['the pointer goes', () => s.hover(null)], ['two rooms are highlighted', () => s.highlight([a, b])], ['all rooms get their colour back', () => s.highlight(null)], ['a move is proposed', () => s.propose({ from: a, to: b })], ['a guest moves', () => void s.carry(a, b)], ['evening comes', () => s.setHour(20)]]
        for (const [name, start] of stories) {
          start()
          let trail = 0
          for (let f = 0; f < 72; f += 3) {
            run(3)
            const shown = pixels().data
            const { remembered, exact } = s.picture_
            s.paint('still')
            Object.assign(s.picture_, { remembered, exact })
            trail = Math.max(trail, changed(shown, pixels().data, 48))
          }
          // In the building the rooms that were lower rise again. While they do, their edges are drawn once and not from many pictures. Polished edges are bright, so more of their dots count.
          const limit = name.startsWith('all rooms') && !onBoard ? 1.8 : 0.2
          if (trail > limit) out.push(`${trail.toFixed(2)} % of the picture lag behind when ${name}`)
          if (name === 'a guest moves') {
            run(400)
            s.propose(null)
          }
          run()
        }
        s.setHour(11)
        run()
        // What is remembered must fit to what is there: right after a change and when it has settled, there is no ghost of the old colours.
        s.setRooms(Object.fromEntries(lab.rooms().map((/** @type {any} */ r) => [r.id, 'available'])))
        run()
        const slow = pixels().data
        s.cut()
        s.wake()
        run()
        const clean = pixels().data
        const ghost = changed(slow, clean, 4)
        if (ghost > 0.05) out.push(`${ghost.toFixed(2)} % of the picture still show what was there before`)
        return out
      }, [!query.includes('building'), query.includes('board')])
      for (const f of r) must(false, `${query} x${scale}: ${f}`)
      await close(page)
    }
    // Bubbles rise close to the viewer, and nothing else moves.
    const page = await open('?shot=room&room=208', { width: 1100, height: 700 })
    const smeared = await page.evaluate(() => {
      const { s, run, pixels } = Reflect.get(window, 'tools')
      s.wake()
      for (let f = 0; f < 40; f++) {
        s.stirred = 1
        run(1)
      }
      const shown = pixels().data
      s.paint('still')
      const direct = pixels().data
      let n = 0
      for (let i = 0; i < shown.length; i += 4) if (Math.abs(shown[i] - direct[i]) > 36) n++
      return (400 * n) / shown.length
    })
    must(smeared < 0.025, `bubbles leave a trail (${smeared.toFixed(3)} % of the picture)`)
    await close(page)
  },

  /** The thread of a proposed move: it never lies on the numbers of its two rooms, and nothing about it jumps. */
  async thread() {
    let count = 0
    for (const [query, width, height] of /** @type {const} */ ([
      ['?shot=floor&floor=2', 1440, 900], ['?shot=floor&floor=2', 390, 844], ['?shot=board', 1440, 900], ['?shot=board', 390, 844], ['?shot=board&building=tower', 1440, 900], ['?shot=board&building=tower', 390, 844], ['?shot=floor&floor=3&building=courtyard', 1440, 900],
    ])) {
      const page = await open(`${query}&still`, { width, height })
      const r = await page.evaluate(() => {
        const { s } = Reflect.get(window, 'tools')
        /** @typedef {[number, number]} P */
        /** @typedef {[number, number, number]} V */
        const eye = [s.lens.eye.x, s.lens.eye.y, s.lens.eye.z]
        const rooms = s.rooms.all.filter((/** @type {any} */ r) => r.now.fade > 0.9 && (s.floor === null || r.now.level === s.floor) && s.numbers.place(r.id))
        const u = s.arc.uniforms
        const [st, ct] = [Math.sin(s.textTurn.at), Math.cos(s.textTurn.at)]
        /** The four corners of a number on the screen. @param {string} id @returns {P[]} */
        const box = id => {
          const n = s.numbers.place(id)
          return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a = 0, c = 0]) => s.lens.project(n.x + ct * a * n.wide - st * c * n.high, n.y, n.z - st * a * n.wide - ct * c * n.high))
        }
        /** How far a point is from a number, less than zero inside. @param {P[]} poly @param {P} point */
        const gap = (poly, [x, y]) => {
          let [near, inside] = [Infinity, false]
          poly.forEach(([ax, ay], i) => {
            const [bx, by] = /** @type {P} */ (poly[(i + 1) % poly.length])
            const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
            near = Math.min(near, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)))
            if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
          })
          return inside ? -near : near
        }
        const at = (/** @type {string} */ name) => /** @type {V} */ ([u[name].value.x, u[name].value.y, u[name].value.z])
        const bad = /** @type {string[]} */ ([])
        const skip = Math.max(1, Math.floor(rooms.length ** 2 / 1500))
        let [k, pairs] = [0, 0]
        for (const a of rooms)
          for (const b of rooms) {
            if (a === b || k++ % skip) continue
            pairs++
            s.thread.pair = { from: a.id, to: b.id }
            s.thread.shown.jump(1)
            s.thread.drawn.jump(1)
            s.writeArc(eye)
            const [A, B, C, D] = [at('uA'), at('uB'), at('uC'), at('uD')]
            const boxes = [box(a.id), box(b.id)]
            for (const [i, end, size] of /** @type {[number, V, number][]} */ ([[0, A, u.uFeet.value.x / 1.9], [1, D, u.uFeet.value.y / 1.9]])) {
              const [p, q] = [s.lens.project(...end), s.lens.project(end[0] + ct * size, end[1], end[2] - st * size)]
              const free = gap(/** @type {P[]} */ (boxes[i]), p) - Math.hypot(q[0] - p[0], q[1] - p[1])
              if (free < -0.5) bad.push(`the ${i ? 'ring' : 'dot'} of ${a.number} to ${b.number} lies ${(-free).toFixed(1)} px on the number`)
            }
            for (let t = 0; t <= 1; t += 1 / 40) {
              const m = 1 - t
              const p = s.lens.project(...[0, 1, 2].map(i => m ** 3 * (A[i] ?? 0) + 3 * m * m * t * (B[i] ?? 0) + 3 * m * t * t * (C[i] ?? 0) + t ** 3 * (D[i] ?? 0)))
              const free = Math.min(...boxes.map(b => gap(b, p)))
              if (free < -0.8) {
                bad.push(`the thread of ${a.number} to ${b.number} runs ${(-free).toFixed(1)} px deep over a number`)
                break
              }
            }
          }
        return { bad, pairs }
      })
      count += r.pairs
      for (const f of r.bad.slice(0, 4)) must(false, `${query} ${width}x${height}: ${f}`)
      if (r.bad.length > 4) must(false, `${query} ${width}x${height}: and ${r.bad.length - 4} more like this`)
      await close(page)
    }
    console.log(`  ${count} pairs of rooms`)

    const page = await open('?shot=floor&floor=2', { width: 960, height: 600 })
    const found = await page.evaluate(async () => {
      const { s, run } = Reflect.get(window, 'tools')
      const out = /** @type {string[]} */ ([])
      let landed = 0
      const story = /** @type {Record<number, () => void>} */ ({
        0: () => s.propose({ from: 'r206', to: 'r221' }),
        // Changed while it is still being drawn, and again when it is there.
        20: () => s.propose({ from: 'r206', to: 'r219' }),
        110: () => s.propose({ from: 'r206', to: 'r223' }),
        // The other room is on another floor, then on the board.
        200: () => s.propose({ from: 'r206', to: 'r109' }),
        280: () => void s.setShot({ kind: 'floor', floor: 1 }),
        360: () => void s.setShot({ kind: 'board' }),
        460: () => s.carry('r206', 'r109').then(() => landed++),
        480: () => s.propose({ from: 'r101', to: 'r110' }),
        // Taken back and proposed once more.
        800: () => s.propose(null),
        806: () => s.propose({ from: 'r101', to: 'r110' }),
        // Two moves of the same guest.
        860: () => s.carry('r101', 'r110').then(() => landed++),
        900: () => s.carry('r101', 'r110').then(() => landed++),
      })
      const u = s.arc.uniforms
      /** @type {{ seen: number, ends: number[], drawn: number, light: number }[]} */
      const track = []
      for (let f = 0; f < 1240; f++) {
        story[f]?.()
        if (!s.raf) s.wake()
        run(1)
        if (f % 60 === 0) await Promise.resolve()
        const [a, d, l] = [u.uA.value, u.uD.value, u.uAt.value]
        track.push({ seen: s.arc.scene.visible ? u.uShown.value : 0, ends: [a.x, a.y, a.z, d.x, d.y, d.z], drawn: u.uDrawn.value, light: s.arc.light.visible ? u.uShown.value * u.uClear.value * (l.x + 1000) : 0 })
      }
      for (let f = 2; f < track.length; f++) {
        const [a, b, c] = /** @type {[typeof track[0], typeof track[0], typeof track[0]]} */ ([track[f - 2], track[f - 1], track[f]])
        if (Math.abs(c.seen - b.seen) > 0.2) out.push(`it appears or vanishes at once in frame ${f} (${b.seen.toFixed(2)} to ${c.seen.toFixed(2)})`)
        if (b.seen < 0.06 || c.seen < 0.06) continue
        if (b.drawn - c.drawn > 0.02) out.push(`a part of it is gone at once in frame ${f}`)
        if (b.light > 0 !== c.light > 0 && f !== 0 && b.seen > 0.06 && c.light === 0) out.push(`the guest's light is gone at once in frame ${f}`)
        if (a.seen > 0.06) c.ends.forEach((v, i) => Math.abs(v - 2 * (b.ends[i] ?? 0) + (a.ends[i] ?? 0)) > 0.6 && out.push(`its end jumps in frame ${f}`))
      }
      if (landed !== 3) out.push(`${landed} of 3 guests arrived`)
      const kind = (/** @type {string} */ id) => s.rooms.byId.get(id).want
      if (kind('r109') !== 0 || kind('r206') !== 2) out.push(`after a move the rooms are ${kind('r206')} and ${kind('r109')} instead of 2 and 0`)
      s.propose(null)
      run()
      if (s.arc.scene.visible) out.push('it stays although nothing is proposed')
      if (s.raf) out.push('it never comes to rest')
      return out
    })
    for (const f of found.slice(0, 8)) must(false, f)
    if (found.length > 8) must(false, `and ${found.length - 8} more like this`)
    await close(page)
  },
}
export default checks
