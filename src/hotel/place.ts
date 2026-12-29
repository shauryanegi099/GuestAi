// Where somebody is, and what is open there. It stands in the address, so that Back, a reload and a link sent to a colleague all work.
//   /today            a page
//   /today?b=4795     the same page with booking 4795 open. The number, never a name.
//   /demo/today       the demo hotel
import { SCREENS, type Screen } from '@/ai/types'
import type { Role } from '@/core/types'

export const NAMES: Record<Screen, string> = {
  today: 'Today', calendar: 'Calendar', rooms: 'Rooms', bookings: 'Bookings', housekeeping: 'Housekeeping', messages: 'Messages', prices: 'Prices', payments: 'Payments', reports: 'Reports', record: 'AI record', settings: 'Settings', chat: 'Ask AI',
}
/** The pages of a colleague, in their order. The first one is where they begin. */
export const pagesFor = (role: Role): readonly Screen[] => (role === 'cleaner' ? ['housekeeping', 'rooms'] : SCREENS)
export const pageNamed = (name: string) => SCREENS.find(s => s === name) ?? null

export type Value = string | number | true | null | undefined
export type Params = Readonly<Record<string, Value>>
export interface Place {
  /** null: no page has this name. */
  page: Screen | null
  /** b: a booking by its number, room: a room by its number, new: the form for a new booking, line: what is folded open in it. Everything else belongs to the page. */
  params: Readonly<Record<string, string>>
}
/** What stands beside or over a page. Only one of them at a time. */
const OPEN = ['b', 'room', 'new', 'line']
export const isOpen = (p: Place) => OPEN.some(k => k in p.params)

const sorted = (o: Params) =>
  Object.entries(o)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]): [string, string] => [k, v === true ? '1' : String(v)])

export class Places {
  private now: Place
  private readonly base: string
  private readonly told = new Set<() => void>()
  /** The browser is on its way back, which takes a moment. What is done until it is there has to wait. */
  private late: (() => void)[] | null = null
  /** How far each page was scrolled. */
  private readonly depth = new Map<string, number>()

  /** path: as the visitor asked for it, such as "/demo/today?b=4795". */
  constructor(path: string, demo: boolean) {
    this.base = demo ? '/demo' : ''
    this.now = this.read(path)
  }
  private read(path: string): Place {
    const { pathname, searchParams } = new URL(path, 'http://x')
    const name = pathname.slice(this.base.length + 1)
    return { page: pageNamed(name), params: Object.fromEntries(searchParams) }
  }
  get = () => this.now
  subscribe = (f: () => void) => {
    this.told.add(f)
    return () => void this.told.delete(f)
  }
  /** Listens to Back and Forward. Call the result to stop. */
  listen(): () => void {
    const moved = () => {
      if (this.late) return this.arrived()
      const next = this.read(location.pathname + location.search)
      if (this.href(next.page, next.params) !== this.href(this.now.page, this.now.params)) this.show(next)
    }
    const was = history.scrollRestoration
    history.scrollRestoration = 'manual'
    moved()
    window.addEventListener('popstate', moved)
    return () => {
      history.scrollRestoration = was
      window.removeEventListener('popstate', moved)
    }
  }
  private show(next: Place) {
    if (this.now.page) this.depth.set(this.now.page, isOpen(this.now) ? (this.depth.get(this.now.page) ?? 0) : window.scrollY)
    this.now = next
    for (const f of this.told) f()
  }
  /** Where the page was scrolled to when somebody left it, or opened something on it. */
  scrolled = (page: Screen) => this.depth.get(page) ?? 0

  /** The address of a page, for links. */
  href(page: Screen | null, params: Params = {}): string {
    const q = new URLSearchParams(sorted(params)).toString()
    return `${this.base}/${page ?? ''}${q && `?${q}`}`
  }
  /** The address of the page as it is, with something else open. */
  hrefOpen(open: Params): string {
    return this.href(this.now.page, { ...this.own(), ...open })
  }
  private own(): Params {
    return Object.fromEntries(Object.entries(this.now.params).filter(([k]) => !OPEN.includes(k)))
  }

  /** Another page. What was open is closed. */
  go(page: Screen, params: Params = {}) {
    this.move(page, params, page === this.now.page && !isOpen(this.now) ? 'replace' : 'push')
  }
  /** Something opens on this page. Back closes it, however many were opened one after the other. */
  open(open: Params) {
    this.move(this.now.page, { ...this.own(), ...open }, isOpen(this.now) ? 'replace' : 'push')
  }
  close() {
    if (isOpen(this.now)) this.leave(this.own())
  }
  /** Further into this page, as a step of its own: on a phone from the list to one conversation. Back returns. */
  into(params: Params) {
    this.move(this.now.page, { ...this.own(), ...params }, 'push')
  }
  /** Out of it again. */
  out(params: Params) {
    this.leave({ ...this.own(), ...params })
  }
  private leave(params: Params) {
    const to = this.href(this.now.page, params)
    if (this.late || (history.state as { from?: string } | null)?.from !== to) return this.move(this.now.page, params, 'replace')
    // It is the step before this one, so going back keeps the way back short. The screen does not wait for the browser.
    this.show(this.read(to))
    this.late = []
    setTimeout(() => this.arrived(), 400)
    history.back()
  }
  /** Something about this view, such as a tab or a week, that is not a step of its own. */
  set(params: Params) {
    this.move(this.now.page, { ...this.now.params, ...params }, 'replace')
  }
  private move(page: Screen | null, params: Params, how: 'push' | 'replace') {
    const to = this.href(page, params)
    const here = this.href(this.now.page, this.now.params)
    if (to === here) return
    const write = () => {
      if (how === 'push') history.pushState({ from: here }, '', to)
      else history.replaceState({ from: (history.state as { from?: string } | null)?.from }, '', to)
    }
    this.show(this.read(to))
    if (this.late) this.late.push(write)
    else write()
  }
  /** The browser has gone back. What was done in the meantime is written now. */
  private arrived() {
    const late = this.late
    this.late = null
    for (const write of late ?? []) write()
  }
}
