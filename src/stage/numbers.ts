// Room numbers. They lie on the surface of what is in the room, like paint on a lid, and stay sharp at every size because they are stored as distances, not as pixels.
import { DataTexture, Group, LinearFilter, RedFormat, UnsignedByteType } from 'three'
import { TOP } from './deal'
import type { Lens, V3 } from './camera'
import { COMMON } from './glsl'
import { Copies, faceSquares, material, mesh, type Uniforms } from './kit'
import { border } from './picture'
import { PRINT, type Board } from './plan'
import type { LiveRoom } from './rooms'
import { clamp, ease, mix, Spring } from './spring'

const EM = 128
const PAD = 20
const CELL = EM + 2 * PAD
const REACH = 16
/** Height of a digit, in em. */
const DIGIT = PRINT.digit
/** Points around a number: from all of them one has to see the camera. */
const AROUND = [-1, -0.35, 0.35, 1].flatMap(a => [[a, -1], [a, 1]] as const)
/** Free space around a number on its surface, both sides together, metres: normally, and when the rooms are very small on the screen. */
const [RIM, NARROW] = [0.8, PRINT.free]
/** A digit with the air above and below that looks best, in em. */
const LINE = DIGIT * 1.55
/** The air is given up when a digit would become smaller than this many pixels. */
const LEAST = 7.5
/** Digits that are lower than this many pixels only look like dust. Then a picture has no numbers at all. */
const DUST = 3.9

const VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
in vec4 iAt;
in vec4 iTurn;
in vec4 iPart;
in vec4 iInk;
in vec2 iSway;
uniform mat4 uView;
uniform vec2 uGrid;
uniform float uPass;
out vec2 vUv;
out vec3 vP;
flat out vec4 vInk;
flat out float vSize;
void main() {
  vec2 e = (iTurn.zw + (position.xy - vec2(0.0, 0.5)) * ${(CELL / EM).toFixed(5)}) * iAt.w;
  /* To the right, and away from the camera. */
  vec2 q = vec2(iTurn.x, -iTurn.y) * e.x + vec2(-iTurn.y, -iTurn.x) * e.y;
  vP = vec3(iAt.x + q.x, iAt.y + dot(q, iSway), iAt.z + q.y);
  vUv = (iPart.xy + vec2(position.x, 1.0 - position.y)) / uGrid;
  vInk = iInk;
  vSize = iPart.z;
  gl_Position = uView * vec4(vP, 1.0);
  bool solid = iInk.w > 0.999;
  if (iInk.y < 0.01 || solid != (uPass < 0.5)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const FRAGMENT = /* glsl */ `
${COMMON}
uniform sampler2D uGlyphs;
in vec2 vUv;
in vec3 vP;
flat in vec4 vInk;
flat in float vSize;
out vec4 result;
void main() {
  float d = texture(uGlyphs, vUv).r;
  float w = max(fwidth(d) * 0.62, 0.004);
  /* Very small numbers get a little more weight. */
  float a = smoothstep(0.5 - w, 0.5 + w, d + 0.035 * (1.0 - smoothstep(10.0, 18.0, vSize)));
  vec3 dark = vec3(0.0185, 0.0056, 0.0024), white = vec3(1.0), grey = vec3(0.115, 0.088, 0.102);
  vec3 c = vInk.x < 0.5 ? dark : vInk.x < 2.5 ? white : grey;
  /* On a white room the number is quiet grey, but still easy to read. */
  c = mix(c, vec3(0.185, 0.155, 0.172), smoothstep(0.05, 0.6, vInk.z));
  result = vec4(display(c), a * vInk.y);
}`

/** Distances to the outline of a letter, from how much of each pixel it covers. */
function distances(cover: Uint8ClampedArray, size: number): Uint8Array {
  const FAR = 1e20
  const outer = new Float64Array(size * size)
  const inner = new Float64Array(size * size)
  for (let i = 0; i < size * size; i++) {
    const a = cover[i * 4 + 3]! / 255
    if (a <= 0) {
      outer[i] = FAR
      inner[i] = 0
    } else if (a >= 1) {
      outer[i] = 0
      inner[i] = FAR
    } else {
      const d = 0.5 - a
      outer[i] = d > 0 ? d * d : 0
      inner[i] = d < 0 ? d * d : 0
    }
  }
  const f = new Float64Array(size)
  const z = new Float64Array(size + 1)
  const v = new Uint16Array(size)
  const line = (grid: Float64Array, start: number, step: number) => {
    v[0] = 0
    z[0] = -FAR
    z[1] = FAR
    f[0] = grid[start]!
    for (let q = 1, k = 0, s = 0; q < size; q++) {
      f[q] = grid[start + q * step]!
      const q2 = q * q
      do {
        const r = v[k]!
        s = (f[q]! - f[r]! + q2 - r * r) / (q - r) / 2
      } while (s <= z[k]! && --k > -1)
      k++
      v[k] = q
      z[k] = s
      z[k + 1] = FAR
    }
    for (let q = 0, k = 0; q < size; q++) {
      while (z[k + 1]! < q) k++
      const r = v[k]!
      grid[start + q * step] = f[r]! + (q - r) * (q - r)
    }
  }
  for (const g of [outer, inner]) {
    for (let x = 0; x < size; x++) line(g, x, size)
    for (let y = 0; y < size; y++) line(g, y * size, 1)
  }
  const out = new Uint8Array(size * size)
  for (let i = 0; i < out.length; i++) out[i] = Math.round(clamp(127.5 - ((Math.sqrt(outer[i]!) - Math.sqrt(inner[i]!)) / REACH) * 127.5, 0, 255))
  return out
}

/** The deepest a number can lie: on the floor of an empty room. */
const FLOOR = 0.05
/** How high above the floor of its room a number lies: on what is in it, or on the floor when it is empty. */
export const surfaceOf = (r: LiveRoom) => (r.now.top < 0.082 ? FLOOR : r.now.top + 0.025)

/** A place for a number: height of its letters (em) and its middle, in metres to the right and away from the viewer, measured from the middle of the room. */
export interface Fit {
  size: number
  u: number
  v: number
}
/** How a picture reads: what the numbers have to know besides the rooms and the camera. */
export interface Reading {
  /** Pixels of the lens for one CSS pixel. */
  scale: number
  /** The way the text is turned, and how high the camera stands above the horizon. */
  turn: number
  rise: number
  /** 0 hidden, 1 where the numbers of rooms in the building can be read. */
  shown: number
  /** How much of the building is seen. The number of an empty room lies on its floor, so while that dissolves it has to be drawn after it. */
  whole: number
  /** Size of all numbers on the board, in em, and how much of them is seen: nothing while the camera still looks at them from the side. */
  board: number
  facing: number
  /** 1 in front of a single room, and which one that is. */
  close: number
  near: string | null
  /** Nothing fades: this is a picture of its own. */
  still: boolean
  /** Is something solid between the camera and one of these points around a number? */
  covered(spots: readonly V3[], room: LiveRoom): boolean
}

/**
 * Two places on a surface that lies deep in a glass box, for somebody who looks down at an angle. The front edge of the lid crosses the surface as a bright line.
 * Behind that line one looks through the lid, in front of it through the front of the box. A number belongs into one of the two, never across the line.
 * wide, deep: the box as the viewer sees it. aside, away: how far the lid seems to lie to the right and away on the surface. text: width of the number in em. rim: free space around it.
 */
export function fitBehind(wide: number, deep: number, aside: number, away: number, text: number, rim: number): Fit {
  const [w, d] = [wide - Math.abs(aside), deep - Math.abs(away)]
  return { size: Math.min((w - rim) / text, (d - rim) / DIGIT), u: aside / 2, v: away / 2 }
}
export function fitBefore(wide: number, deep: number, aside: number, away: number, text: number, rim: number): Fit {
  const end = Math.min(away, deep) - rim * 0.5
  if (away < 0.3) return { size: 0, u: 0, v: 0 }
  // The side edges of the box lean over the surface, the further back the more.
  const lean = Math.abs(aside) / away
  const size = Math.min((end - rim * 0.5) / DIGIT, (wide - rim - lean * rim * 0.5) / (text + lean * DIGIT))
  // As far back as it still fits, then half of the way to the front, so that it lies in the middle of its place.
  const back = Math.min(end, lean > 1e-3 ? (wide - rim - text * size) / lean : end)
  const top = (back + rim * 0.5 + DIGIT * size) / 2
  return { size, u: (Math.sign(aside) * lean * top) / 2, v: -deep / 2 + top - (DIGIT * size) / 2 }
}

interface Glyph {
  at: [number, number]
  wide: number
}

export class Numbers {
  readonly scene = new Group()
  /** The numbers of floors that are fading. They come after those floors, all others before them. */
  readonly fades = new Group()
  private copies = new Copies({ iAt: 4, iTurn: 4, iPart: 4, iInk: 4, iSway: 2 }, { draw: { from: faceSquares(1) } }, 128)
  private glyphs = new Map<string, Glyph>()
  private texture = new DataTexture(new Uint8Array(4), 1, 1, RedFormat, UnsignedByteType)
  private uniforms: Uniforms
  private set = ''
  private widths = new Map<string, number>()
  private list: { r: LiveRoom; size: number; wide: number; x: number; z: number; shown: number; high: number; depth: number; ink: number }[] = []
  /** Whether the numbers in the building are large enough to be read, and those on the board. One answer for all of them: some with a number and some without would look like a mistake. */
  private readonly clear = [new Spring(1), new Spring(1)] as const
  /** The size that the numbers in the building have in common. */
  private common = 1
  private printed = { key: '', size: 1 }
  private stopped = false

  constructor(
    common: Uniforms,
    private readonly font: string,
    private readonly changed: () => void,
  ) {
    this.uniforms = { ...common, uGlyphs: { value: this.texture }, uGrid: { value: { x: 1, y: 1, isVector2: true } } }
    for (const [scene, pass] of [[this.scene, 0], [this.fades, 1]] as const)
      scene.add(mesh(this.copies.shape.draw, material('numbers', { ...this.uniforms, uPass: { value: pass } }, VERTEX, FRAGMENT, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }), 1))
  }

  /** Learns the letters that are needed. The page's font may still be on its way, so it is done once more when it is there. */
  load(texts: readonly string[]) {
    // One of them may be wider than all others before.
    this.printed.key = ''
    const letters = [...new Set(texts.join(''))].sort().join('')
    if (!letters || letters === this.set) return
    this.set = letters
    this.build()
    const face = `600 ${EM}px ${this.font}`
    if (typeof document === 'undefined' || !document.fonts || document.fonts.check(face, letters)) return
    document.fonts.load(face, letters).then(
      () => {
        if (this.stopped) return
        this.build()
        this.changed()
      },
      () => {},
    )
  }

  private build() {
    const letters = [...this.set].slice(0, 256)
    const across = Math.min(16, Math.ceil(Math.sqrt(letters.length)))
    const down = Math.ceil(letters.length / across)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = CELL
    const c = canvas.getContext('2d', { willReadFrequently: true })
    if (!c) return
    c.font = `600 ${EM}px ${this.font}`
    c.textBaseline = 'alphabetic'
    const tall = c.measureText('0')
    const base = CELL / 2 + (tall.actualBoundingBoxAscent - tall.actualBoundingBoxDescent) / 2
    const data = new Uint8Array(across * CELL * down * CELL)
    this.glyphs.clear()
    this.widths.clear()
    this.printed.key = ''
    letters.forEach((l, i) => {
      const [gx, gy] = [i % across, Math.floor(i / across)]
      c.clearRect(0, 0, CELL, CELL)
      c.fillText(l, PAD, base)
      const d = distances(c.getImageData(0, 0, CELL, CELL).data, CELL)
      for (let y = 0; y < CELL; y++) data.set(d.subarray(y * CELL, (y + 1) * CELL), (gy * CELL + y) * across * CELL + gx * CELL)
      this.glyphs.set(l, { at: [gx, gy], wide: c.measureText(l).width / EM })
    })
    this.texture.dispose()
    this.texture = new DataTexture(data, across * CELL, down * CELL, RedFormat, UnsignedByteType)
    this.texture.minFilter = this.texture.magFilter = LinearFilter
    this.texture.unpackAlignment = 1
    this.texture.needsUpdate = true
    this.uniforms.uGlyphs!.value = this.texture
    Object.assign(this.uniforms.uGrid!.value as object, { x: across, y: down })
  }

  private wide(text: string) {
    let w = this.widths.get(text)
    if (w === undefined) this.widths.set(text, (w = [...text].reduce((n, l) => n + (this.glyphs.get(l)?.wide ?? 0), 0)))
    return w
  }

  /** One size for the whole board, small enough for the room whose number lies deepest, whatever is in the rooms today. It is made for the place from which the board is looked at, so it never changes while the rooms are on their way. */
  onBoard(board: Board, texts: readonly string[], eye: V3): number {
    const key = [eye, board.area, board.wide, board.deep, texts.length].join()
    if (this.printed.key === key) return this.printed.size
    let size = Infinity
    board.spots.forEach((s, i) => {
      const wide = this.wide(texts[i] ?? '')
      if (!wide) return
      const [x, z] = [s.x - eye[0], s.z - eye[2]]
      const flat = Math.hypot(x, z) || 1
      const low = (board.high - FLOOR) / (Math.max(0.35, (eye[1] - TOP - 0.07) / flat) * flat)
      size = Math.min(size, fitBehind(board.wide, board.deep, x * low, -z * low, wide, NARROW).size, board.wide / wide / 1.12)
    })
    this.printed = { key, size: size === Infinity ? 1 : Math.max(0.05, size) }
    return this.printed.size
  }

  /** The size of the numbers on the last board. */
  get last() {
    return this.printed.size
  }

  /** The numbers fade in and out together. Returns whether they still do. */
  step(dt: number): boolean {
    return this.clear.map(s => s.step(dt, 14, 4e-3)).some(Boolean)
  }
  /** They were asked to fade by the last picture, and have not begun yet. */
  get restless() {
    return this.clear.some(s => s.at !== s.to)
  }

  write(rooms: readonly LiveRoom[], lens: Lens, how: Reading) {
    const { scale, turn, rise, shown, whole, close, near, still, covered, board, facing } = how
    const list: typeof this.list = (this.list = [])
    this.scene.visible = this.fades.visible = shown > 0.01 || rooms.some(r => r.now.board > 0)
    if (!this.scene.visible) return
    const { data } = this.copies
    const { eye } = lens
    const { back } = lens.axes
    // CSS pixels for a metre that is one metre away.
    const pixels = lens.focal / scale
    const soft = border(close) * Math.min(lens.width, lens.height)
    /** How clearly a point is seen through the soft border of the picture. */
    const clear = (x: number, y: number, z: number) => {
      const [px, py] = lens.project(x, y, z)
      return ease(0, soft, Math.min(px, lens.width - px)) * ease(0, soft, Math.min(py, lens.height - py))
    }
    let letters = 0
    const middle = rooms[rooms.length >> 1]
    const metre = middle ? pixels / (Math.hypot(eye.x - middle.now.x, eye.y - middle.now.y, eye.z - middle.now.z) || 1) : 1
    const rim = mix(NARROW, RIM, ease(8, 14, metre))
    const least = LEAST / (DIGIT * metre * Math.max(0.2, Math.sin(rise)))
    const [tc, ts] = [Math.cos(turn), Math.sin(turn)]
    // Close to a room all numbers get the size that fits it, whatever is in it.
    let nearby = Infinity
    for (const r of rooms) {
      const n = r.now
      // On the way to the board nobody can read a number. It comes when its room has landed.
      const here = n.board <= 0 ? shown : Math.max(shown * (1 - ease(0, 0.06, n.board)), ease(0.9, 1, n.board) * facing * ease(-0.5, 0, n.y))
      if (here < 0.01 || n.fade < 0.05 || n.high < 0.4) continue
      const wide = this.wide(r.number)
      if (!wide) continue
      const a = turn - n.turn
      const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))]
      // The rim of the glass and the neighbours cover a part of what lies deeper. The number belongs into the middle of the rest.
      const [ex, ez] = [n.x - eye.x, n.z - eye.z]
      const flat = Math.hypot(ex, ez) || 1
      const slope = Math.max(0.35, (eye.y - n.y - n.top) / flat) * flat
      const over = Math.max(0, n.high - surfaceOf(r)) / slope
      const [ct, st] = [Math.cos(n.turn), Math.sin(n.turn)]
      const most = (v: number, room: number) => clamp(v, -0.5 * room, 0.5 * room)
      const [px, pz] = [most((ct * ex - st * ez) * over, n.wide), most((st * ex + ct * ez) * over, n.deep)]
      const [w, d] = [n.wide - Math.abs(px), n.deep - Math.abs(pz)]
      const airy = Math.max(Math.min(w / (wide * c + LINE * s), d / (wide * s + LINE * c)), least)
      let size = Math.min((w - rim) / (wide * c + DIGIT * s), (d - rim) / (wide * s + DIGIT * c), airy, 2.9 / DIGIT)
      let [x, z] = [n.x + (ct * px + st * pz) / 2, n.z + (ct * pz - st * px) / 2]
      // The box as the viewer sees it, and how far a lid that is so much higher seems to lie aside and away.
      const [across, along] = [n.wide * c + n.deep * s, n.wide * s + n.deep * c]
      const [aside, away] = [ex * tc - ez * ts, -ex * ts - ez * tc]
      if (n.board <= 0 && close > 0.001) {
        const best = (high: number) => {
          const [a, b] = [fitBehind(across, along, aside * high, away * high, wide, RIM * 0.8), fitBefore(across, along, aside * high, away * high, wide, RIM * 0.8)]
          return { a, b, k: ease(0.92, 1.12, b.size / Math.max(a.size, 0.05)) }
        }
        const { a, b, k } = best(over)
        const [u, v] = [mix(a.u, b.u, k), mix(a.v, b.v, k)]
        size = mix(size, Math.max(0.1, mix(a.size, b.size, k)), close)
        x = mix(x, n.x + tc * u - ts * v, close)
        z = mix(z, n.z - ts * u - tc * v, close)
        if (r.id === near) {
          // The size that also fits when the room is empty, so that a number never changes its size when the state changes.
          const deep = best((n.high - FLOOR) / slope)
          nearby = Math.min(fitBehind(across, along, 0, 0, wide, RIM * 0.8).size, mix(deep.a.size, deep.b.size, deep.k), size)
        }
      }
      if (size <= 0) continue
      list.push({ r, size, wide, x, z, shown: here, high: 0, depth: 1, ink: 0 })
      letters += r.number.length
    }
    // One size for all, except where a room is really smaller. A room that leaves, or comes back, has the size of those that stand.
    const stands = (l: (typeof list)[0]) => l.r.now.board < 0.5
    const sizes = list.filter(stands).map(l => l.size).sort((a, b) => a - b)
    if (sizes.length) {
      const floor = sizes[Math.floor(sizes.length * 0.15)]!
      this.common = nearby === Infinity ? floor : mix(floor, nearby, close)
    }
    const lowest: [number[], number[]] = [[], []]
    for (const l of list) {
      const n = l.r.now
      l.size = stands(l) ? Math.min(l.size, this.common) : board
      l.depth = Math.max(0.1, (eye.x - n.x) * back[0] + (eye.y - n.y - n.top) * back[1] + (eye.z - n.z) * back[2])
      l.high = (l.size * DIGIT * pixels * Math.sin(rise)) / l.depth
      // In front of a room it is about the number of that room. The others may get lost in the distance.
      if (close < 0.001 || l.r.id === near) lowest[stands(l) ? 0 : 1].push(l.high)
    }
    lowest.forEach((all, i) => {
      if (!all.length) return
      this.clear[i]!.to = Math.min(...all) >= DUST ? 1 : 0
      if (still) this.clear[i]!.jump()
    })
    this.copies.fit(letters)
    let i = 0
    const [c, s] = [tc, ts]
    for (const l of list) {
      const { r, wide, x, z, size, high } = l
      const n = r.now
      const kind = r.kind
      const solid = kind === 3 ? ease(0.4, 1, r.bars.at) : kind > 3 ? 1 : ease(0.25, 0.8, r.fill.at / (kind === 0 ? 1 : kind === 1 ? 0.13 : 0.5))
      let alpha = l.shown * clamp(this.clear[stands(l) ? 0 : 1].at) * n.fade * solid * mix(1, 0.92, r.white.at)
      if (close > 0.001) alpha *= mix(1, ease(DUST, DUST + 1, high), close)
      const top = surfaceOf(r)
      if ((r.white.at > 0 || close > 0.001) && alpha > 0.004) {
        // A number that is cut by the edge of the picture or by a room in front of it would only be a stray stroke.
        const [w, h] = [(size * wide) / 2, (size * DIGIT) / 2]
        const spot = (a: number, b: number): V3 => [x + c * a * w - s * b * h, n.y + top, z - s * a * w - c * b * h]
        const uncut = Math.min(clear(...spot(-1, -1)), clear(...spot(1, -1)), clear(...spot(-1, 1)), clear(...spot(1, 1)))
        alpha *= mix(1, ease(0.55, 0.9, uncut), Math.max(clamp(r.white.at), close))
        // One that lies outside of the picture is not worth the trouble.
        if (close > 0.001 && alpha > 0.01 && (uncut > 0 || clear(...spot(0, 0)) > 0) && covered(AROUND.map(([a, b]) => spot(a, b)), r)) alpha *= 1 - close
      }
      l.ink = alpha
      // The number swings with the water it lies on.
      const phase = r.wave
      const [gx, gz] = [(Math.sin(phase) * n.swing) / Math.max(n.wide - 0.14, 0.1), (Math.cos(phase * 0.83 + 1) * n.swing) / Math.max(n.deep - 0.14, 0.1)]
      const [ct, st] = [Math.cos(n.turn), Math.sin(n.turn)]
      const [sx, sz] = [ct * gx + st * gz, ct * gz - st * gx]
      const lie = (x - n.x) * sx + (z - n.z) * sz
      let pen = -wide / 2 - PAD / EM
      for (const l of r.number) {
        const g = this.glyphs.get(l)
        if (!g) continue
        const o = i * 4
        data.iAt.set([x, n.y + top + lie, z, size], o)
        data.iTurn.set([c, s, pen, 0], o)
        data.iPart.set([g.at[0], g.at[1], high, 0], o)
        data.iInk.set([Math.min(kind, 3), alpha, clamp(r.white.at), n.board > 0 ? n.fade : Math.min(n.fade, whole)], o)
        data.iSway.set([sx, sz], i * 2)
        pen += g.wide
        i++
      }
    }
    this.copies.fit(i)
    this.copies.send()
  }

  /** The number of a room as it lies there now: its middle, half its width and half its height, in metres, and how clearly it is seen. */
  place(id: string) {
    const l = this.list.find(l => l.r.id === id)
    return l ? { x: l.x, y: l.r.now.y + surfaceOf(l.r), z: l.z, wide: (l.size * l.wide) / 2, high: (l.size * DIGIT) / 2, ink: l.ink } : null
  }

  dispose() {
    this.stopped = true
    this.copies.dispose()
    this.texture.dispose()
  }
}
