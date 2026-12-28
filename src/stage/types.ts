// What the rest of the website may ask of the 3D hotel. Nothing outside src/stage touches three.js.
import type { Building, Place } from '../core/building'

export type RoomState = 'occupied' | 'available' | 'service' | 'closed'

export interface StageRoom extends Place {
  id: string
  /** Shown on the room, for example "215". */
  number: string
}

/** Where the building should sit on the screen, in CSS pixels of the canvas. */
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** A named picture of the hotel. The engine frames it for any building, rect and screen shape. */
export type Shot =
  | { kind: 'arrival' } //              close to the ground: where the opening begins
  | { kind: 'building' } //             the whole hotel, three-quarter view
  | { kind: 'front' } //                the longest row of windows, near and from the front, for a wide low space. The rest of the building goes on beyond its edges
  | { kind: 'floors' } //               the floors lifted apart
  | { kind: 'floor'; floor: number } // one floor seen from above, the ones over it lifted away, numbers readable
  | { kind: 'room'; id: string } //     close to one room, its neighbours still visible
  | { kind: 'board' } //                the rooms leave the building and line up floor by floor, every number readable (up to about 300 rooms on a phone)
  | { kind: 'mini' } //                 a small living miniature, about 180 by 130 pixels

/** Everything that defines a picture, as plain numbers, so two of them can be mixed. */
export interface Pose {
  /** Point the camera looks at, metres. */
  target: [number, number, number]
  /** Radians. 0 looks north. */
  azimuth: number
  /** Radians above the horizon. */
  elevation: number
  distance: number
  /** Field of view in degrees. */
  fov: number
  /** 0 closed building, 1 floors fully lifted apart. */
  lift: number
  /** 0 roof in place, 1 roof gone. */
  open: number
  /** The floor that is being looked at, or null for all. */
  floor: number | null
  /** 0 rooms in the building, 1 rooms on the board. */
  board: number
}

export interface StageEvents {
  /** The room under the pointer, or null. */
  hover: string | null
  /** A click or tap. Both the room and its floor wherever there is a room, and only the floor beside the rooms of a closed building. */
  pick: { room: string | null; floor: number | null }
  /** The picture moved, so anything pinned to a room must ask again where it is. */
  move: void
  /** The first complete picture is on the canvas. */
  ready: void
  /** The graphics card went away or came back. */
  lost: boolean
}

export interface BindOptions {
  hover?: boolean
  pick?: boolean
  /** Drag to turn the building, within limits, with a little inertia. */
  turn?: boolean
  /** Pinch, or wheel with Ctrl or Cmd held. A plain wheel always scrolls the page. */
  zoom?: boolean
}

export interface StageStats {
  /** Frames drawn since the start. Stops growing when nothing moves. */
  frames: number
  /** Average cost of the last frames, milliseconds. */
  ms: number
  pixelRatio: number
  quality: 'low' | 'medium' | 'high'
}

export interface StageApi {
  /**
   * Shows a building. Called again, the old one turns into the new one, and rooms with the same ids keep their states.
   * Throws a plain sentence when the building makes no sense, and then the one before stays. Floors or hotels without rooms are fine.
   */
  load(building: Building, rooms: StageRoom[], options?: { instant?: boolean }): void
  /**
   * The state of every room. May be called many times a second while someone slides through dates. Rooms that are not named
   * keep their state, and a room nobody has said anything about is empty and white. During a carry, this has the last word.
   */
  setRooms(states: Record<string, RoomState>, options?: { instant?: boolean }): void
  /** Glides to a picture. The promise resolves when it has arrived, or was replaced by another. */
  setShot(shot: Shot, options?: { instant?: boolean }): Promise<void>
  /**
   * The opening, once, when the page begins: you arrive low, in front of a hotel whose rooms are all empty, and rise to
   * this picture while they fill from left to right. It takes 5.6 seconds. A press, a key, another shot or setPose ends it
   * at once. The promise resolves when the picture has arrived. Load the building first. On the board only the rooms fill.
   */
  begin(shot: Shot): Promise<void>
  /** The pose a shot would have now, for scroll-driven stories. */
  poseOf(shot: Shot): Pose
  /** Takes over the camera directly. Floors, roofs and the board follow the pose too. Follow with setShot to give it back. */
  setPose(pose: Pose): void
  /** Glides the building to another place on the screen. A rect without size is ignored until there is a real one. */
  setRect(rect: Rect, options?: { instant?: boolean }): void
  /** These rooms keep their colour and the others turn white. null ends it. */
  highlight(rooms: string[] | null): void
  /** Lifts the chosen room and draws a white line around it (not in its own room shot, where it is the only one with a colour). Its colour stays. */
  select(room: string | null): void
  /** Same effect as the pointer resting on a room, for keyboard use. Of the two, the one that was used last counts. */
  hover(room: string | null): void
  /** Draws a proposed move from one room to another. null removes it. */
  propose(move: { from: string; to: string } | null): void
  /** A guest's light travels from one room to another, and both fill or empty as it does. Afterwards tell setRooms what is true, or do so meanwhile. */
  carry(from: string, to: string): Promise<void>
  /** The hotel's own time of day, 0 to 24. The daylight follows it, gently. The first time it is there at once. */
  setHour(hour: number): void
  /** Centre of a room on the canvas, in CSS pixels. half: half as wide as the room looks there. */
  where(room: string): { x: number; y: number; visible: boolean; half: number } | null
  /** What lies at this point of the canvas, as a press there would tell it. */
  at(x: number, y: number): StageEvents['pick']
  /** Where the name of a part of the building belongs: on the ground in front of it, in CSS pixels of the canvas. slope: so much lower the wall stands with every pixel to one side. null: something else hides that place. */
  label(wing: string): { x: number; y: number; slope: number } | null
  /** Pointer and touch input comes from a transparent element that lies over the canvas. */
  bind(element: HTMLElement, options?: BindOptions): () => void
  on<E extends keyof StageEvents>(event: E, fn: (value: StageEvents[E]) => void): () => void
  /** Canvas size in CSS pixels changed. */
  resize(width: number, height: number): void
  /** Fades the building in or out. When it is out, nothing is drawn. */
  show(visible: boolean, options?: { instant?: boolean }): void
  /** A still picture of a shot, for link previews and first paint. The screen does not notice it. An impossible size is refused. */
  picture(shot: Shot, width: number, height: number): Promise<Blob>
  stats(): StageStats
  destroy(): void
}

export interface StageOptions {
  canvas: HTMLCanvasElement
  /** The page's own background, matched exactly so the canvas has no visible edge. */
  background: string
  /** No movement: every change is immediate. */
  still?: boolean
  quality?: 'auto' | 'low' | 'medium' | 'high'
}
