// The 3D hotel. One canvas behind the whole page, one building on it. Draws only while something moves.
import { Color, DataTexture, HalfFloatType, LinearSRGBColorSpace, Mesh, RGBAFormat, Scene, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, type Material } from 'three'
import type { Building, RoomWing } from '../core/building'
import { Arc, landing, spaceBeside, type Foot } from './arc'
import { LiveBoard } from './board'
import { axesOf, Lens, mixPose, padOf, type V3 } from './camera'
import { GONE, halves, TOP } from './deal'
import { WINGS } from './glsl'
import { bindHands } from './input'
import type { Uniforms } from './kit'
import { Daylight, hourAt, ROUNDS, type Bounds, type Hour } from './light'
import { Model, PACE, type Levels } from './model'
import { Numbers, surfaceOf } from './numbers'
import { hitBox, hitRoof, hitRoom } from './pick'
import { Mirror } from './mirror'
import { border, Picture } from './picture'
import { boardOf, faultOf, frontOf, levelY, planOf, sameHouse, SLAB, slotOf, type Board, type Plan, type Slot } from './plan'
import { firstTier, Pace, pixelRatio, type Tier } from './quality'
import { Rail } from './rail'
import { KINDS, Rooms, type LiveRoom } from './rooms'
import { liftOf, outline, poseFor, type Known } from './shots'
import { clamp, ease, glide, mix, Spring, Springs, turnTo } from './spring'
import type { BindOptions, Pose, Rect, RoomState, Shot, StageApi, StageEvents, StageOptions, StageRoom, StageStats } from './types'

export { mixPose }

/** Thrown by the constructor when this browser cannot show the 3D hotel. The page should then show its plain list of rooms. */
export class StageUnavailable extends Error {
  override name = 'StageUnavailable'
}
export interface ExtraOptions {
  /** Font of the room numbers, as in CSS. */
  font?: string
  /** Trees around the building. */
  trees?: boolean
}

/** Pictures in the average of a still one, and in how many frames it takes the place of what was there before. */
const [FINE, MELT] = [16, 8]
/** How quickly the camera gets to its next place. What moves with it on the page has the same curve: --with in tokens.css. */
const CAMERA = 5.6
/** Rounds of light that are kept around a room that changes where it stands. */
const KEEP = 16
/** The rooms are dealt onto the board at an even speed: the whole of it takes so many seconds, its start is soft (as a pace), and so is its end. */
const [DEAL, DEAL_START, DEAL_END] = [1.95, 12, 8]
/** The opening, in seconds: how long the camera flies, and when the first room and the last one begin to fill. */
const [FLIGHT, FIRST, LAST] = [4.2, 0.6, 2.3]
/** How often the light runs along the thread of a proposal. */
const RUNS = 3
const POSE = 10
/** x y z, turn, tilt, distance (as a logarithm), field of view, lift, open, board. */
type PoseNumbers = [number, number, number, number, number, number, number, number, number, number]
const toNumbers = (p: Pose): PoseNumbers => [...p.target, p.azimuth, p.elevation, Math.log(Math.max(0.1, p.distance)), p.fov, p.lift, p.open, p.board]
/** Points that are spread evenly inside a pixel. */
const spread = (k: number, base: number) => {
  let [f, r] = [1, 0]
  for (let n = k; n > 0; n = Math.floor(n / base)) {
    f /= base
    r += f * (n % base)
  }
  return r - 0.5
}
/** A hidden element has no size, and a sum with it may be no number. One of those would stay in the springs for ever. */
const sound = (numbers: readonly number[]) => numbers.every(Number.isFinite)
const inUse = new WeakSet<HTMLCanvasElement>()
interface Pair {
  from: string
  to: string
}
/** A guest's light on its way. said: rooms that setRooms has named since it left, so the page knows better than the light. */
interface Flight extends Pair {
  at: number
  said: Set<string>
  done: () => void
}
/** The opening while it is played. at: its clock. from: where the camera started. wide: how much farther away the camera goes in the middle of the way (as a logarithm). shift: what is left of a detour, because the picture has got another shape meanwhile. floor: the one that opens on the way. empty: the rooms that wait, and when each of them fills. */
interface Opening {
  at: number
  long: number
  from: PoseNumbers
  wide: number
  shift: Springs
  floor: number | null
  empty: { id: string; at: number }[]
  stop: AbortController
}
/** One end of the thread. seen: is its room on show? land: where it touches the lid, and how far the thread swings to the side from there. It glides to a better place, whatever the reason for it is. */
const threadEnd = () => ({ foot: null as Foot | null, seen: new Spring(1), land: new Springs([0, 0, 0]) })

export class Stage implements StageApi {
  private readonly canvas: HTMLCanvasElement
  private readonly still: boolean
  private readonly gl: WebGLRenderer
  private readonly tier: Tier
  private readonly pace: Pace
  private readonly page: Color
  private readonly common: Uniforms
  private readonly light: Daylight
  private readonly model: Model
  private readonly rooms: Rooms
  private readonly numbers: Numbers
  private readonly arc: Arc
  private readonly picture_: Picture
  private readonly mirror: Mirror
  private readonly world = new Scene()
  private readonly lens = new Lens()
  private readonly spare = new Lens()
  private readonly listeners = new Map<keyof StageEvents, Set<(value: never) => void>>()
  private readonly cleanups = new Set<() => void>()
  private readonly trees: boolean

  private plan: Plan | null = null
  /** The building and the rooms as the page gave them last. */
  private said = ''
  private list: { id: string; number: string; wing: string; slot: Slot }[] = []
  /** The rooms as they were given, while one of them lies on the board where its old number was. */
  private loose: StageRoom[] | null = null
  private board: Board | null = null
  /** Where the camera sees the building and the board, as long as rooms are on their way: position, turn, tilt, log distance, angle. */
  /** The way of the camera while rooms are on their way: from the picture of the building, how far the camera still is from it, and how it stands in both pictures. */
  private rail: { way: Rail; house: number[]; slip: Springs; turns: [house: number, board: number] } | null = null
  private boardFor = ''
  /** The board as it is drawn, on its way to `board`. */
  private laid = new LiveBoard()
  /** The pace of the way it is on. A long way with a large turn takes a little longer. */
  private way = CAMERA
  private states: Record<string, RoomState> = {}

  private readonly pose = new Springs(new Array(POSE).fill(0))
  /** While the page leads the camera, what is left of the way to it. */
  private readonly offset = new Springs(new Array(POSE).fill(0))
  private leader: 'shot' | 'page' = 'shot'
  /** What the page asked for, and what can be shown of it. */
  private asked: Shot = { kind: 'building' }
  private shot: Shot = { kind: 'building' }
  private floor: number | null = null
  private arrived: { resolve: () => void }[] = []
  private opening: Opening | null = null
  /** Somebody did not want to wait for the end of the opening. The camera takes the rest of its way quickly. */
  private hurry = false
  /** When the press came that ended the opening. It only did that, so it is no click on the room that happened to be there. */
  private skipped = -1
  /** Has the page said yet what time it is? */
  private timed = false
  private readonly rect = new Springs([0, 0, 1, 1])
  private rectSet = false
  private readonly visible = new Spring(1)
  /** Lift, open and board as the building was drawn last. Whoever moves the pose, a building that is behind is seen here. */
  private built: [number, number, number] = [-1, -1, -1]
  /** What the visitor added by hand: turn, tilt, size (as a logarithm), and a shift. */
  private readonly hand = new Springs([0, 0, 0, 0, 0])
  private readonly spin = { x: 0, y: 0, held: false }
  private away: Spring[] = []
  /** The floor that is open, or was open last. The floors above it wait higher and higher. */
  private readonly opened = new Spring(1)
  private readonly hourNow = new Springs([1, 0.9, 0.45, 0.43, 0.38, 1, 0])
  private readonly textTurn = new Spring(0)
  /** The numbers that can be seen are those of the board. */
  private landed = false
  /** 1 close to a single room: the edges of the picture dissolve further in. */
  private readonly close_ = new Spring(0)

  private keep: Set<string> | null = null
  private chosen: string | null = null
  /** The room under the pointer, the one the page names with hover(), and which of the two was used last. */
  private pointed: string | null = null
  private keyed: string | null = null
  private byPointer = true
  private move: Pair | null = null
  private carrying: Flight | null = null
  /** Rooms with two guests for a moment: one light has landed where the other guest has not left yet. */
  private readonly shared = new Set<string>()
  /** The thread of a proposed move. pair: the rooms it is drawn between. at: how far the guest's light is on it, or null. An old thread fades before the next one is drawn. */
  private readonly thread = { pair: null as Pair | null, at: null as number | null, drawn: new Spring(0), shown: new Spring(0), run: new Spring(1), head: 0, fresh: true, ends: [threadEnd(), threadEnd()] as const }

  private width = 1
  private height = 1
  private ratio = 1
  private raf = 0
  private last = 0
  private water = 0
  private stirred = 0
  private refined = 0
  private geometry = true
  /** Things are moving through the picture, not only changing their colour. */
  private travels = false
  /** The camera of the last picture. */
  private view: number[] = []
  /** Counts the slightly shifted pictures. */
  private sample = 0
  /** The next step puts everything that follows the camera in its place at once. */
  private snap = true
  private frames = 0
  private costs: number[] = []
  private started = false
  private lost = false
  private gone = false
  private pointer: [number, number] | null = null
  private readonly bounds: Bounds = [0, 0, 0, 1, 1, 1]
  private levels: Levels = { lift: new Float64Array(3), tall: new Float64Array(3).fill(1), away: new Float64Array(3), fade: new Float64Array(3).fill(1), roof: 1, board: 0 }

  constructor(options: StageOptions & ExtraOptions) {
    const { canvas, background, still = false, quality = 'auto', font = "'Geologica Variable', Geologica, system-ui, sans-serif", trees = true } = options
    this.canvas = canvas
    this.still = still
    this.trees = trees
    let context: WebGL2RenderingContext | null = null
    try {
      context = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false })
    } catch {
      context = null
    }
    if (!context) throw new StageUnavailable('This browser cannot show 3D graphics (WebGL 2 is missing or turned off).')
    if (context.isContextLost()) throw new StageUnavailable('The graphics card is not available right now.')
    if (inUse.has(canvas)) throw new StageUnavailable('This canvas already has a stage. Call destroy() on the old one first.')
    inUse.add(canvas)
    this.gl = new WebGLRenderer({ canvas, context, alpha: true, antialias: false })
    // The canvas may have been used before. Start from a clean state.
    this.gl.resetState()
    this.gl.autoClear = false
    // The shaders write finished colours. Nothing may convert them again on the way to the screen.
    this.gl.outputColorSpace = LinearSRGBColorSpace
    this.gl.info.autoReset = false
    this.gl.sortObjects = true
    this.tier = firstTier(quality, context)
    this.pace = new Pace(quality === 'auto')

    const soft = !!(context.getExtension('EXT_color_buffer_float') || context.getExtension('EXT_color_buffer_half_float'))
    this.page = new Color()
    this.page.setStyle(background, 'srgb-linear')
    const linear = (hex: string) => new Color(hex)
    const none = new DataTexture(new Uint16Array(4), 1, 1, RGBAFormat, HalfFloatType)
    none.needsUpdate = true
    this.common = {
      uLight: { value: null }, uLightSize: { value: new Vector2(1, 1) },
      uGlow: { value: none }, uGlowArea: { value: new Vector4(0, 0, 1, 1) }, uGlowGrid: { value: new Vector2(1, 1) }, uGlowSize: { value: new Vector2(1, 1) },
      uSunDir: { value: new Vector3(0.4, 0.8, 0.4) }, uSunE: { value: new Color() }, uSkyE: { value: new Color() }, uGroundE: { value: new Color() },
      uPlaster: { value: linear('#F1ECE8') }, uChampagne: { value: linear('#CFBCAE') }, uBack: { value: linear(background) }, uBackShown: { value: this.page },
      uLamp: { value: 0 }, uWings: { value: Array.from({ length: WINGS }, () => new Vector4()) }, uWingLit: { value: new Array<number>(WINGS).fill(0) }, uQuiet: { value: 1 }, uTime: { value: 0 }, uStir: { value: 0 }, uGrain: { value: 0 }, uScreen: { value: new Vector2(1, 1) },
      uMirror: { value: none }, uMirrorPart: { value: new Vector2(1, 1) }, uMirrored: { value: 0 },
      uView: { value: this.lens.matrix }, uEye: { value: this.lens.eye },
      uGround: { value: new Vector4(-1, -1, 1, 1) }, uGroundTile: { value: new Vector4(0, 0, 2, 2) }, uFar: { value: 4000 },
    }
    this.cleanups.add(() => none.dispose())
    this.light = new Daylight(this.gl, this.common, ...this.tier.map, this.tier.cell, soft)
    this.model = new Model(this.common, this.light)
    this.rooms = new Rooms(this.gl, this.common, this.light, soft)
    this.numbers = new Numbers(this.common, font, () => (this.cut(), this.wake()))
    this.arc = new Arc(this.common)
    this.mirror = new Mirror(this.gl, this.common)
    this.picture_ = new Picture(this.gl, Math.min(this.tier.samples, this.gl.capabilities.maxSamples), soft)
    // One scene, drawn in this order. What fades comes after all that does not, so that it never hides what is still there behind it.
    const { model, rooms, numbers } = this
    ;[model.scene, rooms.scene, rooms.glass, numbers.scene, model.fades, rooms.fades, rooms.fadingGlass, numbers.fades, model.glass, rooms.lines, rooms.marks].forEach((layer, i) => {
      layer.renderOrder = i
      this.world.add(layer)
    })
    this.setHour(11)
    this.timed = false

    const stop = new AbortController()
    canvas.addEventListener('webglcontextlost', e => (e.preventDefault(), this.onLost()), { signal: stop.signal })
    canvas.addEventListener('webglcontextrestored', () => this.onRestored(), { signal: stop.signal })
    document.addEventListener('visibilitychange', () => (document.hidden ? this.finish() : this.wake()), { signal: stop.signal })
    this.cleanups.add(() => stop.abort())
    this.watchRatio()
    this.resize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height)
  }

  // ---- what the page may ask for

  load(building: Building, rooms: StageRoom[], options: { instant?: boolean } = {}) {
    if (this.gone) return
    // Told once more what is there already, or already on its way.
    const said = JSON.stringify([building, rooms.map(r => [r.id, r.number, r.floor, r.wing, r.side, r.slot])])
    if (this.plan && said === this.said && !options.instant) return
    // Looked at before anything changes: one number that is none would stay in everything that moves. The old building stays then.
    const plan = planOf(building)
    const fault = faultOf(plan)
    if (fault) throw new Error(`This building cannot be shown: ${fault}`)
    const first = !this.plan
    const instant = first || this.still || !!options.instant
    // On the board nothing is seen of the building, only its rooms find their new places.
    const onBoard = this.pose.at[9]! > 0.5
    const anew = !instant && !!this.plan && !sameHouse(this.plan.building, plan.building)
    if (anew) this.endOpening()
    const floors = this.plan?.floors ?? 0
    const drawn = { lift: this.levels.lift.slice(), away: this.levels.away.slice() }
    this.said = said
    this.plan = plan
    const was = new Map(this.list.map((r, i) => [r.id, { ...r, i }]))
    this.list = []
    const named = new Set<string>()
    for (const r of rooms) {
      const slot = slotOf(plan, r)
      if (slot && !named.has(r.id)) this.list.push({ id: r.id, number: r.number, wing: r.wing, slot })
      named.add(r.id)
    }
    // What was said about rooms that are gone must not come back with another hotel that uses the same names.
    if (named.size) for (const id of Object.keys(this.states)) if (!named.has(id)) delete this.states[id]
    // On the board a single room with another number stays where it is, so that whoever has just written it does not lose it out of sight.
    const old = (r: { id: string }) => was.get(r.id)
    const written = this.list.filter(r => old(r)?.number !== r.number)
    const stays = onBoard && !options.instant && was.size === this.list.length && written.length < 2 && this.list.every(r => old(r)?.slot.level === r.slot.level)
    // Otherwise they lie in number order, floor by floor.
    this.list.sort(stays ? (a, b) => old(a)!.i - old(b)!.i : (a, b) => a.slot.level - b.slot.level || a.number.localeCompare(b.number, 'en', { numeric: true }))
    this.loose = stays ? rooms : null
    const placed = instant || (anew && onBoard)
    this.model.load(plan, placed, anew)
    this.model.reserve(this.list.length)
    this.boardFor = ''
    this.makeBoard()
    while (this.away.length < plan.floors + 2) this.away.push(new Spring(0))
    this.raise(plan)
    this.geometry = true
    const at = (l: { lift: Float64Array; away: Float64Array }, level: number) => (l.lift[Math.min(level, l.lift.length - 1)] ?? 0) + (l.away[Math.min(level, l.away.length - 1)] ?? 0)
    if (!placed && !anew) this.model.hold(drawn, this.levels, floors)
    this.rooms.load(this.list, this.model, { instant, onBoard, sinks: onBoard && this.laid.sinks, anew: anew && !onBoard, floors, held: level => at(drawn, level) - at(this.levels, level) })
    this.rooms.want(this.states, instant)
    this.numbers.load(rooms.map(r => r.number))
    if (this.floor !== null) this.floor = clamp(this.floor, 1, plan.floors)
    this.light.stir(1)
    if (instant) this.cut()
    if (this.leader === 'shot') {
      this.shot = this.possible(this.asked)
      this.aim(instant)
    }
    this.mood()
    // Nothing can go on between rooms that are gone.
    if (this.carrying && !(this.has(this.carrying.from) && this.has(this.carrying.to))) this.endCarry()
    if (this.move && !(this.has(this.move.from) && this.has(this.move.to))) this.propose(null)
    this.wake()
  }
  private has(room: string) {
    return this.list.some(r => r.id === room)
  }
  /** A room that is not there cannot be shown, and a board without rooms neither. Before the building has come, nobody knows. */
  private possible(shot: Shot): Shot {
    const empty = 'id' in shot ? !this.has(shot.id) : shot.kind === 'board' && !this.list.length
    return this.plan && empty ? { kind: 'building' } : shot
  }

  setRooms(states: Record<string, RoomState>, options: { instant?: boolean } = {}) {
    if (this.gone) return
    let news = false
    for (const [id, state] of Object.entries(states)) {
      if (!KINDS.includes(state)) {
        this.complain(`setRooms: "${String(state)}" is not a state of a room, so ${id} stays as it is. There are ${KINDS.join(', ')}.`, String(state))
        continue
      }
      if (this.states[id] !== state) news = true
      this.states[id] = state
      this.carrying?.said.add(id)
      this.shared.delete(id)
    }
    // Nothing is drawn for what everybody knows already. While something is on its way, it may have to be there at once.
    if (!news && !this.raf) return
    this.rooms.want(this.states, this.still || !!options.instant)
    if (this.still || options.instant) {
      this.geometry = true
      this.cut()
    }
    this.wake()
  }

  setShot(shot: Shot, options: { instant?: boolean } = {}): Promise<void> {
    if (this.gone) return Promise.resolve()
    // The opening is on its way to this very picture.
    const same = JSON.stringify(shot) === JSON.stringify(this.asked)
    if (this.opening && !options.instant && same) return new Promise(resolve => this.arrived.push({ resolve }))
    // The picture is there already, and nobody has turned it.
    if (same && this.resting && this.started && this.plan && this.leader === 'shot' && !this.hand.to.some(Boolean)) return Promise.resolve()
    this.endOpening()
    this.hurry = false
    this.release()
    this.asked = shot
    this.shot = this.possible(shot)
    if (this.leader === 'page') {
      // Go on from where the page left the camera, with its speed.
      this.leader = 'shot'
      this.offset.at.fill(0)
      this.offset.speed.fill(0)
    }
    // What was turned by hand glides back.
    this.hand.to.fill(0)
    this.spin.x = this.spin.y = 0
    this.mood()
    const instant = this.still || !!options.instant || !this.started
    const done = new Promise<void>(resolve => this.arrived.push({ resolve }))
    this.aim(instant)
    if (instant) this.rooms.settleAll()
    this.wake()
    if (!this.plan || this.blind) this.finish()
    return done
  }

  begin(shot: Shot): Promise<void> {
    const there = this.setShot(shot, { instant: true })
    if (this.gone || this.still || this.blind || !this.plan) return there
    const { pose, floor } = this
    // The rooms on the board are looked at from above, so there is nothing to fly around.
    const flies = pose.to[9]! < 0.5
    if (flies) {
      this.lookAtFloor(null)
      this.settleParts()
    }
    const stop = new AbortController()
    const from = this.startOf(flies)
    this.opening = { at: 0, long: flies ? FLIGHT : LAST + 1.2, from, wide: flies && floor === null ? this.swing(from) : 0, shift: new Springs(new Array(POSE).fill(0)), floor: flies ? floor : null, empty: this.fillFrom(flies), stop }
    pose.at.set(this.opening.from)
    this.rooms.asleep = new Set(this.list.map(r => r.id))
    this.rooms.slow = true
    this.rooms.want(this.states, true)
    for (const event of ['pointerdown', 'keydown'] as const)
      addEventListener(event, e => {
        this.skipped = e.timeStamp
        this.endOpening()
        this.hurry = true
      }, { signal: stop.signal, capture: true, passive: true })
    this.geometry = true
    this.cut()
    this.wake()
    return there
  }
  private startOf(flies: boolean): PoseNumbers {
    const { to } = this.pose
    if (!flies) return [...to] as unknown as PoseNumbers
    const from = toNumbers(this.poseOf({ kind: 'arrival' }))
    from[3] = turnTo(from[3], to[3]!)
    return from
  }
  /** Where the camera is at this moment of the opening. */
  private wayOf(o: Opening): number[] {
    const k = glide(o.at / o.long)
    return o.from.map((v, i) => mix(v, this.pose.to[i]!, k) + (i === 5 ? 4 * k * (1 - k) * o.wide : 0))
  }
  /** How much farther away the camera has to go on its way, so that the edge of the picture never cuts the hotel. */
  private swing(from: PoseNumbers): number {
    const { spare } = this
    const [w, h] = [this.rect.to[2]!, this.rect.to[3]!]
    const needs = (k: number) => {
      const [x, y, z, azimuth, elevation, away, fov, lift] = from.map((v, i) => mix(v, this.pose.to[i]!, k)) as unknown as PoseNumbers
      const distance = Math.exp(away)
      spare.set({ target: [x, y, z], azimuth, elevation, distance, fov }, w, h, 0, 0, 1, 10)
      const points = outline(this.plan!, lift)
      let most = 0
      for (let i = 0; i < points.length; i += 3) {
        const [px, py, depth] = spare.project(points[i]!, points[i + 1]!, points[i + 2]!)
        const over = Math.max(Math.abs(px / w - 0.5), Math.abs(py / h - 0.5)) / (0.5 - 0.034) - 1
        if (over > 0 && depth > 0) most = Math.max(most, Math.log(1 + (over * depth) / distance))
      }
      return most
    }
    const ends = Math.max(needs(0), needs(1))
    return Math.max(0, ...[0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85].map(k => (needs(k) - ends) / (4 * k * (1 - k))))
  }
  /** When each room fills: from left to right, as it is seen at the end, and in a tower just as much from below to above. On the board one after the other. */
  private fillFrom(flies: boolean): Opening['empty'] {
    const { list, spare } = this
    const [x, y, z, azimuth, elevation, far, fov] = this.pose.to as unknown as PoseNumbers
    spare.set({ target: [x, y, z], azimuth, elevation, distance: Math.exp(far), fov }, this.rect.to[2]!, this.rect.to[3]!, 0, 0, 1, 10)
    const seen = list.map(({ slot }, i) => (flies ? spare.project(slot.x, slot.y, slot.z).slice(0, 2) : [i, 0]) as [number, number])
    const [xs, ys] = [seen.map(p => p[0]), seen.map(p => p[1])]
    const [left, low] = [Math.min(...xs), Math.max(...ys)]
    const [wide, high] = [Math.max(1, Math.max(...xs) - left), Math.max(1e-6, low - Math.min(...ys))]
    const up = flies ? clamp(high / (wide + high) - 0.1, 0, 0.5) : 0
    return list.map(({ id }, i) => ({ id, at: mix(FIRST, LAST, ((1 - up) * (xs[i]! - left)) / wide + (up * (low - ys[i]!)) / high) }))
  }
  /** One step of the opening. */
  private fly(o: Opening, dt: number) {
    const { pose } = this
    o.at += dt
    o.shift.step(dt, CAMERA, 1e-4)
    const way = this.wayOf(o)
    for (let i = 0; i < POSE; i++) {
      const next = way[i]! + o.shift.at[i]!
      pose.speed[i] = (next - pose.at[i]!) / dt
      pose.at[i] = next
    }
    if (o.floor !== null && glide(o.at / o.long) > 0.5) {
      this.lookAtFloor(o.floor)
      o.floor = null
    }
    const now = o.empty.filter(r => r.at <= o.at)
    if (now.length) {
      o.empty = o.empty.filter(r => r.at > o.at)
      for (const r of now) this.rooms.asleep.delete(r.id)
      this.rooms.want(this.states, false)
    }
    if (o.at >= o.long) this.endOpening()
  }
  /** The camera is free again, and every room shows what is in it. */
  private endOpening() {
    const o = this.opening
    if (!o) return
    this.opening = null
    o.stop.abort()
    if (o.floor !== null) this.lookAtFloor(o.floor)
    this.rooms.slow = false
    this.rooms.asleep.clear()
    this.rooms.want(this.states, false)
    this.wake()
  }

  /** Tells the developer once. */
  private complain(text: string, about: string) {
    if (this.complaints.has(about)) return
    this.complaints.add(about)
    console.warn(text)
  }
  private readonly complaints = new Set<string>()
  /** Nobody can see a movement now: the page is hidden, or the graphics card is away. */
  private get blind() {
    return this.lost || document.hidden
  }

  poseOf(shot: Shot): Pose {
    if (!this.plan || !this.board) return { target: [0, 0, 0], azimuth: -0.34, elevation: 0.5, distance: 200, fov: 22, lift: 0, open: 0, floor: null, board: 0 }
    return poseFor(this.possible(shot), this.known(this.plan), this.space())
  }

  setPose(pose: Pose) {
    const next = toNumbers(pose)
    if (this.gone || !sound(next)) return
    const p = this.pose
    next[3] = turnTo(next[3], p.at[3]!)
    if (this.leader === 'shot') {
      this.endOpening()
      this.release()
      this.leader = 'page'
      for (let i = 0; i < POSE; i++) {
        this.offset.at[i] = this.started && !this.still ? p.at[i]! - next[i]! : 0
        this.offset.speed[i] = this.started && !this.still ? p.speed[i]! : 0
      }
      this.hand.to.fill(0)
      this.spin.x = this.spin.y = 0
      this.mood()
    }
    p.to.set(next)
    for (let i = 0; i < POSE; i++) p.at[i] = next[i]! + this.offset.at[i]!
    p.speed.fill(0)
    this.lookAtFloor(pose.floor)
    if (this.still) this.settleParts()
    this.wake()
  }

  setRect(rect: Rect, options: { instant?: boolean } = {}) {
    const next = [rect.x, rect.y, Math.max(16, rect.width), Math.max(16, rect.height)]
    // An element that is hidden or not laid out yet has no size. The building waits for a real place.
    if (this.gone || !sound(next) || !(rect.width >= 1 && rect.height >= 1)) return
    if (this.rectSet && next.every((v, i) => v === this.rect.to[i])) return
    const [wide, high] = [this.rect.to[2]!, this.rect.to[3]!]
    this.rect.to.set(next)
    const first = this.still || !this.rectSet || !this.started
    const instant = first || !!options.instant
    this.rectSet = true
    if (instant) this.rect.jump()
    // The size counts as well as the shape: on a small board the rooms are laid out in another way, so that their numbers can be read.
    if (this.leader === 'shot' && (first || Math.abs(next[2]! - wide) > 0.01 || Math.abs(next[3]! - high) > 0.01)) {
      const before = this.pose.to.slice()
      this.aim(first, false)
      if (instant && !first) {
        // The space changes at once, but a camera that is on its way does not jump: what is left of the way stays.
        for (let i = 0; i < POSE; i++) this.pose.at[i]! += this.pose.to[i]! - before[i]!
        this.opening?.shift.at.fill(0)
        this.laid.jump()
        this.geometry = true
      }
    }
    this.wake()
  }

  highlight(rooms: string[] | null) {
    this.keep = rooms ? new Set(rooms) : null
    this.mood()
  }
  select(room: string | null) {
    this.chosen = room
    this.mood()
  }
  hover(room: string | null) {
    this.keyed = room
    this.byPointer = room === null
    this.mood()
  }

  propose(move: { from: string; to: string } | null) {
    if (this.gone) return
    const next = move && this.has(move.from) && this.has(move.to) && move.from !== move.to ? { ...move } : null
    if (next) this.endOpening()
    if (next?.from === this.move?.from && next?.to === this.move?.to) return
    // The thread follows by itself. While a guest's light is on its way, the next proposal waits for it.
    this.move = next
    this.mood()
    this.wake()
  }

  carry(from: string, to: string): Promise<void> {
    if (this.gone || !this.has(from) || !this.has(to) || from === to) return Promise.resolve()
    this.endOpening()
    this.endCarry()
    const { held } = this.rooms
    // The picture waits for the light, whatever setRooms says in the meantime.
    held.set(from, this.rooms.byId.get(from)!.want)
    held.set(to, this.rooms.byId.get(to)!.want)
    return new Promise(done => {
      this.carrying = { from, to, at: 0, said: new Set(), done }
      this.move = { from, to }
      this.mood()
      if (this.still || this.blind) this.endCarry()
      this.wake()
    })
  }
  private endCarry() {
    const c = this.carrying
    if (!c) return
    this.carrying = null
    const { held } = this.rooms
    held.delete(c.from)
    held.delete(c.to)
    const [from, to] = [this.left(c), this.entered(c)]
    // Two guests who change places are two flights, and for a moment both are in one room.
    const both = this.states[c.from] === 'occupied' && this.states[c.to] === 'occupied' && !c.said.has(c.to)
    this.shared.delete(c.from)
    if (both) this.shared.add(c.to)
    else this.shared.delete(c.to)
    this.states[c.from] = from
    this.states[c.to] = to
    this.rooms.want(this.states, this.still)
    if (this.move?.from === c.from && this.move.to === c.to) this.move = null
    this.mood()
    c.done()
    this.wake()
  }

  /** What the old room is once the guest has left it. The page has the last word. If it has not said anything since the light left, the room has to be cleaned. */
  private left({ from, said }: Flight): RoomState {
    const now = this.states[from]
    if (said.has(from) && now) return now
    if (this.shared.has(from)) return 'occupied'
    return !now || now === 'occupied' ? 'service' : now
  }
  /** What the new room is once the guest is there. */
  private entered({ to, said }: Flight): RoomState {
    return (said.has(to) && this.states[to]) || 'occupied'
  }

  setHour(hour: number) {
    if (this.gone || !Number.isFinite(hour)) return
    const h = hourAt(hour)
    const next = [h.turn, h.rise, ...h.sun, h.quiet, h.lamp]
    // Before the first picture, and when the page says the time for the first time, there is nothing to glide from.
    const known = this.timed && this.started
    if (this.timed && next.every((v, i) => v === this.hourNow.to[i])) return
    this.timed = true
    this.hourNow.to.set(next)
    if (this.still || !known) {
      this.hourNow.jump()
      this.applyHour()
      this.light.forget()
    }
    this.wake()
  }
  private applyHour() {
    const [turn, rise, r, g, b, quiet, lamp] = this.hourNow.at as unknown as [number, number, number, number, number, number, number]
    const h: Hour = { turn, rise, sun: [r, g, b], quiet, lamp }
    this.light.setHour(h)
  }

  where(room: string): { x: number; y: number; visible: boolean; half: number } | null {
    const r = this.rooms.byId.get(room)
    if (!r || !this.plan) return null
    const n = r.now
    const [px, py, depth] = this.lens.project(n.x, n.y + n.top, n.z)
    const [x, y] = this.fromPicture(px, py)
    if (!(depth > 0)) return { x, y, visible: false, half: 0 }
    const [c, s] = [Math.cos(n.turn) / 2, Math.sin(n.turn) / 2]
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => this.lens.project(n.x + c * a! * n.wide + s * b! * n.deep, n.y + n.top, n.z + c * b! * n.deep - s * a! * n.wide)[0])
    const half = (Math.max(...corners) - Math.min(...corners)) / 2 / this.area.scale
    const [rx, ry, rw, rh] = this.rect.at
    const inside = x >= Math.max(0, rx!) && y >= Math.max(0, ry!) && x <= Math.min(this.width, rx! + rw!) && y <= Math.min(this.height, ry! + rh!)
    return { x, y, half, visible: inside && n.fade > 0.5 && this.visible.at > 0.05 && this.pick(x, y)?.room === room }
  }

  at(x: number, y: number): StageEvents['pick'] {
    const hit = this.pick(x, y)
    return { room: hit?.room ?? null, floor: hit && (hit.room || this.closed) ? hit.floor : null }
  }
  label(wing: string): { x: number; y: number; slope: number } | null {
    const part = this.plan?.boxes.find(b => b.key === `${wing}/plinth`)
    if (!part) return null
    const [x0, , z0, x1, , z1] = part.box as [number, number, number, number, number, number]
    const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2]
    // The side that is nearest to the eye has open ground in front of it.
    const sides = ([[mx, z0, 1, 0], [mx, z1, 1, 0], [x0, mz, 0, 1], [x1, mz, 0, 1]] as const).map(s => ({ s, at: this.lens.project(s[0], 0, s[1]) }))
    const { s, at } = sides.reduce((a, b) => (b.at[1] > a.at[1] ? b : a))
    if (!(at[2] > 0)) return null
    const [ax, ay] = this.lens.project(s[0] + s[2], 0, s[1] + s[3])
    const [x, y] = this.fromPicture(at[0], at[1])
    // Another part of the building stands in front of it.
    if (this.pick(x, y + 4)) return null
    return { x, y, slope: Math.min(1, Math.abs((ay - at[1]) / (ax - at[0] || 1e-6))) }
  }

  bind(element: HTMLElement, options: BindOptions = {}): () => void {
    const stop = bindHands(element, this.canvas, options, {
      over: (x, y) => {
        this.pointer = [x, y]
        const back = !this.byPointer
        this.byPointer = true
        // While something moves, every frame looks what is under the pointer. At rest nothing has to be drawn for that.
        if (!this.raf) this.point(this.pick(x, y)?.room ?? null)
        if (back) this.mood()
      },
      leave: () => {
        this.pointer = null
        this.point(null)
      },
      pick: (x, y, pressed) => {
        if (pressed === this.skipped) return
        this.emit('pick', this.at(x, y))
      },
      hold: () => {
        this.spin.held = true
        this.spin.x = this.spin.y = 0
      },
      turn: (right, up) => this.turnBy(right, up),
      release: (right, up) => {
        this.spin.held = false
        if (this.still) return
        this.spin.x = clamp(right, -2600, 2600)
        this.spin.y = clamp(up, -1600, 1600)
        this.wake()
      },
      zoom: (by, x, y) => this.zoomBy(by, x, y),
      pan: (right, down) => {
        const h = this.rect.at[3]! / 2
        this.hand.to[3]! += right / h
        this.hand.to[4]! -= down / h
        this.limitHand()
        this.wake()
      },
    })
    const undo = () => {
      stop()
      this.cleanups.delete(undo)
    }
    this.cleanups.add(undo)
    return undo
  }

  on<E extends keyof StageEvents>(event: E, fn: (value: StageEvents[E]) => void): () => void {
    let set = this.listeners.get(event)
    if (!set) this.listeners.set(event, (set = new Set()))
    set.add(fn as (value: never) => void)
    return () => set.delete(fn as (value: never) => void)
  }
  private emit<E extends keyof StageEvents>(event: E, value: StageEvents[E]) {
    for (const fn of [...(this.listeners.get(event) ?? [])])
      try {
        ;(fn as (v: StageEvents[E]) => void)(value)
      } catch (error) {
        // A mistake in the page is reported as usual, but it does not stop the building.
        reportError(error)
      }
  }

  resize(width: number, height: number) {
    if (this.gone || !sound([width, height])) return
    const [w, h] = [Math.max(1, width), Math.max(1, height)]
    // No side may be longer than a picture on this graphics card can be.
    const ratio = Math.min(pixelRatio(this.tier, w, h), this.gl.capabilities.maxTextureSize / Math.max(w, h))
    const [pw, ph] = [Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio))]
    const same = this.width === w && this.height === h && this.ratio === ratio && this.canvas.width === pw && this.canvas.height === ph
    if (same) return
    this.width = w
    this.height = h
    this.ratio = ratio
    if (this.canvas.width !== pw) this.canvas.width = pw
    if (this.canvas.height !== ph) this.canvas.height = ph
    if (!this.rectSet) {
      this.rect.to.set([0, 0, w, h])
      this.rect.jump()
      if (this.leader === 'shot') this.aim(true, false)
    }
    this.refined = 0
    // Changing its size empties the canvas, so it is painted again at once.
    if (this.started && !this.lost) this.paint('moving')
    this.wake()
  }

  show(visible: boolean, options: { instant?: boolean } = {}) {
    if (this.gone) return
    const to = visible ? 1 : 0
    if (this.visible.to === to && !(options.instant && this.visible.at !== to)) return
    this.visible.to = to
    if (this.still || options.instant) this.visible.jump()
    this.wake()
  }

  /** Nobody sees it at the moment. */
  get unseen(): boolean {
    return this.visible.at < 0.03
  }
  /** It has just been put somewhere else while nobody saw it: it comes the last step nearer while it appears. */
  approach() {
    if (this.still || this.gone || this.opening || this.leader !== 'shot' || this.pose.at[9]! > 0) return
    this.pose.at[5]! += 0.075
    this.pose.speed[5] = 0
    this.wake()
  }

  async picture(shot: Shot, width: number, height: number): Promise<Blob> {
    // During the opening half of the rooms are empty.
    if (this.opening) await new Promise<void>(resolve => this.arrived.push({ resolve }))
    if (this.gone || this.lost || !this.plan || !this.board) throw new Error('There is no picture yet: load a building first.')
    const [w, h] = [Math.round(width), Math.round(height)]
    const longest = Math.min(8192, this.gl.capabilities.maxTextureSize)
    if (!(w >= 1 && h >= 1 && w <= longest && h <= longest && w * h <= 2 ** 24)) throw new Error(`A picture cannot be ${width} by ${height} pixels.`)
    const pixels = this.photograph(shot, w, h)
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const image = new ImageData(w, h)
    for (let y = 0; y < h; y++) image.data.set(pixels.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4)
    c.getContext('2d')!.putImageData(image, 0, 0)
    return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('The picture could not be made.'))), 'image/png'))
  }

  stats(): StageStats {
    const ms = this.costs.length ? this.costs.reduce((a, b) => a + b, 0) / this.costs.length : 0
    const s = this.pace.scale
    const name = s >= 0.99 ? this.tier.name : s > 0.7 && this.tier.name !== 'low' ? 'medium' : 'low'
    return { frames: this.frames, ms: Math.round(ms * 100) / 100, pixelRatio: Math.round(this.ratio * s * 100) / 100, quality: name }
  }

  destroy() {
    if (this.gone) return
    this.gone = true
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.opening?.stop.abort()
    this.opening = null
    this.release()
    if (this.carrying) {
      this.carrying.done()
      this.carrying = null
    }
    for (const f of [...this.cleanups]) f()
    this.cleanups.clear()
    this.listeners.clear()
    this.model.dispose()
    this.rooms.dispose()
    this.numbers.dispose()
    this.arc.dispose()
    this.light.dispose()
    this.picture_.dispose()
    this.mirror.dispose()
    for (const scene of [this.world, this.arc.scene, this.light.casters, this.light.takers])
      scene.traverse(o => {
        if (o instanceof Mesh) (o.material as Material).dispose()
      })
    this.rooms.disposeGlow()
    this.gl.setRenderTarget(null)
    this.gl.renderLists.dispose()
    this.gl.dispose()
    inUse.delete(this.canvas)
    const { canvas } = this
    const context = this.gl.getContext()
    // Free the graphics memory at once, unless the same canvas gets a new stage right away.
    setTimeout(() => {
      if (!canvas.isConnected && !inUse.has(canvas)) context.getExtension('WEBGL_lose_context')?.loseContext()
    }, 0)
  }

  // ---- for the test bench

  /** Draws this many frames as if everything moved, only the camera, or only the colours. Milliseconds for one frame: middle and late when the card is waited for after each one, flow when they follow each other as quickly as they can. */
  measure(frames = 60, what: 'all' | 'camera' | 'colours' = 'all'): { middle: number; late: number; flow: number } {
    const context = this.gl.getContext()
    const pixel = new Uint8Array(4)
    const wait = () => context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel)
    const draw = (i: number) => {
      this.geometry ||= what !== 'camera'
      if (what !== 'camera') this.light.stir()
      if (what !== 'colours') this.hand.at[0] = Math.sin(i * 0.2) * 0.02
      this.prepare(what === 'camera' ? 0 : this.tier.rounds)
      this.paint(what === 'colours' ? 'calm' : 'still')
    }
    for (let i = 0; i < 8; i++) draw(i)
    wait()
    let start = performance.now()
    for (let i = 0; i < frames; i++) draw(i)
    wait()
    const flow = (performance.now() - start) / frames
    const each: number[] = []
    for (let i = 0; i < frames; i++) {
      start = performance.now()
      draw(i)
      wait()
      each.push(performance.now() - start)
    }
    this.hand.at[0] = 0
    this.wake()
    each.sort((a, b) => a - b)
    return { middle: each[Math.floor(frames / 2)]!, late: each[Math.floor(frames * 0.95)]!, flow }
  }
  /** What is in the graphics card's memory. */
  get memory() {
    return { ...this.gl.info.memory, programs: this.gl.info.programs?.length ?? 0, calls: this.gl.info.render.calls }
  }
  get resting() {
    return this.raf === 0
  }

  // ---- inside

  private get closed() {
    const p = this.pose.to
    return p[9]! < 0.5 && this.floor === null
  }

  private watchRatio() {
    let list: MediaQueryList | null = null
    const change = () => {
      this.resize(this.width, this.height)
      listen()
    }
    const listen = () => {
      list?.removeEventListener('change', change)
      list = matchMedia(`(resolution: ${globalThis.devicePixelRatio}dppx)`)
      list.addEventListener('change', change)
    }
    listen()
    this.cleanups.add(() => list?.removeEventListener('change', change))
  }

  private release() {
    const list = this.arrived
    this.arrived = []
    for (const a of list) a.resolve()
  }

  /** The part of the canvas the picture is made for. */
  private space(): Rect {
    const [x, y, width, height] = this.rect.to
    return { x: x!, y: y!, width: width!, height: height! }
  }
  private known(plan: Plan): Known {
    return { plan, rooms: this.list, board: this.makeBoard() }
  }
  /** The board depends on the shape of the space it is shown in, and on its size when the numbers get small. */
  private makeBoard(): Board {
    const [w, h] = [this.rect.to[2]!, this.rect.to[3]!]
    // Rounded, so that two pages of the same size show the same board, whatever they have shown before.
    const [aspect, high] = [Number(clamp(w / h, 0.2, 6).toFixed(3)), Math.max(1, Math.round(h / 20)) * 20]
    const key = `${this.list.length}/${aspect}/${high}/${this.plan ? this.plan.building.floors : 0}`
    if (this.boardFor !== key || !this.board) {
      this.boardFor = key
      this.board = boardOf(this.list.map(r => r.slot.level), aspect, this.plan ? frontOf(this.plan) : 0, high, Math.max(1, ...this.list.map(r => r.number.length)))
      this.laid.lay({ board: this.board, rooms: this.list, step: this.plan?.step ?? 4 }, this.pose.at[9]!, this.still || !this.started)
      this.geometry = true
      this.wake()
    }
    return this.board
  }

  /** Sends the camera to the current shot. */
  private aim(instant: boolean, floors = true) {
    if (!this.plan) return
    const p = this.poseOf(this.shot)
    const next = toNumbers(p)
    next[3] = turnTo(next[3], this.pose.at[3]!)
    this.pose.to.set(next)
    this.way = CAMERA * mix(1, 0.8, ease(0.6, 2.6, Math.abs(next[3] - this.pose.at[3]!)))
    const o = this.opening
    if (o) {
      // Another shape of the picture: it goes on from where it is, to the new place.
      o.from = this.startOf(next[9]! < 0.5)
      o.wide = next[9]! < 0.5 && p.floor === null ? this.swing(o.from) : 0
      const way = this.wayOf(o)
      for (let i = 0; i < POSE; i++) o.shift.at[i] = instant ? 0 : this.pose.at[i]! - way[i]!
    } else if (floors) this.lookAtFloor(p.floor)
    // In a space of another shape or size other trees fit into the picture.
    if ((o || !floors) && next[9]! < 0.5) this.plantTrees()
    if (!instant && !o && Math.abs(next[9]! - this.pose.at[9]!) > 1e-3) this.layRail(this.plan, [...next])
    else this.rail = null
    if (instant) {
      this.pose.jump()
      this.laid.jump()
      if (floors) {
        this.settleParts()
        this.hand.jump()
        this.snap = true
        this.thread.fresh = true
      }
      this.geometry = true
      this.cut()
    }
  }
  /** Works out the way of the camera between the building and the board. */
  private layRail(plan: Plan, next: number[]) {
    const { pose } = this
    const at = pose.at[9]!
    const there = next[9]! >= 0.5
    // Whoever comes from the building goes back to where he came from, also when he turns round halfway.
    const house = there ? (this.rail?.house ?? [...pose.at]) : next
    const board = there ? next : toNumbers(this.poseOf({ kind: 'board' }))
    const deal = this.laid.deal()
    const hidden = this.away.map(s => s.to > 0.5)
    const things = (at: number, lift: number) => {
      const out: number[] = []
      const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) => out.push(x0, y0, z0, x1, y0, z1, x1, y1, z0, x0, y1, z1)
      for (const { id, slot } of this.list) {
        const way = deal.ways.get(id)
        if (!way) continue
        const away = !!hidden[slot.level]
        const { stand: s, seen } = deal.stand(way, { ...slot, y: slot.y + liftOf(plan, slot.level, lift) }, at, away)
        if (seen < 0.05 || (away && deal.share(way, at) <= 0)) continue
        const [hx, hz] = halves(s)
        box(s.x - hx, s.x + hx, s.z - hz, s.z + hz, s.y, s.y + s.high)
      }
      for (const [level, [x0, z0, x1, z1]] of this.laid.board!.trays) if (at > (deal.storeys.get(level)?.tray[0] ?? 0)) box(x0, x1, z0, z1, 0, TOP)
      return out
    }
    const { width, height } = this.space()
    const free = (size: number) => Math.max(0.032, 20 / size)
    const way = new Rail(house, board, things, clamp(width / Math.max(1, height), 0.2, 6), padOf(free(width), free(height)))
    const now = way.at(at)
    const [before, after] = [way.at(at - 0.01).slice(), way.at(at + 0.01)]
    const slip = new Springs(now)
    for (let i = 0; i < now.length; i++) {
      slip.to[i] = 0
      slip.at[i] = pose.at[i]! - now[i]!
      slip.speed[i] = pose.speed[i]! - ((after[i]! - before[i]!) / 0.02) * pose.speed[9]!
    }
    this.rail = { way, house, slip, turns: [house[3]!, way.at(1)[3]!] }
  }
  /** Floors, roofs and trees are at once where they were going. */
  private settleParts() {
    for (const s of this.away) s.jump()
    this.opened.jump()
    this.model.settle()
    this.geometry = true
  }
  private lookAtFloor(floor: number | null) {
    const plan = this.plan
    if (!plan) return
    this.floor = floor === null ? null : clamp(Math.round(floor) || 1, 1, plan.floors)
    if (this.floor !== null) {
      this.opened.to = this.floor
      if (this.away.every(s => s.at === 0)) this.opened.jump()
    }
    // On the way to the board the building simply dissolves as it stands. What has to be out of the way is decided for where it comes back.
    if (this.pose.to[9]! >= 0.5) return
    for (let i = 0; i < this.away.length; i++) this.away[i]!.to = this.floor !== null && i > this.floor ? 1 : 0
    this.model.clear(this.floor === null ? null : levelY(plan, this.floor) + SLAB)
    this.plantTrees()
    this.model.green = this.trees && this.floor === null && !(this.leader === 'shot' && this.shot.kind === 'mini') ? 1 : 0
    // As long as all rooms lie on the board, nobody sees the building.
    if (this.pose.at[9] === 1) this.settleParts()
  }

  /** A tree that would be cut by the edge of the picture, or stand in its soft border, is not shown. That is decided by the picture alone, whatever was shown before. */
  private plantTrees() {
    const [w, h] = [this.rect.to[2]!, this.rect.to[3]!]
    const to = this.pose.to
    const lens = this.spare
    const distance = Math.exp(to[5]!)
    lens.set({ target: [to[0]!, to[1]!, to[2]!], azimuth: to[3]!, elevation: to[4]!, distance, fov: to[6]! }, w, h, 0, 0, 1, distance * 4)
    const edge = Math.min(w, h) * 0.056
    for (const t of this.model.trees) {
      t.fits = [[-0.5, 0.05], [0.5, 0.05], [0, 1]].every(([a, b]) => {
        const { right } = lens.axes
        const [x, y, far] = lens.project(t.x + right[0] * a! * t.wide, b! * t.high, t.z + right[2] * a! * t.wide)
        return far > 0 && x > edge && y > edge && x < w - edge && y < h - edge
      })
    }
  }

  private mood() {
    if (this.gone) return
    // Pointer and keyboard: whichever was used last counts.
    const over = this.byPointer ? (this.pointed ?? this.keyed) : (this.keyed ?? this.pointed)
    const pair = this.carrying ?? this.move
    if (!this.rooms.mood(this.keep, this.chosen, over, pair ? [pair.from, pair.to] : null, this.near)) return
    if (this.still) this.rooms.settleMood()
    this.wake()
  }

  private turnBy(right: number, up: number) {
    const h = this.hand
    h.to[0]! -= right * 0.0052
    h.to[1]! += up * 0.0042
    this.limitHand()
    if (this.still) h.jump()
    this.wake()
  }
  private zoomBy(by: number, x: number, y: number) {
    const h = this.hand
    const [rx, ry, rw, rh] = this.rect.at as unknown as [number, number, number, number]
    // The point under the hand stays under the hand.
    const [cx, cy] = [(x - rx - rw / 2) / (rh / 2), -(y - ry - rh / 2) / (rh / 2)]
    const before = Math.exp(h.to[2]!)
    const after = clamp(before * by, 1, 3.6)
    h.to[3] = cx - (cx - h.to[3]!) * (after / before)
    h.to[4] = cy - (cy - h.to[4]!) * (after / before)
    h.to[2] = Math.log(after)
    this.limitHand()
    if (this.still) h.jump()
    this.wake()
  }
  /** How far the building may be turned and moved by hand. */
  private limitHand() {
    const h = this.hand
    const flat = this.pose.to[9]! > 0.5
    h.to[0] = clamp(h.to[0]!, flat ? -0.35 : -1.25, flat ? 0.35 : 1.25)
    const tilt = this.pose.to[4]!
    h.to[1] = clamp(h.to[1]!, Math.max(-0.45, 0.06 - tilt), Math.min(0.5, 1.5 - tilt))
    const size = Math.exp(h.to[2]!)
    const wide = this.rect.at[2]! / this.rect.at[3]!
    h.to[3] = clamp(h.to[3]!, -(size - 1) * wide, (size - 1) * wide)
    h.to[4] = clamp(h.to[4]!, -(size - 1), size - 1)
  }

  private point(room: string | null) {
    if (room === this.pointed) return
    this.pointed = room
    this.emit('hover', room)
    this.mood()
  }

  /** From the picture to the page: device pixels of the building's area to CSS pixels of the canvas. */
  private fromPicture(px: number, py: number): [number, number] {
    const { x, y, scale } = this.area
    return [x + px / scale, y + py / scale]
  }
  /** The building's area, on whole pixels of the screen. */
  private area = { x: 0, y: 0, width: 1, height: 1, scale: 1, px: 0, py: 0, pw: 1, ph: 1 }

  /** The nearest wall, floor or roof on the way from o along d, and the floor it belongs to. */
  private wall(o: V3, d: V3): { at: number; level: number } {
    const near = { at: Infinity, level: 0 }
    const take = (at: number, level: number) => {
      if (at < near.at) Object.assign(near, { at, level })
    }
    this.model.eachSolid((low, high, level) => take(hitBox(o, d, low, high), level))
    this.model.eachRoof((ridge, box, level) => take(hitRoof(o, d, ridge, box), level))
    return near
  }

  /** The nearest thing under a point of the canvas. */
  private pick(x: number, y: number): { room: string | null; floor: number } | null {
    const { area, lens, plan } = this
    if (!plan || this.visible.at < 0.05) return null
    if (x < area.x || y < area.y || x > area.x + area.width || y > area.y + area.height) return null
    const o: V3 = [lens.eye.x, lens.eye.y, lens.eye.z]
    const d = lens.ray((x - area.x) * area.scale, (y - area.y) * area.scale)
    const ground = d[1] < -1e-6 ? -o[1] / d[1] : Infinity
    const wall = this.wall(o, d)
    const near = Math.min(ground, wall.at)
    let hit: { room: string | null; floor: number } | null = wall.at < ground ? { room: null, floor: clamp(wall.level, 1, plan.floors) } : null
    // First what is really seen, then the clear glass in front of it.
    let glass: LiveRoom | null = null
    let glassAt = Infinity
    let solid = near
    for (const r of this.rooms.all) {
      const t = hitRoom(o, d, r)
      if (t.solid < solid) {
        solid = t.solid
        hit = { room: r.id, floor: r.now.level }
      }
      if (t.glass < glassAt) {
        glassAt = t.glass
        glass = r
      }
    }
    if (solid === near && glass && glassAt < near) return { room: (glass as LiveRoom).id, floor: (glass as LiveRoom).now.level }
    return hit
  }

  // ---- the clock

  /** Something changed at once, so the next picture has nothing in common with the last one. */
  private cut() {
    this.picture_.forget()
  }
  private wake() {
    this.refined = 0
    if (this.still) this.cut()
    if (this.raf || this.gone || this.lost) return
    this.raf = requestAnimationFrame(this.tick)
  }

  private readonly tick = (now: number) => {
    this.raf = 0
    if (this.gone || this.lost) return
    const gap = now - this.last
    const dt = clamp(gap / 1000, 0.001, 1 / 24)
    const resumed = gap > 250
    this.last = now
    const start = performance.now()
    const moving = this.advance(resumed ? 1 / 60 : dt)
    if (this.gone || this.lost) return
    let more = moving
    if (this.visible.at === 0 && this.visible.to === 0) {
      // Nothing to see: everything goes to its place, the canvas is cleared once, and the engine sleeps.
      this.arrive()
      this.paint('nothing')
      more = false
    } else if (moving) {
      this.refined = 0
      if (!resumed) this.pace.frame(gap)
      this.prepare(this.pace.scale < 0.8 ? 1 : this.tier.rounds)
      // The way to the board is planned meanwhile where the computer has time for it: a large hotel opens for seconds, and somebody may press before that.
      if (this.pace.scale >= 0.8) this.laid.prepare(1)
      this.paint(this.travels || this.pace.scale < 0.99 ? 'moving' : 'calm')
      more = true
    } else {
      this.pace.rest()
      // Everything is still. Let the light become perfect, then average many slightly shifted pictures, then sleep.
      if (this.geometry) this.prepare(this.started ? 2 : 14)
      const open = !this.light.done
      if (open) this.prepare(this.tier.name === 'high' ? 4 : 2)
      const last = this.picture_.fine ? FINE + MELT : 0
      if (open || this.refined === 0) {
        this.paint('calm')
        this.refined = open ? 0 : 1
        more = open || last > 0
      } else if (this.refined <= last) {
        this.paint(this.refined <= FINE ? 'fine' : 'melt')
        this.refined++
        more = this.refined <= last
      }
      if (this.numbers.restless) more = true
      // Nobody looks at the board any more, so its rooms go where their numbers belong.
      if (this.loose && this.plan && this.pose.at[9] === 0) {
        this.said = ''
        this.load(this.plan.building, this.loose)
      }
      // While nobody waits for anything, the way to the board is planned, so that it can begin without a pause.
      if (this.laid.prepare(3)) more = true
    }
    this.frames++
    this.costs.push(performance.now() - start)
    if (this.costs.length > 60) this.costs.shift()
    // The building may come long after the first frame.
    if (!this.started && this.plan) {
      this.started = true
      this.emit('ready', undefined)
    }
    if (more && !this.raf && !this.gone && !this.lost) this.raf = requestAnimationFrame(this.tick)
  }

  /** Moves everything on by dt seconds. */
  private advance(dt: number): boolean {
    let moving = false
    let travels = false
    let scene = this.geometry
    const { pose } = this
    const far = Math.exp(pose.at[5]!)
    const near = [far * 5e-5, far * 5e-5, far * 5e-5, 5e-5, 5e-5, 5e-5, 2e-3, 1e-4, 1e-3, 5e-5]
    if (this.leader === 'page') {
      if (this.offset.step(dt, CAMERA, near)) moving = true
      for (let i = 0; i < POSE; i++) {
        const next = pose.to[i]! + this.offset.at[i]!
        if (next !== pose.at[i]) moving = true
        pose.at[i] = next
      }
    } else if (this.opening) {
      this.fly(this.opening, dt)
      moving = true
    } else {
      const board = [pose.at[9]!, pose.speed[9]!] as const
      const { rail } = this
      if (rail) {
        // While rooms are on their way, the camera goes along with them. Where it was somewhere else before, it comes over softly.
        const deals = this.deal(...board, dt)
        const slips = rail.slip.step(dt, 6, near)
        const place = rail.way.at(pose.at[9]!)
        for (let i = 0; i < place.length; i++) {
          const next = place[i]! + rail.slip.at[i]!
          pose.speed[i] = (next - pose.at[i]!) / dt
          pose.at[i] = next
        }
        if (!deals && !slips) {
          pose.jump()
          this.rail = null
        }
        moving = true
      } else {
        if (pose.step(dt, this.hurry ? 9 : this.way, near)) moving = true
        if (this.deal(...board, dt)) moving = true
      }
      if (this.arrived.length && this.close(far)) this.release()
    }
    // Compared with what was drawn last and not with the last step: setPose moves the pose between two frames.
    if (this.built.some((v, i) => v !== pose.at[7 + i])) scene = travels = true
    if (this.rect.step(dt, this.way, 0.02)) moving = true
    if (this.visible.step(dt, this.visible.to ? 8 : 16, 2e-3)) moving = true

    // The hand: follows at once, then rolls out softly.
    const { spin, hand } = this
    if (!spin.held && (spin.x || spin.y)) {
      this.turnBy(spin.x * dt, spin.y * dt)
      const fade = Math.exp(-4.2 * dt)
      spin.x *= fade
      spin.y *= fade
      if (Math.hypot(spin.x, spin.y) < 6) spin.x = spin.y = 0
      moving = true
    }
    if (hand.step(dt, hand.to[0] === 0 && hand.to[1] === 0 && hand.to[2] === 0 ? CAMERA : 26, 5e-5)) moving = true

    for (let i = 0; i < this.away.length; i++) if (this.away[i]!.step(dt, 4.4 + 0.25 * Math.min(4, Math.abs(i - (this.floor ?? i))), 5e-4)) scene = travels = true
    if (this.opened.step(dt, CAMERA, 1e-3)) scene = travels = true
    // What stays in its place in a changed hotel starts slowly, until what leaves is out of the way.
    const pace = this.rooms.leaving ? 1.4 : PACE
    if (this.model.step(dt, pace)) scene = travels = true
    const shifting = this.laid.step(dt, this.pose.at[9]!) && this.pose.at[9] !== 0
    if (shifting) scene = travels = true
    if (this.laid.swapped) {
      // Nothing is there for a moment but the ground. So nobody sees that the camera already stands where the new board needs it.
      this.laid.swapped = false
      if (this.leader === 'shot') pose.jump()
      this.cut()
    }
    const rooms = this.rooms.step(dt, !shifting, pace, this.laid.sinks)
    if (rooms.moving) moving = true
    // Most of the light around such a room stays the same. So much of it is kept that its fine shadows do not shimmer.
    if (rooms.near) this.light.stir(KEEP, rooms.near)
    // Rooms that come, go or change their place move the light around them as well.
    if (rooms.travels) scene = travels = true
    if (rooms.moving) this.geometry = true
    if (this.hourNow.step(dt, 1.9, 4e-4)) {
      this.applyHour()
      scene = moving = true
    }

    // Numbers stand upright for the viewer, in line with the walls. On the way to the board those of the building are gone before the first room has landed.
    const landed = pose.at[9]! > GONE
    const turn = (this.rail ? this.rail.turns[landed ? 1 : 0] : pose.to[3]!) + hand.to[0]!
    const quarter = Math.PI / 2
    if (Math.abs(turn - this.textTurn.to) > quarter * 0.62) this.textTurn.to = Math.round(turn / quarter) * quarter
    if (this.still || this.snap || (this.rail && landed !== this.landed)) this.textTurn.jump()
    this.landed = landed
    if (this.textTurn.step(dt, 9, 1e-3)) travels = true
    if (travels) moving = true
    this.travels = travels

    if (this.numbers.step(dt)) moving = true
    this.close_.to = this.leader === 'shot' && this.shot.kind === 'room' ? 1 : 0
    if (this.still || this.snap) this.close_.jump()
    this.snap = false
    if (this.close_.step(dt, CAMERA, 2e-3)) moving = true

    if (this.advanceArc(dt)) moving = true

    // The water moves as long as something else does, and then comes to rest.
    this.stirred = moving ? Math.min(1, this.stirred + dt * 3) : Math.max(0, this.stirred - dt * 1.1)
    if (this.stirred > 0) {
      this.water += dt * glide(this.stirred)
      if (!this.still) moving = true
    }
    if (scene) {
      this.geometry = true
      this.light.stir()
    }
    if (this.pointer && !spin.held) this.point(this.pick(...this.pointer)?.room ?? null)
    return moving
  }

  /** Moves the rooms on between the building and the board: evenly, so that every room gets the same time, and softly at both ends. at and speed: before this step. Returns whether it still moves. */
  private deal(at: number, speed: number, dt: number): boolean {
    const { pose } = this
    const to = pose.to[9]!
    // In small steps, so that it takes the same way on every screen.
    const steps = Math.max(1, Math.ceil(dt * 120))
    for (let i = 0; i < steps; i++) {
      const want = clamp((to - at) * DEAL_END, -1 / DEAL, 1 / DEAL)
      speed += (want - speed) * (1 - Math.exp((-DEAL_START * dt) / steps))
      at += (speed * dt) / steps
    }
    const there = Math.abs(to - at) < 2e-4 && Math.abs(speed) < 2e-3
    pose.at[9] = there ? to : at
    pose.speed[9] = there ? 0 : speed
    return !there
  }

  /** Has the picture arrived, as far as anyone can see? */
  private close(far: number) {
    const { at, to, speed } = this.pose
    for (let i = 0; i < POSE; i++) {
      const near = i < 3 ? far * 2.5e-3 : i === 6 ? 0.05 : 4e-3
      if (Math.abs(at[i]! - to[i]!) > near || Math.abs(speed[i]!) > near * 8) return false
    }
    return true
  }

  /** Rooms are on their way between the building and the board. */
  private get dealing() {
    const at = this.pose.at[9]!
    return !this.still && at > 0 && at < 1
  }

  private advanceArc(dt: number): boolean {
    const t = this.thread
    const { dealing } = this
    // Nothing is tied to rooms that are being dealt: the thread stays where it was and dissolves. When they have landed, it is drawn anew.
    const want: Pair | null = dealing ? null : (this.carrying ?? this.move)
    if (dealing && t.shown.at < 0.02) t.pair = null
    // A thread that is there already serves for the guest's light as well.
    if (want && t.at === null && t.shown.at > 0 && want.from === t.pair?.from && want.to === t.pair.to) t.pair = want
    if (want && want !== t.pair && (this.still || t.shown.at < 0.12)) {
      t.pair = want
      t.at = null
      t.head = 0
      t.fresh = true
      t.drawn.jump(0)
      t.run.jump(this.carrying || this.still ? 0 : 1)
    }
    const ours = !!want && want === t.pair
    t.shown.to = ours ? 1 : 0
    t.drawn.to = 1
    if (this.still) {
      t.shown.jump()
      t.drawn.jump()
    }
    let moving = false
    if (ours && t.drawn.step(dt, 4.2, 2e-3)) moving = true
    // When another one waits, it makes room quickly.
    if (t.shown.step(dt, dealing ? 20 : want && !ours ? 16 : 8, 2e-3)) moving = true
    for (const { seen, land } of t.ends) {
      if (seen.step(dt, 6, 2e-3)) moving = true
      if (land.step(dt, 9, 2e-3)) moving = true
    }
    if (want && !ours) moving = true
    if (ours) {
      if (this.carrying) {
        const c = this.carrying
        if (t.drawn.at > 0.55) {
          const [a, b] = [this.rooms.byId.get(c.from), this.rooms.byId.get(c.to)]
          if (!a || !b) {
            this.endCarry()
            return true
          }
          const far = Math.hypot(a.now.x - b.now.x, a.now.z - b.now.z)
          t.at = c.at = Math.min(1, c.at + dt / clamp(0.9 + far * 0.012, 1.1, 2))
          // The old room empties as the light leaves it, the new one fills when it comes.
          const { held } = this.rooms
          const [old, next] = [KINDS.indexOf(this.left(c)), KINDS.indexOf(this.entered(c))]
          if (c.at > 0.02 && held.get(c.from) !== old) {
            held.set(c.from, old)
            this.rooms.want(this.states, false)
          }
          if (c.at > 0.9 && held.get(c.to) !== next) {
            held.set(c.to, next)
            this.rooms.want(this.states, false)
          }
          if (c.at >= 1) this.endCarry()
        }
        moving = true
      } else if (this.move && !this.still) {
        // A slow light runs along the thread a few times and then comes to rest, while the proposal stands.
        if (t.run.to === 1 && t.head > RUNS) t.run.to = 0
        if (t.run.step(dt, 3, 4e-3)) {
          t.head += dt * 0.42
          moving = true
        } else if (t.run.to === 1) {
          t.head += dt * 0.42
          moving = true
        }
      }
    }
    return moving
  }

  /** Works out how high every floor stands now, and how much of it is seen. */
  private raise(plan: Plan) {
    const n = plan.floors + 2
    if (this.levels.lift.length !== n) this.levels = { lift: new Float64Array(n), tall: new Float64Array(n).fill(1), away: new Float64Array(n), fade: new Float64Array(n).fill(1), roof: 1, board: 0 }
    const l = this.levels
    this.built = [this.pose.at[7]!, this.pose.at[8]!, this.pose.at[9]!]
    const [lift, open, board] = this.built.map(v => clamp(v)) as [number, number, number]
    for (let i = 0; i < n; i++) {
      l.lift[i] = liftOf(plan, i, lift) - this.model.lowered(i)
      l.tall[i] = this.model.storey(i)
      const a = clamp(this.away[i]?.at ?? 0)
      l.away[i] = glide(a) * (plan.step * 2.2 + 1.2 * Math.max(0, i - this.opened.at))
      l.fade[i] = 1 - ease(0.12, 0.82, a)
    }
    l.board = board
    // Glass roofs are gone within a quarter of a second, also when the floors come apart: up in the air there would only be a tangle of lines left of them.
    l.roof = (1 - ease(0.01, 0.28, open)) * (1 - ease(0.01, 0.15, lift))
    return l
  }

  /** Puts everything in its place. rounds: how often to look at the light. */
  private prepare(rounds: number) {
    const { plan } = this
    if (!plan) return
    if (this.laid.changed) {
      this.laid.changed = false
      this.model.setGround(this.laid.board)
      this.geometry = true
    }
    if (this.geometry) {
      this.model.write(this.raise(plan), this.laid)
      for (let i = 0; i < 6; i++) this.bounds[i] = this.model.bounds[i]!
    }
    this.look()
    this.rooms.origin = this.model.roomsAt
    this.rooms.write(this.levels, this.laid, this.water, this.bounds)
    if (this.geometry) {
      this.rooms.drawGlow(plan.floors)
      this.geometry = false
    }
    // Light that starts from nothing needs a few looks at the sky at once, or it would be seen to flicker.
    const n = this.light.empty ? Math.max(rounds, 6) : rounds
    for (let i = 0; i < n && !this.light.done; i++) this.light.step(this.bounds)
  }

  /** Works out where the camera is and which part of the screen it fills. */
  private look(shiftX = 0, shiftY = 0) {
    const { pose, hand, rect } = this
    const scale = this.ratio
    const a = this.area
    // Whole pixels of the screen. What is lost by that is given back by a small shift of the picture.
    const [x, y, w, h] = [rect.at[0]! * scale, rect.at[1]! * scale, rect.at[2]! * scale, rect.at[3]! * scale]
    a.px = Math.round(x)
    a.py = Math.round(y)
    a.pw = Math.max(8, Math.round(w))
    a.ph = Math.max(8, Math.round(h))
    a.x = a.px / scale
    a.y = a.py / scale
    a.width = a.pw / scale
    a.height = a.ph / scale
    a.scale = scale
    ;(this.common.uScreen!.value as Vector2).set(a.width, a.height)
    const b = this.bounds
    const size = Math.exp(hand.at[2]!)
    const target: V3 = [pose.at[0]!, pose.at[1]!, pose.at[2]!]
    const distance = Math.exp(pose.at[5]!)
    const azimuth = pose.at[3]! + hand.at[0]!
    const elevation = clamp(pose.at[4]! + hand.at[1]!, 0.02, 1.53)
    const fov = (Math.atan(Math.tan((pose.at[6]! * Math.PI) / 360) / size) * 360) / Math.PI
    const eye: V3 = [target[0] + Math.sin(azimuth) * Math.cos(elevation) * distance, target[1] + Math.sin(elevation) * distance, target[2] + Math.cos(azimuth) * Math.cos(elevation) * distance]
    const back: V3 = [Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)]
    let [near, far] = [Infinity, 0]
    for (let c = 0; c < 8; c++) {
      const d = (eye[0] - b[c & 1 ? 3 : 0]!) * back[0] + (eye[1] - b[c & 2 ? 4 : 1]!) * back[1] + (eye[2] - b[c & 4 ? 5 : 2]!) * back[2]
      near = Math.min(near, d)
      far = Math.max(far, d)
    }
    near = Math.max(distance * 0.04, 0.4, near * 0.92 - 6)
    far = Math.max(near + 10, far * 1.05 + 60)
    this.lens.set(
      { target, azimuth, elevation, distance, fov },
      a.pw,
      a.ph,
      shiftX + (x + w / 2 - (a.px + a.pw / 2)) + (hand.at[3]! * a.ph) / 2,
      shiftY - (y + h / 2 - (a.py + a.ph / 2)) + (hand.at[4]! * a.ph) / 2,
      near,
      far,
    )
  }

  /** Is the camera exactly where it was in the last picture? */
  private steady() {
    // Without the depth: that depends on what is in the picture.
    const now = [...this.lens.matrix.elements.filter((_, i) => i % 4 !== 2), this.area.pw, this.area.ph]
    const same = now.every((v, i) => v === this.view[i])
    this.view = now
    return same
  }

  /**
   * Draws one picture.
   * moving: the camera or the building is on its way. On slow computers it may be a little smaller.
   * calm: only colours and light may change. It goes into a memory with the ones before, so that nothing trembles.
   * fine: nothing changes any more. One more for the exact average.
   * melt: the exact average takes the place of the memory.
   * still: a single one at full size.
   */
  private paint(kind: 'moving' | 'calm' | 'fine' | 'melt' | 'still' | 'nothing') {
    const { gl, common, area } = this
    if (this.lost || gl.getContext().isContextLost()) return
    if (kind === 'melt') this.picture_.melt((this.refined - FINE) / MELT)
    else if (this.plan && kind !== 'nothing') {
      this.look()
      if (!this.steady() && kind === 'calm') kind = 'moving'
      const averaged = (kind === 'calm' || kind === 'fine') && this.picture_.fine
      const k = averaged ? this.sample++ % FINE : 0
      if (averaged) this.look(spread(k + 1, 2), spread(k + 1, 3))
      common.uTime!.value = this.water
      common.uStir!.value = this.stirred
      common.uGrain!.value = k * 13.7
      const eye: V3 = [this.lens.eye.x, this.lens.eye.y, this.lens.eye.z]
      const rise = clamp(this.pose.at[4]! + this.hand.at[1]!, 0.02, 1.53)
      this.numbers.write(this.rooms.all, this.lens, { scale: area.scale, turn: this.textTurn.at, rise, shown: this.readable(), whole: this.model.here, board: this.printed(), facing: this.facing(), close: this.close_.at, near: this.near, still: this.still || !this.started, covered: this.covered })
      this.writeArc(eye)
      this.rooms.fades.visible = this.rooms.fadingGlass.visible = this.rooms.fading
      this.rooms.marks.visible = averaged && this.rooms.busy
      const s = kind === 'moving' ? this.pace.scale : 1
      const { to } = this.rect
      this.picture_.fit(Math.max(8, Math.round(area.pw * s)), Math.max(8, Math.round(area.ph * s)), [Math.max(area.pw, Math.round(to[2]! * area.scale)), Math.max(area.ph, Math.round(to[3]! * area.scale))], kind !== 'moving')
      this.reflect(this.picture_)
      this.picture_.draw(this.world, this.page)
      if (averaged) {
        if (kind === 'calm') this.picture_.remember()
        else this.picture_.average()
        // Whoever asks where something is gets the place without the shift.
        this.look()
      } else this.cut()
    }
    this.picture_.show([area.px, this.canvas.height - area.py - area.ph, area.pw, area.ph], this.canvas.width, this.canvas.height, this.page, this.plan && kind !== 'nothing' ? ease(0, 1, this.visible.at) : 0, border(this.close_.at), this.arc)
    gl.info.reset()
    if (kind !== 'fine' && kind !== 'melt') this.emit('move', undefined)
  }
  /** What the polished floor shows in the picture that comes next. Rooms on the board lie on their trays, and a slow computer has better things to do. */
  private reflect(picture: Picture) {
    const { model, numbers, rooms } = this
    const mirrored = this.tier.name === 'low' ? 0 : model.here
    this.common.uMirrored!.value = mirrored
    if (mirrored > 0.004) this.mirror.draw(this.world, [model.ground, numbers.scene, numbers.fades, rooms.lines, rooms.marks], this.page, picture.width, picture.height)
  }
  /** The room the camera is close to. */
  private get near(): string | null {
    return this.leader === 'shot' && this.shot.kind === 'room' ? this.shot.id : null
  }
  /** How large the numbers on the board are: as they are read from where the camera will stand. */
  private printed(): number {
    const { plan } = this
    const { board } = this.laid
    if (!board || !plan) return 1
    // They belong to the board that lies there. As long as another one is on its way, they stay as they are.
    if (board !== this.board) return this.numbers.last
    const { target, azimuth, elevation, distance } = poseFor({ kind: 'board' }, { plan, rooms: this.list, board }, this.space())
    const { back } = axesOf(azimuth, elevation)
    return this.numbers.onBoard(board, this.list.map(r => r.number), [0, 1, 2].map(i => target[i]! + back[i]! * distance) as V3)
  }
  /** How much of the numbers on the board is seen while the camera is still on its way: they appear when it does not look at them from the side any more. */
  private facing() {
    return this.rail ? ease(0.62, 0.86, Math.cos(this.pose.at[3]! + this.hand.at[0]! - this.textTurn.at)) : 1
  }
  /** Is something solid between the camera and one of these points around the number of a room? */
  private readonly covered = (spots: readonly V3[], room: LiveRoom): boolean => {
    const { eye } = this.lens
    const o: V3 = [eye.x, eye.y, eye.z]
    const ways = spots.map(p => {
      const far = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2])
      return { far, d: [(p[0] - o[0]) / far, (p[1] - o[1]) / far, (p[2] - o[2]) / far] as V3 }
    })
    // Most of the hotel is nowhere near the line of sight. That is quickly found out with one line through the middle of all these points.
    const middle = [0, 1, 2].map(i => spots.reduce((n, p) => n + p[i]! / spots.length, 0)) as V3
    const wide = Math.max(...spots.map(p => Math.hypot(p[0] - middle[0], p[1] - middle[1], p[2] - middle[2])))
    const long = Math.hypot(middle[0] - o[0], middle[1] - o[1], middle[2] - o[2])
    const [dx, dy, dz] = [(middle[0] - o[0]) / long, (middle[1] - o[1]) / long, (middle[2] - o[2]) / long]
    for (const r of this.rooms.all) {
      if (r === room) continue
      const n = r.now
      const [x, y, z] = [n.x - o[0], n.y + n.high / 2 - o[1], n.z - o[2]]
      const along = x * dx + y * dy + z * dz
      const reach = wide + (n.wide + n.high + n.deep) / 2
      if (along < -reach || along > long + reach || x * x + y * y + z * z - along * along > reach * reach) continue
      // One can look through a closed room, but its bars would strike through the number.
      const bars = r.bars.at > 0.3 && room.id !== this.near
      if (ways.some(({ d, far }) => { const { solid, glass } = hitRoom(o, d, r); return solid < far - 0.05 || (bars && glass < far - 0.05) })) return true
    }
    let hit = false
    const d: V3 = [dx, dy, dz]
    this.model.eachSolid((low, high) => {
      if (hit || hitBox(o, d, [low[0] - wide, low[1] - wide, low[2] - wide], [high[0] + wide, high[1] + wide, high[2] + wide]) > long) return
      hit = ways.some(w => hitBox(o, w.d, low, high) < w.far - 0.6)
    })
    if (hit) return true
    this.model.eachRoof((ridge, box) => (hit ||= ways.some(w => hitRoof(o, w.d, ridge, box) < w.far - 0.6)))
    return hit
  }
  /** How clearly the numbers of rooms in the building are shown. On the way to the board they go with the building, and come back when their room has landed. */
  private readable() {
    const [lift, open, board] = [this.pose.at[7]!, this.pose.at[8]!, this.pose.at[9]!]
    return Math.max(ease(0.3, 1, open), ease(0.7, 1, lift)) * (1 - ease(0, GONE, board))
  }
  private writeArc(eye: V3) {
    const t = this.thread
    const [a, b] = t.pair && !this.dealing ? [this.rooms.byId.get(t.pair.from), this.rooms.byId.get(t.pair.to)] : []
    if (a && b) {
      const [low, high] = [this.under(a), this.under(b)]
      // Straight up the picture it would strike through the numbers on its way, so it swings into the gap beside them.
      const { away, far } = this.lies(a, b)
      const upright = ease(0.8, 0.97, Math.abs(away))
      const swing = upright * Math.min(1.9, 0.2 * far) * (1 - low) * (1 - high)
      t.ends[0].foot = this.footOn(0, a, b, low, upright, swing, eye)
      t.ends[1].foot = this.footOn(1, b, a, high, upright, swing, eye)
      t.fresh = false
    }
    const [{ foot: from }, { foot: to }] = t.ends
    if (!from || !to) return
    // The guest's light starts and lands without a jerk.
    const at = t.at === null ? null : glide(t.at) * 0.5 + ease(0, 1, t.at) * 0.5
    // In front of a single room there is little space above it.
    this.arc.write(from, to, mix(1, 0.4, this.close_.at), t.drawn.at, ease(0, 1, t.shown.at), t.head % 1, t.run.at, at, this.area.pw, this.area.ph, this.area.scale, this.lens.focal, eye)
  }

  /** 1 when there is another floor above a room, so that its lid cannot be seen. */
  private under(r: LiveRoom) {
    const n = r.now
    const floors = this.plan?.building.wings.find((w): w is RoomWing => w.kind === 'rooms' && w.id === r.wing)?.floors ?? 1
    return n.level < floors ? ease(0.3, 0.9, this.levels.fade[n.level + 1] ?? 0) * (1 - n.board) : 0
  }
  /** How the second room lies to the first for the viewer. away: straight behind it (1), beside it (0) or in front of it (-1). aside: to its right (1) or left (-1). far: metres. */
  private lies(a: LiveRoom, b: LiveRoom) {
    const [s, c] = [Math.sin(this.textTurn.at), Math.cos(this.textTurn.at)]
    const [dx, dz] = [b.now.x - a.now.x, b.now.z - a.now.z]
    const far = Math.hypot(dx, dz)
    const d = Math.max(far, 0.1)
    return { away: (-s * dx - c * dz) / d, aside: (c * dx - s * dz) / d, far }
  }

  /** Where the thread touches a room: on its lid next to the number, or at its window when there is another floor above it (under). */
  private footOn(i: 0 | 1, r: LiveRoom, other: LiveRoom, under: number, upright: number, swing: number, eye: V3): Foot {
    const n = r.now
    const end = this.thread.ends[i]
    const { away, aside, far } = this.lies(r, other)
    const turn = this.textTurn.at
    const [st, ct] = [Math.sin(turn), Math.cos(turn)]
    const [along, across] = [Math.abs(Math.cos(turn - n.turn)), Math.abs(Math.sin(turn - n.turn))]
    // It lies on what is in the room: on the lid of a full one, on the water of a free one. At the number, a little above it.
    const lid = n.y + Math.max(n.top + 0.02, surfaceOf(r))
    // CSS pixels for a metre up there.
    const metre = this.lens.focal / this.area.scale / Math.max(0.1, Math.hypot(eye[0] - n.x, eye[1] - lid, eye[2] - n.z))
    const size = Math.max(3.4 / metre, 0.2) * (i ? 1.55 : 1)
    const number = { u: 0, v: 0, wide: 0, high: 0 }
    const p = this.numbers.place(r.id)
    if (p) {
      // Through the glass the number is seen nearer to the viewer than it is.
      const k = clamp((lid - p.y) / Math.max(0.1, eye[1] - p.y))
      const [dx, dz] = [mix(p.x, eye[0], k) - n.x, mix(p.z, eye[2], k) - n.z]
      Object.assign(number, { u: ct * dx - st * dz, v: -st * dx - ct * dz, wide: p.wide * (1 - k), high: p.high * (1 - k) })
    }
    const half = [(along * n.wide + across * n.deep) / 2, (along * n.deep + across * n.wide) / 2] as const
    // The corner that looks to the other room.
    const corner = aside < -0.25 ? -1 : 1
    const behind = away < (spaceBeside(half, number, size, corner) > 1.1 ? -0.45 : -0.75) ? -1 : 1
    // Where no number can be read, the middle of the room is free.
    const [lu, lv] = p && p.ink > 0.1 ? landing(half, number, size, corner, behind, upright) : [0, 0]
    end.land.to.set([lu, lv, corner * swing])
    const fresh = this.thread.fresh || this.still
    if (fresh) end.land.jump()
    const [u, v, bow] = end.land.at as unknown as V3

    const [s, c] = [Math.sin(n.turn), Math.cos(n.turn)]
    const [ex, ez] = [eye[0] - n.x, eye[2] - n.z]
    // The side of the room that looks at the viewer.
    const side = clamp((4 * (s * ex + c * ez)) / (Math.hypot(ex, ez) || 1), -1, 1)
    const front = side * (n.deep / 2 + 0.04)
    const leave = side * under * (1.4 + 0.1 * Math.hypot(far, other.now.y - n.y))
    const at: V3 = [n.x + mix(ct * u - st * v, s * front, under), mix(lid, n.y + n.high * 0.5, under), n.z + mix(-st * u - ct * v, c * front, under)]
    // Where the room cannot be seen, because its floor is hidden or another part of the building stands in front of it, the thread dissolves on its way.
    const way: V3 = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]
    const open = this.floor === null ? this.wall(eye, way).at > 1 - 0.6 / Math.hypot(...way) : n.level === this.floor
    end.seen.to = open ? 1 : 0
    if (fresh) end.seen.jump()
    return {
      at,
      right: [mix(1, c, under), 0, -s * under],
      up: [0, under, under - 1],
      out: [s * leave + ct * bow, 0, c * leave - st * bow],
      size,
      seen: end.seen.at * n.fade,
    }
  }

  /** No frames are drawn now. Whoever waits for something gets it at once. */
  private finish() {
    this.arrive()
    this.wake()
  }
  /** Everything is at once where it was going. */
  private arrive() {
    this.endOpening()
    this.pose.at.set(this.pose.to)
    this.pose.speed.fill(0)
    this.offset.at.fill(0)
    this.offset.speed.fill(0)
    this.offset.to.fill(0)
    this.rect.jump()
    this.visible.jump()
    this.hand.jump()
    this.spin.x = this.spin.y = 0
    for (const s of this.away) s.jump()
    this.opened.jump()
    this.model.settle()
    this.laid.jump()
    this.rooms.settleAll()
    this.hourNow.jump()
    this.applyHour()
    this.textTurn.jump()
    this.close_.jump()
    if (this.carrying) this.endCarry()
    const t = this.thread
    if (this.move && this.move !== t.pair) t.pair = this.move
    t.at = null
    t.fresh = true
    t.shown.jump(this.move ? 1 : 0)
    t.drawn.jump(1)
    this.rooms.settleAll()
    this.stirred = 0
    this.geometry = true
    this.light.forget()
    this.cut()
    this.release()
  }

  private onLost() {
    this.lost = true
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.finish()
    this.emit('lost', true)
  }
  private onRestored() {
    if (this.gone) return
    this.lost = false
    this.light.forget()
    this.geometry = true
    this.cut()
    this.wake()
    this.emit('lost', false)
  }

  /** Draws a shot on its own, without touching what is on the screen. */
  private photograph(shot: Shot, width: number, height: number): Uint8Array {
    const { gl, pose, rect, hand } = this
    const keep = {
      pose: [pose.at.slice(), pose.to.slice(), pose.speed.slice()] as const, rect: [rect.at.slice(), rect.to.slice(), rect.speed.slice()] as const, hand: [hand.at.slice(), hand.to.slice(), hand.speed.slice()] as const,
      springs: [...this.away, this.opened, this.visible, this.close_, this.textTurn, ...this.thread.ends.map(e => e.seen)].map(spring => ({ spring, at: spring.at, to: spring.to, speed: spring.speed })),
      floor: this.floor, shot: this.shot, leader: this.leader, ratio: this.ratio, board: this.board, boardFor: this.boardFor, laid: this.laid, fresh: this.thread.fresh, land: this.thread.ends.map(({ land }) => [land.at.slice(), land.to.slice(), land.speed.slice()] as const),
    }
    const back = this.model.freeze()
    const calm = this.rooms.keepMood()
    const picture = new Picture(gl, Math.min(4, gl.capabilities.maxSamples), this.picture_.fine)
    const out = new WebGLRenderTarget(width, height, { depthBuffer: false })
    try {
      this.laid = new LiveBoard()
      this.boardFor = ''
      this.ratio = 1
      this.shot = shot = this.possible(shot)
      this.leader = 'shot'
      rect.to.set([0, 0, width, height])
      rect.jump()
      hand.to.fill(0)
      hand.jump()
      this.visible.jump(1)
      this.close_.jump(shot.kind === 'room' ? 1 : 0)
      this.aim(true)
      this.mood()
      this.rooms.settleMood()
      const quarter = Math.PI / 2
      this.textTurn.jump(Math.round(pose.at[3]! / quarter) * quarter)
      this.thread.fresh = true
      this.geometry = true
      this.light.forget()
      this.prepare(ROUNDS)
      const { area, common } = this
      for (let k = 0; k < FINE; k++) {
        this.look(spread(k + 1, 2), spread(k + 1, 3))
        common.uGrain!.value = k * 13.7
        this.numbers.write(this.rooms.all, this.lens, { scale: 1, turn: this.textTurn.at, rise: pose.at[4]!, shown: this.readable(), whole: this.model.here, board: this.printed(), facing: this.facing(), close: this.close_.at, near: this.near, still: true, covered: this.covered })
        this.writeArc([this.lens.eye.x, this.lens.eye.y, this.lens.eye.z])
        this.rooms.fades.visible = this.rooms.fadingGlass.visible = this.rooms.fading
        picture.fit(area.pw, area.ph)
        this.reflect(picture)
        picture.draw(this.world, this.page)
        picture.average()
      }
      this.look()
      picture.show([0, 0, width, height], width, height, this.page, 1, border(this.close_.at), this.arc, out)
      const pixels = new Uint8Array(width * height * 4)
      gl.readRenderTargetPixels(out, 0, 0, width, height, pixels)
      return pixels
    } finally {
      // Back to where everything was, whatever happened.
      out.dispose()
      picture.dispose()
      const put = (s: Springs, k: readonly [Float64Array, Float64Array, Float64Array]) => {
        s.at.set(k[0])
        s.to.set(k[1])
        s.speed.set(k[2])
      }
      put(pose, keep.pose)
      put(rect, keep.rect)
      put(hand, keep.hand)
      this.thread.ends.forEach(({ land }, i) => put(land, keep.land[i]!))
      for (const { spring, at, to, speed } of keep.springs) Object.assign(spring, { at, to, speed })
      this.thread.fresh = keep.fresh
      this.floor = keep.floor
      this.shot = keep.shot
      this.leader = keep.leader
      this.ratio = keep.ratio
      this.board = keep.board
      this.boardFor = keep.boardFor
      this.laid = keep.laid
      this.model.setGround(this.board, true)
      back()
      calm()
      this.lookAtFloor(this.floor)
      this.geometry = true
      this.light.forget()
      this.prepare(8)
      // Making it took long. The next frame goes on as after a pause, not with one large step.
      this.last = -Infinity
      this.wake()
    }
  }
}
export { mix }
