// A place where a hook can live without a page. What it keeps from one time to the next lies in a row of cells, in the order in which it asks for them.
type Next<T> = T | ((now: T) => T)

const cells: unknown[] = []
let at = 0

export const react = {
  useState<T>(first: T | (() => T)) {
    const i = at++
    if (!(i in cells)) cells[i] = typeof first === 'function' ? (first as () => T)() : first
    return [cells[i] as T, (next: Next<T>) => void (cells[i] = typeof next === 'function' ? (next as (now: T) => T)(cells[i] as T) : next)] as const
  },
  useRef<T>(first: T) {
    const i = at++
    if (!(i in cells)) cells[i] = { current: first }
    return cells[i] as { current: T }
  },
}
/** Gives back what the hook says now. Every call draws it once more. */
export function live<T>(hook: () => T): () => T {
  cells.length = 0
  return () => {
    at = 0
    return hook()
  }
}
