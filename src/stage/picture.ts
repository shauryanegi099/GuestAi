// The way from the scene to the screen: a sharp picture of the building's own area, laid over the page colour so softly that no edge can be seen.
import { Color, HalfFloatType, LinearFilter, LinearSRGBColorSpace, NearestFilter, RGBAFormat, Scene, UnsignedByteType, Vector2, Vector4, WebGLRenderTarget, OrthographicCamera, type RawShaderMaterial, type Texture, type WebGLRenderer } from 'three'
import { cover, material, mesh, type Uniforms } from './kit'
import { ease, mix } from './spring'

const FLAT = /* glsl */ `
precision highp float;
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`
const ADD = /* glsl */ `
precision highp float;
uniform sampler2D uFrom;
uniform float uShare;
out vec4 result;
void main() { result = vec4(texelFetch(uFrom, ivec2(gl_FragCoord.xy), 0).rgb, uShare); }`
const REMEMBER = /* glsl */ `
precision highp float;
uniform sampler2D uFrom;
uniform sampler2D uBefore;
uniform vec2 uLast;
uniform float uShare;
out vec4 result;
/* Brightness, and two numbers for the colour. */
vec3 split(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 join(vec3 s) { return vec3(s.x - s.z + s.y, s.x + s.z, s.x - s.z - s.y); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 here = texelFetch(uFrom, p, 0), last = texelFetch(uBefore, p, 0);
  vec3 now = split(here.rgb), before = uShare > 0.999 ? now : split(last.rgb);
  /* 0 where something changes, or did in the last picture. */
  float calm = here.a, share = uShare;
  /* Most of the picture is a calm surface, and there is nothing to do. */
  if (uShare < 0.999 && (min(here.a, last.a) < 0.999 || any(greaterThan(abs(now - before), vec3(0.006))))) {
    /* What was here before counts only as far as it fits to what is around here now. So edges stay perfect, and nothing leaves a trail. */
    vec3 low = now, high = now;
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++) {
        vec4 t = texelFetch(uFrom, clamp(p + ivec2(x, y), ivec2(0), ivec2(uLast)), 0);
        vec3 c = split(t.rgb);
        low = min(low, c);
        high = max(high, c);
        calm = min(calm, t.a);
      }
    float trust = step(0.999, min(calm, last.a));
    vec3 play = 0.004 + 0.6 * trust * (high - low);
    before = clamp(before, low - play, high + play);
    share = max(uShare, 0.5 - 0.5 * trust);
  }
  result = vec4(join(mix(before, now, share)), calm);
}`
const SHOW = /* glsl */ `
precision highp float;
uniform sampler2D uFrom;
uniform sampler2D uExact;
uniform float uMelted;
uniform vec4 uPlace;
uniform vec2 uDrawn;
uniform vec3 uPage;
uniform float uVisible;
uniform vec2 uSoft;
uniform float uFine;
out vec4 result;
/* A picture that was drawn at full size is taken as it is. A smaller one is enlarged with a sharp, smooth curve. */
vec3 take(vec2 p) {
  if (uDrawn == uPlace.zw) {
    vec3 c = uMelted < 1.0 ? texelFetch(uFrom, ivec2(p), 0).rgb : vec3(0.0);
    return uMelted > 0.0 ? mix(c, texelFetch(uExact, ivec2(p), 0).rgb, uMelted) : c;
  }
  vec2 size = vec2(textureSize(uFrom, 0)), q = p / uPlace.zw * uDrawn, i = floor(q - 0.5) + 0.5, f = q - i;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w12 = 1.0 - w0 - w3;
  vec2 a = max(i - 1.0, 0.5) / size, b = clamp(i + w2 / w12, vec2(0.5), uDrawn - 0.5) / size, c = min(i + 2.0, uDrawn - 0.5) / size;
  vec4 s = vec4(texture(uFrom, b).rgb, 1.0) * w12.x * w12.y;
  s += vec4(texture(uFrom, vec2(b.x, a.y)).rgb, 1.0) * w12.x * w0.y + vec4(texture(uFrom, vec2(b.x, c.y)).rgb, 1.0) * w12.x * w3.y;
  s += vec4(texture(uFrom, vec2(a.x, b.y)).rgb, 1.0) * w0.x * w12.y + vec4(texture(uFrom, vec2(c.x, b.y)).rgb, 1.0) * w3.x * w12.y;
  return s.rgb / s.a;
}
float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 p = gl_FragCoord.xy - uPlace.xy;
  vec2 e = min(p, uPlace.zw - p) - 1.5;
  vec2 m = clamp(e / uSoft, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);
  vec3 c = take(p);
  float k = m.x * m.y * uVisible;
  vec3 d = c - uPage;
  /* Averaged pictures are finer than 8 bits, so they get their own grain. */
  float g = (grain(gl_FragCoord.xy + 5.7) - 0.5) / 255.0 * uFine * step(0.0008, max(abs(d.r), max(abs(d.g), abs(d.b))) * k);
  result = vec4(uPage + d * k + g, 1.0);
}`

/** Width of the soft border, as a share of the shorter side. close: 1 in front of a single room, where the picture ends in the middle of things. */
export const border = (close: number) => mix(0.055, 0.2, close)

/** So many pictures count at most in the memory. */
const MEMORY = 24

/** Something that is drawn on top of the finished picture, new in every frame. It gets the place of the picture and its soft border, so that it can end there as well. */
export interface Overlay {
  readonly scene: Scene
  readonly shown: boolean
  readonly frame: Vector4
  readonly edge: Vector2
}

export class Picture {
  private view = new OrthographicCamera()
  private target: WebGLRenderTarget
  /** The memory and the exact average. While something changes, the memory is written from one into the other and back. */
  private sums: [WebGLRenderTarget, WebGLRenderTarget] | null = null
  private addScene = new Scene()
  private rememberScene = new Scene()
  private showScene = new Scene()
  private add: RawShaderMaterial
  private keep: RawShaderMaterial
  private present: RawShaderMaterial
  private uniforms: Uniforms
  private readonly full = cover()
  private adding: Uniforms = { uFrom: { value: null }, uShare: { value: 1 } }
  private keeping: Uniforms = { uFrom: { value: null }, uBefore: { value: null }, uLast: { value: new Vector2(1, 1) }, uShare: { value: 1 } }
  /** Pictures in the memory and in the exact average. */
  private remembered = 0
  private exact = 0
  width = 0
  height = 0

  constructor(
    private readonly gl: WebGLRenderer,
    private samples: number,
    /** Can it average? Some cards cannot draw finer than 8 bits. */
    readonly fine: boolean,
  ) {
    this.uniforms = { uFrom: { value: null }, uExact: { value: null }, uMelted: { value: 0 }, uPlace: { value: new Vector4() }, uDrawn: { value: new Vector2(1, 1) }, uPage: { value: new Color() }, uVisible: { value: 1 }, uSoft: { value: new Vector2(1, 1) }, uFine: { value: 0 } }
    this.target = this.make(4, 4)
    this.add = material('average', this.adding, FLAT, ADD, { transparent: true, depthTest: false, depthWrite: false })
    this.keep = material('memory', this.keeping, FLAT, REMEMBER, { depthTest: false, depthWrite: false })
    this.present = material('present', this.uniforms, FLAT, SHOW, { depthTest: false, depthWrite: false })
    this.addScene.add(mesh(this.full, this.add))
    this.rememberScene.add(mesh(this.full, this.keep))
    this.showScene.add(mesh(this.full, this.present))
  }

  private make(width: number, height: number) {
    const t = new WebGLRenderTarget(width, height, { samples: this.samples, type: UnsignedByteType, format: RGBAFormat, colorSpace: LinearSRGBColorSpace, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false })
    t.resolveDepthBuffer = false
    return t
  }
  setSamples(samples: number) {
    if (samples === this.samples) return
    this.samples = samples
    this.target.dispose()
    this.target = this.make(this.target.width, this.target.height)
  }

  /** The next picture has this size. most: the largest one that is expected soon, so that the space for it is made only once. tidy: space that is not needed may go. */
  fit(width: number, height: number, most: readonly [number, number] = [width, height], tidy = true) {
    const step = (n: number) => Math.ceil(n / 64) * 64
    const [w, h] = [step(Math.max(width, most[0])), step(Math.max(height, most[1]))]
    const t = this.target
    const small = w > t.width || h > t.height
    if (small || (tidy && w * h < t.width * t.height * 0.55)) {
      if (small && !tidy) t.setSize(Math.max(w, t.width), Math.max(h, t.height))
      else t.setSize(w, h)
      this.free()
    }
    if (width !== this.width || height !== this.height) this.forget()
    this.width = width
    this.height = height
  }
  private free() {
    for (const t of this.sums ?? []) t.dispose()
    this.sums = null
    this.forget()
  }
  /** The next picture has nothing in common with the ones before. */
  forget() {
    this.remembered = this.exact = 0
  }

  /** Draws everything in one go: the card has to put the finished picture together after every call. */
  draw(scene: Scene, page: Color) {
    const { gl, target } = this
    target.viewport.set(0, 0, this.width, this.height)
    gl.setRenderTarget(target)
    // All of it, even if only a part is used: then the card does not have to fetch the old picture first.
    gl.setClearColor(page, 1)
    gl.clear(true, true, false)
    gl.render(scene, this.view)
    this.look(target.texture, null, 0, 0)
  }
  /** What will be shown. melted: how much of the exact average, 0 to 1. grain: averages are finer than the screen can show. */
  private look(from: Texture | null, exact: Texture | null, melted: number, grain: number) {
    const { uniforms } = this
    uniforms.uFrom!.value = from
    uniforms.uExact!.value = exact
    uniforms.uMelted!.value = melted
    uniforms.uFine!.value = grain
  }
  private spaces() {
    const { width, height } = this.target
    const make = () => new WebGLRenderTarget(width, height, { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, generateMipmaps: false })
    return (this.sums ??= [make(), make()])
  }
  /** fresh: nobody needs what was in it, so the card does not have to fetch it first. */
  private into(target: WebGLRenderTarget, scene: Scene, fresh: boolean) {
    target.viewport.set(0, 0, this.width, this.height)
    this.gl.setRenderTarget(target)
    if (fresh) this.gl.clear(true, false, false)
    this.gl.render(scene, this.view)
  }

  /** Adds the last picture to the memory and shows that. The camera must rest, but colours and light may change. */
  remember() {
    if (!this.fine) return
    // An exact average that was mostly finished is the better memory.
    if (this.exact > this.remembered) this.adopt()
    this.exact = 0
    const [memory, next] = this.spaces()
    this.remembered = Math.min(this.remembered, MEMORY) + 1
    const { keeping } = this
    keeping.uFrom!.value = this.target.texture
    keeping.uBefore!.value = memory.texture
    keeping.uShare!.value = 1 / this.remembered
    ;(keeping.uLast!.value as Vector2).set(this.width - 1, this.height - 1)
    this.into(next, this.rememberScene, true)
    this.sums = [next, memory]
    this.look(next.texture, null, 0, 1)
  }
  /** Adds the last picture to the exact average, when nothing changes any more. The memory stays on the screen and the average melts in as it becomes better, so nobody sees it happen. */
  average() {
    if (!this.fine) return
    const [, exact] = this.spaces()
    this.exact++
    this.adding.uFrom!.value = this.target.texture
    this.adding.uShare!.value = 1 / this.exact
    this.into(exact, this.addScene, this.exact === 1)
    this.melt(0)
  }
  /** From the mixture (0) to the exact average alone (1). */
  melt(t: number) {
    if (!this.sums || !this.exact) return
    const [memory, exact] = this.sums
    this.look(memory.texture, exact.texture, mix(this.exact / (this.exact + this.remembered), 1, ease(0, 1, t)), 1)
    if (t >= 1) this.adopt()
  }
  private adopt() {
    if (!this.sums) return
    const [memory, exact] = this.sums
    this.sums = [exact, memory]
    this.remembered = this.exact
    this.exact = 0
    this.look(exact.texture, null, 0, 1)
  }

  /** Puts the picture on the canvas. place: lower left corner and size, in pixels of the screen. page: the colour of the page as it is written in CSS. edge: width of the soft border, as a share of the shorter side. over: what lies on top of the finished picture. */
  show(place: readonly [number, number, number, number], canvasWidth: number, canvasHeight: number, page: Color, visible: number, edge: number, over: Overlay, into: WebGLRenderTarget | null = null) {
    const { gl, uniforms } = this
    const [x, y, width, height] = place
    ;(uniforms.uPlace!.value as Vector4).set(x, y, width, height)
    ;(uniforms.uDrawn!.value as Vector2).set(this.width, this.height)
    ;(uniforms.uPage!.value as Color).copy(page)
    uniforms.uVisible!.value = visible
    const soft = Math.min(width, height) * edge
    ;(uniforms.uSoft!.value as Vector2).set(soft, soft)
    gl.setRenderTarget(into)
    gl.setViewport(0, 0, canvasWidth, canvasHeight)
    gl.setScissorTest(false)
    gl.setClearColor(page, 1)
    gl.clear(true, false, false)
    if (visible <= 0) return
    gl.setScissor(x, y, width, height)
    gl.setScissorTest(true)
    gl.render(this.showScene, this.view)
    if (over.shown) {
      over.frame.set(x, y, width, height)
      over.edge.set(soft, visible)
      gl.setViewport(x, y, width, height)
      gl.render(over.scene, this.view)
    }
    gl.setScissorTest(false)
  }

  dispose() {
    this.target.dispose()
    this.free()
    this.full.dispose()
    this.add.dispose()
    this.keep.dispose()
    this.present.dispose()
  }
}
