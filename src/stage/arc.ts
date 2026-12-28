// A proposed move: a fine thread of light from room to room, and the guest's own light that travels along it.
import { Scene, Vector2, Vector4, type BufferGeometry } from 'three'
import { COMMON } from './glsl'
import { material, mesh, shape, type Uniforms } from './kit'
import type { V3 } from './camera'
import type { Overlay } from './picture'
import { clamp, ease, mix } from './spring'

/** Where the thread touches a room. */
export interface Foot {
  at: V3
  /** The surface it lies on. */
  right: V3
  up: V3
  /** How far the thread swings out on its way, metres. Zero: straight up and over. */
  out: V3
  /** Radius of the dot or the ring, metres. */
  size: number
  /** 1 when its room can be seen, 0 when it is hidden. The thread dissolves on its way there. */
  seen: number
}

interface Lying {
  u: number
  v: number
  wide: number
  high: number
}
/** How often the end of a thread fits into the strip beside a number. */
export const spaceBeside = (lid: readonly [number, number], number: Lying, size: number, side: number) => (lid[0] - side * number.u - number.wide) / (2 * size)
/**
 * A free place on the lid of a room for the end of the thread: next to the number, never on it. In metres from the middle of the room, u to the right and v away from the viewer.
 * lid: half its width and depth. number: its middle and half its size. size: radius of the end. side and away: 1 or -1, the corner that looks to the other room. lean: how far it moves to that side when it lies behind or in front of the number.
 */
export function landing(lid: readonly [number, number], number: Lying, size: number, side: number, away: number, lean: number): [number, number] {
  const [wide, deep] = lid
  const [end, edge] = [side * number.u + number.wide, away * number.v + number.high]
  // How often the end fits into the strip beside the number, and into the one behind or in front of it.
  const [across, along] = [spaceBeside(lid, number, size, side), (deep - edge) / (2 * size)]
  // Behind the number is best. But a thread rises: from in front of the number it would strike through it, so there it starts beside it.
  const beside = Math.max(1 - ease(1.05, 1.5, along), clamp(-away) * ease(1, 1.2, across))
  const u = mix(side * Math.min(lean * 0.54 * wide, Math.max(0, wide - 1.2 * size)), side * Math.max(end + 1.15 * size, (end + wide) / 2), beside)
  const v = away * (deep - size * mix(1.6, along, ease(0.6, 1.05, along)))
  return [u, v]
}

/** The same as ends() in the shader, for one end. */
const clear = (seen: number, other: number, t: number) => mix(seen, 1, ease(mix(0.05, 0.42, other), mix(0.5, 0.88, other), t))

const STEPS = 72
const CURVE = /* glsl */ `
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform vec3 uD;
vec3 curve(float t) { float s = 1.0 - t; return s * s * s * uA + 3.0 * s * s * t * uB + 3.0 * s * t * t * uC + t * t * t * uD; }
/* Towards a hidden room it dissolves. When both are hidden, its middle stays. */
uniform vec2 uSeen;
float ends(float t) {
  vec2 low = mix(vec2(0.05), vec2(0.42), uSeen.yx), high = mix(vec2(0.5), vec2(0.88), uSeen.yx);
  return mix(uSeen.x, 1.0, smoothstep(low.x, high.x, t)) * mix(uSeen.y, 1.0, smoothstep(low.y, high.y, 1.0 - t));
}
vec3 along(float t) { float s = 1.0 - t; return 3.0 * s * s * (uB - uA) + 6.0 * s * t * (uC - uB) + 3.0 * t * t * (uD - uC); }
`
const THREAD_VERTEX = /* glsl */ `
precision highp float;
${CURVE}
in vec3 position;
uniform mat4 uView;
uniform vec3 uEye;
uniform vec2 uPixel;
out float vT;
out float vSide;
out float vEnds;
void main() {
  float t = position.x;
  vec3 p = curve(t);
  vec4 c = uView * vec4(p, 1.0), n = uView * vec4(p + along(t) * 0.004 + vec3(0.0, 1e-4, 0.0), 1.0);
  vec2 dir = (n.xy / n.w - c.xy / c.w) / uPixel;
  dir = length(dir) > 1e-9 ? normalize(dir) : vec2(1.0, 0.0);
  float w = position.z;
  c.xy += vec2(-dir.y, dir.x) * uPixel * position.y * w * c.w;
  vT = t;
  vSide = position.y;
  vEnds = ends(t);
  gl_Position = c;
}`
/* It lies on top of the finished picture and ends in the same soft border. */
const FRAMED = /* glsl */ `
uniform vec4 uFrame;
uniform vec2 uEdge;
float framed() {
  vec2 p = gl_FragCoord.xy - uFrame.xy, m = clamp((min(p, uFrame.zw - p) - 1.5) / uEdge.x, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);
  return m.x * m.y * uEdge.y;
}
`
const THREAD_FRAGMENT = /* glsl */ `
${COMMON}
${FRAMED}
uniform float uDrawn;
uniform float uShown;
uniform float uHead;
uniform float uTravel;
uniform float uRun;
uniform float uCore;
in float vT;
in float vSide;
in float vEnds;
out vec4 result;
/* One soft layer over another. */
vec4 over(vec4 low, vec3 c, float a) { float k = a + low.a * (1.0 - a); return vec4((c * a + low.rgb * low.a * (1.0 - a)) / max(k, 1e-4), k); }
void main() {
  float r = abs(vSide) * uCore;
  float a = fwidth(r);
  float core = 1.0 - smoothstep(1.0 - a, 1.0 + a, r);
  float edge = 1.0 - smoothstep(0.62, 1.0, abs(vSide));
  /* The light on it: a slow one that shows the way, or the trail behind the guest. */
  float run = uTravel > 0.5 ? smoothstep(uHead - 0.4, uHead, vT) * step(vT, uHead) : uRun * exp(-pow((fract(vT - uHead + 0.5) - 0.5) * 7.5, 2.0));
  vec4 c = vec4(vec3(0.26, 0.19, 0.185), 0.17 * exp(-r * r * 0.12) * edge);
  c = over(c, vec3(1.0, 0.74, 0.40), run * 0.62 * exp(-r * r * 0.07) * edge);
  c = over(c, mix(vec3(0.405, 0.235, 0.135), vec3(1.0, 0.94, 0.80), run * (1.0 - 0.55 * smoothstep(0.2, 1.0, r))), core);
  result = vec4(display(c.rgb), c.a * (1.0 - smoothstep(uDrawn - 0.02, uDrawn, vT)) * uShown * vEnds * framed());
}`
/* Where it starts is a dot, where it lands a ring. Both lie on the rooms. */
const FEET_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 uView;
uniform vec3 uA;
uniform vec3 uD;
uniform vec3 uRightA;
uniform vec3 uUpA;
uniform vec3 uRightD;
uniform vec3 uUpD;
uniform vec2 uFeet;
uniform vec2 uSeen;
out vec2 vQ;
flat out float vEnd;
flat out float vSeen;
void main() {
  vEnd = position.z;
  vSeen = position.z < 0.5 ? uSeen.x : uSeen.y;
  vec3 p = position.z < 0.5 ? uA + (uRightA * position.x + uUpA * position.y) * uFeet.x : uD + (uRightD * position.x + uUpD * position.y) * uFeet.y;
  vQ = position.xy;
  gl_Position = uView * vec4(p, 1.0);
}`
const FEET_FRAGMENT = /* glsl */ `
${COMMON}
${FRAMED}
uniform float uDrawn;
uniform float uShown;
uniform float uHead;
uniform float uTravel;
in vec2 vQ;
flat in float vEnd;
flat in float vSeen;
out vec4 result;
void main() {
  float r = length(vQ) * 1.9;
  float a = fwidth(r);
  float disc = 1.0 - smoothstep(1.0 - a, 1.0, r);
  /* A small soft shadow: it lies on something. */
  float below = 0.30 * exp(-sq(length(vQ * 1.9 - vec2(0.12, -0.16)) * 0.92)) * (1.0 - smoothstep(1.3, 1.9, r));
  float ring = disc * smoothstep(0.60 - a, 0.60, r);
  float grown = vEnd < 0.5 ? smoothstep(0.0, 0.08, uDrawn) : smoothstep(0.86, 1.0, uDrawn);
  float left = vEnd < 0.5 ? uTravel * smoothstep(0.02, 0.25, uHead) : 0.0;
  float k = mix(vEnd < 0.5 ? disc : ring, disc, vEnd * uTravel * smoothstep(0.96, 1.0, uHead));
  float all = k + below * (1.0 - k);
  result = vec4(display(mix(vec3(0.16, 0.10, 0.09), vec3(0.405, 0.235, 0.135), k / max(all, 1e-3))), all * grown * (1.0 - left) * uShown * vSeen * framed());
}`
const LIGHT_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 uView;
uniform vec3 uAt;
uniform vec2 uReach;
out vec2 vQ;
void main() {
  vec4 c = uView * vec4(uAt, 1.0);
  c.xy += position.xy * uReach * c.w;
  vQ = position.xy;
  gl_Position = c;
}`
const LIGHT_FRAGMENT = /* glsl */ `
${COMMON}
${FRAMED}
uniform float uShown;
uniform float uClear;
in vec2 vQ;
out vec4 result;
void main() {
  float r = length(vQ) * 6.0;
  float a = fwidth(r);
  float core = 1.0 - smoothstep(1.0 - a, 1.0 + a, r);
  float halo = exp(-max(r - 1.0, 0.0) * 1.15) * (1.0 - smoothstep(3.6, 6.0, r));
  vec3 c = mix(vec3(0.96, 0.62, 0.18), vec3(1.0, 0.80, 0.42), halo);
  c = mix(c, mix(vec3(1.0, 0.88, 0.60), vec3(1.0, 0.99, 0.95), 1.0 - smoothstep(0.0, 0.85, r)), core);
  result = vec4(display(c), clamp(core + halo * 0.62, 0.0, 1.0) * uShown * uClear * framed());
}`

function ribbon(): BufferGeometry {
  const [position, index]: [number[], number[]] = [[], []]
  for (let i = 0; i <= STEPS; i++) for (const s of [-1, 1]) position.push(i / STEPS, s, 1)
  for (let i = 0; i < STEPS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2)
  return shape(index, { position: [3, position] })
}

export class Arc implements Overlay {
  readonly scene = new Scene()
  readonly frame = new Vector4()
  readonly edge = new Vector2(1, 1)
  private uniforms: Uniforms
  private light
  private thread
  private feet

  constructor(common: Uniforms) {
    const v = () => ({ value: { x: 0, y: 0, z: 0, isVector3: true } })
    this.uniforms = {
      ...common, uFrame: { value: this.frame }, uEdge: { value: this.edge }, uA: v(), uB: v(), uC: v(), uD: v(), uAt: v(), uRightA: v(), uUpA: v(), uRightD: v(), uUpD: v(), uSeen: { value: { x: 1, y: 1, isVector2: true } }, uClear: { value: 1 }, uDrawn: { value: 0 }, uShown: { value: 0 }, uHead: { value: 0 }, uTravel: { value: 0 }, uRun: { value: 1 }, uCore: { value: 9 }, uPixel: { value: { x: 1, y: 1, isVector2: true } }, uReach: { value: { x: 0.1, y: 0.1, isVector2: true } }, uFeet: { value: { x: 0.3, y: 0.4, isVector2: true } },
    }
    const see = { transparent: true, depthWrite: false, depthTest: false, side: 2 } as const
    this.thread = mesh(ribbon(), material('thread', this.uniforms, THREAD_VERTEX, THREAD_FRAGMENT, see), 1)
    this.light = mesh(shape([0, 1, 2, 0, 2, 3], { position: [3, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]] }), material('guest light', this.uniforms, LIGHT_VERTEX, LIGHT_FRAGMENT, see), 2)
    const [corners, index]: [number[], number[]] = [[], []]
    for (const end of [0, 1]) {
      index.push(...[0, 1, 2, 0, 2, 3].map(i => i + end * 4))
      corners.push(-1, -1, end, 1, -1, end, 1, 1, end, -1, 1, end)
    }
    this.feet = mesh(shape(index, { position: [3, corners] }), material('ends of the thread', this.uniforms, FEET_VERTEX, FEET_FRAGMENT, see), 0)
    this.scene.add(this.feet, this.thread, this.light)
    this.scene.visible = false
  }

  /** high: how high it rises, 1 as usual. drawn: how much of the thread is there. head and run: a small light on it, and how clear it is. at: where the guest's light is, or null. */
  write(from: Foot, to: Foot, high: number, drawn: number, shown: number, head: number, run: number, at: number | null, width: number, height: number, ratio: number, focal: number, eye: V3) {
    this.scene.visible = shown > 0.004
    if (!this.scene.visible) return
    const u = this.uniforms
    const [a, b] = [from.at, to.at]
    const far = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    // High enough to be seen as an arc from above as well.
    const up = (2.4 + far * 0.34) * high
    const put = (name: string, p: V3) => Object.assign(u[name]!.value as object, { x: p[0], y: p[1], z: p[2] })
    const bend = (t: number, { out }: Foot): V3 => [a[0] + (b[0] - a[0]) * t + out[0], Math.max(a[1], b[1]) + up, a[2] + (b[2] - a[2]) * t + out[2]]
    const [B, C] = [bend(0.14, from), bend(0.86, to)]
    put('uA', a)
    put('uB', B)
    put('uC', C)
    put('uD', b)
    put('uRightA', from.right)
    put('uUpA', from.up)
    put('uRightD', to.right)
    put('uUpD', to.up)
    Object.assign(u.uSeen!.value as object, { x: from.seen, y: to.seen })
    u.uDrawn!.value = drawn * 1.03
    u.uShown!.value = shown
    u.uHead!.value = at ?? head
    u.uTravel!.value = at === null ? 0 : 1
    u.uRun!.value = run
    const point = (t: number): V3 => {
      const s = 1 - t
      const [p, q, r, w] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]
      return [0, 1, 2].map(k => p * a[k]! + q * B[k]! + r * C[k]! + w * b[k]!) as V3
    }
    const where = point(at ?? 0.5)
    const depth = Math.hypot(eye[0] - where[0], eye[1] - where[1], eye[2] - where[2])
    const metre = focal / depth
    // Half the width of the thread in pixels. The ribbon it is drawn on is nine times as wide.
    const half = Math.max(1.15 * ratio, metre * 0.062)
    Object.assign(u.uPixel!.value as object, { x: (2 / width) * half * 9, y: (2 / height) * half * 9 })
    u.uCore!.value = 9
    Object.assign(u.uFeet!.value as object, { x: from.size * 1.9, y: to.size * 1.9 })
    this.light.visible = at !== null
    if (at !== null) {
      put('uAt', where)
      u.uClear!.value = clear(from.seen, to.seen, at) * clear(to.seen, from.seen, 1 - at)
      const r = Math.max(5 * ratio, metre * 0.42) * 6
      Object.assign(u.uReach!.value as object, { x: (2 * r) / width, y: (2 * r) / height })
    }
  }

  get shown() {
    return this.scene.visible
  }

  dispose() {
    this.thread.geometry.dispose()
    this.feet.geometry.dispose()
    this.light.geometry.dispose()
  }
}
