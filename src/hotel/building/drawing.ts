// A small white model of a building, drawn on paper: the same building as in 3D, seen from the same corner, without an engine.
import { buildingFrom, floorHeight, roomy, type Building, type Form, type RoomWing, type Wing } from '@/core/building'

type Point = readonly [x: number, y: number, z: number]
export interface Face {
  tone: 'top' | 'slope' | 'south' | 'west' | 'windows'
  d: string
}
export interface Drawing {
  /** The viewBox: x, y, width, height, in metres of the picture. */
  box: readonly [number, number, number, number]
  faces: readonly Face[]
}

/** The viewer stands in the south west and looks down on it. */
const [TURN, DOWN] = [0.5, 0.6]
const [SIN, COS, LOW, HIGH] = [Math.sin(TURN), Math.cos(TURN), Math.sin(DOWN), Math.cos(DOWN)]
const depth = (x: number, y: number) => x * SIN + y * COS
const onPaper = ([x, y, z]: Point): [number, number] => [x * COS - y * SIN, -z * HIGH - depth(x, y) * LOW]

/** b hides a part of a, so a is drawn first. */
const behind = (a: Wing, b: Wing) => {
  const [north, east] = [a.y[0] >= b.y[1] - 0.01, a.x[0] >= b.x[1] - 0.01]
  const [south, west] = [b.y[0] >= a.y[1] - 0.01, b.x[0] >= a.x[1] - 0.01]
  if ((north || east) && (south || west)) return depth((a.x[0] + a.x[1]) / 2, (a.y[0] + a.y[1]) / 2) > depth((b.x[0] + b.x[1]) / 2, (b.y[0] + b.y[1]) / 2)
  return north || east
}
function fromTheBack(wings: readonly Wing[]): Wing[] {
  const [left, out] = [[...wings], [] as Wing[]]
  while (left.length) {
    const next = left.findIndex(w => !left.some(o => o !== w && behind(o, w)))
    out.push(...left.splice(Math.max(0, next), 1))
  }
  return out
}

export function drawingOf(given: Building): Drawing {
  const building = roomy(given)
  const floor = floorHeight(building.floors)
  const [xs, ys]: [number[], number[]] = [[], []]
  const faces: Face[] = []
  const path = (points: readonly Point[]) => {
    const at = points.map(onPaper)
    for (const [x, y] of at) {
      xs.push(x)
      ys.push(y)
    }
    return `M${at.map(p => p.map(n => n.toFixed(1)).join(' ')).join('L')}Z`
  }
  const face = (tone: Face['tone'], ...points: Point[]) => faces.push({ tone, d: path(points) })
  /** The windows of the two walls that are seen: so many along each floor. */
  const windows = ({ x: [x0, x1], y: [y0, y1], floors, sides }: RoomWing) => {
    const walls = [
      { many: sides.south ?? 0, from: x0, to: x1, at: (a: number, z: number): Point => [a, y0, z] },
      { many: sides.west ?? 0, from: y0, to: y1, at: (a: number, z: number): Point => [x0, a, z] },
    ]
    let d = ''
    for (const { many, from, to, at } of walls)
      for (let n = 0; n < floors * many; n++) {
        const [low, pitch] = [Math.floor(n / many) * floor, (to - from) / many]
        const [a, b] = [from + ((n % many) + 0.24) * pitch, from + ((n % many) + 0.76) * pitch]
        d += path([at(a, low + 0.26 * floor), at(b, low + 0.26 * floor), at(b, low + 0.76 * floor), at(a, low + 0.76 * floor)])
      }
    if (d) faces.push({ tone: 'windows', d })
  }
  for (const w of fromTheBack(building.wings)) {
    const [[x0, x1], [y0, y1]] = [w.x, w.y]
    if (w.kind === 'canopy') {
      face('top', [x0, y0, 3.4], [x1, y0, 3.4], [x1, y1, 3.4], [x0, y1, 3.4])
      continue
    }
    const h = w.floors * floor
    face('south', [x0, y0, 0], [x1, y0, 0], [x1, y0, h], [x0, y0, h])
    face('west', [x0, y1, 0], [x0, y0, 0], [x0, y0, h], [x0, y1, h])
    if (w.kind === 'rooms') windows(w)
    const rise = w.kind === 'shared' ? w.rise * floor : w.roof === 'flat' ? 0 : 0.26 * (w.ridge === 'x' ? y1 - y0 : x1 - x0)
    const top = h + rise
    if (!rise) face('top', [x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h])
    else if (w.ridge === 'x') {
      const mid = (y0 + y1) / 2
      face('slope', [x0, mid, top], [x1, mid, top], [x1, y1, h], [x0, y1, h])
      face('top', [x0, y0, h], [x1, y0, h], [x1, mid, top], [x0, mid, top])
      face('west', [x0, y0, h], [x0, mid, top], [x0, y1, h])
    } else {
      const mid = (x0 + x1) / 2
      face('slope', [mid, y0, top], [x1, y0, h], [x1, y1, h], [mid, y1, top])
      face('top', [x0, y0, h], [mid, y0, top], [mid, y1, top], [x0, y1, h])
      face('south', [x0, y0, h], [x1, y0, h], [mid, y0, top])
    }
  }
  const [left, up] = [Math.min(...xs), Math.min(...ys)]
  return { box: [left - 1, up - 1, Math.max(...xs) - left + 2, Math.max(...ys) - up + 2].map(n => Math.round(n * 10) / 10) as unknown as Drawing['box'], faces }
}

const seen = new WeakMap<Building, boolean>()
/** Whether a building fills the upper left corner of its picture. Most do. A long headline above it needs more room there. */
export function fillsTheCorner(building: Building): boolean {
  let fills = seen.get(building)
  if (fills === undefined) {
    const { box: [left, top, width, height], faces } = drawingOf(building)
    fills = faces.some(f => f.d.match(/-?[\d.]+[ ,]-?[\d.]+/g)?.some(at => {
      const [x, y] = at.split(/[ ,]/).map(Number)
      return x! - left < width * 0.2 && y! - top < height * 0.3
    }))
    seen.set(building, fills)
  }
  return fills
}

/** What stands for each of the five shapes where somebody chooses one. */
const SAMPLES: Record<Form, Parameters<typeof buildingFrom>[0]> = {
  straight: { form: 'straight', floors: 3, roomsPerFloor: 16, roof: 'pitched', shared: [] },
  corner: { form: 'corner', floors: 3, roomsPerFloor: 18, roof: 'pitched', shared: [] },
  u: { form: 'u', floors: 3, roomsPerFloor: 24, roof: 'pitched', shared: [] },
  courtyard: { form: 'courtyard', floors: 3, roomsPerFloor: 20, roof: 'pitched', shared: [] },
  tower: { form: 'tower', floors: 9, roomsPerFloor: 20, roof: 'flat', shared: [] },
}
const drawn = new Map<Form, Drawing>()
export function sampleOf(form: Form): Drawing {
  const known = drawn.get(form) ?? drawingOf(buildingFrom(SAMPLES[form]))
  drawn.set(form, known)
  return known
}
