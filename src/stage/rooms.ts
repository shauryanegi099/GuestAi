// The rooms: glass boxes with coloured light in them. Every state has its own shape. Occupied is a full lantern with a window, available a thin layer of clear water,
// service half full with rising bubbles, closed only a frame.
import { AddEquation, Color, CustomBlending, Group, HalfFloatType, LinearFilter, OneFactor, OrthographicCamera, RGBAFormat, Scene, UnsignedByteType, Vector4, WebGLRenderTarget, ZeroFactor, type BufferGeometry, type WebGLRenderer } from 'three'
import { CAST, COMMON } from './glsl'
import { Copies, faceSquares, hardBox, material, mesh, shape, softBox, type Uniforms } from './kit'
import { LIGHTS, type Bounds, type Daylight } from './light'
import type { Levels, Model } from './model'
import type { LiveBoard } from './board'
import type { Stand } from './deal'
import type { Slot } from './plan'
import { clamp, ease, mix, Spring, Springs, turnTo } from './spring'
import type { RoomState } from './types'

export const KINDS: readonly RoomState[] = ['occupied', 'available', 'service', 'closed']
/** How far a room steps out when it is chosen, when the pointer is on it, and when a guest may move there or away: share of its height. */
const [CHOSEN, HOVER, PAIR] = [0.45, 0.2, 0.2]
/** So much of its height is gone when others are looked for: they stand out of a low white floor and hide nobody. */
const SUNK = 0.72
/** How fast a hotel that is being replaced dissolves: it is gone after a sixth of a second. */
export const LEAVE = 24
/** How much is left of something that dissolves. The long, unseen end of the spring is cut off, because it would still hide what appears behind it. */
export const rest = (seen: number) => clamp((seen - 0.08) / 0.92)
/** Around a room that changes, the light changes this far, metres. */
const AROUND = 8
/** Nobody has said yet what the room is: clear, empty glass without any colour. */
export const NONE = 4
export const STATE_COLOURS = ['#EB9514', '#1E9A61', '#2F66D2', '#5F555C'] as const
/** How full a room is in each state. */
const FULL = [1, 0.13, 0.5, 0, 0] as const
/** Points of light kept for the top of every room, in each direction. */
const DOTS = 4
export const ROOM_COLUMNS = 64
export const roomTile = (count: number): [number, number] => [ROOM_COLUMNS * DOTS, Math.max(1, Math.ceil(count / ROOM_COLUMNS)) * DOTS]

export interface LiveRoom {
  id: string
  number: string
  slot: Slot
  wing: string
  /** x y z wide high deep level, in the closed building. */
  at: Springs
  turn: Spring
  size: Spring
  /** Of a hotel that is being replaced: how much of it can still be seen, and how much there was when that began. null: it stands. */
  seen: Spring
  left: number | null
  leaving: boolean
  /** A room that changes its wing or its side dissolves where it is, and appears here. */
  next: { slot: Slot; wing: string; anew: boolean } | null
  /** Its place is not free yet. */
  waits: boolean
  /** Nothing was in it yet, so it does not have to be emptied first. */
  fresh: boolean
  kind: number
  want: number
  fill: Spring
  /** How much the liquid still swings, and where in its swing it is. */
  slosh: number
  wave: number
  bars: Spring
  glass: Spring
  white: Spring
  /** 1: it has gone down to make room for the ones somebody looks for. */
  sunk: Spring
  up: Spring
  shine: Spring
  /** Something about it changes in this frame. */
  busy: boolean
  /** Place on the board. */
  order: number
  /** Where it stands in this frame: height of what is in it and how far that swings up and down at its corners, how much of it is seen, its floor, and how far it is on its way to the board. */
  now: Stand & { top: number; swing: number; fade: number; level: number; board: number }
}

const PLACE = /* glsl */ `
in vec4 iPos;
in vec4 iSize;
in vec4 iState;
in vec4 iMore;
in vec4 iWave;
vec3 spin(vec3 p) { float c = cos(iPos.w), s = sin(iPos.w); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
/* A rounded box that stands on y = low. */
vec3 softPoint(vec3 corner, vec3 n, vec3 size, float low, float r) {
  r = min(r, min(size.x, min(size.y, size.z)) * 0.5);
  vec3 p = corner * (size * 0.5 - r) + n * r;
  p.y += size.y * 0.5 + low;
  return p;
}
`
const BODY_VERTEX = /* glsl */ `
precision highp float;
${PLACE}
in vec3 position;
in vec3 normal;
in float face;
uniform mat4 uView;
uniform float uPass;
out vec3 vP;
out vec3 vN;
out vec3 vLocal;
flat out vec3 vHalf;
flat out vec4 vState;
flat out vec4 vWave;
flat out float vFace;
flat out float vFill;
flat out float vWindow;
centroid out vec2 vLight;
invariant gl_Position;
void main() {
  const float GAP = 0.07;
  vec3 size = vec3(iSize.x - 2.0 * GAP, max(0.0, iSize.w * (iSize.y - 2.0 * GAP)), iSize.z - 2.0 * GAP);
  vec3 p = softPoint(position, normal, size, GAP, 0.15);
  if (position.y > 0.0 && iWave.x > 0.0) {
    /* The surface swings from side to side until it is still. It always stays flat, because the number lies on it. */
    vec2 q = p.xz / max(size.xz, vec2(0.01));
    p.y += (q.x * sin(iWave.y) + q.y * cos(iWave.y * 0.83 + 1.0)) * iWave.x;
  }
  vLocal = p;
  vHalf = size * 0.5;
  vP = iPos.xyz + spin(p);
  vN = spin(normal);
  vState = iState;
  vWave = iWave;
  vFace = face;
  vFill = iSize.w;
  /* The window looks out of the building. On the board every room also has one towards the viewer. */
  vec3 out_ = face < 0.5 || face > 4.5 ? vec3(0.0) : face < 1.5 ? vec3(0.0, 0.0, 1.0) : face < 2.5 ? vec3(1.0, 0.0, 0.0) : face < 3.5 ? vec3(0.0, 0.0, -1.0) : vec3(-1.0, 0.0, 0.0);
  vWindow = face > 0.5 && face < 1.5 ? 1.0 : spin(out_).z > 0.9 ? iState.z : 0.0;
  vLight = iMore.xy + 0.5 + clamp(vec2(p.x / iSize.x + 0.5, p.z / iSize.z + 0.5), 0.0, 1.0) * ${(DOTS - 1).toFixed(1)};
  gl_Position = uView * vec4(vP, 1.0);
  bool solid = iState.w > 0.999;
  if (size.y < 0.012 || solid != (uPass < 0.5) || iState.w < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const BODY_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec3 uEye;
uniform vec3 uStates[4];
uniform float uPass;
in vec3 vP;
in vec3 vN;
in vec3 vLocal;
flat in vec3 vHalf;
flat in vec4 vState;
flat in vec4 vWave;
flat in float vFace;
flat in float vFill;
flat in float vWindow;
centroid in vec2 vLight;
out vec4 result;
float inside(float d) { float a = fwidth(d) + 1e-4; return clamp(0.5 - d / a, 0.0, 1.0); }
/* Bubbles that rise in columns. Returns how much of a bubble is here and where its light side is. */
vec2 bubbles(vec2 p, float t, float seed) {
  vec2 sum = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    float w = k == 0 ? 0.62 : 0.41;
    float x = p.x / w + float(k) * 0.37;
    float column = floor(x);
    float h = hash(vec2(column + float(k) * 17.0, seed * 31.0 + 3.0));
    float y = p.y / 0.9 - t * (0.32 + 0.3 * h) + h * 7.0;
    float row = floor(y);
    float g = hash(vec2(column * 3.1 + row, seed * 9.0 + float(k)));
    float r = (0.045 + 0.075 * g) * (k == 0 ? 1.0 : 0.7);
    vec2 d = vec2((fract(x) - 0.5 - (g - 0.5) * 0.4) * w + 0.03 * sin(y * 6.0 + g * 6.0), (fract(y) - 0.5) * 0.9);
    float l = length(d);
    float a = fwidth(p.y) + 1e-4;
    float on = step(0.35, g) * smoothstep(0.0, 0.25, p.y) ;
    sum.x += on * (1.0 - smoothstep(r - a, r + a, l)) * (0.35 + 0.65 * smoothstep(r * 0.45, r, l));
    sum.y += on * (1.0 - smoothstep(0.0, r * 0.5 + a, length(d - r * vec2(-0.35, 0.4))));
  }
  return clamp(sum, 0.0, 1.0);
}
void main() {
  int kind = int(vState.x + 0.5);
  vec3 body = uStates[kind];
  vec3 n = normalize(vN);
  vec3 see = normalize(uEye - vP);
  vec3 l = baked(vLight / uLightSize);
  bool top = vFace < 0.5;
  bool lamp = kind == 0;
  float high = 2.0 * vHalf.y;
  float t = clamp(vLocal.y / max(high, 0.01), 0.0, 1.0);
  /* Bubbles carry the same mark as rooms that change. */
  float mark = 0.0;

  /* The moving surface of water. */
  if (top && !lamp) {
    float s = 0.05 + 0.5 * vWave.x + 0.05 * uStir;
    vec2 q = vP.xz * 1.7 + vWave.w * 40.0;
    float e = 0.05;
    float a = noise(q + uTime * 0.5) + 0.5 * noise(q * 2.3 - uTime * 0.7);
    float b = noise(q + vec2(e, 0.0) + uTime * 0.5) + 0.5 * noise((q + vec2(e, 0.0)) * 2.3 - uTime * 0.7);
    float d = noise(q + vec2(0.0, e) + uTime * 0.5) + 0.5 * noise((q + vec2(0.0, e)) * 2.3 - uTime * 0.7);
    n = normalize(n + vec3(a - b, 0.0, a - d) / e * s * 0.16);
  }

  /* Side walls see less sky near the floor and between two rooms. */
  float deep = top ? 1.0 : mix(0.62, 1.0, smoothstep(0.0, 0.9, t)) ;
  float open = clamp(l.x * deep, 0.0, 1.0);
  vec3 light = daylight(n, open, l.y * (top ? 1.0 : 0.85));
  float bright = dot(light, vec3(0.3, 0.5, 0.2));

  /* Coloured glass keeps its colour in the shade: light travels through it and comes out again. */
  vec3 c = body * (0.60 + 0.42 * bright);
  float rim = 1.0 - smoothstep(0.0, 0.34, top ? min(vHalf.x - abs(vLocal.x), vHalf.z - abs(vLocal.z)) : min(vFace < 1.5 || (vFace > 2.5 && vFace < 3.5) ? vHalf.x - abs(vLocal.x) : vHalf.z - abs(vLocal.z), high - vLocal.y));
  if (lamp) {
    /* A lantern with three clearly different faces: the lid lies in the daylight, the sides are deeper, and the front with the window is the deepest, so that one sees where the light comes from. */
    vec3 core = body * vec3(1.13, 1.24, 1.5) + vec3(0.02, 0.012, 0.0);
    float in_ = top ? 0.2 : 0.16 + 0.3 * (1.0 - t);
    c = mix(c, core * (0.86 + 0.16 * bright), in_ * (0.55 + 0.25 * uLamp));
    c *= top ? vec3(1.0) : mix(vec3(0.80, 0.77, 0.72), vec3(0.60, 0.54, 0.46), vWindow) * (1.0 + 0.12 * uLamp);
    /* The sides next to the window glow a little from inside, more and more towards it. */
    if (!top && vFace > 1.5 && vFace < 4.5 && (vFace < 2.5 || vFace > 3.5)) c *= 0.98 + 0.16 * sq(clamp(vLocal.z / max(vHalf.z, 0.01) * 0.5 + 0.5, 0.0, 1.0));
    c = mix(c, core * (top ? 1.12 : 0.95), (top ? 0.3 : 0.16) * rim);
    if (vWindow > 0.004) {
      bool wide = vFace < 1.5 || vFace > 2.5 && vFace < 3.5;
      vec2 h = vec2(min((wide ? vHalf.x : vHalf.z) * 0.56, 1.3), high * 0.30);
      vec2 p = vec2(wide ? vLocal.x : vLocal.z, vLocal.y - high * 0.50);
      vec2 e = abs(p) - h;
      float hole = inside(e.x) * inside(e.y) * vWindow;
      /* It is set back a little, so its sides can be seen: the lower one catches the light, the upper one lies in the shade. */
      vec2 q = p - vec2(dot(see, vec3(n.z, 0.0, -n.x)) * (vFace < 2.5 && vFace > 1.5 || vFace > 2.5 && vFace < 3.5 ? -1.0 : 1.0), see.y) / max(dot(see, n), 0.2) * 0.13;
      vec2 g = abs(q) - h;
      float pane = inside(g.x) * inside(g.y);
      float bar = max(inside(abs(q.x) - 0.05), inside(abs(q.y - h.y * 0.24) - 0.045));
      vec3 side = core * mix(0.78, 1.10, inside(q.y + h.y)) * (1.0 - 0.10 * inside(h.y - q.y));
      /* Warm light from a lamp somewhere in the room. */
      float far = length((q - vec2(0.18 * h.x, -0.35 * h.y)) / h);
      vec3 inner = mix(vec3(1.0, 0.88, 0.63), vec3(1.0, 0.62, 0.23), smoothstep(0.1, 1.55, far)) * (1.0 + 0.1 * uLamp);
      inner *= 1.0 - 0.16 * exp(-max(h.y - q.y, 0.0) * 7.0) - 0.10 * exp(-max(h.x - abs(q.x), 0.0) * 9.0);
      c = mix(c, mix(side, mix(inner, core * 1.04, bar), pane), hole);
      /* Its light also shines through the glass around it. */
      c += (core * 0.42 + vec3(0.10, 0.06, 0.02)) * exp(-length(max(e, 0.0)) * 2.6) * (1.0 - hole) * vWindow;
    }
  } else {
    float w = caustic(vP.xz * 0.85 + vWave.w * 9.0, uTime * 0.6);
    if (top) {
      c = mix(c, body * 1.6 + 0.05, 0.42 * w * (0.45 + 0.55 * l.y));
      c = mix(c, body * 1.35 + 0.03, 0.4 * rim);
    } else {
      c = mix(c, body * 1.5 + 0.02, 0.34 * smoothstep(0.35, 1.0, t) + 0.16 * w * t);
      if (kind == 2) {
        bool wide = vFace < 1.5 || (vFace > 2.5 && vFace < 3.5);
        vec2 b = bubbles(vec2(wide ? vLocal.x : vLocal.z + 5.0, vLocal.y), uTime, vWave.w + vFace * 0.13);
        c = mix(c, body * 1.9 + 0.12, 0.62 * b.x);
        c += 0.5 * b.y;
        mark = b.x;
      }
      /* The bright line where the water meets the glass. */
      c = mix(c, body * 1.8 + 0.12, 0.75 * inside(high - vLocal.y - 0.05));
    }
    if (kind == 2 && top) {
      vec2 b = bubbles(vP.xz * 0.9 + 3.0, uTime * 0.25, vWave.w);
      c = mix(c, body * 1.9 + 0.14, 0.34 * b.x);
      mark = b.x;
    }
  }
  /* The sky on its surface. */
  float f = fresnel(n, see, 5.0);
  vec3 r = around(reflect(-see, n));
  /* A full lantern shines more than it reflects: seen from the side it must not get pale. */
  c = mix(c, r, lamp ? 0.02 + 0.16 * f : 0.03 + 0.46 * f);
  /* Polished like a gem: the lights of the studio on its lid, a bright round edge all along it, and the small light of the sun on a corner. */
  float shine = studio(vP, reflect(-see, n)) * mix(0.4, 1.0, l.x);
  vec3 own = body * (lamp ? 1.22 : 1.5) + vec3(0.07);
  if (top) {
    /* On every lid the light runs out from one corner, so that it is a polished block and not a sheet of colour. */
    float run = (vLocal.x / max(vHalf.x, 0.01) - vLocal.z / max(vHalf.z, 0.01)) * 0.25 + 0.5;
    c *= mix(1.0, 0.86 + 0.20 * run, 1.0 - 0.5 * vState.z);
    c = mix(c, own + vec3(0.10), 0.34 * shine * smoothstep(0.42, 1.0, run));
  } else c = mix(c, own, 0.10 * shine);
  float bend = 1.0 - smoothstep(0.86, 0.995, max(abs(normalize(vN).x), max(abs(normalize(vN).y), abs(normalize(vN).z))));
  c = mix(c, own + vec3(0.12), 0.55 * bend * mix(0.35, 1.0, l.x));
  c += uSunE * l.y * 0.8 * glint(n, see, 70.0);

  /* Rooms that are not meant turn white, like thin porcelain: light goes through it as well, so it is never grey in the shade. */
  vec3 pale = uPlaster * mix(light, max(light, vec3(0.97, 0.935, 0.91)), 0.55) * uQuiet;
  c = mix(c, mix(pale, body * 0.4 + 0.55, 0.07), vState.y);
  result = vec4(paint(c * mix(1.0, uQuiet, lamp ? 0.0 : 1.0), 0.8), vState.w);
  if (uPass < 0.5 && uStir > 0.0 && mark * (1.0 - vState.y) > 0.004) result.a = 0.0;
}`
const HULL_VERTEX = /* glsl */ `
precision highp float;
${PLACE}
in vec3 position;
in vec3 normal;
in float face;
uniform mat4 uView;
out vec3 vP;
out vec3 vN;
out vec3 vLocal;
flat out vec3 vHalf;
flat out vec4 vState;
flat out float vFace;
flat out vec4 vGlass;
centroid out vec2 vLight;
uniform float uPass;
void main() {
  vec3 p = softPoint(position, normal, iSize.xyz, 0.02, 0.2);
  vLocal = p;
  vHalf = iSize.xyz * 0.5;
  vP = iPos.xyz + spin(p);
  vN = spin(normal);
  vState = iState;
  vFace = face;
  vGlass = vec4(iMore.w, iSize.w, 0.0, 0.0);
  vLight = iMore.xy + 0.5 + clamp(vec2(p.x / iSize.x + 0.5, p.z / iSize.z + 0.5), 0.0, 1.0) * ${(DOTS - 1).toFixed(1)};
  gl_Position = uView * vec4(vP, 1.0);
  bool solid = iState.w > 0.999;
  if (iMore.w * iState.w < 0.004 || iSize.x < 0.02 || solid != (uPass < 0.5)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const HULL_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec3 uEye;
uniform float uInner;
in vec3 vP;
in vec3 vN;
in vec3 vLocal;
flat in vec3 vHalf;
flat in vec4 vState;
flat in float vFace;
flat in vec4 vGlass;
centroid in vec2 vLight;
out vec4 result;
void main() {
  vec3 n = normalize(vN) * (uInner > 0.5 ? -1.0 : 1.0);
  vec3 see = normalize(uEye - vP);
  vec3 l = baked(vLight / uLightSize);
  float f = fresnel(n, see, 4.0);
  vec3 a = vHalf - abs(vec3(vLocal.x, vLocal.y - vHalf.y, vLocal.z));
  /* Distance to the nearest edge of this side. */
  float e = vFace < 0.5 || vFace > 4.5 ? min(a.x, a.z) : (vFace < 1.5 || (vFace > 2.5 && vFace < 3.5)) ? min(a.x, a.y) : min(a.z, a.y);
  float px = fwidth(e) + 1e-4;
  /* Thick glass is a little darker near its edges, with a bright line on the edge itself. */
  float body = (1.0 - smoothstep(0.0, 0.42, e));
  float line = (1.0 - smoothstep(0.06, 0.06 + px, e)) * min(1.0, 0.12 / px + 0.15);
  vec3 sky = around(reflect(-see, n));
  vec3 shade = uBack * vec3(0.70, 0.695, 0.72) * uQuiet;
  vec3 light = daylight(n, l.x, l.y);
  float clear = uInner > 0.5 ? 0.03 : 0.035;
  vec3 c = mix(sky, shade, body * (1.0 - f) * 0.75);
  float k = clear + 0.5 * f + 0.17 * body;
  /* In front of a full lantern the glass only shows its edges. White on amber would be caramel. */
  float full = (1.0 - step(0.5, vState.x)) * smoothstep(0.6, 0.95, vGlass.y) * (1.0 - vState.y);
  k = mix(k, 0.012 + 0.10 * f + 0.05 * body, full);
  vec3 edge = mix(vec3(1.0), uPlaster, 0.4) * (0.72 + 0.36 * dot(light, vec3(0.33))) * uQuiet;
  c = mix(c, edge, line);
  k = mix(k, uInner > 0.5 ? 0.5 : 0.82, line);
  /* A long soft window in the glass. */
  if (uInner < 0.5 && vFace > 0.5 && vFace < 4.5) {
    float s = (vFace < 1.5 || vFace > 2.5 && vFace < 3.5 ? vLocal.x / vHalf.x : vLocal.z / vHalf.z) - (vLocal.y / vHalf.y - 1.0) * 0.22;
    k += 0.10 * smoothstep(0.52, 0.56, s) * smoothstep(0.86, 0.82, s) * step(0.0, e);
  }
  k *= vGlass.x * vState.w;
  result = vec4(paint(c, 0.4), clamp(k, 0.0, 1.0));
}`
const BARS_VERTEX = /* glsl */ `
precision highp float;
${PLACE}
in vec3 position;
in vec3 offset;
in vec3 normal;
uniform mat4 uView;
uniform float uPass;
out vec3 vP;
out vec3 vN;
centroid out vec2 vLight;
flat out vec4 vState;
invariant gl_Position;
void main() {
  /* On the board, where a closed room is small and low, its frame is finer. */
  float w = 0.062 * clamp(iMore.z, 0.0, 1.0) * mix(1.0, 0.64, iState.z);
  vec3 h = iSize.xyz * 0.5 - 0.075;
  vec3 p = position * h + offset * w;
  p.y += iSize.y * 0.5;
  vP = iPos.xyz + spin(p);
  vN = spin(normal);
  vState = iState;
  vLight = iMore.xy + 0.5 + clamp(vec2(p.x / iSize.x + 0.5, p.z / iSize.z + 0.5), 0.0, 1.0) * ${(DOTS - 1).toFixed(1)};
  gl_Position = uView * vec4(vP, 1.0);
  bool solid = iState.w > 0.999;
  if (iMore.z < 0.01 || iSize.x < 0.3 || solid != (uPass < 0.5) || iState.w < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const BARS_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec3 uStates[4];
in vec3 vP;
in vec3 vN;
centroid in vec2 vLight;
flat in vec4 vState;
out vec4 result;
void main() {
  vec3 l = baked(vLight / uLightSize);
  vec3 light = daylight(normalize(vN), mix(0.8, 1.0, l.x), l.y);
  vec3 c = uStates[3] * 1.12 * (0.5 + 0.62 * light) + 0.012;
  c *= 1.0 + 0.30 * vState.z * smoothstep(0.5, 0.9, normalize(vN).y);
  c = mix(c, uPlaster * light * 0.94, vState.y * 0.8);
  result = vec4(paint(c * uQuiet, 0.6), vState.w);
}`
const ROOM_CAST = /* glsl */ `
${CAST}
${PLACE}
in vec3 position;
void main() {
  /* Clear glass throws only a faint shadow: one light in eight sees it as solid. */
  bool hull = gl_InstanceID % uCount == 5 && iMore.w > 0.3;
  float high = hull ? iSize.y : max(0.0, iSize.w * iSize.y);
  vec3 p = vec3(position.x * iSize.x * 0.5, (position.y * 0.5 + 0.5) * high, position.z * iSize.z * 0.5);
  gl_Position = toLight(iPos.xyz + spin(p));
  if (high < 0.02 || absent(iState.w, iPos.y)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const ROOM_TAKE = /* glsl */ `
precision highp float;
uniform vec2 uLightSize;
${PLACE}
in vec3 position;
out vec3 vP;
out vec3 vDir;
void main() {
  const float N = ${DOTS.toFixed(1)};
  vec2 a = (position.xy * N - 0.5) / (N - 1.0) - 0.5;
  /* Measured just above the box, so that its own walls do not count. */
  float up = max(iSize.w, 0.1) * iSize.y + 0.25;
  vP = iPos.xyz + spin(vec3(a.x * iSize.x, iSize.y + 0.12, a.y * iSize.z)) + vec3(0.0, min(0.0, up - iSize.y), 0.0);
  vP.y = iPos.y + iSize.y + 0.12;
  vDir = vec3(0.0, 1.0, 0.0);
  gl_Position = vec4((iMore.xy + position.xy * N) / uLightSize * 2.0 - 1.0, 0.0, 1.0);
}`
/* A white line around a room that is chosen or pointed at, always equally wide on the screen, with a breath of shade outside of it, so that it can also be seen on white. Its colour stays the same,
   because the colour is its state. The line follows the outer edges of the box: those between a side that faces the viewer and one that does not. */
const LINE_VERTEX = /* glsl */ `
precision highp float;
${PLACE}
in vec3 position;
uniform mat4 uView;
uniform vec3 uEye;
uniform vec2 uScreen;
out vec2 vAt;
flat out vec3 vCorner[8];
flat out vec4 vLook;
void main() {
  const float ROUND = 0.2;
  vec3 h = max(iSize.xyz * 0.5 - ROUND, 0.02);
  vec2 low = vec2(1e6), high = vec2(-1e6);
  float w = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 c = vec3((k & 1) != 0 ? h.x : -h.x, (k & 2) != 0 ? h.y : -h.y, (k & 4) != 0 ? h.z : -h.z);
    vec4 p = uView * vec4(iPos.xyz + vec3(0.0, iSize.y * 0.5 + 0.02, 0.0) + spin(c), 1.0);
    vec3 s = p.xyz / p.w;
    vCorner[k] = vec3((s.xy * 0.5 + 0.5) * uScreen, s.z);
    low = min(low, vCorner[k].xy);
    high = max(high, vCorner[k].xy);
    w += p.w / 8.0;
  }
  /* How many pixels the rounding of the box has here. */
  float r = ROUND * length(vec3(uView[0][1], uView[1][1], uView[2][1])) * uScreen.y * 0.5 / w;
  /* Which sides face the viewer. */
  vec3 to = uEye - iPos.xyz - vec3(0.0, iSize.y * 0.5, 0.0);
  float c = cos(iPos.w), s = sin(iPos.w);
  vec3 e = vec3(c * to.x - s * to.z, to.y, s * to.x + c * to.z), half_ = iSize.xyz * 0.5;
  float faces = 0.0;
  for (int k = 0; k < 3; k++) faces += (e[k] > half_[k] ? 1.0 : e[k] < -half_[k] ? 2.0 : 0.0) * pow(4.0, float(k));
  vLook = vec4(r, faces, iWave.z * iState.w, 0.0);
  float around_ = r + 14.0;
  vAt = mix(low - around_, high + around_, position.xy);
  gl_Position = vec4(vAt / uScreen * 2.0 - 1.0, 0.0, 1.0);
  if (iWave.z * iState.w < 0.004 || w < 0.1) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const LINE_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uBack;
in vec2 vAt;
flat in vec3 vCorner[8];
flat in vec4 vLook;
out vec4 result;
bool faces(int axis, int side) { return int(mod(floor(vLook.y / pow(4.0, float(axis)) + 0.01), 4.0)) == 2 - side; }
void main() {
  vec2 middle = vec2(0.0);
  for (int k = 0; k < 8; k++) middle += vCorner[k].xy / 8.0;
  float d = 1e6, depth = 0.0;
  bool within = true;
  for (int k = 0; k < 12; k++) {
    int a = k / 4, b = (a + 1) % 3, c = (a + 2) % 3, s = k & 1, t = (k >> 1) & 1;
    if (faces(b, s) == faces(c, t)) continue;
    int i = s << b | t << c;
    vec3 p = vCorner[i], q = vCorner[i | 1 << a];
    vec2 along = q.xy - p.xy, to = vAt - p.xy;
    float u = clamp(dot(to, along) / max(dot(along, along), 1e-6), 0.0, 1.0);
    float l = length(to - along * u);
    if (l < d) { d = l; depth = mix(p.z, q.z, u); }
    vec2 m = middle - p.xy;
    if ((along.x * to.y - along.y * to.x) * (along.x * m.y - along.y * m.x) < 0.0) within = false;
  }
  float px = fwidth(vAt.x);
  d = (within ? -d : d) - vLook.x;
  float wide = mix(1.2, 2.0, smoothstep(0.6, 1.0, vLook.z));
  float line = smoothstep(-0.5 * px, 0.5 * px, d + 0.3) * (1.0 - smoothstep(-0.5 * px, 0.5 * px, d - wide));
  float shade = smoothstep(-0.5 * px, 0.5 * px, d - wide) * exp(-max(d - wide, 0.0) * 0.42) * 0.17;
  float k = smoothstep(0.0, 0.6, vLook.z);
  float all = (line + shade * (1.0 - line)) * k;
  if (all < 0.003) discard;
  gl_FragDepth = clamp(depth * 0.5 + 0.5 - 2e-5, 0.0, 1.0);
  vec3 dark = pow(uBack, vec3(1.0 / 2.2)) * 0.30;
  result = vec4(mix(dark, vec3(1.0), line / max(line + shade * (1.0 - line), 1e-4)), all);
}`
/* Marks where a room changes. No colour is written, only the mark: there the memory of the picture holds on to nothing. */
const MARK_VERTEX = /* glsl */ `
precision highp float;
${PLACE}
in vec3 position;
in float iBusy;
uniform mat4 uView;
void main() {
  /* The line around a room lies outside of it. */
  vec3 p = position * (iSize.xyz * 0.5 + 0.08 + 0.5 * iWave.z);
  p.y += iSize.y * 0.5;
  gl_Position = uView * vec4(iPos.xyz + spin(p), 1.0);
  if (iBusy < 0.5 || iState.w < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const MARK_FRAGMENT = /* glsl */ `
precision highp float;
out vec4 result;
void main() { result = vec4(0.0); }`
const GLOW_VERTEX = /* glsl */ `
precision highp float;
${PLACE}
in vec3 position;
in vec4 iGlow;
uniform vec4 uGlowArea;
uniform vec2 uGlowGrid;
out vec2 vQ;
flat out vec3 vColour;
flat out vec4 vCell;
flat out vec2 vReach;
void main() {
  vec2 reach = iSize.xz * 0.5 + 4.6;
  vec2 q = position.xy * 2.0 - 1.0;
  vec3 local = spin(vec3(q.x * reach.x, 0.0, q.y * reach.y));
  vec2 a = (iPos.xz + local.xz - uGlowArea.xy) * uGlowArea.zw;
  float k = max(floor(iGlow.w + 0.5) - 1.0, 0.0);
  vec2 cell = vec2(mod(k, uGlowGrid.x), floor(k / uGlowGrid.x));
  vQ = q * reach;
  vReach = iSize.xz * 0.5;
  vColour = iGlow.rgb;
  vCell = vec4(cell / uGlowGrid, (cell + 1.0) / uGlowGrid);
  gl_Position = vec4((cell + a) / uGlowGrid * 2.0 - 1.0, 0.0, 1.0);
}`
const GLOW_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec2 uGlowSize;
in vec2 vQ;
flat in vec3 vColour;
flat in vec4 vCell;
flat in vec2 vReach;
out vec4 result;
void main() {
  vec2 at = gl_FragCoord.xy / uGlowSize;
  if (any(lessThan(at, vCell.xy)) || any(greaterThan(at, vCell.zw))) discard;
  vec2 d = max(abs(vQ) - vReach, 0.0);
  float l = length(d);
  result = vec4(vColour * (exp(-l * 1.05) * 0.8 + exp(-l * 0.42) * 0.2) * smoothstep(4.6, 2.4, l), 1.0);
}`

/** The twelve edges of a box, each a square bar that keeps its thickness. */
function barsShape(): BufferGeometry {
  const [position, offset, normal, index]: number[][] = [[], [], [], []] as unknown as number[][]
  const box = hardBox()
  const corners = box.getAttribute('position')
  const faces: [number[], number[]][] = [[[2, 6, 7, 3], [0, 1, 0]], [[4, 5, 7, 6], [0, 0, 1]], [[5, 1, 3, 7], [1, 0, 0]], [[1, 0, 2, 3], [0, 0, -1]], [[0, 4, 6, 2], [-1, 0, 0]], [[0, 1, 5, 4], [0, -1, 0]]]
  for (let axis = 0; axis < 3; axis++)
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        for (const [quad, n] of faces) {
          const first = position!.length / 3
          for (const c of quad) {
            const o = [corners.getX(c), corners.getY(c), corners.getZ(c)]
            const s = [0, 0, 0]
            s[axis] = o[axis]!
            s[(axis + 1) % 3] = a
            s[(axis + 2) % 3] = b
            position!.push(...s)
            offset!.push(...o)
            normal!.push(...n)
          }
          index!.push(first, first + 1, first + 2, first, first + 2, first + 3)
        }
  box.dispose()
  return shape(index!, { position: [3, position!], offset: [3, offset!], normal: [3, normal!] })
}

const numbersOf = (s: Slot) => [s.x, s.y, s.z, s.wide, s.high, s.deep, s.level]
type Fields = 'iPos' | 'iSize' | 'iState' | 'iMore' | 'iWave' | 'iGlow' | 'iBusy'

export class Rooms {
  readonly scene = new Group()
  readonly fades = new Group()
  readonly glass = new Group()
  readonly fadingGlass = new Group()
  readonly lines = new Group()
  readonly marks = new Group()
  readonly all: LiveRoom[] = []
  readonly byId = new Map<string, LiveRoom>()
  private copies: Copies<Fields, 'body' | 'hull' | 'bars' | 'cast' | 'take' | 'glow' | 'mark'>
  private glowScene = new Scene()
  private glow: WebGLRenderTarget
  private view = new OrthographicCamera()
  private colours = STATE_COLOURS.map(c => new Color(c))
  /** Shown instead of what setRooms said, while a guest's light is on its way. */
  readonly held = new Map<string, number>()
  /** In the opening: these are still empty, whatever is known about them. The others fill slowly. */
  asleep = new Set<string>()
  slow = false
  origin: [number, number] = [0, 0]
  private model: Model | null = null

  constructor(
    private readonly gl: WebGLRenderer,
    private readonly common: Uniforms,
    light: Daylight,
    soft: boolean,
  ) {
    this.copies = new Copies(
      { iPos: 4, iSize: 4, iState: 4, iMore: 4, iWave: 4, iGlow: 4, iBusy: 1 },
      { body: { from: softBox() }, hull: { from: softBox() }, bars: { from: barsShape() }, cast: { from: hardBox(), times: LIGHTS }, take: { from: faceSquares(1) }, glow: { from: faceSquares(1) }, mark: { from: hardBox() } },
      64,
    )
    const u: Uniforms = { ...common, uStates: { value: this.colours } }
    const g = this.copies.shape
    const [solid, fading] = [{ uPass: { value: 0 } }, { uPass: { value: 1 } }]
    const see = { transparent: true, depthWrite: false } as const
    this.scene.add(mesh(g.body, material('room', { ...u, ...solid }, BODY_VERTEX, BODY_FRAGMENT), 4), mesh(g.bars, material('closed room', { ...u, ...solid }, BARS_VERTEX, BARS_FRAGMENT), 5))
    this.fades.add(
      mesh(g.body, material('room depth', { ...u, ...fading }, BODY_VERTEX, BODY_FRAGMENT, { transparent: true, colorWrite: false }), 5),
      mesh(g.body, material('room fading', { ...u, ...fading }, BODY_VERTEX, BODY_FRAGMENT, see), 6),
      mesh(g.bars, material('closed room fading', { ...u, ...fading }, BARS_VERTEX, BARS_FRAGMENT, see), 7),
    )
    for (const [scene, pass] of [[this.glass, solid], [this.fadingGlass, fading]] as const)
      scene.add(
        mesh(g.hull, material('glass, far side', { ...u, ...pass, uInner: { value: 1 } }, HULL_VERTEX, HULL_FRAGMENT, { ...see, side: 1 }), 1),
        mesh(g.hull, material('glass', { ...u, ...pass, uInner: { value: 0 } }, HULL_VERTEX, HULL_FRAGMENT, see), 3),
      )
    this.lines.add(mesh(g.glow, material('line around a room', { uView: common.uView!, uEye: common.uEye!, uBack: common.uBack!, uScreen: common.uScreen! }, LINE_VERTEX, LINE_FRAGMENT, see)))
    this.marks.add(mesh(g.mark, material('mark', { uView: common.uView! }, MARK_VERTEX, MARK_FRAGMENT, { ...see, blending: CustomBlending, blendEquation: AddEquation, blendSrc: ZeroFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: ZeroFactor })))
    light.casters.add(mesh(g.cast, light.caster('room shadow', {}, ROOM_CAST)))
    light.takers.add(mesh(g.take, light.taker('room light', {}, ROOM_TAKE)))
    this.glow = new WebGLRenderTarget(4, 4, { type: soft ? HalfFloatType : UnsignedByteType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false })
    common.uGlow!.value = this.glow.texture
    const size = { value: common.uGlowSize!.value }
    this.glowScene.add(mesh(g.glow, material('glow', { uGlowArea: common.uGlowArea!, uGlowGrid: common.uGlowGrid!, uGlowSize: size }, GLOW_VERTEX, GLOW_FRAGMENT, { depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor })))
  }

  /**
   * Rooms find their new places. Those that go dissolve, those that stay glide, and new ones appear when their place is
   * free. onBoard: they are on the board and not in the building. sinks: the board goes under the ground with all of them
   * and comes back with the new ones. anew: it is another hotel, so all of them dissolve and stand in the new one when its
   * storeys open. floors: how many the building had. held: how much higher a floor was drawn a moment ago than it is now,
   * so that nothing jumps.
   */
  load(list: { id: string; number: string; wing: string; slot: Slot }[], model: Model, how: { instant: boolean; onBoard: boolean; sinks: boolean; anew: boolean; floors: number; held(level: number): number }) {
    this.model = model
    const { instant, onBoard, sinks, anew } = how
    const leave = (r: LiveRoom) => {
      r.seen.to = 0
      r.left ??= r.now.fade
    }
    if (instant)
      for (const r of this.all) {
        r.seen.jump(1)
        r.left = null
        r.waits = false
      }
    else if (anew) this.all.forEach(leave)
    const seen = new Set<string>()
    list.forEach((r, order) => {
      seen.add(r.id)
      const s = r.slot
      const live = this.byId.get(r.id)
      if (live) {
        const quarters = Math.round((s.turn - live.turn.to) / (Math.PI / 2)) % 4
        Object.assign(live, { number: r.number, order, leaving: false })
        // Nothing slides through a wall into another wing.
        if (!instant && !onBoard && (live.wing !== r.wing || quarters !== 0)) leave(live)
        if (live.left !== null) {
          live.next = { slot: s, wing: r.wing, anew }
          return
        }
        if (!instant) live.at.at[1]! += how.held(live.slot.level)
        Object.assign(live, { slot: s, wing: r.wing, next: null })
        live.at.to.set(numbersOf(s))
        live.turn.to = turnTo(s.turn, live.turn.at)
        if (!live.waits) live.size.to = 1
        if (instant) {
          live.at.jump()
          live.turn.jump()
          live.size.jump()
        }
        return
      }
      const storey = !instant && !anew && !onBoard && s.level > how.floors
      const waits = !instant && !anew && !storey && !sinks
      const room: LiveRoom = {
        id: r.id, number: r.number, slot: s, wing: r.wing, at: new Springs(numbersOf(s)), turn: new Spring(s.turn), size: new Spring(waits ? 0 : 1), seen: new Spring(1), left: null, waits, leaving: false, next: null, fresh: true, kind: NONE, want: NONE, fill: new Spring(0), slosh: 0, wave: 0, bars: new Spring(0), glass: new Spring(1),
        white: new Spring(0), sunk: new Spring(0), up: new Spring(0), shine: new Spring(0), busy: false, order, now: { x: 0, y: 0, z: 0, wide: 0, high: 0, deep: 0, turn: 0, top: 0, swing: 0, fade: 0, level: 1, board: 0 },
      }
      if (storey) this.standOnFloor(room)
      this.byId.set(r.id, room)
      this.all.push(room)
    })
    for (let i = this.all.length - 1; i >= 0; i--) {
      const r = this.all[i]!
      if (seen.has(r.id)) continue
      if (instant) {
        this.all.splice(i, 1)
        this.byId.delete(r.id)
      } else {
        r.leaving = true
        r.next = null
        leave(r)
      }
    }
  }
  /** A room on a new storey starts where its floor is now, with the same speed, so that both move together. */
  private standOnFloor(r: LiveRoom) {
    const slab = this.model?.slab(r.wing, r.slot.level)
    const { at, to, speed } = r.at
    at.set(to)
    speed.fill(0)
    if (!slab) return
    for (const k of [0, 2]) {
      const share = (to[k]! - slab.to[k]!) / Math.max(1e-3, slab.to[k + 3]! - slab.to[k]!)
      at[k] = mix(slab.at[k]!, slab.at[k + 3]!, share)
      speed[k] = mix(slab.speed[k]!, slab.speed[k + 3]!, share)
    }
    at[1] = slab.at[4]!
    speed[1] = slab.speed[4]!
  }
  /** A room that has dissolved stands at its new place. In a new hotel its storey is still closed, elsewhere it waits until the place is free. Then it fills with its colour. */
  private moveIn(r: LiveRoom) {
    const { slot, wing, anew } = r.next!
    Object.assign(r, { slot, wing, next: null, left: null, waits: !anew })
    r.seen.jump(1)
    r.size.jump(anew ? 1 : 0)
    r.at.to.set(numbersOf(slot))
    r.at.jump()
    r.turn.jump(slot.turn)
    this.settle(r)
    r.fill.jump(0)
  }
  /** Whether nobody is in the way of a room that waits: those of its floor and wing have arrived. */
  private reached() {
    const far = new Map<string, number>()
    for (const r of this.all) {
      if (r.waits || r.left !== null) continue
      const { at, to } = r.at
      const key = `${r.wing}/${r.slot.level}`
      far.set(key, Math.max(far.get(key) ?? 0, Math.abs(at[0]! - to[0]!), Math.abs(at[2]! - to[2]!)))
    }
    return (r: LiveRoom) => (far.get(`${r.wing}/${r.slot.level}`) ?? 0) < 0.25
  }

  /** What each room should show now. */
  want(states: Readonly<Record<string, RoomState>>, instant: boolean) {
    for (const r of this.all) {
      const held = this.held.get(r.id)
      const s = this.asleep.has(r.id) ? undefined : states[r.id]
      r.want = held ?? (s ? KINDS.indexOf(s) : NONE)
      if (instant) this.settle(r)
      else if (s && r.fresh) {
        // A new room fills with its own colour from the start.
        this.settle(r)
        r.fill.jump(0)
        r.fresh = false
      }
    }
  }
  private settle(r: LiveRoom) {
    r.kind = r.want
    r.fill.jump(FULL[r.kind]!)
    r.bars.jump(r.kind === 3 ? 1 : 0)
    r.glass.jump(r.kind === 3 ? 0 : 1)
    r.slosh = 0
  }
  /** Which rooms keep their colour, which one is chosen, which one is under the pointer, the two of a move, and the one the camera is close to. Returns whether that changes anything. */
  mood(keep: ReadonlySet<string> | null, chosen: string | null, over: string | null, pair: readonly [string, string] | null, near: string | null): boolean {
    let news = false
    const send = (s: Spring, to: number) => {
      if (s.to !== to) news = true
      s.to = to
    }
    for (const r of this.all) {
      const meant = keep ? keep.has(r.id) : pair ? pair.includes(r.id) : near ? r.id === near || r.id === over : true
      send(r.white, meant ? 0 : 1)
      send(r.sunk, keep && !meant ? 1 : 0)
      send(r.up, r.id === chosen ? CHOSEN : r.id === over ? HOVER : pair?.includes(r.id) ? PAIR : 0)
      // In front of the camera it is the only one with a colour. A line around it would only strike through the numbers behind it.
      send(r.shine, r.id === near ? 0 : r.id === chosen ? 1 : r.id === over ? 0.6 : 0)
    }
    return news
  }

  /** Remembers the moods and gives back a function that restores them. */
  keepMood(): () => void {
    const was = this.all.map(r => [r.white, r.sunk, r.up, r.shine].map(s => [s, s.at, s.to, s.speed] as const)).flat()
    return () => {
      for (const [s, at, to, speed] of was) Object.assign(s, { at, to, speed })
    }
  }
  settleMood() {
    for (const r of this.all) for (const s of [r.white, r.sunk, r.up, r.shine]) s.jump()
  }
  settleAll() {
    for (let i = this.all.length - 1; i >= 0; i--) {
      const r = this.all[i]!
      if (r.leaving) {
        this.all.splice(i, 1)
        this.byId.delete(r.id)
        continue
      }
      if (r.next) this.moveIn(r)
      r.waits = false
      r.at.jump()
      r.turn.jump()
      r.size.jump(1)
      this.settle(r)
    }
    this.settleMood()
  }

  /** Rooms are still dissolving. The others wait for them with their first step. */
  get leaving() {
    return this.all.some(r => r.left !== null && r.now.fade > 0.12)
  }

  /** settled: nothing moves on the board. sinks: everything on the board goes under the ground, and what leaves goes with it. travels: a room is on its way to another place. near: the space around the rooms that change where they stand; elsewhere the light stays as it is. */
  step(dt: number, settled = true, pace = 5.2, sinks = false): { moving: boolean; travels: boolean; near: Bounds | null } {
    const all: { moving: boolean; travels: boolean; near: Bounds | null } = { moving: false, travels: false, near: null }
    if (this.all.some(r => r.waits)) {
      const free = this.reached()
      all.travels = true
      for (const r of this.all) if (r.waits && settled && free(r)) [r.waits, r.size.to] = [false, 1]
    }
    for (let i = this.all.length - 1; i >= 0; i--) {
      const r = this.all[i]!
      if (r.left !== null) {
        // It belongs to a hotel that is dissolving.
        all.travels = r.busy = true
        if (sinks && !r.next) continue
        if (r.seen.step(dt, r.next?.anew ? LEAVE : 40, 4e-3)) continue
        if (r.next) this.moveIn(r)
        else {
          this.all.splice(i, 1)
          this.byId.delete(r.id)
        }
        continue
      }
      let [moving, light, travels] = [false, false, false]
      if (r.at.step(dt, pace, 1e-3)) travels = true
      if (r.turn.step(dt, pace)) travels = true
      if (r.size.at > 0.3) r.fresh = false
      if (r.size.step(dt, 9, 2e-3)) travels = true
      // Empty first, then fill with the other colour.
      const change = r.kind !== r.want
      if (change && r.fill.at < 0.045) {
        r.kind = r.want
        r.fill.at = Math.min(r.fill.at, 0.02)
      }
      const same = r.kind === r.want
      r.fill.to = same ? FULL[r.kind]! : 0
      const before = r.fill.at
      if (r.fill.step(dt, same ? (this.slow ? 5 : 7.5) : 15, 1e-3)) light = true
      r.slosh = Math.min(0.42, r.slosh + Math.abs(r.fill.at - before) * 1.1) * Math.exp(-2.1 * dt)
      if (r.slosh < 0.002) r.slosh = 0
      else moving = true
      const closed = r.want === 3
      r.bars.to = closed && r.fill.at < 0.3 ? 1 : 0
      r.glass.to = closed ? 0 : 1
      if (r.bars.step(dt, 8, 2e-3)) moving = true
      if (r.glass.step(dt, 8, 2e-3)) moving = true
      if (r.white.step(dt, 9, 2e-3)) moving = true
      // On the board none of them gets lower, so nothing is on its way there.
      if (r.sunk.step(dt, 9, 2e-3) && r.now.board < 1) travels = true
      // It answers the pointer at once, and goes back calmly.
      if (r.up.step(dt, r.up.to === HOVER ? 32 : 13, 1e-3)) light = true
      if (r.shine.step(dt, r.shine.to ? 26 : 14, 2e-3)) moving = true
      r.busy = moving || light || travels
      all.travels ||= travels
      all.moving ||= r.busy
      if (light) {
        const { x, y, z, wide, high, deep } = r.now
        const reach = Math.max(wide, deep) / 2 + AROUND
        const box = [x - reach, -1, z - reach, x + reach, y + high + 3, z + reach]
        if (!all.near) all.near = box as Bounds
        else for (let i = 0; i < 6; i++) all.near[i] = i < 3 ? Math.min(all.near[i]!, box[i]!) : Math.max(all.near[i]!, box[i]!)
      }
    }
    return all
  }

  /** Works out where every room stands and sends it to the graphics card. time: clock of the water. */
  write(levels: Levels, board: LiveBoard, time: number, bounds: Bounds) {
    const { data } = this.copies
    this.copies.fit(this.all.length)
    const last = levels.lift.length - 1
    const lamp = this.common.uLamp!.value as number
    for (const r of this.all) {
      const a = r.at.at
      const n = r.now
      if (r.left !== null && !(board.sinks && !r.next)) {
        n.fade = r.left * rest(r.seen.at)
        continue
      }
      const lv = clamp(a[6]!, 1, last)
      const [k0, f] = [Math.floor(lv), lv - Math.floor(lv)]
      const k1 = Math.min(last, k0 + 1)
      const lift = mix(levels.lift[k0]! + levels.away[k0]!, levels.lift[k1]! + levels.away[k1]!, f)
      n.level = Math.round(lv)
      n.fade = levels.fade[n.level]!
      const size = clamp(r.size.at, 0, 1.2)
      const tall = mix(levels.tall[k0]!, levels.tall[k1]!, f)
      if (tall < 1) n.fade *= ease(0.03, 0.15, tall)
      let stand: Stand = { x: a[0]!, y: a[1]! + lift, z: a[2]!, wide: a[3]!, high: a[4]! * tall * (1 - SUNK * r.sunk.at), deep: a[5]!, turn: r.turn.at }
      n.board = 0
      if (levels.board > 0) [stand, n.board, n.fade] = board.place(r.id, stand, levels.board, n.fade)
      const { turn } = stand
      let { x, y, z, wide, high, deep } = stand
      if (r.up.at > 0) {
        // A room is lifted out of its row. Where a floor or a roof is above it, it slides out of the wall like a drawer.
        const above = Math.min(last, n.level + 1)
        const free = Math.max(clamp(n.board * 4), 1 - levels.fade[above]! * (above === last ? levels.roof : 1), ease(0.2, 0.7, (levels.lift[above]! - levels.lift[n.level]!) / high))
        const out = r.up.at * deep * 0.55 * (1 - free)
        y += r.up.at * high * free
        x += Math.sin(turn) * out
        z += Math.cos(turn) * out
      }
      const grow = ease(0, 1, size)
      wide *= mix(0.3, 1, grow)
      deep *= mix(0.3, 1, grow)
      high *= grow
      const deepness = clamp(r.fill.at) * Math.max(0, high - 0.14)
      // It never swings out of the glass, and never down to the floor.
      const swing = r.kind === 0 ? 0 : Math.max(0, Math.min(r.slosh * Math.min(wide, 4), 0.9 * deepness, 0.9 * (high - 0.07 - deepness)))
      Object.assign(n, { x, y, z, wide, high, deep, turn, top: 0.07 + deepness, swing })
      if (grow <= 0.001) n.fade = 0
    }
    // Glass is drawn from far to near.
    const eye = this.common.uEye!.value as { x: number; y: number; z: number }
    const far = (r: LiveRoom) => (r.now.x - eye.x) ** 2 + (r.now.y - eye.y) ** 2 + (r.now.z - eye.z) ** 2
    const drawn = this.all.map((r, i) => ({ r, i, d: far(r) })).sort((a, b) => b.d - a.d)
    const [ox, oy] = this.origin
    let [gx0, gz0, gx1, gz1] = [Infinity, Infinity, -Infinity, -Infinity]
    drawn.forEach(({ r, i }, at) => {
      const n = r.now
      const o = at * 4
      data.iPos.set([n.x, n.y, n.z, n.turn], o)
      data.iSize.set([n.wide, n.high, n.deep, clamp(r.fill.at)], o)
      data.iState.set([Math.min(r.kind, 3), clamp(r.white.at), n.board, n.fade], o)
      data.iMore.set([ox + (i % ROOM_COLUMNS) * DOTS, oy + Math.floor(i / ROOM_COLUMNS) * DOTS, clamp(r.bars.at), clamp(r.glass.at)], o)
      r.wave = time * 5.2 + r.order * 0.7
      data.iWave.set([n.swing, r.wave, clamp(r.shine.at), (Math.sin(r.order * 12.9898) * 43758.5453) % 1], o)
      const c = this.colours[Math.min(r.kind, 3)]!
      const g = [0.34 + 0.24 * lamp, 0.13, 0.17, 0, 0][r.kind]! * ease(0, FULL[r.kind]! || 1, r.fill.at) * (1 - 0.92 * r.white.at) * n.fade
      data.iGlow.set([c.r * g, c.g * g, c.b * g, n.level], o)
      data.iBusy[at] = r.busy ? 1 : 0
      if (n.fade < 0.01) return
      const reach = Math.max(n.wide, n.deep) / 2
      gx0 = Math.min(gx0, n.x - reach)
      gx1 = Math.max(gx1, n.x + reach)
      gz0 = Math.min(gz0, n.z - reach)
      gz1 = Math.max(gz1, n.z + reach)
      bounds[0] = Math.min(bounds[0], n.x - reach)
      bounds[2] = Math.min(bounds[2], n.z - reach)
      bounds[3] = Math.max(bounds[3], n.x + reach)
      bounds[4] = Math.max(bounds[4], n.y + n.high)
      bounds[5] = Math.max(bounds[5], n.z + reach)
    })
    this.copies.send()
    const area = this.common.uGlowArea!.value as Vector4
    if (gx0 < gx1) area.set(gx0 - 7, gz0 - 7, 1 / (gx1 - gx0 + 14), 1 / (gz1 - gz0 + 14))
  }

  /** Paints the coloured light around the rooms, one small picture for every floor. */
  drawGlow(floors: number) {
    const across = Math.ceil(Math.sqrt(floors / 2))
    const down = Math.ceil(floors / across)
    const [w, h] = [across * 160, down * 80]
    if (this.glow.width !== w || this.glow.height !== h) {
      this.glow.setSize(w, h)
      ;(this.common.uGlowSize!.value as { set(x: number, y: number): void }).set(w, h)
      ;(this.common.uGlowGrid!.value as { set(x: number, y: number): void }).set(across, down)
    }
    this.gl.setRenderTarget(this.glow)
    this.gl.setClearColor(0, 1)
    this.gl.clear(true, false, false)
    this.gl.render(this.glowScene, this.view)
  }
  get busy() {
    return this.all.some(r => r.busy)
  }
  get fading() {
    return this.all.some(r => r.now.fade < 0.999 && r.now.fade > 0.004)
  }

  dispose() {
    this.copies.dispose()
    this.glow.dispose()
  }
  disposeGlow() {
    for (const o of this.glowScene.children) (o as unknown as { material: { dispose(): void } }).material.dispose()
  }
}
