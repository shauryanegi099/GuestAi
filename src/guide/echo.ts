// A computer with loudspeakers hears itself speak. The browser takes most of that out of the microphone, but not always all of it. So whatever was heard is laid beside what Guest AI has just said, word by word and moment by moment, and only the rest belongs to a person.

export interface Timed {
  /** As it was written. */
  raw: string
  /** As it can be compared: small letters, and nothing around them. */
  w: string
  /** When it was said, or when it was first heard. */
  at: number
}
export const tokens = (text: string): Omit<Timed, 'at'>[] =>
  text.split(/\s+/).flatMap(raw => {
    const w = raw.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '')
    return w ? [{ raw, w }] : []
  })

/** So many letters differ. */
function far(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + Number(a[i - 1] !== b[j - 1])))
    row = next
  }
  return row[b.length]!
}
/** How much two words sound alike, 0 to 1. unfinished: it is still being understood, so it can be the beginning of a longer one. */
export function alike(a: string, b: string, unfinished = false): number {
  if (a === b) return 1
  if (unfinished && a.length > 1 && b.startsWith(a)) return 0.8
  const most = Math.max(a.length, b.length)
  if (most < 4) return 0
  const k = 1 - far(a, b) / most
  return k >= 0.55 ? k : 0
}

/** A word is heard a moment after it was said. Longer than this, and it is not the same one. When exactly it is said is only known for whole sentences, so it may also seem to come too early. */
export const LATE = 1800
const EARLY = -700
const SKIPPED = 0.05

/** Whoever says one of these is a person, also when the next words are ones that Guest AI has just said: "Yes, with Cloudbeds". */
const PERSON = /^(yes|yeah|yep|yup|no|nope|nah|okay|ok|sure|wait|stop|hello|hey|hi|sorry|um+|uh+|well|actually)$/

export interface Own {
  /** The first of the heard words that belongs to a person. */
  first: number
  /** So many before it are words that Guest AI has just said. */
  hits: number
}
/** Nobody says by chance the same words in the same order at the same moment. */
export const isEcho = ({ first, hits }: Own) => hits >= 3 && hits / first >= 0.7

/** It is quiet, and still it hears itself here: over is when it has stopped. sound: whether anybody has made a sound since then, or null where that cannot be measured. */
export function theirs(heard: readonly Pick<Timed, 'w' | 'at'>[], said: readonly Pick<Timed, 'w' | 'at'>[], over: number, sound: boolean | null): number {
  const { first } = ownWords(heard, said)
  if (first < heard.length || sound === false) return first
  // Every word of it has just been said by Guest AI too: "with Cloudbeds?", and somebody answers "Cloudbeds". Its own voice arrives at once or not at all, so whatever comes later is an answer.
  const late = heard.findIndex(h => h.at > over + 1100)
  return late < 0 ? first : late
}

/** Lays the heard words beside the ones that were said. */
export function ownWords(heard: readonly Pick<Timed, 'w' | 'at'>[], said: readonly Pick<Timed, 'w' | 'at'>[]): Own {
  let best = Array.from({ length: said.length + 1 }, () => ({ k: 0, hits: 0, last: -1 }))
  let [top, out] = [0, { first: 0, hits: 0 }]
  heard.forEach((h, i) => {
    // A short word that nobody has said is easily misheard. A long one is somebody's.
    const strange = PERSON.test(h.w) ? 4 : h.w.length < 4 ? 0.45 : 1
    const next = [{ ...best[0]!, k: best[0]!.k - strange }]
    said.forEach((s, j) => {
      const lag = h.at - s.at
      const same = lag > EARLY && lag < LATE ? alike(h.w, s.w, i === heard.length - 1) : 0
      const ways = [{ ...best[j + 1]!, k: best[j + 1]!.k - strange }, { ...next[j]!, k: next[j]!.k - SKIPPED }]
      if (same) ways.push({ k: best[j]!.k + same, hits: best[j]!.hits + 1, last: i })
      next.push(ways.reduce((a, b) => (b.k > a.k ? b : a)))
    })
    best = next
    // One misheard word between its own ones is not a person yet.
    const most = best.reduce((a, b) => (b.last === i && (a.last !== i || b.k > a.k) ? b : a))
    if (most.last === i && most.k > top - 1) [top, out] = [Math.max(top, most.k), { first: i + 1, hits: most.hits }]
  })
  return out
}
