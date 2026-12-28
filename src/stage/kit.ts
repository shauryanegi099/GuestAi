// Small helpers around three.js: many copies of one shape in one draw call, and shapes made by hand.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, RawShaderMaterial, type IUniform, type ShaderMaterialParameters } from 'three'

export type Uniforms = Record<string, IUniform>

/** Data for many copies. The arrays grow when needed, and only the used part is sent to the graphics card. */
export class Copies<K extends string, S extends string = string> {
  readonly data = {} as Record<K, Float32Array>
  readonly shape = {} as Record<S, InstancedBufferGeometry>
  private attributes: Record<K, InstancedBufferAttribute>[] = []
  private room = 0
  count = 0

  /** shapes: what is drawn for each copy. times: draw every copy this often in a row, once for each light. */
  constructor(
    private readonly sizes: Record<K, number>,
    private readonly shapes: Record<S, { from: BufferGeometry; times?: number }>,
    room = 16,
  ) {
    for (const name of Object.keys(shapes) as S[]) {
      const g = new InstancedBufferGeometry()
      g.setIndex(shapes[name].from.index)
      for (const [key, a] of Object.entries(shapes[name].from.attributes)) g.setAttribute(key, a)
      this.shape[name] = g
    }
    this.grow(room)
    this.fit(0)
  }

  private get list(): [InstancedBufferGeometry, number][] {
    return (Object.keys(this.shapes) as S[]).map(name => [this.shape[name], this.shapes[name].times ?? 1])
  }
  private get names() {
    return Object.keys(this.sizes) as K[]
  }
  private grow(room: number) {
    this.room = room
    for (const name of this.names) {
      const next = new Float32Array(room * this.sizes[name])
      if (this.data[name]) next.set(this.data[name])
      this.data[name] = next
    }
    // Shapes that are drawn equally often share their buffers.
    const byTimes = new Map<number, Record<K, InstancedBufferAttribute>>()
    for (const [g, times] of this.list) {
      let set = byTimes.get(times)
      if (!set) {
        set = {} as Record<K, InstancedBufferAttribute>
        for (const name of this.names) {
          set[name] = new InstancedBufferAttribute(this.data[name], this.sizes[name], false, times)
          set[name].setUsage(DynamicDrawUsage)
        }
        byTimes.set(times, set)
      }
      for (const name of this.names) g.setAttribute(name, set[name])
    }
    this.attributes = [...byTimes.values()]
  }
  /** Makes place for this many. What was there stays. */
  fit(count: number) {
    if (count > this.room) {
      // Buffers cannot grow on the card, so the old ones are released first.
      for (const [g] of this.list) g.dispose()
      this.grow(Math.ceil(count * 1.4) + 8)
    }
    this.count = count
    for (const [g, times] of this.list) g.instanceCount = count * times
  }
  send(...names: K[]) {
    if (!this.count) return
    for (const set of this.attributes)
      for (const name of names.length ? names : this.names) {
        const a = set[name]
        a.clearUpdateRanges()
        a.addUpdateRange(0, this.count * this.sizes[name])
        a.needsUpdate = true
      }
  }
  dispose() {
    for (const [g] of this.list) g.dispose()
    for (const name of Object.keys(this.shapes) as S[]) this.shapes[name].from.dispose()
  }
}

export function shape(index: number[], attributes: Record<string, [size: number, values: number[]]>): BufferGeometry {
  const g = new BufferGeometry()
  g.setIndex(index)
  for (const [name, [size, values]] of Object.entries(attributes)) g.setAttribute(name, new BufferAttribute(new Float32Array(values), size))
  return g
}

export function material(name: string, uniforms: Uniforms, vertexShader: string, fragmentShader: string, more: ShaderMaterialParameters = {}) {
  const m = new RawShaderMaterial({ glslVersion: GLSL3, uniforms, vertexShader, fragmentShader, toneMapped: false, ...more })
  m.name = name
  return m
}
export function mesh(geometry: BufferGeometry, m: RawShaderMaterial, order = 0) {
  const o = new Mesh(geometry, m)
  o.frustumCulled = false
  o.matrixAutoUpdate = false
  o.renderOrder = order
  return o
}

/** A box with soft edges. position is the corner (-1 or 1), normal points outwards, face: 0 top, 1 south, 2 east, 3 north, 4 west, 5 below. */
export function softBox(): BufferGeometry {
  const [position, normal, face, index]: number[][] = [[], [], [], []] as unknown as number[][]
  const axes: [number[], number[], number[]][] = [
    // outwards, then two directions so that u x v points outwards
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  ]
  axes.forEach(([n, u, v], f) => {
    const first = position!.length / 3
    // 4 x 4 points: the flat middle and half of the rounding on every side.
    const at = [-1, -1, 1, 1]
    const lean = [-1, 0, 0, 1]
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        const [cu, cv, lu, lv] = [at[i]!, at[j]!, lean[i]!, lean[j]!]
        const m = [0, 1, 2].map(k => n[k]! + u[k]! * lu + v[k]! * lv)
        const len = Math.hypot(...m)
        for (let k = 0; k < 3; k++) {
          position!.push(n[k]! + u[k]! * cu + v[k]! * cv)
          normal!.push(m[k]! / len)
        }
        face!.push(f)
      }
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const a = first + j * 4 + i
        index!.push(a, a + 1, a + 5, a, a + 5, a + 4)
      }
  })
  return shape(index!, { position: [3, position!], normal: [3, normal!], face: [1, face!] })
}
/** The same box with hard edges, for shadows. */
export function hardBox(): BufferGeometry {
  const [position, index]: [number[], number[]] = [[], []]
  for (let i = 0; i < 8; i++) position.push(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1)
  const quads = [[2, 6, 7, 3], [4, 5, 7, 6], [5, 1, 3, 7], [1, 0, 2, 3], [0, 4, 6, 2], [0, 1, 5, 4]]
  for (const [a, b, c, d] of quads as [number, number, number, number][]) index.push(a, b, c, a, c, d)
  return shape(index, { position: [3, position] })
}
/** Faces 0 to count - 1 as flat squares, for the light map. */
export function faceSquares(count: number): BufferGeometry {
  const [position, index]: [number[], number[]] = [[], []]
  for (let f = 0; f < count; f++) {
    const a = position.length / 3
    position.push(0, 0, f, 1, 0, f, 1, 1, f, 0, 1, f)
    index.push(a, a + 1, a + 2, a, a + 2, a + 3)
  }
  return shape(index, { position: [3, position] })
}
/** One triangle that covers the whole picture. */
export const cover = () => shape([0, 1, 2], { position: [3, [-1, -1, 0, 3, -1, 0, -1, 3, 0]] })
