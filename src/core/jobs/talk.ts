import { z } from 'zod'
import type { Look } from '../look'
import { readMessage } from '../read'
import type { Thread } from '../types'
import { sameName } from '../words'
import { REMOVED } from './forget'
import { DESK, job, zId, zText } from './kit'

/** The conversation a message goes to: the one given, or the newest one with the guest of a booking. */
const threadFor = (l: Look, a: { thread: string | null; booking: string | null }): Thread | null => {
  if (a.thread) return l.h.get('threads', a.thread) ?? null
  const b = l.booking(a.booking)
  return b ? ([...l.h.by('threads', 'guest', b.guestId)].sort((x, y) => y.at - x.at)[0] ?? null) : null
}
export const threadName = (l: Look, t: Thread) => l.h.get('guests', t.guestId)?.name ?? t.name
const nameFor = (l: Look, a: { thread: string | null; booking: string | null }) => {
  const t = threadFor(l, a)
  const b = l.booking(a.booking)
  return b ? l.who(b) : t ? l.writer(t) : ''
}
/** How to reach the guest of a booking who has never written. */
const viaFor = (l: Look, a: { booking: string | null }) => {
  const b = l.booking(a.booking)
  const g = b && l.guest(b)
  return g?.email ? 'Email' : g?.phone ? 'Phone' : ''
}
const body = (t: string) => {
  const r = readMessage(t)
  return r.ok ? r.value : ''
}

export const talkJobs = {
  message: job({
    name: 'Send a message to a guest', group: 'Messages', rule: 'ask', locked: true, final: 'A message that was sent cannot be taken back.', who: DESK, needs: 'a guest and the text',
    help: 'Answers a conversation (thread), or writes to the guest of a booking. Never promise anything that the hotel has not done.',
    args: z.object({ thread: zId.nullable().default(null), booking: zId.nullable().default(null), text: zText }),
    check(l, a) {
      const name = nameFor(l, a)
      if (!name) return a.thread ? 'I cannot find that conversation.' : 'Choose who the message is for.'
      const [t, b] = [threadFor(l, a), l.booking(a.booking)]
      if (t?.forgotten || (b && l.guest(b).forgotten)) return REMOVED
      // What is meant for one guest never goes to another one.
      if (t && b && (t.guestId ? t.guestId !== b.guestId : !sameName(t.name, l.name(b)))) return `That conversation is with ${l.writer(t)}.`
      if (!t && !viaFor(l, a)) return `There is no email address or phone number for ${name} yet.`
      const r = readMessage(a.text)
      return r.ok ? '' : r.error
    },
    say: (l, a) => [`Send to ${nameFor(l, a)}: "${body(a.text)}"`, `Sent a message to ${nameFor(l, a)}`],
    run(w, a, l) {
      let id = threadFor(l, a)?.id
      if (!id) {
        const b = l.booking(a.booking)!
        id = w.id()
        w.add('threads', { id, guestId: b.guestId, name: l.name(b), via: viaFor(l, a), open: false, enquiry: null, at: w.now, forgotten: false })
      } else w.set('threads', id, { open: false, at: w.now })
      w.add('messages', { id: w.id(), threadId: id, from: 'hotel', text: body(a.text), at: w.now, by: w.by.name })
      return id
    },
  }),

  thread: job({
    name: 'Mark a conversation as done', group: 'Messages', rule: 'do', who: DESK, needs: 'a conversation',
    help: 'open false: the guest needs no answer. open true: it waits for an answer again.',
    args: z.object({ thread: zId, open: z.boolean() }),
    check(l, a) {
      const t = l.h.get('threads', a.thread)
      if (!t) return 'I cannot find that conversation.'
      if (t.forgotten) return REMOVED
      return t.open === a.open ? `That conversation is already ${a.open ? 'open' : 'done'}.` : ''
    },
    say(l, a) {
      const t = `the conversation with ${l.writer(l.h.get('threads', a.thread)!)} as ${a.open ? 'waiting' : 'done'}`
      return [`Mark ${t}`, `Marked ${t}`]
    },
    run(w, a) {
      w.set('threads', a.thread, { open: a.open })
    },
  }),
}
