// The voice of Guest AI as something that can be seen: a ball of golden glass with light flowing through it. It knows nothing about words, only what is going on and how loud it is.
// It is drawn on a small canvas of its own, without three.js, because the public pages need it at once and the hotel is heavy enough already.

/** calm: it waits. speaks, listens: with a voice. thinks: the answer is on its way. */
export type Mood = 'calm' | 'speaks' | 'listens' | 'thinks'

/** So much of the canvas is the ball. The rest is for the light that falls through it. */
export const BALL = 0.6
/** The ball stands this much above the middle of the canvas, in radii, because its light falls down. */
export const RAISED = 0.18

const VERTEX = 'attribute vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }'
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time, loud, ear, mind, beat, turn;

vec3 hash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx) * 2. - 1.;
}
float noise(vec3 p) {
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);
  const vec2 o = vec2(0., 1.);
  return mix(
    mix(mix(dot(hash(i), f), dot(hash(i + o.yxx), f - o.yxx), u.x), mix(dot(hash(i + o.xyx), f - o.xyx), dot(hash(i + o.yyx), f - o.yyx), u.x), u.y),
    mix(mix(dot(hash(i + o.xxy), f - o.xxy), dot(hash(i + o.yxy), f - o.yxy), u.x), mix(dot(hash(i + o.xyy), f - o.xyy), dot(hash(i + o.yyy), f - o.yyy), u.x), u.y),
    u.z);
}
/* Folds of light, as in silk or in honey that is being stirred. */
float fold(vec3 p, float t) {
  vec3 q = p * 1.05;
  vec3 w = vec3(noise(q + vec3(0., t * .31, 4.1)), noise(q + vec3(5.2, -t * .26, 1.3)), noise(q + vec3(-3.1, 2.7, t * .29)));
  return noise(p * vec3(1.25, .95, 1.25) + w * (1.9 + loud * .5) + vec3(0., -t * .17, 0.));
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

const vec3 DEEP = vec3(.820, .420, .020);
const vec3 AMBER = vec3(.945, .610, .085);
const vec3 HONEY = vec3(.988, .765, .320);
const vec3 PALE = vec3(1., .910, .690);
const vec3 HOT = vec3(1., .985, .945);

void main() {
  float least = min(size.x, size.y);
  vec2 p = (gl_FragCoord.xy * 2. - size) / least / ${BALL.toFixed(3)};
  p.y -= ${RAISED.toFixed(3)};
  float line = 2.2 / (least * ${BALL.toFixed(3)});

  /* A voice moves its skin a little. */
  vec2 way = p / max(length(p), 1e-4);
  float skin = 1. + (loud * .05 + ear * .012) * noise(vec3(way * 1.35, time * .8)) - loud * .006;
  float r = length(p) / skin;

  /* ---- what falls through it onto the white ground */
  vec2 g = (p - vec2(.05, -1.34)) / vec2(1.02, .23);
  float pool = exp(-dot(g, g) * 1.5) * (.34 + loud * .16);
  vec2 k = (p - vec2(.1, -1.31)) / vec2(.44, .085);
  float spot = exp(-dot(k, k) * 1.4) * (.5 + loud * .35);
  float halo = exp(-max(r - 1., 0.) * 5.2) * (.13 + loud * .15 + ear * .05);
  /* Every word that it hears goes out from it as one ring. */
  float ring = exp(-pow((r - 1.03 - beat * .3) / .022, 2.)) * (1. - beat) * ear * .55;
  float air = clamp(pool + halo + ring, 0., .92);
  vec3 shine = mix(mix(AMBER, HONEY, .55), HOT, clamp(spot * 1.15, 0., 1.) * .55);
  vec4 outside = vec4(shine, clamp(air + spot * .22, 0., .92));

  /* ---- the ball */
  float inside = 1. - smoothstep(1. - line, 1. + line * .4, r);
  vec3 c = vec3(0.);
  if (inside > 0.) {
    vec2 e = p / skin;
    vec3 n = vec3(e, sqrt(max(0., 1. - dot(e, e))));
    vec3 d = refract(vec3(0., 0., -1.), n, .74);
    float far = -2. * dot(d, n);
    float up = .5 + .5 * dot(n, normalize(vec3(-.42, .8, .42)));
    float sum = 0., threads = 0.;
    for (int i = 0; i < 3; i++) {
      float at = (float(i) + .35) / 3.;
      vec3 m = n + d * far * at;
      /* Thinking stirs it: the middle turns faster than the skin. */
      m.xz *= rot(turn + mind * (1.6 - length(m.xz)) * 1.5);
      m.xy *= rot(.42);
      float f = fold(m * 1.18, time);
      float thread = 1. - min(1., abs(f) * 3.1);
      threads += thread * thread * thread * (1.05 - at * .75);
      sum += f * (1. - at * .5);
    }
    float body = up * .78 + sum * .52 + .06;
    c = mix(DEEP, AMBER, smoothstep(-.05, .46, body));
    c = mix(c, HONEY, smoothstep(.34, .86, body));
    float lit = threads * (.36 + loud * .3 + ear * .1);
    c = mix(c, PALE, clamp(lit, 0., .92));
    c = mix(c, HOT, clamp(pow(max(lit - .42, 0.) * 1.5, 1.5), 0., .9));
    /* Glass gathers the light on the side that is turned away from it. */
    float focus = smoothstep(.18, 1.05, dot(n, normalize(vec3(.38, -.8, .4))));
    c = mix(c, HONEY, focus * .8);
    c = mix(c, PALE, focus * focus * (.72 + loud * .2));
    c = mix(c, HOT, pow(focus, 4.) * .62);
    /* Its edge: dark where it turns away, bright where the sky is. */
    float rim = pow(1. - n.z, 2.6);
    c = mix(c, mix(DEEP, AMBER, .35), rim * .5 * smoothstep(.35, -.55, e.y + e.x * .3));
    c = mix(c, HOT, rim * .75 * smoothstep(-.15, .9, e.y - e.x * .45));
    /* It has come out of a window, and the window is still to be seen in it. */
    vec3 h = reflect(vec3(0., 0., -1.), n);
    vec2 q = rot(-.34) * (h.xy / (1.25 + h.z) - vec2(-.45, .56));
    vec2 b = abs(q) - vec2(.135, .19);
    float box = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - .035;
    float cross = smoothstep(.006, .02, abs(q.x + .01)) * smoothstep(.006, .02, abs(q.y - .02));
    float pane = smoothstep(.024, -.014, box) * (.62 + q.y * 1.35) * mix(.45, 1., cross);
    c = mix(c, vec3(1.), clamp(pane, 0., 1.) * .8);
  }
  /* A grain far too fine to be seen, so that the soft light has no steps. */
  float grain = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.;
  vec4 o = vec4(outside.rgb * outside.a, outside.a);
  o = mix(o, vec4(c, 1.), inside);
  gl_FragColor = vec4(clamp(o.rgb + grain * o.a, 0., o.a), o.a);
}`

/** How fast the light flows. */
const FLOW: Record<Mood, number> = { calm: 0.55, speaks: 1, listens: 0.7, thinks: 1.7 }
/** A canvas larger than this costs more than anybody sees. */
const LARGEST = 1000
/** Milliseconds. If the pictures take longer than this on average, they become coarser. */
const SLOW = 26
/** Milliseconds between two pictures while a ball that stands there all day only waits. */
const REST = 45

export class Orb {
  private readonly gl: WebGLRenderingContext
  private at: Record<'size' | 'time' | 'loud' | 'ear' | 'mind' | 'beat' | 'turn', WebGLUniformLocation | null> | null = null
  private mood: Mood = 'calm'
  private goal = 0
  private now = { time: 40, loud: 0, ear: 0, mind: 0, beat: 1, turn: 0 }
  private last = 0
  private frame = 0
  private wait = 0
  private px = 0
  private coarse = 1
  private slow: number[] = []
  private asleep = false

  /** Throws when this computer cannot draw it. Then a plain golden ball made of CSS stands in its place. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly still = false,
    /** The graphics card went away, or came back. */
    private readonly gone: (gone: boolean) => void = () => {},
    /** It is seen all day, so it takes it easy while nothing happens. */
    private readonly all = false,
  ) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' })
    if (!gl) throw new Error('No WebGL here')
    this.gl = gl
    this.make()
    canvas.addEventListener('webglcontextlost', this.lost)
    canvas.addEventListener('webglcontextrestored', this.back)
    document.addEventListener('visibilitychange', this.seen)
  }
  private make() {
    const { gl } = this
    const program = gl.createProgram()
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const part = gl.createShader(kind)!
      gl.shaderSource(part, text)
      gl.compileShader(part)
      gl.attachShader(program, part)
      gl.deleteShader(part)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('The ball cannot be drawn here')
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const at = gl.getAttribLocation(program, 'at')
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
    const find = (name: string) => gl.getUniformLocation(program, name)
    this.at = { size: find('size'), time: find('time'), loud: find('loud'), ear: find('ear'), mind: find('mind'), beat: find('beat'), turn: find('turn') }
  }
  private lost = (e: Event) => {
    e.preventDefault()
    this.at = null
    this.gone(true)
  }
  private back = () => {
    this.make()
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    this.gone(false)
    this.ask()
  }
  private seen = () => {
    this.last = 0
    this.ask()
  }

  /** As large as it is seen, in CSS pixels: the whole canvas, not only the ball. */
  size(css: number) {
    this.px = css
    const n = Math.max(32, Math.round(Math.min(LARGEST, css * Math.min(devicePixelRatio || 1, 2)) / this.coarse))
    if (this.canvas.width === n) return
    this.canvas.width = this.canvas.height = n
    this.gl.viewport(0, 0, n, n)
    this.draw()
    this.ask()
  }
  is(mood: Mood) {
    if (mood === this.mood) return
    this.mood = mood
    if (mood !== 'speaks') this.goal = 0
    this.ask()
  }
  /** How loud the voice is right now, 0 to 1. */
  loud(x: number) {
    this.goal = Math.min(1, Math.max(0, x))
  }
  /** Somebody has said another word. */
  word() {
    if (this.now.beat > 0.35) this.now.beat = 0
    this.ask()
  }
  /** Nobody can see it. */
  sleep(asleep: boolean) {
    this.asleep = asleep
    this.last = 0
    if (!asleep) this.ask()
  }

  private ask() {
    if (this.frame || this.wait || this.asleep || document.hidden) return
    if (!this.resting) this.frame = requestAnimationFrame(this.step)
    else
      this.wait = window.setTimeout(() => {
        this.wait = 0
        if (!this.asleep) this.frame = requestAnimationFrame(this.step)
      }, REST)
  }
  /** It stands on a page that is open all day: while nothing happens a few pictures a second are enough. */
  private get resting() {
    const { now } = this
    return this.all && !this.still && this.mood === 'calm' && now.mind < 0.02 && now.ear < 0.02 && now.loud < 0.02
  }
  private step = (t: number) => {
    this.frame = 0
    if (this.asleep || document.hidden) return
    const gap = this.last ? t - this.last : 16
    this.last = t
    const s = Math.min(gap, 60) / 1000
    const { now, mood } = this
    const near = (from: number, to: number, speed: number) => from + (to - from) * (1 - Math.exp(-s * speed))
    // It swells quickly and calms down slowly, as a voice does.
    now.loud = near(now.loud, this.goal, this.goal > now.loud ? 16 : 6)
    now.ear = near(now.ear, mood === 'listens' ? 1 : 0, 5)
    now.mind = near(now.mind, mood === 'thinks' ? 1 : 0, 2.6)
    now.beat = Math.min(1, now.beat + s * 1.5)
    if (!this.still) {
      now.time += s * (FLOW[mood] + now.loud * 0.9)
      now.turn += s * (0.12 + now.mind * 1.3)
    }
    this.draw()
    if (!this.resting) this.watch(gap)
    if (!this.still) return this.ask()
    // Without movement it is drawn only until it has arrived.
    if (Math.abs(now.loud - this.goal) > 0.01 || Math.abs(now.ear - Number(mood === 'listens')) > 0.01 || now.beat < 1) this.ask()
  }
  /** A slow computer gets a coarser ball and not a slow page. */
  private watch(gap: number) {
    if (this.coarse >= 2.5 || gap > 200) return
    this.slow.push(gap)
    if (this.slow.length < 50) return
    const usual = this.slow.reduce((a, b) => a + b, 0) / this.slow.length
    this.slow = []
    if (usual < SLOW) return
    this.coarse *= 1.5
    this.size(this.px)
  }
  private draw() {
    const { gl, at, now } = this
    if (!at || gl.isContextLost()) return
    gl.uniform2f(at.size, this.canvas.width, this.canvas.height)
    gl.uniform1f(at.time, now.time)
    gl.uniform1f(at.loud, now.loud)
    gl.uniform1f(at.ear, now.ear)
    gl.uniform1f(at.mind, now.mind)
    gl.uniform1f(at.beat, now.beat)
    gl.uniform1f(at.turn, now.turn)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  end() {
    cancelAnimationFrame(this.frame)
    clearTimeout(this.wait)
    this.asleep = true
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    this.canvas.removeEventListener('webglcontextrestored', this.back)
    document.removeEventListener('visibilitychange', this.seen)
  }
}
