// The real conversation of the screens, without a server.
import { understand } from '@/ai/reader'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import type { Entry } from '@/core/types'
import { Conversation } from '@/hotel/conversation'
import type { HotelStore } from '@/hotel/store'
import { demo, LENA, NOW } from '../core/kit'

/** Somebody at the desk, with a hotel that lives in this browser alone. */
export function desk() {
  let state = { look: Look.at(demo(), NOW), entries: [] as Entry[] }
  let made = 0
  const heard: ((now: typeof state, was: typeof state) => void)[] = []
  const how = { now: NOW, by: LENA, via: 'ai' as const }
  const store = {
    me: { ...LENA, demo: false },
    claude: false,
    state: { getState: () => state, subscribe: (f: (typeof heard)[number]) => (heard.push(f), () => {}) },
    get look() {
      return state.look
    },
    now: () => NOW,
    preview: (steps: Parameters<typeof run>[1]) => run(state.look.h, steps, { ...how, seed: 'preview' }),
    bring: async () => {},
    // Nothing is ever on its way to a server here.
    unsent: () => false,
    async do(steps: Parameters<typeof run>[1]) {
      const o = run(state.look.h, steps, { ...how, seed: `d${++made}` })
      if (!o.ok) return { ok: false, error: o.error }
      const was = state
      state = { ...was, look: Look.at(o.state, NOW) }
      for (const f of heard) f(state, was)
      return { ok: true, entries: [{ id: `d${made}`, version: made, lines: o.done.map(d => d.past) }] }
    },
  }
  const talk = new Conversation({ store: store as unknown as HotelStore, read: understand })
  talk.open()
  return { talk, look: () => state.look, does: store.do }
}
