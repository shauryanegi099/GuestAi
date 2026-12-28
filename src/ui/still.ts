/** Somebody asked their computer for less motion. The style sheets know this by themselves; this is for movements started by a script. */
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** Brings it into view, if it is not there already. */
export const show = (what: Element | null) => what?.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' })
