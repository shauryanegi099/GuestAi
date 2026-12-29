// What somebody told Guest AI in the first conversation. It stays in their browser. Only when they register a hotel does it go along with it.
import { create } from 'zustand'

export interface Met {
  name?: string
  hotel?: string
  /** What the hotel runs on today. */
  uses?: string
  /** What takes most of their time. */
  first?: string
  /** Where they heard about Guest AI. */
  heard?: string
}
const KEYS = ['name', 'hotel', 'uses', 'first', 'heard'] as const
const LONGEST = 80
const PLACE = 'guest-ai met'

/** Only what it knows, and only as long as it may be. What stands in the browser can have been changed there. */
export function metFrom(x: unknown): Met {
  if (!x || typeof x !== 'object') return {}
  const all = x as Record<string, unknown>
  return Object.fromEntries(KEYS.flatMap(k => (typeof all[k] === 'string' && all[k].trim() ? [[k, all[k].trim().slice(0, LONGEST)]] : [])))
}
export function readMet(): Met {
  try {
    return metFrom(JSON.parse(localStorage.getItem(PLACE) ?? 'null'))
  } catch {
    return {}
  }
}
export function keepMet(met: Met) {
  try {
    localStorage.setItem(PLACE, JSON.stringify(met))
  } catch {}
}
export function forgetMet() {
  try {
    localStorage.removeItem(PLACE)
  } catch {}
}

// ---- the sound
const SOUND = 'guest-ai welcome sound'
const wanted = () => {
  try {
    return localStorage.getItem(SOUND) !== 'off'
  } catch {
    return true
  }
}
/** Whether Guest AI speaks while it shows somebody around. In the hotel itself it is silent until somebody switches that on in the settings. */
export const useSound = create<{ on: boolean; mute: boolean; set(on: boolean): void }>(set => ({
  on: typeof window === 'undefined' || wanted(),
  /** It may not speak yet: nobody has pressed anything on this page, and until then the browser keeps it silent. */
  mute: false,
  set(on) {
    try {
      localStorage.setItem(SOUND, on ? 'on' : 'off')
    } catch {}
    set({ on })
  },
}))
