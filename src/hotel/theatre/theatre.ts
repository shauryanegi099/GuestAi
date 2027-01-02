// The one 3D hotel behind all pages. A page only says where it should be and what it should show. The one that was put there last decides, and when it goes, the one before it counts again.
import { createStore } from 'zustand/vanilla'
import type { Building } from '@/core/building'
import type { Look } from '@/core/look'
import type { Id, Room, RoomState } from '@/core/types'
import type { Step } from '@/core/jobs'
import type { BindOptions, Rect, Shot, StageEvents, StageRoom } from '@/stage/types'
import type { Stage } from '@/stage/stage'
import type { HotelStore } from '../store'

type States = Readonly<Record<Id, RoomState>>
/** What there is to see. */
export interface Model {
  building: Building
  rooms: readonly StageRoom[]
  states: States
  /** The hotel's own time of day, 0 to 24. */
  hour: number
}
export interface Scene {
  shot: Shot
  /** The rooms as they would be, for example on another night. Left out: as they are now. */
  rooms?: States
  /** The room that light falls from. The others step back. */
  lamp?: Id | null
  /** Only these keep their colour. */
  only?: readonly Id[] | null
  /** Somebody would move from one room to another. */
  move?: { from: Id; to: Id } | null
  /** Another building than the real one: how the hotel would be. */
  instead?: Pick<Model, 'building' | 'rooms' | 'states'> | null
}
/** What somebody talks about right now: they type it, read an answer about it, or point at it. */
export interface Marked extends Pick<Scene, 'only' | 'move'> {
  bookings?: readonly Id[]
  /** What would be done, before anybody has said yes. */
  steps?: readonly Step[]
}
export interface TheatreNow {
  /** The hotel can be seen. */
  ready: boolean
  /** This computer cannot show it. Everything else works. */
  off: boolean
  /** It has just begun: the rooms fill, and the hotel is on the way to its place. */
  opening: boolean
  /** The calendar shows it as well as the hotel. */
  marked: Marked | null
}
export interface Spot {
  x: number
  y: number
  /** Half as wide as the room looks. */
  half: number
}
interface Home {
  el: HTMLElement
  scene: Scene
  bind: BindOptions | null
  unbind?: () => void
}

/** So long, in milliseconds, a room that was just changed stands out, and so many of them at the most. */
const [SHINES, MOST_SHINE] = [1700, 6]
/** From this height on, in pixels, the hotel is the page and not a strip of it. */
const LARGE = 300
/** In a strip up to this height the whole hotel would be tiny, so there it shows its front. */
const LOW = 200
const inPlace = (shot: Shot, r: Rect | null): Shot => (shot.kind === 'building' && r && r.height <= LOW && r.width > r.height * 1.6 ? { kind: 'front' } : shot)
const sameShot = (a: Shot | null, b: Shot) => a !== null && JSON.stringify(a) === JSON.stringify(b)
const sameRect = (a: Rect | null, b: Rect) => a !== null && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5
const sameBuilding = (a: Building | null, b: Building) => a === b || JSON.stringify(a) === JSON.stringify(b)
const placeOf = (r: StageRoom) => `${r.id} ${r.number} ${r.floor} ${r.wing} ${r.side} ${r.slot}`

export class Theatre {
  readonly state = createStore<TheatreNow>(() => ({ ready: false, off: false, opening: false, marked: null }))
  private stage: Stage | null = null
  private canvas: HTMLCanvasElement | null = null
  private homes: Home[] = []
  private rect: Rect | null = null
  /** On this window the page has no room for it. */
  private flat = false
  private shot: Shot | null = null
  /** What was said last about single rooms. */
  private words = ''
  private opens = false
  private model: Model | null = null
  /** The building and the rooms that the engine has. */
  private built: Building | null = null
  private places = ''
  /** Rooms whose guest is on the way, so that nobody else changes them meanwhile. */
  private onTheWay = new Set<Id>()
  /** What is talked about in several places. The last one counts. */
  private readonly marks: Marked[] = []
  private marked: Marked | null = null
  private readonly moved = new Set<() => void>()
  private readonly picked = new Set<(p: StageEvents['pick']) => void>()
  private readonly over = new Set<(room: Id | null) => void>()

  // ---- the curtain
  /** Loads the 3D hotel and shows it. opens: with the opening, if the first page has a large place for it. Call the result to take it down. */
  start(canvas: HTMLCanvasElement, still: boolean, opens = false): () => void {
    let gone = false
    this.opens = opens && !still
    let end = () => {}
    this.canvas = canvas
    const sizes = new ResizeObserver(() => this.measure(true))
    sizes.observe(canvas)
    void import('@/stage/stage')
      .then(({ Stage }) => {
        if (gone) return
        const stage = new Stage({ canvas, background: '#F6F4F3', still })
        this.stage = stage
        const offs = [
          stage.on('ready', () => this.state.setState({ ready: true })),
          stage.on('lost', lost => this.state.setState({ ready: !lost })),
          stage.on('move', () => this.moved.forEach(f => f())),
          stage.on('pick', p => this.picked.forEach(f => f(p))),
          stage.on('hover', r => this.over.forEach(f => f(r))),
        ]
        this.measure(true)
        this.build(true)
        this.play(true)
        for (const h of this.homes) this.listen(h)
        end = () => {
          offs.forEach(f => f())
          for (const h of this.homes) h.unbind?.()
          this.stage = this.built = this.rect = this.shot = null
          this.places = this.words = ''
          stage.destroy()
        }
      })
      .catch((e: unknown) => {
        console.warn('The 3D hotel cannot be shown here:', e)
        this.state.setState({ off: true })
      })
    return () => {
      gone = true
      sizes.disconnect()
      this.state.setState({ ready: false, opening: false })
      end()
    }
  }

  // ---- homes
  put(el: HTMLElement, scene: Scene, bind: BindOptions | null): { show(scene: Scene): void; take(): void } {
    const home: Home = { el, scene, bind }
    this.homes.push(home)
    if (this.stage) this.listen(home)
    // From a page without a hotel nobody knows where it was. It appears in its place, and does not fly in from somewhere else.
    const fresh = !!this.stage?.unseen && !this.opens && !this.state.getState().opening
    this.measure(false, fresh)
    this.play(false, fresh)
    if (fresh) this.stage?.approach()
    return {
      show: next => {
        home.scene = next
        this.measure()
        this.play()
      },
      take: () => {
        home.unbind?.()
        this.homes = this.homes.filter(h => h !== home)
        this.measure()
        this.play()
      },
    }
  }
  private listen(h: Home) {
    h.unbind?.()
    if (h.bind && this.stage) h.unbind = this.stage.bind(h.el, h.bind)
  }
  private get home(): Home | undefined {
    return this.homes[this.homes.length - 1]
  }
  /** Asks the page again where the hotel belongs. now: without gliding there, because the window itself changed. there: without gliding, because nobody saw where it was. */
  measure(now = false, there = now) {
    const { stage, canvas, home } = this
    if (!stage || !canvas) return
    const c = canvas.getBoundingClientRect()
    if (now) stage.resize(c.width, c.height)
    if (!home) return
    const r = home.el.getBoundingClientRect()
    const flat = r.width < 8 || r.height < 8
    if (flat !== this.flat) {
      this.flat = flat
      stage.show(!flat, { instant: now })
    }
    if (flat) return
    const rect = { x: r.x - c.x, y: r.y - c.y, width: r.width, height: r.height }
    if (sameRect(this.rect, rect) && !there) return
    stage.setRect(rect, { instant: there || !this.rect })
    this.rect = rect
    if (this.shot && !sameShot(this.shot, inPlace(home.scene.shot, rect))) this.play(now, there)
  }

  // ---- what it shows
  private play(instant = false, there = instant) {
    const { stage, home } = this
    if (!stage || !this.model) return
    this.build()
    stage.show(!!home && !this.flat, { instant })
    if (!home) return
    const { lamp = null } = home.scene
    const shot = inPlace(home.scene.shot, this.rect)
    const { only = null, move = null } = this.marked ?? home.scene
    if (!sameShot(this.shot, shot)) {
      this.shot = shot
      // Small, at the edge of a page, nobody would see much of it.
      if (this.opens && (this.rect?.height ?? 0) >= LARGE) {
        const end = () => this.stage === stage && this.state.setState({ opening: false })
        this.state.setState({ opening: true })
        stage.begin(shot).then(end, end)
      } else void stage.setShot(shot, { instant: there })
      this.opens = false
    }
    const words = JSON.stringify([lamp, only, move])
    if (words !== this.words) {
      this.words = words
      stage.select(lamp)
      stage.highlight(only ? [...only] : null)
      stage.propose(move)
    }
    this.fill(there)
  }
  private fill(instant = false) {
    const states = this.home?.scene.rooms ?? this.shown?.states ?? {}
    this.stage?.setRooms(this.onTheWay.size ? Object.fromEntries(Object.entries(states).filter(([id]) => !this.onTheWay.has(id))) : states, { instant })
  }
  /** What stands there: the real hotel, or how it would be. */
  private get shown() {
    return this.home?.scene.instead ?? this.model
  }
  /** What is true now. moved: somebody was just taken from one room to another here, so it may be watched. */
  set(model: Model, moved: { from: Id; to: Id } | null = null) {
    this.model = model
    if (!this.stage) return
    this.build()
    if (moved && !this.home?.scene.rooms && !this.home?.scene.instead) void this.carry(moved.from, moved.to)
    this.fill()
  }
  private build(first = false) {
    const { stage, model, shown } = this
    if (!stage || !model || !shown) return
    const places = shown.rooms.map(placeOf).join()
    // Read again from the server it is another object with the same building in it.
    if (this.places !== places || !sameBuilding(this.built, shown.building)) stage.load(shown.building, [...shown.rooms], { instant: first })
    this.built = shown.building
    this.places = places
    stage.setHour(model.hour)
  }
  private async carry(from: Id, to: Id) {
    const { stage } = this
    if (!stage) return
    this.onTheWay.add(from).add(to)
    await stage.carry(from, to).catch(() => {})
    this.onTheWay.delete(from)
    this.onTheWay.delete(to)
    this.fill()
  }
  /** While somebody types, reads an answer or points at something: only these keep their colour. Call the result when that is over. */
  mark(what: Marked): () => void {
    this.marks.push(what)
    this.remark()
    return () => {
      const at = this.marks.lastIndexOf(what)
      if (at < 0) return
      this.marks.splice(at, 1)
      this.remark()
    }
  }
  /** These rooms were just changed: for a moment only they have colour, so that everybody sees where it happened. Not when it was half the house, and not while something else is being shown. */
  shine(rooms: readonly Id[]) {
    // The one before ends first, otherwise it would stand in the way of this one.
    this.unshine()
    if (!rooms.length || rooms.length > MOST_SHINE || this.marks.length || this.home?.scene.shot.kind === 'room' || this.home?.scene.rooms || this.home?.scene.instead) return
    const end = this.mark({ only: rooms })
    const timer = setTimeout(() => this.unshine(), SHINES)
    this.unshine = () => {
      clearTimeout(timer)
      this.unshine = () => {}
      end()
    }
  }
  private unshine = () => {}
  private remark() {
    const what = this.marks.at(-1) ?? null
    if (JSON.stringify(what) !== JSON.stringify(this.state.getState().marked)) this.state.setState({ marked: what })
    const next = what?.only?.length ? { only: what.only, move: what.move } : null
    if (JSON.stringify(next) === JSON.stringify(this.marked)) return
    this.marked = next
    this.play()
  }
  /** The pointer, or the keyboard, is at a room in a list. */
  point(room: Id | null) {
    this.stage?.hover(room)
  }

  // ---- for what lies over it
  /** Where a room is on the page, measured from the corner of the canvas. Behind another one, or under the next floor, it is still there. */
  where(room: Id): Spot | null {
    const at = this.flat || !this.state.getState().ready ? null : this.stage?.where(room)
    const r = this.rect
    if (!at || !r || at.half <= 0) return null
    const { x, y, half } = at
    return x >= Math.max(0, r.x) && x <= r.x + r.width && y >= Math.max(0, r.y) && y <= r.y + r.height ? { x, y, half } : null
  }
  /** The room at this point of the window, as a press there would find it. */
  at(x: number, y: number): Id | null {
    const c = this.corner()
    return this.flat ? null : (this.stage?.at(x - c.x, y - c.y).room ?? null)
  }
  /** Where the name of a part of the building belongs, measured like `where`. */
  label(wing: string): { x: number; y: number; slope: number } | null {
    return this.flat || !this.state.getState().ready ? null : (this.stage?.label(wing) ?? null)
  }
  /** Where the canvas begins in the window, for what lies over the whole page. */
  corner(): { x: number; y: number } {
    return this.canvas?.getBoundingClientRect() ?? { x: 0, y: 0 }
  }
  onMove = (f: () => void) => {
    this.moved.add(f)
    return () => void this.moved.delete(f)
  }
  onPick = (f: (p: StageEvents['pick']) => void) => {
    this.picked.add(f)
    return () => void this.picked.delete(f)
  }
  onOver = (f: (room: Id | null) => void) => {
    this.over.add(f)
    return () => void this.over.delete(f)
  }
}

export const modelOf = (l: Look, day?: number): Model => ({
  building: l.hotel.building,
  rooms: l.rooms.map((r: Room): StageRoom => ({ id: r.id, number: r.number, floor: r.floor, wing: r.wing, side: r.side, slot: r.slot })),
  states: Object.fromEntries(l.rooms.map(r => [r.id, day === undefined ? l.stateOf(r) : l.stateOn(r, day)])),
  hour: (l.time / 60) % 24,
})
/** The one guest who has another room now, if it was only one. */
function movedGuest(was: Look, now: Look) {
  const moves = now.h.all('bookings').flatMap(b => {
    const old = was.booking(b.id)
    if (!old || old === b || old.status !== 'in' || b.status !== 'in') return []
    const [from, to] = [was.roomOf(old), now.roomOf(b)]
    return from && to && from.id !== to.id ? [{ from: from.id, to: to.id }] : []
  })
  return moves.length === 1 ? moves[0]! : null
}
/** The 3D hotel shows what the store knows. What somebody did here may be watched, what others did only changes where it stands. */
export function follow(theatre: Theatre, store: HotelStore): () => void {
  theatre.set(modelOf(store.look))
  return store.state.subscribe((now, was) => {
    if (now.look === was.look) return
    const [here, next] = [now.waiting > was.waiting, modelOf(now.look)]
    const moved = here ? movedGuest(was.look, now.look) : null
    theatre.set(next, moved)
    if (here && !moved) theatre.shine(changedRooms(modelOf(was.look).states, next.states))
  })
}
/** The rooms that have become something else. */
export const changedRooms = (was: Model['states'], now: Model['states']): Id[] => Object.keys(now).filter(id => was[id] !== undefined && was[id] !== now[id])
