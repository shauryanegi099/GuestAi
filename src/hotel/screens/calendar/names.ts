// How a guest is called in a bar: with the whole name, or as much of it as fits.
const FONT = '500 13px "Geologica Variable", "Geologica Stand-in", system-ui, sans-serif'
/** The words need this much space at their left and right. */
const AROUND = 16
/** A bar that is narrower than this says nothing. */
const LEAST = 44

const known = new Map<string, number>()
let paper: CanvasRenderingContext2D | null | undefined
function widthOf(text: string): number {
  let wide = known.get(text)
  if (wide === undefined) {
    paper ??= document.createElement('canvas').getContext('2d')
    if (paper) paper.font = FONT
    wide = paper?.measureText(text).width ?? text.length * 7
    if (known.size > 4000) known.clear()
    known.set(text, wide)
  }
  return wide
}
export interface Name {
  text: string
  /** It is too long, so it fades out at its end. */
  cut: boolean
  /** So much space it leaves in the bar, in pixels. */
  rest: number
}
/** wide: the bar, in pixels. 0: nobody knows it yet. The first word is the first one to go, and at last only the last one is left. */
export function nameIn(text: string, wide: number, width = widthOf): Name | null {
  if (!wide) return { text, cut: true, rest: 0 }
  if (wide < LEAST) return null
  const room = wide - AROUND
  const [, ...rest] = text.split(' ')
  for (const t of [text, rest.join(' '), rest.at(-1)]) if (t && width(t) <= room) return { text: t, cut: false, rest: room - width(t) }
  return { text: rest.at(-1) ?? text, cut: true, rest: 0 }
}
