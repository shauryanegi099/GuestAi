// Keeps the movement smooth on every computer. It only ever changes how fine a moving picture is; the still one is always drawn as well as possible.
import { clamp } from './spring'
import type { StageOptions, StageStats } from './types'

export interface Tier {
  name: StageStats['quality']
  /** Most pixels for one CSS pixel. */
  ratio: number
  /** Smoothing of edges while something moves. */
  samples: number
  /** Size of the light map, and of the picture one light sees. */
  map: [number, number]
  cell: number
  /** Rounds of light in one frame while something moves. */
  rounds: number
}
export const TIERS: Record<StageStats['quality'], Tier> = {
  high: { name: 'high', ratio: 2, samples: 4, map: [2048, 1024], cell: 1024, rounds: 2 },
  medium: { name: 'medium', ratio: 1.5, samples: 4, map: [2048, 1024], cell: 768, rounds: 1 },
  low: { name: 'low', ratio: 1, samples: 4, map: [1024, 1024], cell: 512, rounds: 1 },
}
/** Never more pixels than this in one picture. */
const MOST = 9_000_000
/** Moving pictures are never drawn smaller than this share of their size. */
const LEAST = 0.5

export function firstTier(wish: StageOptions['quality'], gl: WebGL2RenderingContext): Tier {
  if (wish && wish !== 'auto') return TIERS[wish]
  const n = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined
  const samples = gl.getParameter(gl.MAX_SAMPLES) as number
  const size = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  // Firefox tells the name directly, and complains when it is asked the way the others need it.
  let card = String(gl.getParameter(gl.RENDERER))
  if (/^webkit/i.test(card)) {
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    if (info) card = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
  }
  if (/swiftshader|llvmpipe|software|basic render/i.test(card) || samples < 4 || size < 4096) return TIERS.low
  if ((n?.deviceMemory ?? 8) <= 3 || (n?.hardwareConcurrency ?? 8) <= 3) return TIERS.medium
  return TIERS.high
}

/** Watches the time between frames while something moves. */
export class Pace {
  /** Share of the full size at which moving pictures are drawn. */
  scale = 1
  private times: number[] = []
  private good = 0
  private falls = 0
  /** The shortest usual time between two frames, which is the speed of the screen. */
  private beat = 1000 / 60
  /** Time between frames that smaller pictures do not improve. Something else sets it, for example a mode that saves power. */
  private given = 0
  private before = 0
  private vain = 0

  constructor(private readonly adapts: boolean) {}

  /** ms since the last frame, while something moved in both. Returns true if the scale changed. */
  frame(ms: number): boolean {
    if (!this.adapts || ms > 250) return false
    this.times.push(ms)
    if (this.times.length < 24) return false
    const sorted = [...this.times].sort((a, b) => a - b)
    const middle = sorted[12]!
    this.times.length = 0
    this.beat = clamp(Math.min(this.beat, sorted[4]!), 4, 20)
    if (middle > Math.max(21, this.beat * 1.35, this.given * 1.2)) {
      this.good = 0
      this.vain = this.before && middle > this.before * 0.93 ? this.vain + 1 : 0
      this.before = middle
      if (this.vain >= 3) {
        // A third of the pixels and still not quicker: the size is not the reason, so the picture can be fine again.
        this.given = middle
        this.scale = 1
        this.before = this.vain = 0
        return true
      }
      if (this.scale <= LEAST) return false
      this.falls++
      // The further it is behind, the larger the step.
      this.scale = Math.max(LEAST, this.scale * (middle > 34 ? 0.7 : 0.84))
      return true
    }
    this.before = this.vain = 0
    // Going up again takes a long good time, and longer after every fall.
    if (this.scale < 1 && middle < Math.max(17.5, this.beat * 1.15)) {
      this.good += 24 * middle
      if (this.good > 6000 * Math.min(8, 2 ** this.falls)) {
        this.good = 0
        this.scale = Math.min(1, this.scale * 1.12)
        return true
      }
    } else this.good = 0
    return false
  }
  /** Movement stopped: what comes next is a new start. */
  rest() {
    this.times.length = 0
  }
}

export function pixelRatio(tier: Tier, width: number, height: number): number {
  const own = globalThis.devicePixelRatio || 1
  const most = Math.sqrt(MOST / Math.max(1, width * height))
  return Math.max(0.5, Math.min(own, tier.ratio, most))
}
