// Shader code that all materials share. Everything is lit by the same daylight, so that all of it looks as if it were made of the same stuff.
// Light is measured against open ground: open ground in full daylight is exactly 1, so it has exactly the colour of the page.

/** Shared wings whose light is followed, at most. */
export const WINGS = 6

export const COMMON = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
uniform sampler2D uLight;
uniform vec2 uLightSize;
uniform sampler2D uGlow;
uniform vec4 uGlowArea;
uniform vec2 uGlowGrid;
uniform vec3 uSunDir;
uniform vec3 uSunE;
uniform vec3 uSkyE;
uniform vec3 uGroundE;
uniform vec3 uPlaster;
uniform vec3 uChampagne;
uniform vec3 uBack;
uniform float uLamp;
uniform vec4 uWings[${WINGS}];
uniform float uWingLit[${WINGS}];
uniform float uQuiet;
uniform float uTime;
uniform float uStir;
uniform float uGrain;

float sq(float x) { return x * x; }
vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 display(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
/* Bright light rolls off softly instead of being cut. When the sun is low and golden, white walls keep some of its colour. */
vec3 film(vec3 c) {
  vec3 white = min(c, 0.82) + 0.18 * (1.0 - exp(-max(c - 0.82, 0.0) / 0.18));
  float m = max(c.r, max(c.g, c.b));
  vec3 gold = c * (min(m, 0.82) + 0.18 * (1.0 - exp(-max(m - 0.82, 0.0) / 0.18))) / max(m, 1e-4);
  return mix(white, gold, 0.75 * smoothstep(0.10, 0.23, (uSunE.r - uSunE.b) / max(uSunE.r, 0.2)));
}
/* The same for coloured things: brighter light must not change their colour. */
vec3 keep(vec3 c) { float m = max(c.r, max(c.g, c.b)), over = max(m - 0.70, 0.0); return c * (min(m, 0.70) + 0.28 * (1.0 - exp(-over / 0.28))) / max(m, 1e-4); }
float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/* A grain of less than one step of 8 bits hides the steps in soft shadows. */
vec3 paint(vec3 c, float k) {
  vec2 p = gl_FragCoord.xy + uGrain;
  return display(film(c)) + (grain(p) + grain(p + 17.31) - 1.0) * k / 255.0;
}

/* White things all around pass some sunlight on. So a shadow is lighter than the sky alone would make it, and it has the lilac grey of the page. */
vec3 passed(float open) { return vec3(0.55, 0.43, 0.44) * (0.75 + 0.25 * open); }
vec3 reach(float sun, float open) { return mix(passed(open), vec3(1.0), sun); }
/* Daylight on a surface. open: how much of the sky it sees. sun: how much of the sun. */
vec3 daylight(vec3 n, float open, float sun) {
  float up = n.y * 0.5 + 0.5;
  /* Nothing white is ever black: some light finds its way into every corner. */
  open = 0.08 + 0.92 * open;
  float face = max(dot(n, uSunDir), 0.0) / uSunDir.y;
  /* What is turned away from the sun gets this light as well. Without it, champagne would turn grey in the blue light of the sky. */
  /* A wall in its own shade gets light back from the bright ground and the walls in front of it. */
  vec3 direct = uSunE * (min(face, 1.05) * reach(sun, open) + (1.0 - min(face, 1.0)) * (0.55 * up * up * passed(open) + 0.19 * (1.0 - abs(n.y))));
  /* White walls pass light on. */
  vec3 soft = open / (1.0 - vec3(0.86, 0.835, 0.835) * (1.0 - open));
  float side = 1.0 + 0.14 * dot(n.xz, normalize(uSunDir.xz + 1e-4)) * (1.0 - abs(n.y));
  return direct + uSkyE * up * side * soft + uGroundE * (1.0 - up) * 0.78 * (0.35 + 0.65 * open);
}
vec3 baked(vec2 tile) { vec4 l = texture(uLight, tile); return vec3(clamp(l.r / max(l.g, 1e-3), 0.0, 1.0), clamp(l.b, 0.0, 1.0), l.a); }

/* Coloured light that the rooms of one floor leave around them. */
vec3 glowAt(vec3 p, float level) {
  vec2 q = (p.xz - uGlowArea.xy) * uGlowArea.zw;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.06), q) * smoothstep(vec2(1.0), vec2(0.94), q);
  float k = max(level - 1.0, 0.0);
  vec2 cell = vec2(mod(k, uGlowGrid.x), floor(k / uGlowGrid.x));
  return texture(uGlow, (cell + clamp(q, 0.01, 0.99)) / uGlowGrid).rgb * edge.x * edge.y;
}

/* At night the windows of the shared wings shine on the ground in front of them. */
vec3 spill(vec3 p) {
  if (uLamp < 0.004) return vec3(0.0);
  float s = 0.0;
  for (int i = 0; i < ${WINGS}; i++) {
    if (uWingLit[i] < 0.004) continue;
    float l = length(max(max(uWings[i].xy - p.xz, p.xz - uWings[i].zw), 0.0));
    s = max(s, uWingLit[i] * exp(-l * 0.44) * smoothstep(11.0, 3.0, l));
  }
  return vec3(1.0, 0.66, 0.38) * 0.44 * s * uLamp;
}

/* What glass and metal see: a pale sky with one large soft window, and the ground. */
vec3 around(vec3 d) {
  vec3 c = mix(uBack * 0.86, mix(uBack * 1.12, vec3(0.97, 0.98, 1.02), 0.7), smoothstep(-0.25, 0.65, d.y));
  float w = max(dot(d, uSunDir), 0.0);
  return c * uQuiet + uSunE * (0.55 * pow(w, 5.0) + 2.2 * smoothstep(0.90, 0.985, w));
}
/* Large soft lights hang high above the hotel, as in the studio of a photographer. Metal, glass and lacquer show them as broad gleams, which slide over a surface when somebody turns the hotel. from: the point that shines, d: where its reflection looks. Returns 0 between the lights and 1 in them. */
float studio(vec3 from, vec3 d) {
  if (d.y < 0.06) return 0.0;
  vec2 q = from.xz + d.xz * (64.0 - from.y) / d.y;
  float s = dot(q, vec2(0.83, 0.56)) / 74.0 + 0.12, a = abs(fract(s) - 0.5) * 2.0;
  /* One broad light with very soft sides. */
  return smoothstep(0.95, 0.15, a) * smoothstep(0.06, 0.34, d.y);
}
/* The small sharp light of the sun on an edge or a round corner. */
float glint(vec3 n, vec3 v, float power) { return pow(max(dot(reflect(-v, n), uSunDir), 0.0), power); }
float fresnel(vec3 n, vec3 v, float power) { return pow(1.0 - clamp(dot(n, v), 0.0, 1.0), power); }

float hash(vec2 p) { p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
/* Light that moving water draws on the floor. */
float caustic(vec2 q, float t) {
  vec2 p = mod(q, 6.28318) - 250.0, i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float a = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(a - i.x) + sin(a + i.y), sin(a - i.y) + cos(a + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + a) / 0.0052), p.y / (cos(i.y + a) / 0.0052)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return clamp(pow(abs(c), 7.0), 0.0, 1.3);
}
/* A line of width w around 0 that stays smooth at any distance. */
float line(float x, float w) { float a = fwidth(x) + 1e-5; return (1.0 - smoothstep(w - a, w + a, abs(x))) * min(1.0, 2.0 * w / a + 0.15); }
`

/** The same rounded box everywhere: a corner, a normal, and one piece of the instance from iLow to iHigh. */
export const BOX = /* glsl */ `
in vec3 position;
in vec3 normal;
in float face;
in vec4 iLow;
in vec4 iHigh;
in vec4 iTile;
in vec4 iCell;
vec3 boxPoint(out vec3 share) {
  vec3 size = max(iHigh.xyz - iLow.xyz, 1e-4);
  float r = min(iLow.w, min(size.x, min(size.y, size.z)) * 0.5);
  vec3 p = (iLow.xyz + iHigh.xyz) * 0.5 + position * (size * 0.5 - r) + normal * r;
  share = (p - iLow.xyz) / size;
  return p;
}
/* Where this point keeps its light. Texel 0 lies on one edge of the face, the last one on the other. */
vec2 tileOf(float f, vec3 t, vec4 tile, vec3 n) {
  vec2 o = tile.zw, a = t.xy, c = n.xy;
  if (f < 0.5) { o = tile.xy; a = t.xz; c = n.xz; }
  else if (f < 1.5) {}
  else if (f < 2.5) { o.x += n.x; a = t.zy; c = n.zy; }
  else if (f < 3.5) { o.x += n.x + n.z; }
  else { o.x += 2.0 * n.x + n.z; a = t.zy; c = n.zy; }
  return o + 0.5 + a * (c - 1.0);
}
`

/** For the pass that collects light: draws every face flat into its own piece of the light map. */
export const BAKE_FACE = /* glsl */ `
void facePiece(float f, vec2 q, vec4 tile, vec3 n, out vec2 pixel, out vec3 share, out vec3 dir) {
  vec2 o = tile.zw, c = n.xy;
  if (f < 0.5) { o = tile.xy; c = n.xz; }
  else if (f < 1.5) {}
  else if (f < 2.5) { o.x += n.x; c = n.zy; }
  else if (f < 3.5) { o.x += n.x + n.z; }
  else { o.x += 2.0 * n.x + n.z; c = n.zy; }
  pixel = o + q * c;
  vec2 a = (q * c - 0.5) / max(c - 1.0, 1.0);
  if (f < 0.5) { share = vec3(a.x, 1.0, a.y); dir = vec3(0, 1, 0); }
  else if (f < 1.5) { share = vec3(a, 1.0); dir = vec3(0, 0, 1); }
  else if (f < 2.5) { share = vec3(1.0, a.y, a.x); dir = vec3(1, 0, 0); }
  else if (f < 3.5) { share = vec3(a, 0.0); dir = vec3(0, 0, -1); }
  else { share = vec3(0.0, a.y, a.x); dir = vec3(-1, 0, 0); }
}
`

/** The point a pixel of the light map belongs to, when it is enough to know the corners of its tile. o: moved on by so many pixels of the map. */
export const FLAT_POINT = /* glsl */ `
in vec3 vP;
vec3 right, down;
void ready() { right = dFdx(vP); down = dFdy(vP); }
vec3 point(vec2 o) { return vP + right * o.x + down * o.y; }
`
/** Looks from a pixel of the light map to every light of this round and counts the ones it can see. Each light looks from another place in that pixel, so the edge of a shadow never shows steps, not even in the first round. point: the code that knows where the pixel is. */
export const gather = (point: string) => /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
uniform sampler2DShadow uDepth;
uniform mat4 uCells[16];
uniform vec4 uLights[16];
uniform int uSuns;
uniform int uCount;
uniform vec2 uCellGrid;
uniform float uWeight;
uniform float uBias;
uniform vec2 uShift[16];
uniform vec3 uFrom;
uniform vec3 uTo;
in vec3 vDir;
out vec4 result;
${point}
float seen(int i, vec3 p) {
  vec3 s = (uCells[i] * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  if (any(lessThan(s.xy, vec2(0.004))) || any(greaterThan(s.xy, vec2(0.996)))) return 1.0;
  int across = int(uCellGrid.x);
  return texture(uDepth, vec3((vec2(float(i % across), float(i / across)) + s.xy) / uCellGrid, clamp(s.z, 0.0, 1.0)));
}
void main() {
  ready();
  vec3 here = point(vec2(0.0));
  if (any(lessThan(here, uFrom)) || any(greaterThan(here, uTo))) discard;
  vec3 n = normalize(vDir);
  float sun = 0.0, sky = 0.0, all = 0.0;
  for (int i = 0; i < 16; i++) {
    if (i >= uCount) break;
    vec3 d = uLights[i].xyz, off = n * uBias + d * 0.04;
    float c = dot(n, d);
    if (i < uSuns) { if (c > 0.0) sun += 0.5 * (seen(i, point(uShift[i]) + off) + seen(i, point(-uShift[i]) + off)); }
    else { float w = max(c, 0.0) * uLights[i].w; all += w; if (c > 0.0) sky += w * seen(i, point(uShift[i]) + off); }
  }
  result = vec4(vec2(sky, all) / float(max(uCount - uSuns, 1)), sun / float(max(uSuns, 1)), uWeight);
}
`

/** For everything that throws a shadow. Each copy is drawn once for every light, each time into its own cell of the depth picture. */
export const CAST = /* glsl */ `
precision highp float;
uniform mat4 uCells[16];
uniform float uRandom[16];
uniform int uCount;
uniform vec2 uCellGrid;
vec4 toLight(vec3 p) {
  int i = gl_InstanceID % uCount, across = int(uCellGrid.x);
  vec3 c = (uCells[i] * vec4(p, 1.0)).xyz;
  vec2 cell = vec2(float(i % across), float(i / across));
  return vec4((cell + c.xy * 0.5 + 0.5) / uCellGrid * 2.0 - 1.0, c.z, 1.0);
}
/* What dissolves loses its shadow first, and what appears gets it last: one looks through it at the ground below, and that must not be dark. In between it throws its shadow some of the time. */
bool absent(float fade, float level) { return fade < 0.999 && (fade - 0.35) / 0.64 < fract(uRandom[gl_InstanceID % uCount] + level * 0.381966) + 0.001; }
`
export const NOTHING = /* glsl */ `precision highp float; out vec4 result; void main() { result = vec4(1.0); }`
