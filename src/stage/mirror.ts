// What the polished floor sees: the building once more, upside down. The ground takes it from here and makes it softer the further away a thing is, as a real polished stone does.
import { LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, Matrix4, OrthographicCamera, RGBAFormat, UnsignedByteType, Vector2, Vector3, WebGLRenderTarget, type Color, type Object3D, type Scene, type WebGLRenderer } from 'three'
import type { Uniforms } from './kit'

/** Size of the reflection, as a share of the picture. It is always seen softly, so half of it is plenty. */
const SHARE = 0.5
const FLIP = new Matrix4().makeScale(1, -1, 1)

export class Mirror {
  private readonly target = new WebGLRenderTarget(4, 4, { samples: 0, type: UnsignedByteType, format: RGBAFormat, colorSpace: LinearSRGBColorSpace, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true })
  private readonly view = new OrthographicCamera()
  private readonly matrix = new Matrix4()
  private readonly eye = new Vector3()

  constructor(
    private readonly gl: WebGLRenderer,
    private readonly common: Uniforms,
  ) {
    common.uMirror!.value = this.target.texture
  }

  /** Draws the reflection for the picture that comes next. unseen: what does not show in the floor. */
  draw(world: Scene, unseen: readonly Object3D[], page: Color, width: number, height: number) {
    const { gl, common, target } = this
    const [w, h] = [Math.max(4, Math.round(width * SHARE)), Math.max(4, Math.round(height * SHARE))]
    const step = (n: number) => Math.ceil(n / 128) * 128
    if (w > target.width || h > target.height || step(w) * step(h) < target.width * target.height * 0.4) target.setSize(step(w), step(h))
    ;(common.uMirrorPart!.value as Vector2).set(w / target.width, h / target.height)
    const [view, eye] = [common.uView!.value as Matrix4, common.uEye!.value as Vector3]
    common.uView!.value = this.matrix.multiplyMatrices(view, FLIP)
    common.uEye!.value = this.eye.set(eye.x, -eye.y, eye.z)
    const shown = unseen.map(o => o.visible)
    for (const o of unseen) o.visible = false
    // Upside down, the front of everything turns the other way round. This tells the card.
    world.scale.y = -1
    target.viewport.set(0, 0, w, h)
    gl.setRenderTarget(target)
    gl.setClearColor(page, 1)
    gl.clear(true, true, false)
    gl.render(world, this.view)
    world.scale.y = 1
    unseen.forEach((o, i) => (o.visible = shown[i]!))
    common.uView!.value = view
    common.uEye!.value = eye
  }

  dispose() {
    this.target.dispose()
  }
}
