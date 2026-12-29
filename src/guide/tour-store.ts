// Whether Guest AI is showing somebody around the hotel right now, and how far they are. A reload goes on where it was.
import { create } from 'zustand'

const PLACE = 'guest-ai tour'
const read = (): number | null => {
  try {
    const n = Number(sessionStorage.getItem(PLACE) ?? 'x')
    return Number.isInteger(n) && n >= 0 ? n : null
  } catch {
    return null
  }
}
const write = (at: number | null) => {
  try {
    if (at === null) sessionStorage.removeItem(PLACE)
    else sessionStorage.setItem(PLACE, String(at))
  } catch {}
}
interface TourNow {
  /** The step, or null when nobody is being shown around. */
  at: number | null
  begin(): void
  go(at: number): void
  end(): void
  /** What was going on before a reload. */
  wake(): void
}
export const useTour = create<TourNow>(set => {
  const to = (at: number | null) => {
    write(at)
    set({ at })
  }
  return { at: null, begin: () => to(0), go: to, end: () => to(null), wake: () => set({ at: read() }) }
})
