// Keeps this tab up to date with its hotel.
//
// A browser allows six connections to a site at a time, and every open tab would hold one for good. So only one tab of a browser holds the connection (a Web Lock decides which) and passes everything on to the others (BroadcastChannel). When it closes, falls asleep or cannot connect, another one takes over.

export interface LiveEvent {
  hotel: string
  version: number
  body: unknown
}

/** connecting: only at the start. live: connected. away: the connection has been gone for a few seconds and is being tried again. */
export type LiveStatus = 'connecting' | 'live' | 'away'

export interface LiveOptions {
  hotel: string
  /** Who is signed in, exactly as the server names them (Guest.who in src/server/live.ts). Only tabs of the same person share a connection. */
  who?: string
  /** The version this tab shows now. */
  version: () => number
  /** The next change. None is left out and none comes twice. When it returns, version() must be the version of the event. */
  change: (event: LiveEvent) => void
  /** Something was missed. Load a fresh copy that is at least this new. If it fails, it is called again a little later. */
  refresh: (version: number) => Promise<void>
  status?: (status: LiveStatus) => void
  /** The time at the server, with every sign of life. It can have waited on its way, but it never comes too early. */
  time?: (now: number) => void
  /** Nobody is signed in any more. Nothing more will come. */
  signedOut?: () => void
  /** Somebody else is signed in now, or the same person with other rights. This page is about somebody who is gone, so load it again. Nothing more will come. */
  changed?: () => void
  url?: string
  /** The server sleeps between two requests and cannot call. Then this tab asks what is new, for as long as somebody looks at it. */
  asks?: boolean
}

/** Call it once per tab, and close() when the hotel leaves the screen. */
export function connectLive(o: LiveOptions): { close: () => void } {
  const order = inOrder(o)
  const status = calm(o.status)
  const start = () =>
    new Line(o, order, status, why => {
      close()
      if (why === 'changed' && o.changed) o.changed()
      else o.signedOut?.()
    })
  let line = start()

  // A page that lets go of everything can be kept by the browser, and is there at once when somebody goes back to it.
  const hide = () => line.close()
  const show = (e: PageTransitionEvent) => {
    if (e.persisted) line = start()
  }
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', show)

  const close = () => {
    window.removeEventListener('pagehide', hide)
    window.removeEventListener('pageshow', show)
    line.close()
    order.close()
    status.close()
  }
  return { close }
}

// ---- The order of the changes

const pause = (fails: number, first: number) => Math.min(30_000, first * 2 ** fails)

/** Hands over changes one after the other, however they arrive, and asks for a fresh copy when one is missing. */
export function inOrder({ version, change, refresh }: Pick<LiveOptions, 'version' | 'change' | 'refresh'>) {
  const early = new Map<number, LiveEvent>()
  let newest = 0
  let loading = false
  let fails = 0
  let lower = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let over = false

  const go = () => {
    if (loading || over) return
    for (let next = early.get(version() + 1); next; next = early.get(version() + 1)) {
      early.delete(next.version)
      try {
        change(next)
      } catch (e) {
        // Then this tab is still behind, and a fresh copy is loaded below.
        console.error('A change could not be shown.', e)
      }
    }
    for (const v of early.keys()) if (v <= version()) early.delete(v)
    if (version() >= newest) {
      clearTimeout(timer)
      timer = undefined
      fails = 0
    } else {
      // Behind. Usually the change is only a few milliseconds away.
      timer ??= setTimeout(() => void load(), pause(fails, 300))
    }
  }

  const load = async () => {
    clearTimeout(timer)
    loading = true
    fails++
    await Promise.resolve(newest)
      .then(refresh)
      .catch(() => {})
    loading = false
    timer = undefined
    go()
  }

  return {
    heard(event: LiveEvent) {
      newest = Math.max(newest, event.version)
      // So many can only wait here while no fresh copy can be loaded, and that copy will contain them all.
      if (early.size < 500) early.set(event.version, event)
      go()
    },
    /** The newest version there is, as the server says. */
    at(v: number) {
      // Older than what this tab shows. Once is nothing: this tab's own change can overtake the message. Twice means that the server went back, for example to a backup.
      lower = v < version() ? lower + 1 : 0
      if (lower > 1 && !loading && !over) {
        lower = 0
        newest = v
        early.clear()
        return void load()
      }
      newest = Math.max(newest, v)
      go()
    },
    close() {
      over = true
      clearTimeout(timer)
    },
  }
}

/** A connection that is back within three seconds is not worth a word. */
export function calm(tell: (status: LiveStatus) => void = () => {}) {
  let shown: LiveStatus = 'connecting'
  let timer: ReturnType<typeof setTimeout> | undefined
  const set = (s: LiveStatus) => {
    if (s !== shown) tell((shown = s))
  }
  return {
    now(s: LiveStatus) {
      if (s === 'connecting') return
      if (s === 'away' && shown === 'live') {
        // From the moment it was lost. Every attempt that fails says "away" again.
        timer ??= setTimeout(() => set(s), 3000)
        return
      }
      clearTimeout(timer)
      timer = undefined
      set(s)
    },
    close: () => clearTimeout(timer),
  }
}

// ---- The connection, shared by the tabs of a browser

type Word =
  | { is: 'change'; event: LiveEvent }
  /** now: left out when it is not from this moment. */
  | { is: 'at'; version: number; every: number; now?: number }
  /** `hidden`: the tab that holds the connection is in the background, where the browser slows it down. */
  | { is: 'status'; status: LiveStatus; hidden: boolean }
  | { is: 'over'; why: 'signed-out' | 'changed' }
  /** Is anybody holding the connection? */
  | { is: 'ask' }

/** Where the browser asks: while somebody works, a while after that, and when nobody has touched it for long. */
const OFTEN = 4000
const RARELY = 20_000
const SELDOM = 60_000
const BUSY = 90_000
const QUIET = 10 * 60_000
/** The same as News in src/server/live.ts. */
interface News {
  bye?: 'signed-out'
  at?: { hotel: string; who: string; version: number; every: number; now: number }
  changes?: LiveEvent[]
}

/** The server gives a sign of life this often. It says so itself in every "at". */
const EVERY = 20_000

class Line {
  private over = false
  private leading = false
  private rob = false
  private turn = new AbortController()
  private every = EVERY
  /** When there was last a sign of life, from the server or from the tab that holds the connection. */
  private heardAt = Date.now()
  private last: { version?: number; status: LiveStatus } = { status: 'connecting' }
  private channel: BroadcastChannel | null = null
  private answer: ReturnType<typeof setTimeout> | undefined
  private watch: ReturnType<typeof setInterval> | undefined
  /** The same for all tabs that share a connection. */
  private name: string

  constructor(
    private o: LiveOptions,
    private order: ReturnType<typeof inOrder>,
    private status: ReturnType<typeof calm>,
    private ended: (why: 'signed-out' | 'changed') => void,
  ) {
    this.name = `guest-ai live ${o.hotel} ${o.who ?? ''}`
    // Locks exist only on https and on localhost. Whoever asks needs none: a question holds no connection.
    if ('locks' in navigator && !o.asks) this.together()
    else this.alone()
  }

  private together() {
    this.channel = new BroadcastChannel(this.name)
    this.channel.onmessage = (e: MessageEvent<Word>) => {
      if (e.data.is === 'ask') this.reply()
      else if (!this.leading) this.hear(e.data)
    }
    document.addEventListener('visibilitychange', this.seen)
    this.watch = setInterval(() => {
      if (Date.now() - this.heardAt > this.every * 3) this.takeOver()
    }, 5000)
    this.ask()
    void this.compete()
  }

  close() {
    if (this.over) return
    this.over = true
    clearTimeout(this.answer)
    clearInterval(this.watch)
    document.removeEventListener('visibilitychange', this.seen)
    this.turn.abort()
    this.channel?.close()
  }

  // ---- Who holds the connection

  private async compete() {
    while (!this.over) {
      const turn = (this.turn = new AbortController())
      const how: LockOptions = this.rob ? { steal: true } : { signal: turn.signal }
      this.rob = false
      try {
        await navigator.locks.request(this.name, how, () => this.hold(turn.signal))
      } catch (e) {
        // AbortError: closed, or another tab took over, and then this one stands in line again.
        if ((e as Error).name !== 'AbortError') return this.alone()
      } finally {
        turn.abort()
      }
    }
  }

  /** The tab that holds the connection is asleep or stuck, and the person is looking at this one. */
  private takeOver() {
    if (this.over || this.leading || this.rob || document.hidden) return
    this.heardAt = Date.now()
    this.rob = true
    this.turn.abort()
  }

  private ask() {
    const asked = Date.now()
    this.channel?.postMessage({ is: 'ask' } satisfies Word)
    clearTimeout(this.answer)
    this.answer = setTimeout(() => {
      if (this.heardAt < asked) this.takeOver()
    }, 2000)
    this.heardAt = Math.min(this.heardAt, asked - 1)
  }

  private seen = () => {
    if (this.leading) this.reply()
    else if (!document.hidden) this.ask()
  }

  private reply() {
    if (!this.leading) return
    this.channel?.postMessage({ is: 'status', status: this.last.status, hidden: document.hidden } satisfies Word)
    if (this.last.version !== undefined) this.channel?.postMessage({ is: 'at', version: this.last.version, every: this.every } satisfies Word)
  }

  /** Without locks: every tab for itself, but only while somebody looks at it, so that forgotten tabs do not use up the connections. */
  private alone() {
    let turn: AbortController | undefined
    const look = () => {
      if (this.over || document.hidden) turn?.abort()
      else if (!turn || turn.signal.aborted) void this.hold((turn = this.turn = new AbortController()).signal)
    }
    clearInterval(this.watch)
    document.removeEventListener('visibilitychange', this.seen)
    this.seen = look
    document.addEventListener('visibilitychange', look)
    look()
  }

  // ---- What this tab does with the news

  private hear(word: Word) {
    if (this.over) return
    this.heardAt = Date.now()
    switch (word.is) {
      case 'change':
        return this.order.heard(word.event)
      case 'at':
        this.every = word.every
        if (word.now !== undefined) this.o.time?.(word.now)
        return this.order.at(word.version)
      case 'status':
        this.status.now(word.status)
        if (word.status === 'away' && word.hidden) this.takeOver()
        return
      case 'over':
        return this.ended(word.why)
      case 'ask':
    }
  }

  private say(word: Word) {
    if (word.is === 'status') this.last.status = word.status
    if (word.is === 'at') this.last.version = word.version
    if (word.is === 'change') this.last.version = word.event.version
    this.channel?.postMessage(word)
    this.hear(word)
  }

  // ---- Asking

  /** Asks again and again until the signal ends it: often while somebody works, and rarely while nobody does. */
  private wonder(signal: AbortSignal): Promise<void> {
    let next: ReturnType<typeof setTimeout> | undefined
    let asking = false
    let askedAt = 0
    let busyAt = Date.now()
    let fails = 0
    const url = new URL(this.o.url ?? '/api/live', location.href)
    const often = () => {
      const quiet = Date.now() - busyAt
      return quiet < BUSY ? OFTEN : quiet < QUIET ? RARELY : SELDOM
    }
    const plan = () => {
      clearTimeout(next)
      // Never the same moment for all the browsers of a hotel.
      if (!signal.aborted) next = setTimeout(() => void ask(), fails ? pause(fails - 1, 500) * (0.5 + Math.random() / 2) : often() * (0.9 + Math.random() / 5))
    }
    const ask = async () => {
      if (asking || signal.aborted) return
      asking = true
      askedAt = Date.now()
      const over = new AbortController()
      const stop = () => over.abort()
      const late = setTimeout(stop, 12_000)
      signal.addEventListener('abort', stop)
      try {
        url.searchParams.set('from', String(this.o.version()))
        const r = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: over.signal })
        if (!r.ok) throw new Error(`The server answered with ${r.status}.`)
        const { bye, at, changes = [] } = (await r.json()) as News
        if (signal.aborted) return
        if (bye) return this.say({ is: 'over', why: bye })
        if (!at || at.hotel !== this.o.hotel || at.who !== (this.o.who ?? at.who)) return this.say({ is: 'over', why: 'changed' })
        fails = 0
        this.say({ is: 'status', status: 'live', hidden: false })
        // Somebody else is at work, so there will be more.
        if (changes.length) busyAt = Date.now()
        for (const event of changes) this.say({ is: 'change', event })
        this.say({ is: 'at', version: at.version, every: at.every, now: at.now })
      } catch {
        if (signal.aborted) return
        fails++
        this.say({ is: 'status', status: 'away', hidden: false })
      } finally {
        clearTimeout(late)
        signal.removeEventListener('abort', stop)
        asking = false
        plan()
      }
    }
    /** Whoever begins to work wants to see the hotel as it is now. */
    const busy = () => {
      busyAt = Date.now()
      if (busyAt - askedAt > OFTEN) void ask()
    }
    void ask()
    const wakes = ['pointerdown', 'pointermove', 'keydown'] as const
    wakes.forEach(w => window.addEventListener(w, busy, { passive: true }))
    window.addEventListener('online', busy)
    return new Promise(done => {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(next)
          wakes.forEach(w => window.removeEventListener(w, busy))
          window.removeEventListener('online', busy)
          this.leading = false
          done()
        },
        { once: true },
      )
    })
  }

  // ---- Holding the connection

  /** Stays connected until the signal ends it. */
  private hold(signal: AbortSignal): Promise<void> {
    if (signal.aborted) return Promise.resolve()
    this.leading = true
    if (this.o.asks) return this.wonder(signal)
    let source: EventSource | undefined
    let again: ReturnType<typeof setTimeout> | undefined
    let latest = Infinity
    let since = 0
    let fails = 0

    const connect = () => {
      drop()
      const s = (source = new EventSource(this.o.url ?? '/api/live'))
      expect(15_000)
      s.addEventListener('at', (e: MessageEvent<string>) => {
        const at = JSON.parse(e.data) as { hotel: string; who: string; version: number; every: number; now?: number }
        if (at.hotel !== this.o.hotel || at.who !== (this.o.who ?? at.who)) return this.say({ is: 'over', why: 'changed' })
        expect(at.every * 2.5)
        since ||= Date.now()
        // Every time, because a tab that was asleep and held the connection before can have told the others something else.
        this.say({ is: 'status', status: 'live', hidden: document.hidden })
        this.say({ is: 'at', version: at.version, every: at.every, now: at.now })
      })
      s.addEventListener('change', (e: MessageEvent<string>) => {
        expect(this.every * 2.5)
        this.say({ is: 'change', event: JSON.parse(e.data) as LiveEvent })
      })
      s.addEventListener('bye', (e: MessageEvent<string>) => {
        const { why } = JSON.parse(e.data) as { why: string }
        // The server knows only who was signed in when this connection began. A new password, for example, signs the same person in again. So call once more: the first answer is about now.
        if (why === 'signed-out' && !since) return this.say({ is: 'over', why })
        // This browser has too many lines open, or the server has. Calling again at once would only push out another one.
        if (why === 'busy') fails = Math.max(fails, 6)
        lost(why === 'busy')
      })
      s.addEventListener('error', () => lost())
    }
    const drop = () => {
      source?.close()
      source = undefined
      clearTimeout(again)
      again = undefined
      latest = Infinity
    }
    /** A dead network does not say goodbye. The server is heard every few seconds, or it is not there. */
    const expect = (ms: number) => {
      latest = Date.now() + ms
    }
    // By the clock on the wall, because a timer stands still while a laptop sleeps.
    const silence = setInterval(() => {
      if (Date.now() > latest) lost()
    }, 1000)
    const lost = (busy = false) => {
      if (signal.aborted) return
      drop()
      // A server that takes the call and hangs up at once must not be called without a pause.
      if (since && Date.now() - since > 10_000 && !busy) fails = 0
      since = 0
      // Never the same moment for all the browsers of a hotel.
      again = setTimeout(connect, pause(fails++, 500) * (0.5 + Math.random() / 2))
      this.say({ is: 'status', status: 'away', hidden: document.hidden })
    }
    /** The person is back, or the network is. Do not let them wait for the end of a pause. */
    const wake = (e: Event) => {
      if (document.hidden) return
      const asleep = Date.now() - this.heardAt > this.every * 1.5
      // After a change of network the old connection is dead, even if nothing says so yet.
      if (again === undefined && !asleep && e.type !== 'online') return
      since = 0
      fails = 0
      connect()
    }

    connect()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    return new Promise(done => {
      const stop = () => {
        drop()
        clearInterval(silence)
        document.removeEventListener('visibilitychange', wake)
        window.removeEventListener('online', wake)
        this.leading = false
        done()
      }
      signal.addEventListener('abort', stop, { once: true })
    })
  }
}
