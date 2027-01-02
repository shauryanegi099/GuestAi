// Daylight. Instead of guessing soft shadows on the finished picture, every surface remembers how much sky and sun reaches it. Each round looks in ten directions, six
// to the sky and four to the sun, and mixes what it finds into one light map. While something moves the map follows within a few frames. When all is still it
// collects many rounds, becomes perfectly soft, and stops. When only a room changes, only the light around it is worked out again. Turning the camera needs no light work at all.
import {
  AddEquation, Color, CustomBlending, DepthTexture, HalfFloatType, LessEqualCompare, LinearFilter, Matrix4, NearestFilter, NoBlending, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, RedFormat, RGBAFormat, Scene,
  SrcAlphaFactor, UnsignedByteType, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, ZeroFactor, type RawShaderMaterial, type ShaderMaterialParameters, type WebGLRenderer,
} from 'three'
import { FLAT_POINT, gather, NOTHING } from './glsl'
import { material, type Uniforms } from './kit'
import { ease, mix } from './spring'

const SUNS = 4
const SKIES = 6
export const LIGHTS = SUNS + SKIES
/** Rounds until the light is perfectly soft. */
export const ROUNDS = 40
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

/** Finds a place for rectangles in one large picture, or gives up. */
export function pack(sizes: readonly (readonly [number, number])[], width: number, height: number): [number, number][] | null {
  const out: [number, number][] = new Array(sizes.length)
  // The upper edge of everything placed so far, as steps from left to right.
  let sky = [{ x: 0, y: 0, w: width }]
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b]![1] - sizes[a]![1] || sizes[b]![0] - sizes[a]![0])
  for (const i of order) {
    const [w, h] = sizes[i]!
    let best = { at: -1, y: Infinity, x: 0 }
    for (let s = 0; s < sky.length; s++) {
      const x = sky[s]!.x
      if (x + w > width) break
      let y = 0
      for (let k = s; k < sky.length && sky[k]!.x < x + w; k++) y = Math.max(y, sky[k]!.y)
      if (y + h <= height && y < best.y) best = { at: s, y, x }
    }
    if (best.at < 0) return null
    out[i] = [best.x, best.y]
    const end = best.x + w
    const next: typeof sky = []
    for (const s of sky) {
      if (s.x + s.w <= best.x || s.x >= end) next.push(s)
      else {
        if (s.x < best.x) next.push({ x: s.x, y: s.y, w: best.x - s.x })
        if (s.x + s.w > end) next.push({ x: end, y: s.y, w: s.x + s.w - end })
      }
    }
    next.push({ x: best.x, y: best.y + h, w })
    next.sort((a, b) => a.x - b.x)
    sky = next.reduce<typeof sky>((l, s) => {
      const last = l[l.length - 1]
      if (last && last.y === s.y) last.w += s.w
      else l.push(s)
      return l
    }, [])
  }
  return out
}

export interface Hour {
  /** Where the sun stands: turned like the camera, and above the horizon. */
  turn: number
  rise: number
  /** Share of the sun in the light on open ground. The sky gives the rest. */
  sun: [number, number, number]
  /** 1 by day. */
  quiet: number
  /** 0 by day, 1 at night. */
  lamp: number
}
/** The sun rises in the south-east and sets in the west. In between the picture stays light; what tells the time is where the shadows fall, how long they are, and the warmth of the light. At night there is no sun at all, only the sky and the lamps. */
const HOURS: [hour: number, Hour][] = [
  [0, { turn: -0.6, rise: 0.9, sun: [0, 0, 0], quiet: 0.855, lamp: 1 }],
  [4.8, { turn: 0.75, rise: 0.4, sun: [0, 0, 0], quiet: 0.865, lamp: 1 }],
  [6.2, { turn: 0.6, rise: 0.31, sun: [0.331, 0.257, 0.171], quiet: 0.94, lamp: 0.5 }],
  [7.5, { turn: 0.45, rise: 0.37, sun: [0.53, 0.474, 0.399], quiet: 0.99, lamp: 0.1 }],
  [9, { turn: -0.35, rise: 0.54, sun: [0.547, 0.516, 0.456], quiet: 1, lamp: 0 }],
  [11, { turn: -1.05, rise: 0.69, sun: [0.541, 0.528, 0.481], quiet: 1, lamp: 0 }],
  [13, { turn: -1.15, rise: 0.76, sun: [0.536, 0.53, 0.49], quiet: 1, lamp: 0 }],
  [16.5, { turn: -1.3, rise: 0.55, sun: [0.547, 0.512, 0.45], quiet: 1, lamp: 0 }],
  [18.5, { turn: -1.5, rise: 0.36, sun: [0.541, 0.471, 0.382], quiet: 0.985, lamp: 0.25 }],
  [19.8, { turn: -1.62, rise: 0.3, sun: [0.296, 0.222, 0.142], quiet: 0.92, lamp: 0.75 }],
  [20.8, { turn: -1.6, rise: 0.4, sun: [0, 0, 0], quiet: 0.865, lamp: 1 }],
  [24, { turn: -0.6, rise: 0.9, sun: [0, 0, 0], quiet: 0.855, lamp: 1 }],
]
export function hourAt(hour: number): Hour {
  const h = ((hour % 24) + 24) % 24
  let i = 0
  while (i < HOURS.length - 2 && HOURS[i + 1]![0] <= h) i++
  const [[h0, a], [h1, b]] = [HOURS[i]!, HOURS[i + 1]!]
  const t = ease(h0, h1, h)
  const m = (k: 'turn' | 'rise' | 'quiet' | 'lamp') => mix(a[k], b[k], t)
  return { turn: m('turn'), rise: m('rise'), quiet: m('quiet'), lamp: m('lamp'), sun: [0, 1, 2].map(c => mix(a.sun[c]!, b.sun[c]!, t)) as Hour['sun'] }
}

/** What throws shadows right now: x0 y0 z0 x1 y1 z1. */
export type Bounds = [number, number, number, number, number, number]

export class Daylight {
  /** Things that throw shadows, and flat pieces of everything that keeps light. */
  readonly casters = new Scene()
  readonly takers = new Scene()
  readonly map: WebGLRenderTarget
  private depth: WebGLRenderTarget
  private view = new OrthographicCamera()
  private round = 0
  private seed = 0
  /** The only part of the world where light is worked out again, or null for all of it. */
  private part: Bounds | null = null
  readonly uniforms: Uniforms

  constructor(
    private readonly gl: WebGLRenderer,
    private readonly common: Uniforms,
    readonly width: number,
    readonly height: number,
    readonly cell: number,
    soft: boolean,
  ) {
    this.map = new WebGLRenderTarget(width, height, { type: soft ? HalfFloatType : UnsignedByteType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false })
    const [across, down] = [5, 2]
    this.depth = new WebGLRenderTarget(cell * across, cell * down, { format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false })
    const d = new DepthTexture(cell * across, cell * down, UnsignedIntType)
    d.compareFunction = LessEqualCompare
    d.minFilter = d.magFilter = LinearFilter
    this.depth.depthTexture = d
    this.uniforms = {
      uDepth: { value: d },
      uCells: { value: Array.from({ length: 16 }, () => new Matrix4()) },
      uLights: { value: Array.from({ length: 16 }, () => new Vector4(0, 1, 0, 1)) },
      uRandom: { value: new Float32Array(16) },
      uSuns: { value: SUNS },
      uCount: { value: LIGHTS },
      uCellGrid: { value: new Vector2(across, down) },
      uWeight: { value: 1 },
      uBias: { value: 0.1 },
      uShift: { value: Array.from({ length: 16 }, () => new Vector2()) },
      uFrom: { value: new Vector3() },
      uTo: { value: new Vector3() },
      uLightSize: common.uLightSize!,
    }
    common.uLight!.value = this.map.texture
    ;(common.uLightSize!.value as Vector2).set(width, height)
  }

  /** A material that writes the shadow of something. */
  caster(name: string, uniforms: Uniforms, vertex: string, more: ShaderMaterialParameters = {}): RawShaderMaterial {
    return material(name, { ...this.uniforms, ...uniforms }, vertex, NOTHING, { colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 2, blending: NoBlending, ...more })
  }
  /** A material that collects light for something. point: GLSL with a function vec3 point(), for surfaces that are not simply flat between the corners of their tile. */
  taker(name: string, uniforms: Uniforms, vertex: string, point = FLAT_POINT): RawShaderMaterial {
    return material(name, { ...this.uniforms, ...uniforms }, vertex, gather(point), {
      depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    })
  }

  setHour(h: Hour) {
    const { uSunDir, uSunE, uSkyE, uGroundE, uBack, uLamp, uQuiet } = this.common
    ;(uSunDir!.value as { set(x: number, y: number, z: number): void }).set(Math.sin(h.turn) * Math.cos(h.rise), Math.sin(h.rise), Math.cos(h.turn) * Math.cos(h.rise))
    ;(uSunE!.value as Color).setRGB(...h.sun)
    ;(uSkyE!.value as Color).setRGB(1 - h.sun[0], 1 - h.sun[1], 1 - h.sun[2])
    const back = uBack!.value as Color
    ;(uGroundE!.value as Color).setRGB(back.r * 1.06, back.g * 1.03, back.b * 1.03)
    uLamp!.value = h.lamp
    uQuiet!.value = h.quiet
  }

  /** Something moved. The light follows quickly. most: how much of what is known may stay. box: only here, so that all the rest keeps the perfect light it has. */
  stir(most = 3, box?: Bounds) {
    if (!box) this.part = null
    else if (this.done) this.part = [...box]
    else if (this.part) for (let i = 0; i < 6; i++) this.part[i] = i < 3 ? Math.min(this.part[i]!, box[i]!) : Math.max(this.part[i]!, box[i]!)
    this.round = Math.min(this.round, most)
  }
  /** Nothing that is known can be used any more. */
  forget() {
    this.part = null
    this.round = 0
  }
  get done() {
    return this.round >= ROUNDS
  }
  get empty() {
    return this.round === 0
  }
  get share() {
    return this.round / ROUNDS
  }

  /** One round of looking at the sky. */
  step(bounds: Bounds) {
    const { uLights, uCells, uRandom, uWeight, uBias, uShift, uFrom, uTo } = this.uniforms
    const k = this.seed++
    const lights = uLights!.value as Vector4[]
    const cells = uCells!.value as Matrix4[]
    const shifts = uShift!.value as Vector2[]
    const [x0, y0, z0, x1, y1, z1] = this.part ?? [-1e6, -1e6, -1e6, 1e6, 1e6, 1e6]
    ;(uFrom!.value as Vector3).set(x0, y0, z0)
    ;(uTo!.value as Vector3).set(x1, y1, z1)
    const random = uRandom!.value as Float32Array
    const sun = this.common.uSunDir!.value as { x: number; y: number; z: number }
    const f = (a: number) => a - Math.floor(a)
    let texel = 0
    for (let i = 0; i < LIGHTS; i++) {
      const l = lights[i]!
      if (i < SUNS) {
        // The sun is a disc, larger than the real one, so that shadows get soft with distance.
        const n = k * SUNS + i
        const r = 0.05 * Math.sqrt(f(n * 0.7548776662 + 0.5))
        const a = f(n * 0.5698402909) * 2 * Math.PI
        const flat = Math.hypot(sun.x, sun.z) || 1e-6
        const [u, v] = [Math.cos(a) * r, Math.sin(a) * r]
        l.set(sun.x + (u * -sun.z) / flat - (v * sun.y * sun.x) / flat, sun.y + v * flat, sun.z + (u * sun.x) / flat - (v * sun.y * sun.z) / flat, 1)
      } else {
        const j = i - SUNS
        const y = 0.05 + 0.95 * ((j + f(k * 0.7548776662 + 0.13)) / SKIES)
        const a = j * GOLDEN + k * GOLDEN * 1.7 + 0.3
        const flat = Math.sqrt(1 - y * y)
        l.set(Math.cos(a) * flat, y, Math.sin(a) * flat, 1)
      }
      const len = Math.hypot(l.x, l.y, l.z)
      l.x /= len
      l.y /= len
      l.z /= len
      texel = Math.max(texel, this.aim(cells[i]!, l, bounds))
      random[i] = f(k * 0.6180339887 + i * 0.7548776662)
      const m = k * LIGHTS + i
      shifts[i]!.set(f(m * 0.7548776662 + 0.5) - 0.5, f(m * 0.5698402909 + 0.5) - 0.5)
    }
    uBias!.value = Math.min(0.24, 0.05 + texel * 0.55)
    uWeight!.value = this.round === 0 ? 1 : 2 / (this.round + 2)

    const { gl } = this
    gl.setRenderTarget(this.depth)
    gl.clear(true, true, false)
    gl.render(this.casters, this.view)
    gl.setRenderTarget(this.map)
    gl.render(this.takers, this.view)
    this.round++
  }

  /** Points one cell of the depth picture along a light, so that everything just fits. Returns the size of one pixel in metres. */
  private aim(out: Matrix4, l: Vector4, b: Bounds): number {
    // Two directions across the light.
    const flat = Math.hypot(l.x, l.z)
    const [ux, uz] = flat > 1e-4 ? [-l.z / flat, l.x / flat] : [1, 0]
    const [vx, vy, vz] = [l.y * uz, l.z * ux - l.x * uz, -l.y * ux]
    let [u0, u1, v0, v1, w0, w1] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity]
    for (let c = 0; c < 8; c++) {
      const [x, y, z] = [b[c & 1 ? 3 : 0]!, b[c & 2 ? 4 : 1]!, b[c & 4 ? 5 : 2]!]
      const u = x * ux + z * uz
      const v = x * vx + y * vy + z * vz
      const w = x * l.x + y * l.y + z * l.z
      u0 = Math.min(u0, u)
      u1 = Math.max(u1, u)
      v0 = Math.min(v0, v)
      v1 = Math.max(v1, v)
      w0 = Math.min(w0, w)
      w1 = Math.max(w1, w)
    }
    const [mu, mv] = [(u1 - u0) * 0.012 + 0.3, (v1 - v0) * 0.012 + 0.3]
    u0 -= mu
    u1 += mu
    v0 -= mv
    v1 += mv
    w0 -= 1
    w1 += 1
    const [su, sv, sw] = [2 / (u1 - u0), 2 / (v1 - v0), -2 / (w1 - w0)]
    out.set(ux * su, 0, uz * su, -((u0 + u1) / 2) * su, vx * sv, vy * sv, vz * sv, -((v0 + v1) / 2) * sv, l.x * sw, l.y * sw, l.z * sw, -((w0 + w1) / 2) * sw, 0, 0, 0, 1)
    return Math.max(u1 - u0, v1 - v0) / this.cell
  }

  dispose() {
    this.map.dispose()
    this.depth.depthTexture?.dispose()
    this.depth.dispose()
  }
}
