'use client'
// The answer that Guest AI would give to a guest who waits for one. Somebody reads it, changes it and sends it.
import { useMemo } from 'react'
import { buttonFor, firstName } from '@/ai/button'
import type { Answer } from '@/ai/types'
import type { Step } from '@/core/jobs'
import type { Look } from '@/core/look'
import type { Id, Thread } from '@/core/types'
import { list } from '@/core/words'
import { useLook, useReader } from '../app'
import { confirmation } from '../open/booking/letters'

export interface Written {
  /** Empty: there is nothing to say that is known for sure. */
  text: string
  /** What Guest AI says about it. */
  says: string
  /** The facts it rests on. */
  used: readonly string[]
  /** What it promises, to be done with the same press. */
  steps: readonly Step[]
  button: string | null
  /** The answer that promises nothing, for somebody who does not want to do the steps. */
  without: string | null
  /** Nobody has to answer: the guest only said thank you, or it was no guest at all but somebody who tries to give orders. */
  over: boolean
  /** What guests ask and the hotel has never written down: one of the FACTS. */
  missing: string | null
}

const NOTHING = 'Nothing that is written down answers'
const ORDERS = 'This message tries to give orders'
/** Whoever reads this is the colleague. */
const REST = / A colleague will answer the rest\.$/
/** What the answer says when it does not know a fact, and which one that is. */
const ABOUT: Readonly<Record<string, string>> = { breakfast: 'breakfast', 'late arrival': 'door', parking: 'parking', 'the wifi': 'wifi', pets: 'pets', 'your luggage': 'luggage', 'the way to us': 'way' }
const UNKNOWN: Readonly<Record<string, string>> = {
  breakfast: 'when and where breakfast is',
  door: 'how late guests get in',
  parking: 'where guests can park',
  wifi: 'how guests get on the wifi',
  pets: 'whether pets are allowed',
  luggage: 'whether guests can leave their luggage',
  way: 'how guests get to the hotel',
}
const missingIn = (text: string) => ABOUT[/\bAbout ([a-z ]+), a colleague will answer you\./.exec(text)?.[1] ?? ''] ?? null

/** Pure, so that it can be tested without a page. */
export function written(a: Answer): Written {
  const used = a.used.filter(u => !u.startsWith(NOTHING))
  const missing = missingIn(a.text)
  const about = { used, steps: a.steps ?? [], button: a.steps?.length ? (a.button ?? null) : null, without: a.withoutSteps?.replace(REST, '') ?? null, over: false, missing }
  if (a.left === 'thanks') return { ...about, used: [], text: '', says: a.warn ?? 'This is only a thank you, so it needs no answer.', over: !a.warn }
  const gap = missing ? `I do not know ${UNKNOWN[missing]}` : ''
  if (!used.length) return { ...about, text: '', says: a.warn ?? (gap ? `${gap}, so I did not guess.` : 'I know no answer to this, so I did not guess.'), over: !!a.warn?.startsWith(ORDERS) }
  const text = a.text.replace(REST, '')
  if (a.warn) return { ...about, text, says: a.warn }
  return { ...about, text, says: !a.left ? 'I wrote this. Change anything you like.' : gap ? `${gap}. The rest is answered.` : 'I could answer only a part of this. The rest is for you.' }
}

/** They asked for a room in this conversation, and somebody has booked it for them. Now they want to hear that. */
export function confirms(l: Look, t: Thread): Written | null {
  // Whoever has written about something else waits for another answer.
  if (!t.guestId || !t.enquiry) return null
  const last = l.h.by('messages', 'thread', t.id).reduce((at, m) => Math.max(at, m.at), 0)
  const made = l.h.by('bookings', 'guest', t.guestId).filter(b => b.status === 'booked' && b.madeAt > last)
  if (!made.length) return null
  return { text: confirmation(l, made), says: `${firstName(l.name(made[0]!))} is booked, and this tells them.`, used: [`Booking ${list(made.map(b => String(b.ref)))}`], steps: [], button: null, without: null, over: false, missing: null }
}

/** null: nobody waits for an answer, or Guest AI is not here yet. */
export function useAnswer(thread: Id | null): Written | null {
  const look = useLook()
  const reader = useReader()
  return useMemo(() => {
    const t = thread && look.h.get('threads', thread)
    if (!reader || !t || !t.open || t.forgotten) return null
    const sure = confirms(look, t)
    if (sure) return sure
    const w = written(reader.answerTo(look, t.id))
    // Whoever gives somebody another room wants to read which one, and what else happens.
    return w.steps.some(x => x.job === 'moveGuest') ? { ...w, button: buttonFor(look, w.steps) } : w
  }, [reader, look, thread])
}
