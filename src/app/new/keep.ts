// The hotel that somebody is setting up stays in this browser until it is finished. The name, the address and the password of a person never do.
import { z } from 'zod'
import { FORMS, SHARED_PARTS } from '@/core/building'
import { drawn, STEPS, type Draft } from './draft'

const KEY = 'guest-ai new hotel'
/** One more whenever a draft looks different from before, so that no page reads an old one. */
const SHAPE = 2
/** Whoever is in the middle of it in this tab goes on without being asked, also after a reload. */
const HERE = 'guest-ai setting up'

const zOwn = z.object({ number: z.string(), listed: z.string(), kind: z.string(), out: z.literal(true) }).partial()
const zKind = z.object({ id: z.string(), name: z.string(), price: z.string(), sleeps: z.string().nullable(), beds: z.string().nullable(), minutes: z.string().nullable(), there: z.string().optional() })
const zSaved = z.object({
  shape: z.literal(SHAPE),
  step: z.number().int().min(1).max(STEPS.length),
  draft: z.object({
    answers: z.object({
      form: z.enum([...FORMS, 'own']), floors: z.number(), perFloor: z.number(), roof: z.enum(['pitched', 'flat']), shared: z.array(z.enum(SHARED_PARTS)),
      numbers: z.object({ style: z.enum(['sides', 'order']), lowest: z.union([z.literal(0), z.literal(1)]) }).nullable(),
    }),
    said: z.string(), pasted: z.string(),
    own: z.record(z.string(), zOwn),
    kinds: z.array(zKind).min(1),
    name: z.string(), known: z.string().nullable(), there: z.boolean().optional(), timezone: z.string(), currency: z.string(), checkInFrom: z.number().nullable(), checkOutBy: z.number().nullable(),
  }),
})
export interface Saved {
  /** The furthest question that somebody has come to. */
  step: number
  draft: Draft
}
/** Some browsers allow nobody to keep anything. Then the page says nothing about it. */
const quietly = <T>(f: () => T): T | null => {
  try {
    return f()
  } catch {
    return null
  }
}
export const keep = (step: number, draft: Draft): boolean =>
  quietly(() => {
    localStorage.setItem(KEY, JSON.stringify({ shape: SHAPE, step, draft }))
    sessionStorage.setItem(HERE, '1')
    return true
  }) ?? false
export function kept(): (Saved & { here: boolean }) | null {
  const text = quietly(() => localStorage.getItem(KEY))
  const read = text ? quietly(() => zSaved.safeParse(JSON.parse(text))) : null
  if (!read?.success) return null
  const saved = read.data as Saved
  // Whatever is in there has to be a building after all.
  return quietly(() => (drawn(saved.draft).rooms.length >= 0 ? { ...saved, here: sessionStorage.getItem(HERE) !== null } : null))
}
export const forget = () =>
  quietly(() => {
    localStorage.removeItem(KEY)
    sessionStorage.removeItem(HERE)
  })
