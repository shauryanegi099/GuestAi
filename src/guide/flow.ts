'use client'
// Where somebody is in the first conversation, and what comes of an answer: the next question, a look into Cloudbeds, or the way out.
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Route } from 'next'
import { useRouter } from 'next/navigation'
import { send } from '@/app/public/send'
import type { Theirs } from '@/move/cloudbeds'
import { PRACTICE } from '@/move/practice'
import { still } from '@/ui/still'
import { ball } from './ball'
import { talk } from './conversation'
import { factFor } from './facts'
import { keepMet, type Met } from './met'
import { again, found, heard, opening, skipped, type Heard, type Turn } from './script'
import { keepThere, type There } from './there'
import { useTour } from './tour-store'

interface Now {
  turn: Turn
  met: Met
  /** What stands in Cloudbeds, as soon as there was a key. */
  there?: There
}
interface At {
  now: Now
  before: readonly Now[]
}
/** So long it looks as if it thinks, even when it knows at once. An answer that is there before the question has ended feels like no answer. */
const THINKS = 420
/** Nobody likes silence at the other end of a line. After this it says that it is still there. */
const LATE = 1500
const pause = (ms: number) => new Promise(done => setTimeout(done, ms))

export function useFlow(claude: boolean) {
  const router = useRouter()
  const [at, setAt] = useState<At>(() => ({ now: { turn: opening(), met: {} }, before: [] }))
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  /** What is true now, for everything that comes later than the picture it was made for. */
  const here = useRef(at)
  /** An answer that is still being looked for does not count any more when somebody has said something else. */
  const run = useRef(0)
  /** Where the last answer was given. */
  const from = useRef(at)
  const stays = useRef(true)
  const talked = useRef<{ said: string; say: string }[]>([])

  const put = (next: At) => {
    here.current = next
    setAt(next)
    setBusy(false)
  }
  const go = (was: At, next: Now) => {
    const same = next.turn.asks === was.now.turn.asks
    put({ now: next, before: same ? was.before : [...was.before, was.now].slice(-12) })
    // Whoever comes again and skips everything has not taken back what they said the last time.
    if (Object.keys(next.met).length) keepMet(next.met)
  }
  /** more: they have only finished their sentence, so it answers the question before once more. */
  async function say(text: string, more = false) {
    const t = text.trim()
    if (!t || !stays.current) return
    const mine = ++run.current
    const was = more ? from.current : here.current
    from.current = was
    const { turn, met, there } = was.now
    const name = there?.hotel.name
    const takes = (h: Heard) => {
      if ('asks' in h) return false
      if ('turn' in h) go(was, { ...h, there })
      else void (h.go === 'practice' ? look(PRACTICE) : leave(h.go))
      return true
    }
    if (takes(heard(turn.asks, t, met, name))) return
    // It was a question, or something that only somebody cleverer understands. Whatever is said about a key stays here.
    setBusy(true)
    const late = setTimeout(() => talk.aside('Let me think.'), LATE)
    const ask = claude && turn.asks !== 'key' ? send<{ say: string; answer: string }>('/api/welcome', { text: t.slice(0, 400), asks: turn.asks, met, before: talked.current }) : null
    const [r] = await Promise.all([ask, pause(THINKS)])
    clearTimeout(late)
    if (mine !== run.current) return
    if (r?.ok && r.answer && takes(heard(turn.asks, r.answer, met, name))) return
    const words = r?.ok ? r.say : factFor(t)
    talked.current = [...talked.current, { said: t.slice(0, 400), say: words }].slice(-4)
    go(was, { ...was.now, turn: again(turn.asks, words, name) })
  }
  /** Opens their hotel in Cloudbeds. The key is not written down anywhere on the way. */
  async function look(key: string) {
    const was = here.current
    const mine = ++run.current
    setBusy(true)
    const late = setTimeout(() => talk.aside('One moment, I am looking.'), LATE / 2)
    const [a] = await Promise.all([send<{ hotel: Theirs }>('/api/move/look', { key }), pause(THINKS)])
    clearTimeout(late)
    if (mine !== run.current) return
    go(was, a.ok ? { met: was.now.met, turn: found(a.hotel), there: { key, hotel: a.hotel } } : { ...was.now, turn: again('key', a.error) })
  }
  async function leave(to: 'demo' | 'new') {
    if (!stays.current) return
    stays.current = false
    run.current++
    const { now } = here.current
    setLeaving(true)
    // Whoever talks goes on talking while they are shown around. In the set-up there is only something to press and to type.
    if (to === 'demo') talk.types(true)
    else talk.close()
    // The words go first. Then the white of this page stays in front until the next one has come.
    await pause(still() ? 0 : 320)
    await ball.cover(0)
    if (to === 'demo') {
      const r = await send('/api/demo', {})
      if (!r.ok) {
        ball.bare()
        stays.current = true
        setLeaving(false)
        talk.answered()
        return go(here.current, { ...now, turn: again('end', `The demo hotel did not open. ${r.error}`, now.there?.hotel.name) })
      }
      useTour.getState().begin()
    }
    keepThere(now.there ?? null)
    router.push((to === 'demo' ? '/demo/today' : '/new') as Route)
  }
  function back() {
    const { before } = here.current
    run.current++
    const last = before.at(-1)
    // At the very beginning there is nothing before it, so it only says it again.
    put(last ? { now: last, before: before.slice(0, -1) } : { ...here.current, now: { ...here.current.now, turn: { ...here.current.now.turn } } })
  }
  function skip() {
    run.current++
    const { now } = here.current
    go(here.current, { ...now, turn: skipped(now.met, now.there?.hotel.name) })
  }

  const said = useEffectEvent((text: string, more: boolean) => void say(text, more))
  const wishes = useEffectEvent((wish: 'back' | 'all' | 'on' | 'wait') => {
    if (wish === 'back') back()
    else if (wish === 'all') skip()
    else if (wish === 'on') void say('skip')
  })
  useEffect(() => talk.tell({ said: (t, more) => said(t, more), wish: w => wishes(w), loud: x => ball.loud(x), word: () => ball.word() }), [])
  useEffect(() => {
    void talk.again()
    return () => {
      if (stays.current) talk.close()
    }
  }, [])
  return { now: at.now, first: !at.before.length, busy, leaving, say, look, leave, back, skip }
}
