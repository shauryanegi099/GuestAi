// A small browser that works like a real one: it has an address, Back and Forward, and going back takes a moment.
import { afterEach, beforeEach, vi } from 'vitest'

let entries: { state: unknown; url: string }[]
let at: number
let heard: Set<() => void>
const where = () => new URL(entries[at]!.url, 'http://x')
const pop = () => heard.forEach(f => f())

/** Every test of this file gets a new one, and a clock that only moves with vi. */
export function smallBrowser() {
  beforeEach(() => {
    vi.useFakeTimers()
    startAt('/demo/today')
    heard = new Set()
    const win = { scrollY: 0, addEventListener: (_: string, f: () => void) => heard.add(f), removeEventListener: (_: string, f: () => void) => heard.delete(f) }
    vi.stubGlobal('window', win)
    vi.stubGlobal('location', { get pathname() { return where().pathname }, get search() { return where().search } })
    vi.stubGlobal('history', {
      scrollRestoration: 'auto',
      get state() { return entries[at]!.state },
      pushState: (state: unknown, _: string, url: string) => {
        entries = [...entries.slice(0, at + 1), { state, url }]
        at++
      },
      replaceState: (state: unknown, _: string, url: string) => void (entries[at] = { state, url }),
      back: () => setTimeout(() => { if (at > 0) { at--; pop() } }, 20),
      forward: () => setTimeout(() => { if (at < entries.length - 1) { at++; pop() } }, 20),
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
}
/** Somebody comes to the website with this address. */
export function startAt(path: string) {
  entries = [{ state: null, url: path }]
  at = 0
}
export const now = () => entries[at]!.url
export const all = () => entries.map(e => e.url)
