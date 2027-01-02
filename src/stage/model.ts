// The building itself: white lacquer, roofs of polished copper, clear windows, thin glass roofs, a floor that shows it all as a polished stone does, and a few trees of glass. All of it is a handful of draw calls.
import { Group, type Mesh, Vector2, Vector4, type BufferGeometry } from 'three'
import type { LiveBoard } from './board'
import { GONE, TOP } from './deal'
import { BAKE_FACE, BOX, CAST, COMMON, WINGS } from './glsl'
import { Copies, faceSquares, hardBox, material, mesh, shape, softBox, type Uniforms } from './kit'
import { Daylight, LIGHTS, pack, type Bounds } from './light'
import { THICK } from './pick'
import { levelY, Make, SLAB, type Board, type BoxPart, type Plan, type RoofPart } from './plan'
import { LEAVE, rest, roomTile } from './rooms'
import { clamp, ease, glide, mix, Spring, Springs } from './spring'

/** How the floors stand at this moment. Index 0 is the ground, the last one the roof. */
export interface Levels {
  /** Lifted by the spread. */
  lift: Float64Array
  /** How far the storey above this floor is open, 1 as a rule. */
  tall: Float64Array
  /** Taken away because a lower floor is being looked at: extra height, and what is left of it. */
  away: Float64Array
  fade: Float64Array
  /** Roofs over rooms, 1 there, 0 gone. */
  roof: number
  /** 0 the building, 1 the board. */
  board: number
}

interface LiveBox {
  part: BoxPart
  at: Springs
  /** Its floor before the hotel changed. */
  was: number | null
  /** Glass floors and roofs have nothing to hide behind, so they fade in and out. */
  seen: Spring
  /** Belongs to the hotel before: it stays where it was drawn last, and dissolves. */
  old: boolean
  /** It is put on when the storey below it stands. */
  waits: boolean
  /** How it was drawn last: its box and how much of it was seen. */
  now: number[]
  /** Windows close before their number changes. */
  open: Spring
  panes: BoxPart['panes']
  only: number
  tile: number[]
  cell: number[]
}
interface LiveRoof {
  part: RoofPart
  at: Springs
  was: number | null
  seen: Spring
  old: boolean
  waits: boolean
  /** Comes down onto its walls while it appears. */
  lands: boolean
  now: number[]
  tile: number[]
  cell: number[]
}
/** A wing at this moment: its outline on the ground, the top of its highest floor and how fast that rises. */
interface Wing {
  foot: { at: Float64Array; speed: Float64Array } | null
  line: number
  rise: number
}

export const PACE = 5.2
/** How fast one storey of a new hotel opens. */
const STOREY = 10
/** The part of every wing that gives its outline. Canopies have only a plate. */
const FOOT = /\/(1\/slab|plate)$/
/** Dormers come out of the roof from this far below. */
const HIDE = 3.4
const DORMER = /\/dormer/

const BOX_VERTEX = /* glsl */ `
precision highp float;
${BOX}
in vec4 iPane;
in vec4 iMore;
uniform mat4 uView;
uniform float uPass;
out vec3 vP;
out vec3 vN;
/* centroid: at an edge the middle of a pixel lies beside the surface, and there is the light of another one. */
centroid out vec2 vTile;
out vec3 vShare;
flat out vec3 vSize;
flat out vec4 vPane;
flat out vec4 vMore;
flat out float vFace;
flat out float vMake;
invariant gl_Position;
void main() {
  bool solid = iMore.x > 0.999;
  vP = boxPoint(vShare);
  vN = normal;
  vTile = tileOf(face, vShare, iTile, iCell.xyz);
  vSize = iHigh.xyz - iLow.xyz;
  vPane = iPane;
  vMore = vec4(iMore.xyz, iHigh.w);
  vFace = face;
  vMake = iCell.w;
  gl_Position = uView * vec4(vP, 1.0);
  if (solid != (uPass < 0.5) || iMore.x < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`

const BOX_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec3 uEye;
in vec3 vP;
in vec3 vN;
centroid in vec2 vTile;
in vec3 vShare;
flat in vec3 vSize;
flat in vec4 vPane;
flat in vec4 vMore;
flat in float vFace;
flat in float vMake;
out vec4 result;

/* Smooth edge at 0: 1 inside, 0 outside. */
float inside(float d) { float a = fwidth(d) + 1e-4; return clamp(0.5 - d / a, 0.0, 1.0); }

/* The net of light that the sun draws on the bottom of a pool: fine lines between cells that drift slowly, bent like waves, bright where they meet and lost in between. px: how much of it one pixel of the screen covers. */
float lightNet(vec2 q, float t, float px) {
  q += 0.20 * vec2(sin(q.y * 1.7 + t), sin(q.x * 1.9 - t * 0.8)) + 0.08 * vec2(sin(q.y * 4.1 - t * 1.3), sin(q.x * 3.7 + t));
  vec2 i = floor(q), f = fract(q), near = vec2(8.0), next = vec2(8.0);
  float a = 64.0, b = 64.0, c = 64.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y));
    vec2 h = vec2(hash(i + o), hash(i + o + 37.0));
    vec2 r = o + 0.5 + 0.36 * sin(t + 6.2831 * h) - f;
    float d = dot(r, r);
    if (d < a) { c = b; b = a; next = near; a = d; near = r; }
    else if (d < b) { c = b; b = d; next = r; }
    else if (d < c) c = d;
  }
  float edge = dot(0.5 * (near + next), normalize(next - near));
  float knot = 1.0 - smoothstep(0.0, 0.42, sqrt(c) - sqrt(a));
  float wide = mix(0.012, 0.055, knot * knot);
  float seen = max(wide, 0.7 * px);
  float bright = mix(0.42 + 0.45 * noise(q * 0.9 + vec2(t * 0.23, 5.0)), 1.0, knot);
  return bright * (1.0 - smoothstep(seen * 0.4, seen * 1.9, edge)) * min(1.0, 0.35 + 0.65 * wide / seen) + 0.20 * bright * exp(-edge * 11.0);
}

/* A window set back into the wall. p from its middle, h half its size, v towards the eye: across, up, out of the wall. All in metres. */
vec3 window(vec3 wall, vec2 p, vec2 h, vec3 v, float deep, vec2 bars, float seed, float light) {
  /* At night some rooms have a light on, a quiet white one, and it falls on the wall around the window. When it gets dark they go on one after the other. */
  float when = fract(seed * 23.17) * 0.8;
  float on = step(fract(seed * 7.31), 0.5) * smoothstep(when, when + 0.2, uLamp);
  float near = inside(abs(p.x) - h.x) * inside(abs(p.y) - h.y);
  if (on > 0.0) wall += wall * vec3(0.46, 0.27, 0.12) * on * exp(-1.9 * length(max(abs(p) - h, 0.0)));
  if (near <= 0.0) return wall;
  vec2 q = p - v.xy / max(v.z, 0.16) * deep;
  vec2 frame = abs(q) - h + 0.07;
  float glass = inside(frame.x) * inside(frame.y);
  /* The sides of the opening: bright below, dark above. */
  float low = inside(q.y + h.y), high = inside(h.y - q.y);
  vec3 reveal = wall * (0.80 + 0.24 * low - 0.26 * high);
  /* Glass: a pale sky above, the ground below, and a soft shadow under the lintel. */
  float t = clamp(q.y / h.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 day = mix(vec3(0.115, 0.125, 0.150), vec3(0.300, 0.335, 0.395), smoothstep(-0.1, 1.0, t)) * (0.6 + 0.4 * light);
  /* The bright sky lies on it as one slanted gleam. */
  float slant = q.x / h.x * 0.55 + q.y / h.y * 0.45 + 0.3 * (seed - 0.5);
  day += vec3(0.24, 0.26, 0.29) * light * smoothstep(-0.05, 0.05, slant) * smoothstep(1.1, 0.0, slant);
  day *= 1.0 - 0.22 * smoothstep(0.62, 1.0, t);
  float edge = pow(1.0 - clamp(v.z, 0.0, 1.0), 3.0);
  day = mix(day, uBack * 1.05 * light, 0.65 * edge);
  day = mix(day, vec3(1.35, 0.95, 0.60) * (0.90 + 0.16 * t), on);
  vec2 cell = abs(fract(q / (2.0 * h) * bars + 0.5) - 0.5) * 2.0 * h / bars;
  float bar = 1.0 - (1.0 - (bars.x > 1.5 ? inside(cell.x - 0.035) : 0.0)) * (1.0 - (bars.y > 1.5 ? inside(cell.y - 0.035) : 0.0));
  vec3 c = mix(reveal, mix(day, wall * 0.98, bar), glass);
  return mix(wall, c, near);
}

void main() {
  vec3 n = normalize(vN);
  vec3 see = normalize(uEye - vP);
  vec3 l = baked(vTile / uLightSize);
  vec3 light = daylight(n, l.x, l.y);
  float level = vMore.w;
  if (vFace > 0.5 && vFace < 4.5 && vSize.y > 2.0) {
    /* A wall gets a little darker towards its foot and under the eaves, so that it is never a flat white sheet. */
    float b = vShare.y * vSize.y;
    light *= 1.0 - 0.10 * exp(-1.5 * b) - 0.12 * exp(-1.2 * (vSize.y - b));
  }
  vec3 base = uPlaster;
  if (vMake > 0.5 && vMake < 1.5) base = mix(uPlaster, uBack, 0.35);
  else if (vMake > 1.5 && vMake < 2.5) base = uChampagne;
  /* Light from the rooms falls on what is close to them. */
  vec3 glow = glowAt(vP, level) * vMore.z;
  if (level < 0.5) glow += spill(vP) * 0.6;
  vec3 c = base * light * uQuiet + base * glow * (vFace < 0.5 ? 1.0 : 0.55);
  vec3 back = reflect(-see, n);
  float gloss = fresnel(n, see, 5.0);
  if (vMake > 1.5 && vMake < 2.5) c = keep(c / base * base * base * vec3(0.98, 0.93, 0.90) * 0.74 + mix(base * base, base, 0.62) * vec3(1.05, 1.0, 0.96) * 0.80 * studio(vP, back) * (0.35 + 0.65 * l.x) * uQuiet);
  else {
    /* White lacquer: it takes the light of the page at a flat angle, and its round edges catch the sun. */
    c = mix(c, around(back), 0.03 + 0.42 * gloss);
    c += base * uSunE * l.y * 0.9 * glint(n, see, 46.0) + base * 0.07 * studio(vP, back) * l.x * uQuiet;
  }

  if (vMake > 2.5) {
    /* A quiet pool. The water lies lower than its border, so one looks over the edge at the inner side and down onto the water. What moves on it are the same fine lines of light as in the free rooms. */
    const float DEEP = 0.34;
    vec2 size = vSize.xz, at = vShare.xz * size, q = at - see.xz / max(see.y, 0.12) * DEEP;
    vec2 beyond = max(-q, q - size);
    float over = max(beyond.x, beyond.y);
    /* How far down the inner side is hit, 0 at the border and 1 at the water. */
    vec2 run = abs(see.xz) / max(see.y, 0.12) * DEEP;
    float down = clamp(1.0 - (beyond.x > beyond.y ? beyond.x / max(run.x, 1e-3) : beyond.y / max(run.y, 1e-3)), 0.0, 1.0);
    vec3 side = uPlaster * light * mix(0.86, 0.70, down) * uQuiet;
    /* Water: a pale grey that gets deeper from one end to the other, with the shade of its border along the sunny side. */
    vec2 near = min(q, size - q);
    float shore = min(near.x, near.y);
    vec2 toSun = uSunDir.xz / uSunDir.y * DEEP * 1.6;
    vec2 blocked = max(-(q + toSun), q + toSun - size);
    float shade = smoothstep(-0.35, 0.12, max(blocked.x, blocked.y)) * dot(uSunE, vec3(0.7));
    float deep = smoothstep(0.0, 1.0, size.x > size.y ? 1.0 - q.x / size.x : 1.0 - q.y / size.y) * smoothstep(0.0, 2.6, shore);
    vec3 water = uBack * mix(vec3(0.800, 0.945, 0.965), vec3(0.480, 0.745, 0.805), deep);
    /* The sun draws a net of fine bright lines on the bottom. */
    float net = lightNet(q * 0.50 + 3.0, uTime * 0.30, 0.50 * max(length(dFdx(q)), length(dFdy(q))));
    water *= light * (1.0 - 0.26 * shade) * mix(1.0, uQuiet, 0.5);
    water = mix(water, uBack * light * 1.16, 0.88 * min(1.0, net) * (1.0 - 0.55 * shade) * (0.30 + 0.70 * smoothstep(0.0, 0.5, uSunE.g)));
    water *= 1.0 - 0.10 * smoothstep(0.30, 0.0, shore);
    water = mix(water, around(reflect(-see, vec3(0.0, 1.0, 0.0))), 0.02 + 0.25 * fresnel(vec3(0.0, 1.0, 0.0), see, 5.0));
    c = mix(water, side, inside(-over));
  }

  float kind = vPane.x;
  if (kind > 0.5 && vFace > 0.5 && vFace < 4.5 && vMore.y > 0.004) {
    /* Along the wall, up, and out of it. */
    bool wide = vFace < 1.5 || (vFace > 2.5 && vFace < 3.5);
    float length = wide ? vSize.x : vSize.z;
    float count = wide ? vPane.y : vPane.z;
    float a = (wide ? vShare.x : vShare.z) * length;
    float b = vShare.y * vSize.y;
    vec3 v = vec3(wide ? see.x : see.z, see.y, abs(wide ? see.z : see.x));
    float code = vFace < 1.5 ? 1.0 : vFace < 2.5 ? 3.0 : vFace < 3.5 ? 2.0 : 4.0;
    float lit = clamp(l.x * 0.7 + l.y * 0.5, 0.0, 1.0);
    if (kind < 2.5) {
      float pitch = (length - 0.9) / max(count, 1.0);
      float s = (a - 0.45) / pitch;
      float i = clamp(floor(s), 0.0, count - 1.0);
      vec2 h = kind < 1.5 ? vec2(min(0.68, pitch * 0.27), min(0.98, vSize.y * 0.25)) : vec2(min(1.18, pitch * 0.33), vSize.y * 0.5 - 0.62);
      vec2 mid = vec2(0.45 + (i + 0.5) * pitch, kind < 1.5 ? vSize.y * 0.53 : vSize.y * 0.5 - 0.08);
      float seed = hash(vec2(i + 3.0 * vFace, level + floor(vP.x * 0.0)));
      if (count > 0.5) c = window(c, vec2(a, b) - mid, h * vec2(1.0, vMore.y), v, 0.2, kind < 1.5 ? vec2(2.0, 1.0) : vec2(2.0, 3.0), seed, lit);
    } else if (abs(code - vPane.w) < 0.5) {
      vec2 size = vec2(length, vSize.y);
      float small = min(size.x, size.y);
      vec2 rim = vec2(min(0.55, small * 0.16));
      vec2 h = size * 0.5 - rim;
      vec2 bars = max(vec2(1.0), floor(h * 2.0 / vec2(1.7, 1.9) + 0.5));
      if (h.x < 1.4) bars = vec2(2.0, 1.0);
      c = window(c, vec2(a, b) - size * 0.5, h * vec2(1.0, vMore.y), v, 0.16, bars, 0.03, lit);
    }
  }
  result = vec4(paint(c, 1.0 - 0.6 * l.x * l.y), vMore.x);
}`

const BOX_CAST = /* glsl */ `
${CAST}
in vec3 position;
in vec4 iLow;
in vec4 iHigh;
in vec4 iMore;
void main() {
  vec3 p = mix(iLow.xyz, iHigh.xyz, position * 0.5 + 0.5);
  gl_Position = toLight(p);
  if (absent(iMore.x, iHigh.w) || iHigh.y < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const BOX_TAKE = /* glsl */ `
precision highp float;
uniform vec2 uLightSize;
${BAKE_FACE}
in vec3 position;
in vec4 iLow;
in vec4 iHigh;
in vec4 iTile;
in vec4 iCell;
out vec3 vP;
out vec3 vDir;
void main() {
  vec2 pixel;
  vec3 share;
  facePiece(position.z, position.xy, iTile, iCell.xyz, pixel, share, vDir);
  vP = mix(iLow.xyz, iHigh.xyz, share);
  gl_Position = vec4(pixel / uLightSize * 2.0 - 1.0, 0.0, 1.0);
}`

// ---- roofs

/** s along the ridge, t from one eave (-1) over the ridge (0) to the other (1), k 0 below and 1 above. i: the first letter of the numbers it is worked out from, i for a copy, v for a pixel of it. */
const roofMath = (i: 'i' | 'v') => /* glsl */ `
const float THICK = ${THICK.toFixed(3)};
float roofHalf() { return ${i}Low.w < 0.5 ? (${i}High.y - ${i}Low.y) * 0.5 : (${i}High.x - ${i}Low.x) * 0.5; }
float roofLong() { return ${i}Low.w < 0.5 ? ${i}High.x - ${i}Low.x : ${i}High.y - ${i}Low.y; }
/* along and across in metres from the middle, up from the eaves */
vec3 roofPlace(float along, float across, float up) {
  vec2 mid = (${i}Low.xy + ${i}High.xy) * 0.5;
  return ${i}Low.w < 0.5 ? vec3(mid.x + along, ${i}Low.z + up, mid.y + across) : vec3(mid.x + across, ${i}Low.z + up, mid.y + along);
}
vec3 roofTurn(vec3 d) { return ${i}Low.w < 0.5 ? d : vec3(d.z, d.y, d.x); }
/* Where it runs into another roof, its end follows the valley between the two. s: which end, -1 or 1. t: 0 at the ridge, 1 at the eaves. */
float valley(float s) { return s < 0.0 ? ${i}More.z : ${i}More.w; }
float roofEnd(float s, float t) { return s * (roofLong() * 0.5 - valley(s) * abs(t)); }
`
const ROOF = /* glsl */ `
in vec4 iLow;
in vec4 iHigh;
/* how much of it is seen, seams or bays, and how much shorter its two ends are at the eaves than at the ridge */
in vec4 iMore;
${roofMath('i')}
`
const ROOF_VERTEX = /* glsl */ `
precision highp float;
${ROOF}
in vec3 position;
in float part;
in vec4 iTile;
in vec4 iCell;
/* The small houses on it. Along the ridge: the first one, the way to the next, half their width, how many. Away from the ridge: their front, where their eaves and their ridge run into the roof, and on which side and how much of them is there. */
in vec4 iAlong;
in vec4 iAway;
uniform mat4 uView;
uniform float uPass;
out vec3 vP;
out vec3 vN;
centroid out vec2 vTile;
out vec2 vRun;
out float vAway;
flat out vec4 vAlong;
flat out vec4 vHouse;
flat out vec4 vMore;
flat out float vPart;
flat out vec2 vHalf;
invariant gl_Position;
void main() {
  float H = roofHalf(), L = roofLong() * 0.5, R = iHigh.z;
  float over = min(0.72, H * 0.17);
  float along = roofEnd(position.x, position.y), across = position.y * H, up = R * (1.0 - abs(position.y)) + position.z * THICK;
  /* Where this point lies in the light map, across and along. */
  float run = (along / L * 0.5 + 0.5) * (iCell.x - 1.0);
  bool joined = false;
  vec3 n = vec3(0.0, 1.0, 0.0);
  float w = 1.0 - over / H;
  vec2 tile = vec2(0.5);
  if (part < 1.5) {
    float side = part < 0.5 ? -1.0 : 1.0;
    n = normalize(vec3(0.0, H, side * R));
    tile = vec2(run + part * iCell.x, (1.0 - abs(position.y)) * (iCell.y - 1.0));
  } else if (part < 3.5) {
    /* The wall under the roof. */
    float side = part < 2.5 ? -1.0 : 1.0;
    n = vec3(side, 0.0, 0.0);
    joined = valley(side) > 0.0;
    along = side * (L - over);
    across = position.y * H * w;
    up = position.z < 0.5 ? 0.0 : R * (1.0 - abs(position.y) * w);
    tile = vec2((position.y * 0.5 + 0.5) * (iCell.z - 1.0) + 2.0 * iCell.x + (part - 2.0) * iCell.z, R > 0.0 ? up / R * (iCell.w - 1.0) : 0.0);
  } else if (part < 5.5) {
    n = vec3(0.0, 0.0, part < 4.5 ? -1.0 : 1.0);
    tile = vec2(run + (part - 4.0) * iCell.x, 0.0);
  } else if (part < 7.5) {
    n = vec3(part < 6.5 ? -1.0 : 1.0, 0.0, 0.0);
    /* Each half takes the light of its own slope. */
    tile = vec2((part < 6.5 ? 0.0 : iCell.x - 1.0) + (fract(part) > 0.1 ? iCell.x : 0.0), (1.0 - abs(position.y)) * (iCell.y - 1.0));
  } else if (part < 9.5) {
    n = -normalize(vec3(0.0, H, (part < 8.5 ? -1.0 : 1.0) * R));
  } else {
    float side = part < 10.5 ? -1.0 : 1.0;
    n = vec3(0.0, 0.0, side);
    along = position.x * min(L - over, abs(roofEnd(position.x, w)));
    across = side * H * w;
    up = position.z < 0.5 ? 0.0 : R * (1.0 - w);
  }
  vP = roofPlace(along, across, up);
  vN = roofTurn(n);
  vTile = iTile.xy + 0.5 + tile;
  vRun = vec2(along + L, (1.0 - abs(position.y)) * length(vec2(H, R)));
  vHalf = vec2(L, length(vec2(H, R)));
  vAway = position.y * H;
  vAlong = iAlong;
  vHouse = iAway;
  vMore = vec4(iMore.xy, iHigh.zw);
  vPart = part;
  gl_Position = uView * vec4(vP, 1.0);
  bool solid = iMore.x > 0.999;
  if (solid != (uPass < 0.5) || iMore.x < 0.004 || joined) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const ROOF_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec3 uEye;
in vec3 vP;
in vec3 vN;
centroid in vec2 vTile;
in vec2 vRun;
in float vAway;
flat in vec4 vAlong;
flat in vec4 vHouse;
flat in vec4 vMore;
flat in float vPart;
flat in vec2 vHalf;
out vec4 result;
/* Along the ridge, on the ground. */
vec3 roofAlong(vec3 p) { vec3 a = normalize(cross(vN, vec3(0.0, 1.0, 0.0)) + vec3(1e-5, 0.0, 0.0)); return a; }
void main() {
  vec3 n = normalize(vN);
  vec3 l = vPart > 7.5 ? vec3(0.9, 0.0, 0.0) : baked(vTile / uLightSize);
  vec3 light = daylight(n, l.x, l.y);
  bool wall = vPart > 1.5 && vPart < 3.5 || vPart > 9.5;
  /* Dormers are small white houses on the roof. Their own roofs are of the same metal, but lighter, so that one sees where they begin. */
  bool small = vMore.y < 0.5;
  vec3 base = wall ? uPlaster : small ? mix(uChampagne, uPlaster, 0.52) : uChampagne;
  vec3 c = base * light * uQuiet;
  if (vPart < 1.5 && abs(vHouse.w) > 0.01 && vAway * vHouse.w > 0.0) {
    /* Where a small house stands on it, the roof is a little darker right beside it. */
    float i = clamp(floor((vRun.x - vAlong.x) / vAlong.y + 0.5), 0.0, vAlong.w - 1.0);
    float u = abs(vRun.x - vAlong.x - i * vAlong.y), away = abs(vAway);
    float deep = clamp((away - vHouse.z) / max(vHouse.y - vHouse.z, 0.1), 0.0, 1.0);
    vec2 d = vec2(u - vAlong.z * deep, away - vHouse.x);
    float high = clamp((away - vHouse.z) / max(vHouse.x - vHouse.z, 0.1), 0.0, 1.0);
    c *= 1.0 - 0.26 * abs(vHouse.w) * smoothstep(0.0, 0.35, high) * exp(-length(max(d, 0.0)) / (0.22 + 0.38 * high));
  }
  if (vPart < 1.5) {
    /* Standing seams: a fine edge that catches the light, and its narrow shadow. Far away they dissolve before they could flicker. */
    float APART = small ? 1.05 : 1.44;
    float w = fwidth(vRun.x);
    float s = (fract(vRun.x / APART) - 0.5) * APART;
    float seen = smoothstep(0.62, 0.2, w);
    float edge = clamp((0.05 - abs(s)) / w + 0.5, 0.0, 1.0) * min(1.0, 0.1 / w + 0.35);
    float shade = clamp((0.07 - abs(s - 0.13)) / w + 0.5, 0.0, 1.0) * min(1.0, 0.14 / w + 0.2);
    c *= 1.0 + seen * (0.24 * edge - 0.10 * shade);
    /* The ridge catches a little light. */
    float ridge = smoothstep(0.34, 0.1, vHalf.y - vRun.y) * step(0.3, vMore.z);
    c += 0.05 * ridge * light;
  }
  vec3 see = normalize(uEye - vP);
  if (!wall) {
    /* Polished metal. Every sheet between two seams is bent a little, so each of them catches the lights of the studio in its own way. */
    float wave = vPart < 1.5 ? sin(6.2832 * fract(vRun.x / (small ? 1.05 : 1.44))) * smoothstep(0.62, 0.2, fwidth(vRun.x)) : 0.0;
    vec3 along = roofAlong(vP), m = normalize(n + along * 0.0018 * wave);
    vec3 back = reflect(-see, m);
    float open = 0.35 + 0.65 * l.x;
    /* Metal has no colour of its own in the shade: it is as bright as what it shows. */
    vec3 deep = base * base * vec3(0.98, 0.93, 0.90);
    float shine = studio(vP, back), rise = clamp(vRun.y / max(vHalf.y, 0.1), 0.0, 1.0);
    c = c / base * deep * (0.66 + 0.12 * rise) + mix(deep, base, 0.62) * vec3(1.05, 1.0, 0.96) * 0.80 * shine * open * uQuiet;
    c = mix(c, around(back) * mix(base, vec3(1.0), 0.25) * open, 0.55 * fresnel(m, see, 5.0));
    c += base * uSunE * l.y * 0.7 * glint(m, see, 30.0);
    c = keep(c);
  } else c = mix(c, around(reflect(-see, n)), 0.03 + 0.42 * fresnel(n, see, 5.0));
  result = vec4(paint(c, 1.0 - 0.6 * l.x * l.y), vMore.x);
}`
const ROOF_CAST = /* glsl */ `
${CAST}
${ROOF}
in vec3 position;
in float part;
void main() {
  float H = roofHalf(), R = iHigh.z;
  vec3 p = roofPlace(roofEnd(position.x, position.y), position.y * H, R * (1.0 - abs(position.y)) + position.z * THICK);
  gl_Position = toLight(p);
  if (absent(iMore.x, iHigh.w) || iLow.z + iHigh.z < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const ROOF_TAKE = /* glsl */ `
precision highp float;
uniform vec2 uLightSize;
${ROOF}
in vec3 position;
in vec4 iTile;
in vec4 iCell;
out vec2 vA;
out vec3 vDir;
flat out float vSide;
flat out vec4 vLow;
flat out vec4 vHigh;
flat out vec4 vMore;
void main() {
  float H = roofHalf(), R = iHigh.z;
  bool slope = position.z < 1.5;
  vec2 c = slope ? iCell.xy : iCell.zw;
  vA = (position.xy * c - 0.5) / max(c - 1.0, 1.0);
  float side = slope ? position.z * 2.0 - 1.0 : position.z * 2.0 - 5.0;
  vSide = slope ? side : side * 2.0;
  vDir = roofTurn(slope ? normalize(vec3(0.0, H, side * R)) : vec3(side, 0.0, 0.0));
  vLow = iLow;
  vHigh = iHigh;
  vMore = iMore;
  float x = slope ? position.z * iCell.x : 2.0 * iCell.x + (position.z - 2.0) * iCell.z;
  vec2 pixel = iTile.xy + vec2(x, 0.0) + position.xy * c;
  gl_Position = vec4(pixel / uLightSize * 2.0 - 1.0, 0.0, 1.0);
}`
/** Every point is held inside its own roof by itself. Held only at the four corners of the tile, all points between them would slide along the roof and take light from somewhere else. */
const ROOF_POINT = /* glsl */ `
in vec2 vA;
flat in float vSide;
flat in vec4 vLow;
flat in vec4 vHigh;
flat in vec4 vMore;
${roofMath('v')}
vec2 one;
void ready() { one = vec2(dFdx(vA).x, dFdy(vA).y); }
vec3 point(vec2 o) {
  float H = roofHalf(), L = roofLong() * 0.5, R = vHigh.z;
  float over = min(0.72, H * 0.17), w = 1.0 - over / H;
  vec2 a = clamp(vA + one * o, 0.0, 1.0);
  if (abs(vSide) < 1.5) {
    /* Points beyond a valley take the light of its edge. All others lie where they are drawn. */
    float s = a.x * 2.0 - 1.0, e = max(0.0, abs(roofEnd(s < 0.0 ? -1.0 : 1.0, 1.0 - a.y)) - (valley(s) > 0.0 ? 0.3 : 0.0));
    return roofPlace(clamp(s * L, -e, e), vSide * (1.0 - a.y) * H, R * a.y + THICK);
  }
  /* Points above the wall take the light of its edge. */
  float t = a.x * 2.0 - 1.0;
  return roofPlace(sign(vSide) * (L - over), t * H * w, max(0.0, min(R * a.y, R * (1.0 - abs(t) * w) - 0.05)));
}
`

const GLASS_VERTEX = /* glsl */ `
precision highp float;
${ROOF}
in vec3 position;
in float part;
/* where the first rafter is, from one to the next on each side, and 1 with a beam halfway up */
in vec4 iRafters;
flat out vec3 vRafters;
uniform mat4 uView;
out vec3 vP;
out vec3 vN;
out vec2 vRun;
flat out vec4 vMore;
flat out vec4 vSize;
flat out vec2 vValley;
void main() {
  float H = roofHalf(), L = roofLong() * 0.5, R = iHigh.z;
  float along = roofEnd(position.x, position.y), across = position.y * H, up = R * (1.0 - abs(position.y)) + 0.1;
  bool joined = false;
  vec3 n;
  if (part < 1.5) {
    n = normalize(vec3(0.0, H, (part < 0.5 ? -1.0 : 1.0) * R));
    vRun = vec2(along + L, (1.0 - abs(position.y)) * length(vec2(H, R)));
    vSize = vec4(2.0 * L, length(vec2(H, R)), R, 0.0);
  } else {
    n = vec3(part < 2.5 ? -1.0 : 1.0, 0.0, 0.0);
    joined = valley(n.x) > 0.0;
    up = position.z < 0.5 ? 0.1 : up;
    vRun = vec2(across + H, up - 0.1);
    vSize = vec4(2.0 * H, R, 0.0, 1.0);
  }
  vP = roofPlace(along, across, up);
  vN = roofTurn(n);
  vMore = vec4(iMore.xyz, iHigh.w);
  vRafters = vec3(iRafters.x, part < 0.5 ? iRafters.y : iRafters.z, iRafters.w);
  vValley = iMore.zw;
  gl_Position = uView * vec4(vP, 1.0);
  if (iMore.x < 0.004 || joined || (part > 1.5 && R < 0.05)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const GLASS_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec3 uEye;
in vec3 vP;
in vec3 vN;
in vec2 vRun;
flat in vec4 vMore;
flat in vec4 vSize;
flat in vec2 vValley;
flat in vec3 vRafters;
out vec4 result;
float bar(float d, float w) { float a = fwidth(d) + 1e-4; return clamp((w - abs(d)) / a + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / a + 0.2); }
void main() {
  vec3 v = normalize(uEye - vP);
  vec3 n = normalize(vN);
  if (dot(n, v) < 0.0) n = -n;
  float f = fresnel(n, v, 5.0);
  /* Clear panes that only show themselves where the sky glances off them. */
  vec3 r = around(reflect(-v, n));
  float gleam = studio(vP, reflect(-v, n));
  r += 0.35 * gleam * uQuiet;
  float pane = 0.05 + 0.30 * f + 0.16 * gleam;
  float strut;
  if (vSize.w < 0.5) {
    float bay = vRafters.y;
    float x = (vRun.x - vRafters.x) / bay;
    float rib = bar((fract(x + 0.5) - 0.5) * bay, 0.075);
    /* Above a pool there is nothing between the rafters, so that the water can be seen. */
    float mid = vRafters.z * bar(vRun.y - vSize.y * 0.5, 0.05);
    float ends = max(bar(vRun.y - vSize.y, 0.13), bar(vRun.y - 0.05, 0.13));
    /* A rim along the valley where it meets another roof. */
    float t = 1.0 - vRun.y / vSize.y;
    if (vValley.x > 0.0) ends = max(ends, bar((vRun.x - vValley.x * t) / length(vec2(1.0, vValley.x / vSize.y)) - 0.1, 0.075));
    /* A flat roof without a white edge around it closes with a bar at both ends. */
    if (vSize.z < 0.05 && vRafters.z < 0.5) ends = max(ends, max(bar(vRun.x - 0.05, 0.13), bar(vSize.x - vRun.x - 0.05, 0.13)));
    if (vValley.y > 0.0) ends = max(ends, bar((vSize.x - vValley.y * t - vRun.x) / length(vec2(1.0, vValley.y / vSize.y)) - 0.1, 0.075));
    strut = max(max(rib, mid * 0.8), ends);
  } else {
    /* The gable: a rim along the slope and one post in the middle. */
    float top = vSize.y * (1.0 - abs(vRun.x / vSize.x * 2.0 - 1.0));
    float slope = vSize.y / (vSize.x * 0.5);
    strut = max(max(bar((top - vRun.y) / sqrt(1.0 + slope * slope), 0.12), bar(vRun.y, 0.1)), bar(vRun.x - vSize.x * 0.5, 0.06));
    pane *= 0.8;
  }
  vec3 frame = keep(uChampagne * vec3(0.93, 0.90, 0.87) * daylight(vec3(n.x, abs(n.y), n.z), 0.95, 0.8) * uQuiet);
  vec3 c = mix(r, frame, strut);
  float a = mix(pane, 0.96, strut) * vMore.x;
  result = vec4(paint(c, 0.5), a);
}`

// ---- ground and trees

const GROUND_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 uView;
uniform vec4 uGround;
uniform float uFar;
out vec3 vP;
void main() {
  vec2 mid = (uGround.xy + uGround.zw) * 0.5;
  vP = vec3(mid.x + (position.x) * uFar, 0.0, mid.y - (position.y) * uFar);
  gl_Position = uView * vec4(vP, 1.0);
}`
/** Parts of the building whose walls can be seen in the ground, at most. */
const FEET = 12
const GROUND_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec4 uGround;
uniform vec4 uGroundTile;
uniform vec3 uBackShown;
uniform vec3 uEye;
/* The foot of every part of the building: its corners, then how high its walls are and how much of them is seen. */
uniform vec4 uFeet[${FEET}];
uniform vec2 uFeetWalls[${FEET}];
/* All of them together, and whether one of them is see-through at the moment. */
uniform vec4 uSite;
uniform float uThin;
uniform sampler2D uMirror;
uniform vec2 uMirrorPart;
uniform float uMirrored;
uniform mat4 uView;
in vec3 vP;
out vec4 result;
/* Four samples that together make a very smooth curve. */
vec4 soft(vec2 pixel) {
  vec2 p = pixel - 0.5, i = floor(p), f = p - i;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0; w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0; w3 = f * f * f / 6.0; w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, pa = i - 0.5 + w1 / a, pb = i + 1.5 + w3 / b;
  return (texture(uLight, vec2(pa.x, pa.y) / uLightSize) * a.x + texture(uLight, vec2(pb.x, pa.y) / uLightSize) * b.x) * a.y
       + (texture(uLight, vec2(pa.x, pb.y) / uLightSize) * a.x + texture(uLight, vec2(pb.x, pb.y) / uLightSize) * b.x) * b.y;
}
/* The ground is satin, not a mirror: right at the foot of a wall one sees a breath of the wall in it, which is soft at once and gone after two metres. Returns its colour, and how much there is of it. */
vec4 breath(vec3 see) {
  vec4 all = vec4(0.0);
  /* From here on up to the wall, the way the light came. */
  vec3 r = normalize(vec3(-see.x, max(see.y, 0.03), -see.z));
  vec2 way = r.xz + vec2(lessThan(abs(r.xz), vec2(1e-4))) * 1e-4;
  /* Most of the ground has no wall behind it that is near enough. */
  vec2 one = (uSite.xy - vP.xz) / way, two = (uSite.zw - vP.xz) / way, first = min(one, two), last = max(one, two);
  float start = max(max(first.x, first.y), 0.0);
  if (min(last.x, last.y) < start || r.y * start > 5.0) return all;
  for (int i = 0; i < ${FEET}; i++) {
    if (uFeetWalls[i].y < 0.004) break;
    vec4 b = uFeet[i];
    vec2 a = (b.xy - vP.xz) / way, z = (b.zw - vP.xz) / way, low = min(a, z), high = max(a, z);
    float at = max(low.x, low.y), out_ = min(high.x, high.y), up = r.y * at;
    if (at < 0.0 || out_ < at || up > 5.0) continue;
    /* The further away the wall is, the softer are its edges. */
    float blur = 0.3 + 1.1 * at;
    float k = smoothstep(0.0, blur, out_ - at) * exp(-up / 1.7) * smoothstep(0.0, 1.0, (uFeetWalls[i].x - up) / (0.4 + 0.5 * up)) * uFeetWalls[i].y;
    if (k < all.a) continue;
    vec3 a_side = daylight(vec3(-sign(way.x), 0.0, 0.0), 0.8, 1.0), b_side = daylight(vec3(0.0, 0.0, -sign(way.y)), 0.8, 1.0);
    all = vec4(uPlaster * mix(b_side, a_side, smoothstep(-blur, blur, low.x - low.y)) * uQuiet, k);
  }
  all.a *= 0.20 + 0.45 * pow(1.0 - r.y, 3.0);
  return all;
}
/* The polished floor: the hotel upside down, clear at the foot of a wall and softer with every metre. Returns by how much the floor changes: 1 is none at all, so that open ground stays exactly the page. */
vec3 polished() {
  float near = 0.0, far = 1e3;
  for (int i = 0; i < ${FEET}; i++) {
    if (uFeetWalls[i].y < 0.004) break;
    float d = length(max(max(uFeet[i].xy - vP.xz, vP.xz - uFeet[i].zw), 0.0));
    near = max(near, uFeetWalls[i].y * exp(-d / 9.5) * smoothstep(34.0, 18.0, d));
    far = min(far, d);
  }
  float k = 0.58 * near * uMirrored;
  if (k < 0.003) return vec3(1.0);
  vec4 lens = uView * vec4(vP, 1.0);
  vec2 at = (lens.xy / lens.w * 0.5 + 0.5) * uMirrorPart, size = vec2(textureSize(uMirror, 0));
  /* So many of its dots are as wide as the blur at this place. */
  float wide = (0.02 + 0.085 * far) / max(length(dFdx(vP.xz)), 1e-4) * 0.5;
  float lod = clamp(log2(max(wide * 0.62, 1.0)), 0.0, 5.0);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0), a = float(i) * 2.39996;
    sum += linear(textureLod(uMirror, clamp(at + wide * r * vec2(cos(a), sin(a)) / size, vec2(0.002), uMirrorPart - 0.002), lod).rgb);
  }
  return mix(vec3(1.0), clamp(sum / 12.0 / uBack, 0.0, 1.25), k);
}
/* Whoever looks through a part that appears or dissolves sees the ground it stands on. That is as bright as open ground until the part is solid, or it would look like a dark hole. */
float under() {
  float all = 0.0;
  if (uThin < 0.5) return all;
  for (int i = 0; i < ${FEET}; i++) {
    float seen = uFeetWalls[i].y;
    if (seen < 0.004) break;
    if (seen > 0.998) continue;
    vec2 d = min(vP.xz - uFeet[i].xy, uFeet[i].zw - vP.xz);
    all = max(all, smoothstep(-0.3, 0.3, min(d.x, d.y)) * smoothstep(0.0, 0.3, seen));
  }
  return all;
}
void main() {
  vec2 q = (vP.xz - uGround.xy) / (uGround.zw - uGround.xy);
  vec4 t = soft(uGroundTile.xy + 0.5 + clamp(q, 0.0, 1.0) * (uGroundTile.zw - 1.0));
  vec2 e = smoothstep(vec2(0.0), vec2(0.12), q) * smoothstep(vec2(1.0), vec2(0.88), q);
  float k = e.x * e.y * (1.0 - under());
  float open = mix(1.0, clamp(t.r / max(t.g, 1e-3), 0.0, 1.0), k);
  float sun = mix(1.0, clamp(t.b, 0.0, 1.0), k);
  /* The shade right beside a wall is a little deeper than the sky alone would make it. */
  open = 0.06 + 0.94 * open * mix(1.0, open, 0.35);
  vec3 soft = vec3(open) / (1.0 - vec3(0.60, 0.565, 0.55) * (1.0 - open));
  vec3 light = uSunE * reach(sun, open) + uSkyE * soft;
  vec3 glow = glowAt(vP, 1.0) * k * 0.95 + spill(vP) * k;
  float dark = 1.0 - min(light.r, min(light.g, light.b));
  vec3 seen = uMirrored > 0.004 ? mix(vec3(1.0), polished(), 1.0 - under()) : vec3(1.0);
  vec4 wall = uMirrored > 0.004 ? vec4(0.0) : breath(normalize(uEye - vP));
  float shown = max(abs(seen.r - 1.0), max(abs(seen.g - 1.0), abs(seen.b - 1.0)));
  if (dark < 0.0015 && glow.r + glow.g + glow.b < 0.0015 && wall.a < 0.002 && shown < 0.0015) { result = vec4(uBackShown, 1.0); return; }
  /* The shadow starts from exactly nothing, so nobody can see where. */
  light = mix(vec3(1.0), light, smoothstep(0.001, 0.012, dark));
  vec3 c = uBack * light + uBack * glow;
  c = mix(c, wall.rgb, wall.a) * mix(vec3(1.0), seen, smoothstep(0.0, 0.006, shown));
  vec2 p = gl_FragCoord.xy + uGrain;
  /* Even the faintest shadow gets its grain, or it would end in steps. */
  result = vec4(display(c) + (grain(p) + grain(p + 17.31) - 1.0) / 255.0 * smoothstep(0.0012, 0.004, dark + glow.r + wall.a + shown), 1.0);
}`
const GROUND_TAKE = /* glsl */ `
precision highp float;
uniform vec2 uLightSize;
uniform vec4 uGround;
uniform vec4 uGroundTile;
in vec3 position;
out vec3 vP;
out vec3 vDir;
void main() {
  vec2 a = (position.xy * uGroundTile.zw - 0.5) / (uGroundTile.zw - 1.0);
  vec2 p = mix(uGround.xy, uGround.zw, a);
  vP = vec3(p.x, 0.0, p.y);
  vDir = vec3(0.0, 1.0, 0.0);
  gl_Position = vec4((uGroundTile.xy + position.xy * uGroundTile.zw) / uLightSize * 2.0 - 1.0, 0.0, 1.0);
}`

const TREE = /* glsl */ `
in vec3 position;
in vec4 iPlace;
in vec4 iMore;
/* iPlace: x z, height, width. iMore: how much of it has grown, turn, how much of it is seen. */
vec3 treePoint() {
  float s = sin(iMore.y), c = cos(iMore.y);
  vec3 p = vec3(c * position.x + s * position.z, position.y, c * position.z - s * position.x);
  float g = iMore.x;
  return vec3(iPlace.x, (g - 1.0) * iPlace.z * 1.05, iPlace.y) + p * vec3(iPlace.w, iPlace.z, iPlace.w) * vec3(g, 1.0, g);
}
`
const TREE_VERTEX = /* glsl */ `
precision highp float;
${TREE}
in vec3 normal;
in float shade;
uniform mat4 uView;
uniform float uPass;
out vec3 vP;
out vec3 vN;
out vec2 vRoot;
out float vShade;
out float vHigh;
flat out float vWide;
flat out float vFade;
invariant gl_Position;
void main() {
  float s = sin(iMore.y), c = cos(iMore.y);
  vP = treePoint();
  vec3 n = vec3(c * normal.x + s * normal.z, normal.y, c * normal.z - s * normal.x);
  vN = n / vec3(iPlace.w, iPlace.z, iPlace.w);
  vRoot = iPlace.xy;
  vShade = shade;
  vHigh = position.y;
  vWide = iPlace.w;
  vFade = iMore.z;
  gl_Position = uView * vec4(vP, 1.0);
  bool solid = iMore.z > 0.999;
  if (iMore.x < 0.01 || solid != (uPass < 0.5) || iMore.z < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const TREE_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec4 uGround;
uniform vec4 uGroundTile;
uniform vec3 uEye;
in vec3 vP;
in vec3 vN;
in vec2 vRoot;
in float vShade;
in float vHigh;
flat in float vWide;
flat in float vFade;
out vec4 result;
void main() {
  vec3 n = normalize(vN);
  /* A tree has the light of the ground it stands on, from its foot to its tip. Measured on its sunny side, so that its own shadow does not count. */
  vec2 to = normalize(uSunDir.xz + 1e-4) * vWide;
  vec3 l = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    /* The brightest of three places, so that the thin shadow of another tree does not count either. */
    vec2 q = (vRoot + (k == 0 ? to * 0.8 : k == 1 ? to * 0.6 + to.yx * vec2(1.3, -1.3) : to * 0.6 + to.yx * vec2(-1.3, 1.3)) - uGround.xy) / (uGround.zw - uGround.xy);
    l = max(l, baked((uGroundTile.xy + 0.5 + clamp(q, 0.0, 1.0) * (uGroundTile.zw - 1.0)) / uLightSize));
  }
  /* Needles let light through, so the change from light to shade is soft. */
  float wrap = clamp(dot(n, uSunDir) * 0.62 + 0.38, 0.0, 1.0);
  float open = mix(0.62, 1.0, vShade) * mix(0.8, 1.0, vHigh);
  /* A tree in the shadow of the building is still a white one: light that passes the walls reaches it. */
  float sun = wrap * mix(0.30, 1.0, smoothstep(0.05, 0.75, l.y));
  vec3 light = uSunE * (sun * 1.2 * mix(0.6, 1.0, vShade) + (1.0 - sun) * 0.8 * passed(open)) + uSkyE * (n.y * 0.14 + 0.9) * open + uGroundE * (0.34 - 0.2 * n.y) * open;
  /* Solid clear glass: one sees the bright page through its middle, its sides bend in what is darker around it, light gathers low on the side away from the sun, and a window of the studio stands on it. */
  vec3 see = normalize(uEye - vP), back = reflect(-see, n);
  float face = clamp(dot(n, see), 0.0, 1.0), side = 1.0 - face;
  vec3 day = mix(vec3(dot(light, vec3(0.33))), light, 0.5) * uQuiet;
  vec3 c = uBack * mix(vec3(0.945, 0.955, 0.960), vec3(0.50, 0.545, 0.575), smoothstep(0.30, 0.92, side)) * mix(vec3(1.0), day, 0.75);
  c *= 0.90 + 0.10 * smoothstep(0.0, 0.7, vHigh);
  float low = max(dot(normalize(n.xz + 1e-4), -normalize(uSunDir.xz + 1e-4)), 0.0);
  c += uSunE * mix(0.25, 1.0, l.y) * vec3(1.0, 0.93, 0.84) * 0.42 * sq(low) * smoothstep(0.55, 0.05, vHigh) * face;
  c = mix(c, around(back) * 1.03, 0.05 + 0.75 * pow(side, 5.0));
  vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), see));
  float s = dot(n, across);
  c = mix(c, vec3(1.0) * uQuiet, 0.62 * smoothstep(-0.62, -0.54, s) * smoothstep(-0.30, -0.40, s) * smoothstep(0.06, 0.16, vHigh) * smoothstep(0.92, 0.75, vHigh));
  c += uSunE * mix(0.3, 1.0, l.y) * 0.5 * glint(n, see, 40.0);
  result = vec4(paint(c, 0.6), vFade);
}`
const TREE_CAST = /* glsl */ `
${CAST}
${TREE}
void main() {
  gl_Position = toLight(treePoint());
  if (iMore.x < 0.01 || absent(iMore.z, iMore.y)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`

function roofShape(): BufferGeometry {
  const [position, part, index]: [number[], number[], number[]] = [[], [], []]
  const quad = (p: number, a: number[], b: number[], c: number[], d: number[]) => {
    const i = part.length
    position.push(...a, ...b, ...c, ...d)
    part.push(p, p, p, p)
    index.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  // Every corner is written as s along, t across, k below or above. Both sides are drawn, so the order of the corners does not matter.
  quad(0, [-1, -1, 1], [1, -1, 1], [1, 0, 1], [-1, 0, 1])
  quad(1, [-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1])
  for (const [p, s] of [[2, -1], [3, 1]] as const) {
    quad(p, [s, -1, 0], [s, 0, 0], [s, 0, 1], [s, -1, 1])
    quad(p, [s, 0, 0], [s, 1, 0], [s, 1, 1], [s, 0, 1])
  }
  quad(4, [-1, -1, 0], [1, -1, 0], [1, -1, 1], [-1, -1, 1])
  quad(5, [-1, 1, 0], [1, 1, 0], [1, 1, 1], [-1, 1, 1])
  for (const [p, s] of [[6, -1], [7, 1]] as const) {
    quad(p, [s, -1, 0], [s, 0, 0], [s, 0, 1], [s, -1, 1])
    quad(p + 0.2, [s, 0, 0], [s, 1, 0], [s, 1, 1], [s, 0, 1])
  }
  quad(8, [-1, -1, 0], [1, -1, 0], [1, 0, 0], [-1, 0, 0])
  quad(9, [-1, 0, 0], [1, 0, 0], [1, 1, 0], [-1, 1, 0])
  quad(10, [-1, -1, 0], [1, -1, 0], [1, -1, 1], [-1, -1, 1])
  quad(11, [-1, 1, 0], [1, 1, 0], [1, 1, 1], [-1, 1, 1])
  return shape(index, { position: [3, position], part: [1, part] })
}
/** Only the outer skin, for shadows. */
function roofShell(): BufferGeometry {
  const g = roofShape()
  const parts = g.getAttribute('part')
  const old = g.index!
  const index: number[] = []
  for (let i = 0; i < old.count; i++) {
    const p = parts.getX(old.getX(i))
    if (p < 2 || (p >= 4 && p < 8)) index.push(old.getX(i))
  }
  g.setIndex(index)
  return g
}
/** Slopes and gables without thickness. */
function glassShape(): BufferGeometry {
  const g = roofShape()
  const parts = g.getAttribute('part')
  const old = g.index!
  const index: number[] = []
  for (let i = 0; i < old.count; i++) if (parts.getX(old.getX(i)) < 4) index.push(old.getX(i))
  g.setIndex(index)
  return g
}
/** A tree as an architect puts it beside a model: one smooth, slender drop. */
/** plain: only its outline, for shadows. They are soft anyway. */
function treeShape(plain = false): BufferGeometry {
  const [position, normal, shade, index]: number[][] = [[], [], [], []] as unknown as number[][]
  const around = plain ? 8 : 32
  const rings: [r: number, y: number, nr: number, ny: number, s: number][] = []
  // One slender drop: a round foot, the widest place just above it, and a fine tip.
  const steps = plain ? 5 : 18
  const outline = (t: number): [number, number] => {
    const y = t * t * (1.6 - 0.6 * t)
    return [0.36 * Math.pow(Math.max(0, 1 - y), 0.96) * Math.pow(ease(-0.045, 0.075, y), 0.6), y]
  }
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const [[r, y], [r0, y0], [r1, y1]] = [outline(t), outline(Math.max(0, t - 0.01)), outline(Math.min(1, t + 0.01))]
    const l = Math.hypot(r1 - r0, y1 - y0) || 1
    rings.push([Math.max(r, 0.003), y, (y1 - y0) / l, (r0 - r1) / l, mix(0.55, 1, ease(0, 0.22, y))])
  }
  rings.forEach(([r, y, nr, ny, s]) => {
    for (let a = 0; a < around; a++) {
      const w = (a / around) * 2 * Math.PI
      // A little irregular, so that it does not look turned on a lathe.
      const k = 1 + 0.035 * Math.sin(3 * w + y * 11) + 0.02 * Math.sin(5 * w - y * 23)
      position!.push(Math.sin(w) * r * k, y, Math.cos(w) * r * k)
      normal!.push(Math.sin(w) * nr, ny, Math.cos(w) * nr)
      shade!.push(s)
    }
  })
  for (let i = 0; i < rings.length - 1; i++)
    for (let a = 0; a < around; a++) {
      const [p, q] = [i * around + a, i * around + ((a + 1) % around)]
      index!.push(p, q, q + around, p, q + around, p + around)
    }
  return shape(index!, { position: [3, position!], normal: [3, normal!], shade: [1, shade!] })
}

/** From where the building is looked at while its trees can be seen: which way the camera stands, and how steeply it looks down. The first one is the usual one. */
const VIEWS = [[-0.34, 0.5], [-0.72, 0.16], [-1.0, 0.2]] as const
/**
 * Trees in loose groups behind the building and beside it: a large one in the middle, smaller ones around it. The same
 * ones for the same building every time, and most of them stay when it only grows a little.
 */
export function treesOf(plan: Plan): { x: number; z: number; high: number; wide: number; turn: number }[] {
  const [x0, z0, x1, z1] = plan.ground
  const rnd = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return s - Math.floor(s)
  }
  const feet = plan.boxes.filter(b => b.level === 0).map(b => b.box)
  const gapTo = (x: number, z: number) => Math.min(...feet.map(b => Math.hypot(Math.max(b[0]! - x, 0, x - b[3]!), Math.max(b[2]! - z, 0, z - b[5]!))))
  /** Does it stand between the viewer and the building? */
  const hides = (x: number, z: number, high: number, wide: number) =>
    VIEWS.some(([turn, tilt]) => {
      const [dx, dz] = [-Math.sin(turn), -Math.cos(turn)]
      const far = high / Math.tan(tilt)
      for (let s = 0; s <= far; s += 2) if (gapTo(x + dx * s, z + dz * s) < wide * 0.5) return true
      return false
    })
  // The ground in front of the building stays empty. depth: how far something is from the viewer.
  const depth = (x: number, z: number) => -Math.sin(VIEWS[0][0]) * x - Math.cos(VIEWS[0][0]) * z
  const depths = feet.flatMap(b => [depth(b[0]!, b[2]!), depth(b[3]!, b[2]!), depth(b[0]!, b[5]!), depth(b[3]!, b[5]!)])
  const front = mix(Math.min(...depths), Math.max(...depths), 0.36)
  /** How far to the right it stands in the usual picture. */
  const aside = (x: number, z: number) => Math.cos(VIEWS[0][0]) * x - Math.sin(VIEWS[0][0]) * z
  const out: { x: number; z: number; high: number; wide: number; turn: number; by: number }[] = []
  const [cell, reach] = [16.5, 27]
  for (let i = Math.floor((x0 - reach) / cell); i <= (x1 + reach) / cell; i++)
    for (let j = Math.floor((z0 - reach) / cell); j <= (z1 + reach) / cell; j++) {
      const like = rnd(i + 9, j + 5)
      if (like > 0.86) continue
      const [mx, mz] = [(i + 0.2 + 0.6 * rnd(i, j)) * cell, (j + 0.2 + 0.6 * rnd(j + 40, i)) * cell]
      const many = 3 + Math.floor(4 * rnd(i + 21, j))
      const first = rnd(j + 3, i + 8) * 6.28
      for (let k = 0; k < many; k++) {
        const r = (a: number) => rnd(i * 7 + k + a, j * 13 + a)
        // Around the first one in turns of the golden angle, so none of them stands in the way of another.
        const [angle, away] = [first + k * 2.4 + 0.5 * r(1), k ? 2.6 * Math.sqrt(k) + 1.6 * r(2) : 0]
        const [x, z] = [mx + Math.sin(angle) * away, mz + Math.cos(angle) * away]
        // A tall one, one of half its size, and what is in between.
        const high = k === 0 ? 8.8 + 3 * r(4) : k === 1 ? 4.6 + 1.4 * r(3) : 6 + 2.2 * r(3)
        const wide = high * (0.6 + 0.12 * r(5))
        const gap = gapTo(x, z)
        if (gap < 2.4 + wide * 0.5 || gap > reach || depth(x, z) < front || hides(x, z, high, wide)) continue
        if (out.some(t => Math.hypot(t.x - x, t.z - z) < 0.42 * (t.wide + wide))) continue
        // Two that would stand one behind the other in the usual picture look like one strange tree.
        const [u, v] = [aside(x, z), depth(x, z)]
        if (out.some(t => Math.abs(aside(t.x, t.z) - u) < 0.36 * (t.wide + wide) && Math.abs(depth(t.x, t.z) - v) * Math.sin(VIEWS[0][1]) < 1.15 * Math.max(t.high, high))) continue
        out.push({ x, z, high, wide, turn: r(6) * 6.28, by: gap / reach + 0.3 * like })
      }
    }
  return out.sort((a, b) => a.by - b.by).slice(0, 90)
}

export class Model {
  readonly scene = new Group()
  readonly glass = new Group()
  /** The floor, which shows the rest of it as a mirror does. */
  readonly ground: Mesh
  readonly fades = new Group()
  private boxes = new Map<string, LiveBox>()
  private roofs = new Map<string, LiveRoof>()
  private boxCopies: Copies<'iLow' | 'iHigh' | 'iTile' | 'iCell' | 'iPane' | 'iMore', 'draw' | 'cast' | 'take'>
  private roofCopies: Copies<'iLow' | 'iHigh' | 'iTile' | 'iCell' | 'iMore' | 'iAlong' | 'iAway', 'draw' | 'cast' | 'take'>
  private glassCopies: Copies<'iLow' | 'iHigh' | 'iMore' | 'iRafters', 'draw'>
  private treeCopies: Copies<'iPlace' | 'iMore', 'draw' | 'cast'>
  /** grown: from the ground to its full size. seen: a tree that would be in the way dissolves where it stands. */
  trees: { x: number; z: number; high: number; wide: number; turn: number; grown: Spring; seen: Spring; leaving: boolean; fits: boolean; old: boolean }[] = []
  private plan: Plan | null = null
  private tileNeeded = true
  private groundSet = false
  /** Whether the ground has the size of this hotel. While an old one leaves, it keeps the size that both need. */
  private grounded = true
  private lay: Board | null = null
  readonly bounds: Bounds = [0, 0, 0, 1, 1, 1]
  /** Shared parts that stand in the way sink into the ground until only their outline is left. */
  private sinks = new Map<string, Spring>()
  /** The storeys of a hotel that is being put up, by their floor. Empty when all of them are open. */
  private storeys: Spring[] = []
  /** The new hotel appears when the old one is gone. late: seconds until then. */
  private coming = 1
  private late = 0
  private changes = 0
  /** How many storeys had to open when this began. */
  private opening = 0
  private low: number | null = null
  /** How much of the whole building is seen: less than 1 while it dissolves for the board, or appears in the place of another hotel. */
  here = 1
  private readonly feet = { uFeet: { value: Array.from({ length: FEET }, () => new Vector4()) }, uFeetWalls: { value: Array.from({ length: FEET }, () => new Vector2()) }, uSite: { value: new Vector4() }, uThin: { value: 0 } }
  private roomsSize: [number, number] = [2, 2]
  roomsAt: [number, number] = [0, 0]
  /** 1 when the trees are shown. */
  green = 1

  constructor(
    private readonly common: Uniforms,
    private readonly light: Daylight,
  ) {
    const more = { uPass: { value: 0 } }
    const again = { uPass: { value: 1 } }
    this.boxCopies = new Copies({ iLow: 4, iHigh: 4, iTile: 4, iCell: 4, iPane: 4, iMore: 4 }, { draw: { from: softBox() }, cast: { from: hardBox(), times: LIGHTS }, take: { from: faceSquares(5) } }, 64)
    this.roofCopies = new Copies({ iLow: 4, iHigh: 4, iTile: 4, iCell: 4, iMore: 4, iAlong: 4, iAway: 4 }, { draw: { from: roofShape() }, cast: { from: roofShell(), times: LIGHTS }, take: { from: faceSquares(4) } }, 24)
    this.glassCopies = new Copies({ iLow: 4, iHigh: 4, iMore: 4, iRafters: 4 }, { draw: { from: glassShape() } }, 8)
    this.treeCopies = new Copies({ iPlace: 4, iMore: 4 }, { draw: { from: treeShape() }, cast: { from: treeShape(true), times: LIGHTS } }, 48)
    const both = { side: 2 as const }
    const see = { transparent: true, depthWrite: false } as const
    const u = common
    const flat = shape([0, 1, 2, 0, 2, 3], { position: [3, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]] })
    const square = faceSquares(1)
    this.scene.add(
      mesh(this.boxCopies.shape.draw, material('box', { ...u, ...more }, BOX_VERTEX, BOX_FRAGMENT), 1),
      mesh(this.roofCopies.shape.draw, material('roof', { ...u, ...more }, ROOF_VERTEX, ROOF_FRAGMENT, both), 2),
      mesh(this.treeCopies.shape.draw, material('tree', { ...u, ...more }, TREE_VERTEX, TREE_FRAGMENT, both), 3),
      (this.ground = mesh(flat, material('ground', { ...u, ...this.feet }, GROUND_VERTEX, GROUND_FRAGMENT), 9)),
    )
    // Floors that fade are drawn twice: first only their depth, so that one never sees their inside.
    this.fades.add(
      mesh(this.boxCopies.shape.draw, material('box depth', { ...u, ...again }, BOX_VERTEX, BOX_FRAGMENT, { transparent: true, colorWrite: false }), 1),
      mesh(this.roofCopies.shape.draw, material('roof depth', { ...u, ...again }, ROOF_VERTEX, ROOF_FRAGMENT, { ...both, transparent: true, colorWrite: false }), 2),
      mesh(this.treeCopies.shape.draw, material('tree depth', { ...u, ...again }, TREE_VERTEX, TREE_FRAGMENT, { ...both, transparent: true, colorWrite: false }), 2),
      mesh(this.boxCopies.shape.draw, material('box fading', { ...u, ...again }, BOX_VERTEX, BOX_FRAGMENT, see), 3),
      mesh(this.roofCopies.shape.draw, material('roof fading', { ...u, ...again }, ROOF_VERTEX, ROOF_FRAGMENT, { ...both, ...see }), 4),
      mesh(this.treeCopies.shape.draw, material('tree fading', { ...u, ...again }, TREE_VERTEX, TREE_FRAGMENT, { ...both, ...see }), 4),
    )
    this.glass.add(mesh(this.glassCopies.shape.draw, material('glass roof', u, GLASS_VERTEX, GLASS_FRAGMENT, { ...both, ...see }), 5))
    light.casters.add(
      mesh(this.boxCopies.shape.cast, light.caster('box shadow', {}, BOX_CAST)),
      mesh(this.roofCopies.shape.cast, light.caster('roof shadow', {}, ROOF_CAST, both)),
      mesh(this.treeCopies.shape.cast, light.caster('tree shadow', {}, TREE_CAST, both)),
    )
    light.takers.add(
      mesh(square, light.taker('ground light', { uGround: common.uGround!, uGroundTile: common.uGroundTile! }, GROUND_TAKE)),
      mesh(this.boxCopies.shape.take, light.taker('box light', {}, BOX_TAKE)),
      mesh(this.roofCopies.shape.take, light.taker('roof light', {}, ROOF_TAKE, ROOF_POINT)),
    )
  }

  /** What is on the screen stays where it is and dissolves. Its names are free for what comes. */
  private leaveBehind(goes: (key: string, wing: string) => boolean) {
    const n = ++this.changes
    for (const list of [this.boxes, this.roofs] as Map<string, LiveBox | LiveRoof>[])
      for (const [key, live] of [...list]) {
        if (live.old || !goes(key, live.part.wing)) continue
        list.delete(key)
        if (!((live.now.at(-1) ?? 0) > 0.01)) continue
        Object.assign(live, { old: true, waits: false })
        live.seen.jump(1)
        live.seen.to = 0
        list.set(`${key} ${n}`, live)
      }
  }

  /** How far a storey has opened, 0 to 1. */
  storey(level: number) {
    return this.storeys[level]?.at ?? 1
  }
  /** How much lower a floor stands because the storeys below it are not open yet. */
  lowered(level: number) {
    let down = 0
    for (let k = 1; k < level && k < this.storeys.length; k++) down += 1 - this.storeys[k]!.at
    return down > 0 ? down * ((this.plan?.step ?? 0) - SLAB) : 0
  }

  /**
   * The new building grows out of the old one, as it stands at this moment: what it does not have dissolves, what it has
   * glides to its new place, and new storeys open under the roof. anew: it is another hotel. The old one dissolves, then
   * the storeys of the new one open from the ground, and the roofs come last.
   */
  load(plan: Plan, instant: boolean, anew = false) {
    const before = this.plan
    const first = !before || instant
    const placed = first || anew
    this.plan = plan
    if (first) {
      this.boxes.clear()
      this.roofs.clear()
      this.storeys = []
      this.coming = 1
      this.late = 0
    } else if (anew) {
      this.leaveBehind(() => true)
      this.storeys = Array.from({ length: plan.floors + 1 }, () => new Spring(0))
      this.coming = 0
      this.late = 0.16
    } else {
      if (plan.floors > before.floors || this.storeys.length) this.storeys = Array.from({ length: plan.floors + 1 }, (_, k) => this.storeys[k] ?? new Spring(k > before.floors ? 0 : 1))
      // A shared part that stands somewhere else now does not slide there through all the others.
      const keys = new Set([...plan.boxes, ...plan.roofs].map(p => p.key))
      const feet = new Map(plan.boxes.filter(b => FOOT.test(b.key)).map(b => [b.wing, b.box]))
      const moved = new Set<string>()
      for (const b of this.boxes.values()) {
        const [to, at] = [feet.get(b.part.wing), b.at.at]
        if (b.old || !b.part.shared || !to || !FOOT.test(b.part.key)) continue
        const over = (k: number) => Math.max(0, Math.min(to[k + 3]!, at[k + 3]!) - Math.max(to[k]!, at[k]!))
        const size = (v: ArrayLike<number>) => (v[3]! - v[0]!) * (v[5]! - v[2]!)
        if (over(0) * over(2) < 0.4 * Math.min(size(to), size(at))) moved.add(b.part.wing)
      }
      this.leaveBehind((key, wing) => moved.has(wing) || !keys.has(key))
    }
    this.opening = this.storeys.filter(s => s.at < 1).length
    if (placed) this.sinks.clear()
    // How every wing stands now, before anything is sent somewhere else.
    const now = new Map<string, Wing>()
    for (const b of this.boxes.values()) {
      b.was = b.part.level
      if (b.old) continue
      const w = now.get(b.part.wing) ?? { foot: null, line: 0, rise: 0 }
      now.set(b.part.wing, w)
      if (FOOT.test(b.part.key)) w.foot = { at: b.at.at.slice(), speed: b.at.speed.slice() }
      if (!b.part.roof && b.at.at[4]! >= w.line) [w.line, w.rise] = [b.at.at[4]!, b.at.speed[4]!]
    }
    for (const r of this.roofs.values()) r.was = r.part.level
    const next = new Map<string, { foot: number[]; line: number }>()
    for (const b of plan.boxes) {
      const w = next.get(b.wing) ?? { foot: b.box, line: 0 }
      next.set(b.wing, w)
      if (FOOT.test(b.key)) w.foot = b.box
      if (!b.roof) w.line = Math.max(w.line, b.box[4]!)
    }

    /** Where a new part starts. x and z: which of its numbers lie along x and along z. up: its heights. height: where they start in a wing that was there before. */
    const birth = (box: number[], wing: string, x: number[], z: number[], up: number[], height: (v: number, w: Wing) => number) => {
      const at = new Springs(box)
      const w = now.get(wing)
      if (placed || !w?.foot) return at
      // The same place in the wing as it is now, moving along with it.
      const to = next.get(wing)!
      for (const [list, k] of [[x, 0], [z, 2]] as const)
        for (const i of list) {
          const share = (box[i]! - to.foot[k]!) / (to.foot[k + 3]! - to.foot[k]!)
          at.at[i] = mix(w.foot.at[k]!, w.foot.at[k + 3]!, share)
          at.speed[i] = mix(w.foot.speed[k]!, w.foot.speed[k + 3]!, share)
        }
      for (const i of up) {
        at.at[i] = height(box[i]!, w)
        at.speed[i] = at.at[i] === box[i] ? 0 : w.rise
      }
      return at
    }

    for (const part of plan.boxes) {
      const live = this.boxes.get(part.key)
      if (live) {
        live.part = part
        live.at.to.set(part.box)
        if (!live.waits) live.seen.to = 1
        continue
      }
      const line = next.get(part.wing)!.line
      const stood = !placed && !!now.get(part.wing)?.foot
      const storey = !placed && !part.roof && part.level > before!.floors
      // Dormers wait inside the roof. Walls unfold from the top of the wing.
      const at = birth(part.box, part.wing, [0, 3], [2, 5], [1, 4], (v, w) => (storey ? v : part.roof ? v - line + w.line - (DORMER.test(part.key) ? HIDE : 0) : Math.min(v, w.line)))
      // A new wing unfolds from the ground, and what is light comes when its walls stand.
      const waits = !first && !stood && (part.roof || part.light)
      if (!placed && !stood && !waits) for (const i of [1, 4]) at.at[i] = 0
      const seen = new Spring(waits || (stood && (part.tray || (part.light && !DORMER.test(part.key)))) ? 0 : 1)
      seen.to = waits ? 0 : 1
      this.boxes.set(part.key, { part, at, seen, was: null, old: false, waits, now: [], open: new Spring(1), panes: part.panes, only: part.only, tile: [0, 0, 0, 0], cell: [2, 2, 2] })
    }
    for (const part of plan.roofs) {
      const live = this.roofs.get(part.key)
      if (live) {
        live.part = part
        live.at.to.set(part.box)
        if (!live.waits) live.seen.to = 1
        continue
      }
      const line = next.get(part.wing)!.line
      const stood = !placed && !!now.get(part.wing)?.foot
      const at = birth(part.box, part.wing, [0, 2], [1, 3], [4], (v, w) => v - line + w.line - (part.dormer ? HIDE : 0))
      // Another roof on walls that stand rises from flat.
      if (stood && !part.dormer) at.at[5] = 0
      const waits = !first && !stood
      const seen = new Spring(waits || (stood && part.glass) ? 0 : 1)
      seen.to = waits ? 0 : 1
      this.roofs.set(part.key, { part, at, seen, was: null, old: false, waits, lands: waits, now: [], tile: [0, 0], cell: [2, 2, 2, 2] })
    }
    const trees = treesOf(plan)
    if (first) this.trees = []
    for (const t of this.trees) {
      // One that is fading already belongs to a hotel before the last one. It goes, whatever stands in its place now.
      if (t.old) continue
      const again = anew ? -1 : trees.findIndex(n => Math.hypot(n.x - t.x, n.z - t.z) < 0.5)
      t.leaving = again < 0
      if (anew) t.old = true
      if (again >= 0) trees.splice(again, 1)
      // Whether it fits into the picture is decided anew, with the camera of this hotel.
      t.fits = true
    }
    for (const n of trees) this.trees.push({ ...n, grown: new Spring(first ? 1 : 0), seen: new Spring(this.green), leaving: false, fits: true, old: false })
    this.tileNeeded = true
    this.grounded = false
  }

  /**
   * The floors stand at other heights now, because there are more or fewer of them, or because new storeys are still
   * closed. Everything that was there stays where it was drawn, and glides from there. Call it right after load.
   */
  hold(before: Pick<Levels, 'lift' | 'away'>, now: Pick<Levels, 'lift' | 'away'>, floors: number) {
    const raised = (l: Pick<Levels, 'lift' | 'away'>, level: number, shared: boolean) => {
      const k = Math.min(level, l.lift.length - 1)
      return level < 1 ? 0 : l.lift[k]! + (shared ? 0 : l.away[k]!)
    }
    const tops = new Map<string, number>()
    for (const r of this.roofs.values()) {
      if (r.old || r.was === null) continue
      r.at.at[4]! += raised(before, r.was, r.part.shared) - raised(now, r.part.level, r.part.shared)
      if (!r.part.dormer) tops.set(r.part.wing, r.at.at[4]! + raised(now, r.part.level, r.part.shared))
    }
    for (const b of this.boxes.values()) {
      if (b.old) continue
      const { level, shared, wing, roof } = b.part
      let d = 0
      if (b.was !== null) d = raised(before, b.was, shared) - raised(now, level, shared)
      // New storeys start right under the roof.
      else if (!roof && level > floors && tops.has(wing)) d = tops.get(wing)! - levelY(this.plan!, floors + 1) - raised(now, floors + 1, shared)
      b.at.at[1]! += d
      b.at.at[4]! += d
    }
  }

  /** The ground that keeps light. board: how large the board can get, so that the piece of ground never has to change on the way. exact: not a little larger than needed, as it may be left over from before. */
  setGround(board: Board | null, exact = false) {
    const plan = this.plan
    this.lay = board
    if (!plan) return
    const [x0, z0, x1, z1] = plan.ground
    const reach = 14 + Math.min(70, plan.high * 1.25)
    const box = [x0 - reach, z0 - reach, x1 + reach, z1 + reach]
    if (board) {
      const [a, b, c, d] = board.area
      box[0] = Math.min(box[0]!, a - 12)
      box[1] = Math.min(box[1]!, b - 12)
      box[2] = Math.max(box[2]!, c + 12)
      box[3] = Math.max(box[3]!, d + 12)
    }
    // While a window is being resized the board changes all the time. The ground only follows when it has to.
    const now = (this.common.uGround!.value as Vector4).toArray()
    const area = (b: readonly number[]) => (b[2]! - b[0]!) * (b[3]! - b[1]!)
    const holds = box.every((v, i) => (i < 2 ? now[i]! <= v + 0.5 : now[i]! >= v - 0.5))
    if (this.groundSet && !exact && holds && area(now) < area(box) * 1.5) return
    this.groundSet = true
    const next = box.map((v, i) => Math.round(v + (i < 2 ? -3 : 3)))
    if (next.every((v, i) => v === now[i])) return
    ;(this.common.uGround!.value as Vector4).fromArray(next)
    this.tileNeeded = true
  }

  /** Gives every surface its place in the light map, as large as possible. */
  private tile() {
    this.tileNeeded = false
    const { light } = this
    const ground = (this.common.uGround!.value as Vector4).toArray()
    const [gw, gh] = [ground[2]! - ground[0]!, ground[3]! - ground[1]!]
    const boxes = [...this.boxes.values()]
    const roofs = [...this.roofs.values()].filter(r => !r.part.glass)
    const size = (metres: number, per: number, most = 400) => Math.max(2, Math.min(most, Math.round(metres * per) + 1))
    let per = 6.5
    for (let round = 0; round < 40; round++, per *= 0.88) {
      const share = Math.min(0.62, 0.35 + round * 0.02)
      const g = Math.min(5.2, Math.sqrt((light.width * light.height * share) / (gw * gh)), light.width / gw, light.height / gh)
      const groundCell: [number, number] = [Math.floor(gw * g), Math.floor(gh * g)]
      const sizes: [number, number][] = [groundCell, this.roomsSize]
      for (const b of boxes) {
        const t = b.at.to
        const [x, y, z] = [t[3]! - t[0]!, t[4]! - t[1]!, t[5]! - t[2]!]
        const small = Math.max(x, z) < 6 ? 0.75 : 1
        b.cell = [size(x, per * small), size(y, per * small, 60), size(z, per * small)]
        sizes.push([b.cell[0]!, b.cell[2]!], [2 * (b.cell[0]! + b.cell[2]!), b.cell[1]!])
      }
      for (const r of roofs) {
        const t = r.at.to
        const [x, z] = [t[2]! - t[0]!, t[3]! - t[1]!]
        const [long, wide] = r.part.ridge === 'x' ? [x, z] : [z, x]
        const p = r.part.dormer ? per * 0.6 : per * 0.8
        r.cell = [size(long, p), size(Math.hypot(wide / 2, t[5]!), p), size(wide, p), size(t[5]!, p)]
        sizes.push([2 * r.cell[0]! + 2 * r.cell[2]!, Math.max(r.cell[1]!, r.cell[3]!)])
      }
      if (sizes.some(s => s[0] > light.width || s[1] > light.height)) continue
      const places = pack(sizes, light.width, light.height)
      if (!places) continue
      ;(this.common.uGroundTile!.value as Vector4).set(...places[0]!, ...groundCell)
      this.roomsAt = places[1]!
      let i = 2
      for (const b of boxes) b.tile = [...places[i++]!, ...places[i++]!]
      for (const r of roofs) r.tile = [...places[i++]!]
      return
    }
  }

  /** Space in the light map for the tops of this many rooms. */
  reserve(count: number) {
    const size = roomTile(Math.ceil(count * 1.25) + 8)
    if (size[1] !== this.roomsSize[1]) {
      this.roomsSize = size
      this.tileNeeded = true
    }
  }
  /** Shared parts that are higher than this have to go. null: all may stand. */
  clear(above: number | null) {
    this.low = above
  }
  private topOf(wing: string) {
    let top = 0
    for (const b of this.boxes.values()) if (b.part.wing === wing && !b.old) top = Math.max(top, b.at.at[4]!)
    for (const r of this.roofs.values()) if (r.part.wing === wing && !r.old) top = Math.max(top, r.at.at[4]! + r.at.at[5]!)
    return top
  }
  private sinking(dt: number) {
    let moving = false
    const seen = new Set<string>()
    for (const b of this.boxes.values()) {
      const wing = b.part.wing
      if (!b.part.shared || b.old || seen.has(wing)) continue
      seen.add(wing)
      let s = this.sinks.get(wing)
      const to = this.low !== null && (this.topOf(wing) > this.low + 0.5 || b.part.make === Make.champagne) ? 1 : 0
      if (!s) this.sinks.set(wing, (s = new Spring(to)))
      s.to = to
      if (s.step(dt, 4.4 + (seen.size % 3) * 0.5, 5e-4)) moving = true
    }
    for (const wing of this.sinks.keys()) if (!seen.has(wing)) this.sinks.delete(wing)
    return moving
  }

  /** Moves everything on. Returns false when nothing moves any more. */
  step(dt: number, pace = PACE): boolean {
    let moving = this.sinking(dt)
    if (this.rising(dt)) moving = true
    let [leaving, gone] = [false, false]
    /** Whether the walls below a waiting roof stand and are solid. Before that, one would look through both of them at the ground. */
    const stands = (wing: string, level: number) => {
      if (this.coming < 1 || this.storey(level) < 0.55) return false
      let [high, to] = [0, 0]
      for (const b of this.boxes.values()) if (b.part.wing === wing && !b.old && !b.part.roof && !b.part.light) [high, to] = [Math.max(high, b.at.at[4]!), Math.max(to, b.at.to[4]!)]
      return high >= to * 0.7
    }
    for (const [key, b] of this.boxes) {
      if (b.old) {
        if (b.seen.step(dt, LEAVE, 4e-3)) leaving = true
        else gone = this.boxes.delete(key)
        moving = true
        continue
      }
      if (b.waits) {
        moving = true
        if (stands(b.part.wing, b.part.roof ? b.part.level - 1 : b.part.level)) [b.waits, b.seen.to] = [false, 1]
      }
      const go = [b.at.step(dt, pace, 1e-3), b.seen.step(dt, 7, 2e-3)].some(Boolean)
      const same = b.panes.every((v, i) => v === b.part.panes[i]) && b.only === b.part.only
      b.open.to = same ? 1 : 0
      const turn = b.open.step(dt, 9, 2e-3)
      if (!same && b.open.at < 0.03) {
        b.panes = b.part.panes
        b.only = b.part.only
      }
      if (go || turn || !same) moving = true
    }
    for (const [key, r] of this.roofs) {
      if (r.old) {
        if (r.seen.step(dt, LEAVE, 4e-3)) leaving = true
        else gone = this.roofs.delete(key)
        moving = true
        continue
      }
      if (r.waits) {
        moving = true
        if (stands(r.part.wing, r.part.level - 1)) [r.waits, r.seen.to] = [false, 1]
      }
      if ([r.at.step(dt, pace, 1e-3), r.seen.step(dt, 7, 2e-3)].some(Boolean)) moving = true
      else r.lands = false
    }
    // What has left makes room: now the light of the others is as fine as in a hotel that was never anything else, and the ground has its own size.
    if (gone && !leaving) this.tileNeeded = true
    if (!this.grounded && !leaving) {
      this.grounded = true
      this.setGround(this.lay, true)
    }
    let k = 0
    for (const t of this.trees) {
      if (t.old) {
        if (!t.seen.step(dt, LEAVE, 4e-3) && t.seen.at === 0) t.grown.jump(0)
        t.seen.to = 0
        moving = true
        continue
      }
      // Trees grow when the walls of a new hotel stand.
      t.grown.to = t.leaving || this.storey(1) < 0.5 ? 0 : 1
      t.seen.to = t.fits ? this.green : 0
      if (t.grown.step(dt, 3.4 + (k++ % 5) * 0.5, 2e-3)) moving = true
      // They are gone quickly, and take their time to come back.
      if (t.seen.step(dt, t.seen.to ? 6 : 17, 4e-3)) moving = true
    }
    const left = this.trees.filter(t => !(t.leaving && t.grown.at === 0))
    if (left.length !== this.trees.length) {
      this.trees = left
      moving = true
    }
    return moving
  }

  /** One storey opens after the other. The whole building takes about a second, however many it has. */
  private rising(dt: number) {
    if (this.late > 0) {
      this.late -= dt
      return true
    }
    if (!this.storeys.length) return false
    let moving = this.coming < 1
    this.coming = Math.min(1, this.coming + dt / 0.13)
    const q = 5 / Math.max(1, this.opening)
    const next = 1 - (1 + q) * Math.exp(-q)
    this.storeys.forEach((s, k) => {
      if (s.to < 1 && this.coming > 0.6 && (k < 2 || this.storeys[k - 1]!.at > next)) s.to = 1
      if (s.step(dt, STOREY, 1e-3) || s.to < 1) moving = true
    })
    if (!moving) this.storeys = []
    return moving
  }

  /** A floor's slab for the rooms that stand on it: x0 y0 z0 x1 y1 z1, now, how fast it moves, and where it goes. */
  slab(wing: string, floor: number): Springs | null {
    return this.boxes.get(`${wing}/${floor}/slab`)?.at ?? null
  }

  /** Writes everything for the graphics card. */
  write(levels: Levels, board: LiveBoard) {
    if (this.tileNeeded) {
      this.tile()
      this.light.forget()
    }
    const plan = this.plan
    if (!plan) return
    const last = levels.lift.length - 1
    const bounds: Bounds = [Infinity, 0, Infinity, -Infinity, 1, -Infinity]
    const grow = (x0: number, z0: number, x1: number, y1: number, z1: number) => {
      if (y1 < 0.02) return
      bounds[0] = Math.min(bounds[0], x0)
      bounds[2] = Math.min(bounds[2], z0)
      bounds[3] = Math.max(bounds[3], x1)
      bounds[4] = Math.max(bounds[4], y1)
      bounds[5] = Math.max(bounds[5], z1)
    }
    const all = levels.board
    // For the board the whole building dissolves, before the first room leaves it.
    const here = (this.here = (1 - ease(0, GONE, all)) * ease(0, 1, this.coming))
    let fading = false
    const shown = (fade: number) => {
      if (fade < 0.999 && fade > 0.004) fading = true
      return fade
    }
    /** A shared part that is in the way: first everything light dissolves, roofs, glass and posts, then its walls sink. Nothing is ever seen lying on the ground. */
    const partings = new Map<string, { down: number; light: number }>()
    const parting = (wing: string) => {
      let p = partings.get(wing)
      if (!p) {
        const s = this.sinks.get(wing)?.at ?? 0
        partings.set(wing, (p = s > 0 ? { down: glide((s - 0.2) / 0.8) * (this.topOf(wing) + levels.lift[last]! + 0.6), light: 1 - ease(0, 0.3, s) } : { down: 0, light: 1 }))
      }
      return p
    }
    const laid = new Set<number>()
    /** The foot of every part, how high its walls are now, and how much of them is seen. */
    const feet = new Map<string, { at: [number, number, number, number]; high: number; seen: number }>()
    const footOf = (b: LiveBox) => {
      const key = b.part.wing + (b.old ? ' old' : '')
      let f = feet.get(key)
      if (!f) feet.set(key, (f = { at: [0, 0, 0, 0], high: 0, seen: 0 }))
      return f
    }
    {
      const { data } = this.boxCopies
      const list = [...this.boxes.values()]
      this.boxCopies.fit(list.length)
      list.forEach((b, i) => {
        const p = b.part
        const a = b.old ? b.now : b.at.at
        const level = Math.min(p.level, last)
        let [x0, y0, z0, x1, y1, z1] = [a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, a[5]!]
        let fade = 1
        const lift = levels.lift[level]!
        const tall = levels.tall[level]!
        if (tall < 1 && !b.old && !p.roof && p.level > 0) {
          // A storey that is still opening: everything between its floor and the next one is lower.
          const foot = levelY(plan, p.level) + SLAB
          const room = plan.step - SLAB
          const low = (y: number) => (y <= foot ? y : y - Math.min(y - foot, room) * (1 - tall))
          ;[y0, y1] = [low(y0), low(y1)]
        }
        if (b.old) fade = a[6]! * rest(b.seen.at)
        else if (p.level > 0 && p.shared) {
          const w = parting(p.wing)
          y0 += lift - w.down
          y1 += lift - w.down
          if (p.light) fade = w.light
        } else if (p.level > 0) {
          const d = lift + levels.away[level]!
          y0 += d
          y1 += d
          fade = levels.fade[level]! * (p.roof ? levels.roof : 1)
        }
        if (!b.old) fade *= clamp(b.seen.at) * here
        // Once the building is gone, one floor of it is used for the tray of its rooms. A floor without rooms has none.
        const tray = p.tray && all > GONE && !b.old && !laid.has(p.tray) ? board.tray(p.tray, all) : null
        if (tray) {
          laid.add(p.tray)
          ;[x0, z0, x1, z1] = tray
          ;[y0, y1, fade] = [TOP - 0.32 - tray[4], TOP - 0.02 - tray[4], 1]
        }
        shown(fade)
        if (!b.old) b.now = [x0, y0, z0, x1, y1, z1, fade]
        data.iLow.set([x0, y0, z0, p.round], i * 4)
        data.iHigh.set([x1, y1, z1, p.level], i * 4)
        data.iTile.set(b.tile, i * 4)
        data.iCell.set([b.cell[0]!, b.cell[1]!, b.cell[2]!, p.make], i * 4)
        data.iPane.set([...b.panes, b.only], i * 4)
        data.iMore.set([fade, clamp(b.open.at), p.make === Make.plinth ? 0.6 : 1, 0], i * 4)
        if (fade > 0.01) grow(x0, z0, x1, y1, z1)
        if (p.level === 0) Object.assign(footOf(b), { at: [x0, z0, x1, z1], seen: fade })
        else if (!p.roof && !p.light && fade > 0.004 && y0 < y1 && !tray) footOf(b).high = Math.max(footOf(b).high, y1)
      })
      this.boxCopies.send()
    }
    // The largest parts are the ones that matter, should there ever be too many.
    const stand = [...feet.values()].filter(f => f.seen > 0.004).sort((a, b) => (b.at[2] - b.at[0]) * (b.at[3] - b.at[1]) - (a.at[2] - a.at[0]) * (a.at[3] - a.at[1]))
    for (let i = 0; i < FEET; i++) {
      const f = stand[i]
      this.feet.uFeetWalls.value[i]!.set(f?.high ?? 0, f ? clamp(f.seen) : 0)
      if (f) this.feet.uFeet.value[i]!.set(...f.at)
    }
    const side = (k: 0 | 1 | 2 | 3) => stand.map(f => f.at[k])
    this.feet.uSite.value.set(Math.min(...side(0)), Math.min(...side(1)), Math.max(...side(2)), Math.max(...side(3)))
    if (!stand.length) this.feet.uSite.value.set(0, 0, 0, 0)
    this.feet.uThin.value = stand.some(f => f.seen < 0.998) ? 1 : 0
    // Which wings shine on the ground at night.
    const lit = this.common.uWingLit!.value as number[]
    lit.fill(0)
    let wing = 0
    for (const b of this.boxes.values()) {
      if (!b.part.shared || b.part.level !== 1 || b.part.panes[0] === 0 || wing >= WINGS) continue
      const a = b.at.at
      ;(this.common.uWings!.value as Vector4[])[wing]!.set(a[0]!, a[2]!, a[3]!, a[5]!)
      lit[wing++] = b.old ? b.now[6]! * rest(b.seen.at) : clamp(a[4]! / 2) * (1 - (this.sinks.get(b.part.wing)?.at ?? 0)) * here * this.storey(1)
    }
    const roofs = [...this.roofs.values()]
    const write = (list: LiveRoof[], copies: { data: { iLow: Float32Array; iHigh: Float32Array; iMore: Float32Array } }, each?: (r: LiveRoof, i: number) => void) =>
      list.forEach((r, i) => {
        const p = r.part
        const a = r.old ? r.now : r.at.at
        const level = Math.min(p.level, last)
        let y = a[4]! + (r.old ? 0 : levels.lift[level]! + (r.lands ? 1.6 * (1 - clamp(r.seen.at)) : 0))
        let fade = 1
        if (r.old) fade = a[8]! * rest(r.seen.at)
        else if (p.shared) {
          const w = parting(p.wing)
          y -= w.down
          // The glass over a pool is a lid as well.
          fade = p.glass ? Math.min(w.light, levels.roof) : w.light
        } else {
          y += levels.away[level]!
          fade = levels.fade[level]! * levels.roof
        }
        if (!r.old) {
          fade *= clamp(r.seen.at) * here
          r.now = [a[0]!, a[1]!, a[2]!, a[3]!, y, a[5]!, a[6]!, a[7]!, fade]
        }
        shown(fade)
        const { data } = copies
        data.iLow.set([a[0]!, a[1]!, y, p.ridge === 'x' ? 0 : 1], i * 4)
        data.iHigh.set([a[2]!, a[3]!, a[5]!, p.level], i * 4)
        data.iMore.set([fade, p.dormer ? 0 : 1, a[6]!, a[7]!], i * 4)
        each?.(r, i)
        if (fade > 0.01 && !p.glass) grow(a[0]!, a[1]!, a[2]!, y + a[5]! + 0.2, a[3]!)
      })
    const solid = roofs.filter(r => !r.part.glass)
    const clear = roofs.filter(r => r.part.glass)
    this.roofCopies.fit(solid.length)
    write(solid, this.roofCopies, (r, i) => {
      const { iTile, iCell, iAlong, iAway } = this.roofCopies.data
      iTile.set([r.tile[0]!, r.tile[1]!, 0, 0], i * 4)
      iCell.set(r.cell, i * 4)
      const d = r.part.dormers
      const start = r.part.box[r.part.ridge === 'x' ? 0 : 1]!
      // They come out of the roof, and their shadow with them.
      const house = d && !r.old ? this.boxes.get(`${r.part.wing}/dormer0`) : undefined
      const out = house ? clamp(1 - (house.at.to[4]! - house.at.at[4]!) / HIDE) * clamp(house.seen.at) : 0
      iAlong.set(d ? [d.first - start, d.apart, d.half, d.count] : [0, 1, 0, 1], i * 4)
      iAway.set(d ? [d.face, d.eave, d.back, d.side * out] : [0, 0, 0, 0], i * 4)
    })
    this.roofCopies.send()
    this.glassCopies.fit(clear.length)
    write(clear, this.glassCopies, (r, i) => this.glassCopies.data.iRafters.set([...r.part.rafters, r.part.shared ? 0 : 1], i * 4))
    this.glassCopies.send()

    this.treeCopies.fit(this.trees.length)
    this.trees.forEach((t, i) => {
      const fade = shown(t.old ? rest(t.seen.at) : clamp(t.seen.at) * here)
      this.treeCopies.data.iPlace.set([t.x, t.z, t.high, t.wide], i * 4)
      this.treeCopies.data.iMore.set([clamp(t.grown.at), t.turn, fade, 0], i * 4)
      if (t.grown.at > 0.01 && fade > 0.01) grow(t.x - t.wide / 2, t.z - t.wide / 2, t.x + t.wide / 2, t.high * t.grown.at, t.z + t.wide / 2)
    })
    this.treeCopies.send()
    if (bounds[0] === Infinity) bounds.splice(0, 6, -1, 0, -1, 1, 1, 1)
    for (let i = 0; i < 6; i++) this.bounds[i] = bounds[i]!
    for (const m of this.fades.children) m.visible = fading
  }

  /** Everything arrives at once. */
  settle() {
    this.storeys = []
    this.coming = 1
    this.late = 0
    for (const [key, b] of this.boxes) {
      if (b.waits) [b.waits, b.seen.to] = [false, 1]
      b.at.jump()
      b.seen.jump()
      b.panes = b.part.panes
      b.only = b.part.only
      b.open.jump(1)
      if (b.old) this.boxes.delete(key)
    }
    for (const [key, r] of this.roofs) {
      if (r.waits) [r.waits, r.seen.to] = [false, 1]
      r.lands = false
      r.at.jump()
      r.seen.jump()
      if (r.old) this.roofs.delete(key)
    }
    this.trees = this.trees.filter(t => !t.leaving)
    for (const t of this.trees) {
      t.grown.jump(1)
      t.seen.jump(t.fits ? this.green : 0)
    }
    this.sinking(1000)
    for (const s of this.sinks.values()) s.jump()
  }
  /** Remembers how everything stands. The answer puts it back. */
  freeze(): () => void {
    const boxes = [...this.boxes].map(([key, b]) => ({ key, b, at: b.at.at.slice(), speed: b.at.speed.slice(), open: [b.open.at, b.open.to, b.open.speed] as const, seen: [b.seen.at, b.seen.to, b.seen.speed] as const, panes: b.panes, only: b.only, waits: b.waits }))
    const roofs = [...this.roofs].map(([key, r]) => ({ key, r, at: r.at.at.slice(), speed: r.at.speed.slice(), seen: [r.seen.at, r.seen.to, r.seen.speed] as const, waits: r.waits, lands: r.lands }))
    const trees = this.trees.map(t => ({ t, grown: { at: t.grown.at, speed: t.grown.speed }, seen: { at: t.seen.at, speed: t.seen.speed } }))
    const sinks = [...this.sinks].map(([wing, s]) => ({ wing, at: s.at, to: s.to, speed: s.speed }))
    const { low, green, storeys, coming, late } = this
    return () => {
      Object.assign(this, { storeys, coming, late })
      this.boxes = new Map(boxes.map(({ key, b, at, speed, open, seen, panes, only, waits }) => {
        b.at.at.set(at)
        b.at.speed.set(speed)
        Object.assign(b.open, { at: open[0], to: open[1], speed: open[2] })
        Object.assign(b.seen, { at: seen[0], to: seen[1], speed: seen[2] })
        return [key, Object.assign(b, { panes, only, waits })]
      }))
      this.roofs = new Map(roofs.map(({ key, r, at, speed, seen, waits, lands }) => {
        r.at.at.set(at)
        r.at.speed.set(speed)
        Object.assign(r.seen, { at: seen[0], to: seen[1], speed: seen[2] })
        return [key, Object.assign(r, { waits, lands })]
      }))
      this.trees = trees.map(({ t, grown, seen }) => (Object.assign(t.grown, grown), Object.assign(t.seen, seen), t))
      this.sinks = new Map(sinks.map(({ wing, at, to, speed }) => [wing, Object.assign(new Spring(at), { to, speed })]))
      this.low = low
      this.green = green
      this.tileNeeded = true
    }
  }

  /** All boxes that can be seen, as they were drawn last. */
  eachSolid(fn: (low: [number, number, number], high: [number, number, number], level: number) => void) {
    const { iLow, iHigh, iMore } = this.boxCopies.data
    for (let i = 0; i < this.boxCopies.count * 4; i += 4) if (iMore[i]! > 0.4) fn([iLow[i]!, iLow[i + 1]!, iLow[i + 2]!], [iHigh[i]!, iHigh[i + 1]!, iHigh[i + 2]!], iHigh[i + 3]!)
  }
  eachRoof(fn: (ridge: 'x' | 'z', box: [number, number, number, number, number, number, number, number], level: number) => void) {
    const { iLow, iHigh, iMore } = this.roofCopies.data
    for (let i = 0; i < this.roofCopies.count * 4; i += 4) if (iMore[i]! > 0.4) fn(iLow[i + 3]! < 0.5 ? 'x' : 'z', [iLow[i]!, iLow[i + 1]!, iHigh[i]!, iHigh[i + 1]!, iLow[i + 2]!, iHigh[i + 2]!, iMore[i + 2]!, iMore[i + 3]!], iHigh[i + 3]!)
  }

  dispose() {
    this.boxCopies.dispose()
    this.roofCopies.dispose()
    this.glassCopies.dispose()
    this.treeCopies.dispose()
  }
}
