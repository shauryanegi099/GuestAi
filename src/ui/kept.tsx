'use client'
import { Component, createRef, type ComponentProps, type ReactNode } from 'react'

const has = (node: ReactNode): boolean => (Array.isArray(node) ? node.some(has) : node !== null && node !== undefined && node !== false && node !== '')
const all = (e: Element) => [e, ...e.querySelectorAll('*')]

/** A copy that looks exactly like it. settle is for when it stands in the page: a copy begins at the top, and what came softly would come once more. */
export function pictureOf(what: HTMLElement) {
  const scrolled = all(what).map(e => [e.scrollTop, e.scrollLeft] as const)
  const picture = what.cloneNode(true) as HTMLElement
  // A page looks for its next step by these, and for a field by its name. A drawing needs the names of its own parts.
  for (const mark of ['data-go', 'data-first', 'id']) picture.querySelectorAll(`[${mark}]:not(svg *)`).forEach(e => e.removeAttribute(mark))
  const settle = (there: HTMLElement) => {
    for (const a of there.getAnimations({ subtree: true })) a.cancel()
    all(there).forEach((e, i) => {
      const [top, left] = scrolled[i] ?? [0, 0]
      if (top || left) e.scrollTo({ top, left, behavior: 'instant' })
    })
  }
  return { picture, settle }
}

type KeptProps = ComponentProps<'div'> & {
  as?: 'div' | 'h2'
  /** The space or the sheet around it is closing. */
  leaving: boolean
  /** The cursor was in what is gone now. */
  onLost?(): void
}
type Gone = ReturnType<typeof pictureOf> & { cursor: boolean }
/**
 * What is inside of something that closes softly. If its children go in the same moment, a picture of them leaves in their place.
 * Kept alive they would change on their way out: the bill is paid by now, so the amount would be wrong.
 */
export class Kept extends Component<KeptProps> {
  private readonly own = createRef<HTMLDivElement & HTMLHeadingElement>()
  override getSnapshotBeforeUpdate(before: KeptProps): Gone | null {
    const own = this.own.current
    if (!own) return null
    const [was, is] = [has(before.children), has(this.props.children)]
    // Without children there is nothing in here but the last picture.
    if (!was && (is || !this.props.leaving)) own.replaceChildren()
    return was && !is && this.props.leaving ? { ...pictureOf(own), cursor: own.contains(document.activeElement) } : null
  }
  override componentDidUpdate(_: KeptProps, __: unknown, gone: Gone | null) {
    if (!gone) return
    const own = this.own.current!
    own.append(...gone.picture.childNodes)
    // When the pictures beside it are there too, and everything has its size again.
    queueMicrotask(() => gone.settle(own))
    if (gone.cursor) this.props.onLost?.()
  }
  override render() {
    const { as: Tag = 'div', leaving: _, onLost: __, ...rest } = this.props
    return <Tag {...rest} ref={this.own} />
  }
}
