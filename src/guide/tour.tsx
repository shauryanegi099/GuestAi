'use client'
// Guest AI shows somebody around the hotel. The golden ball sits in a small card that goes from place to place, and light stays only on what it is talking about. The hotel behind it waits until the tour is over.
// Whoever has talked to it in the welcome goes on talking: it moves on by itself, waits when somebody says so, and answers what they ask.
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/ui/button'
import { still } from '@/ui/still'
import { useApp, useMe, usePlace } from '@/hotel/app'
import { readerNow } from '@/hotel/mind'
import { asMeant } from '@/hotel/speech'
import { answerIn, endsTour } from './answers'
import { ball } from './ball'
import { talk, useTalk } from './conversation'
import { useBall } from './layer'
import { readMet, useSound } from './met'
import { stopsFor } from './steps'
import { useTour } from './tour-store'
import { voice } from './voice'
import s from './tour.module.css'

interface Box {
  x: number
  y: number
  w: number
  h: number
}
/** Between the card, the light and the edge of the window. */
const GAP = 18
const EDGE = 16
/** The light reaches this far beyond the thing itself. */
const AIR = 8
const NARROW = 720
/** Time to look at it after the last word, before it goes on by itself. After an answer there is more to think about. */
const [LOOKS, THINKS] = [1300, 2800]
/** Without a voice somebody reads, and needs this long for one letter. */
const READS = 45
/** The line is closed when nobody is shown around any more. A moment later, because while the site is being built React takes everything away once and puts it back. */
let closing: ReturnType<typeof setTimeout> | undefined
const HOW = 'I go on by myself. Say "wait" or "back" whenever you like, or ask me something.'

/** What can be seen of it. */
function seen(el: Element | null): Box | null {
  const r = el?.getBoundingClientRect()
  if (!r || r.width < 8 || r.height < 8) return null
  const [x, y] = [Math.max(EDGE / 2, r.x - AIR), Math.max(EDGE / 2, r.y - AIR)]
  const [w, h] = [Math.min(innerWidth - EDGE / 2, r.right + AIR) - x, Math.min(innerHeight - EDGE / 2, r.bottom + AIR) - y]
  return w > 8 && h > 8 ? { x, y, w, h } : null
}
/** The first place of this name that can be seen. A phone hides some and shows others. */
function first(name: string): Box | null {
  for (const el of document.querySelectorAll(`[data-guide="${name}"]`)) {
    const box = seen(el)
    if (box) return box
  }
  return null
}
/** Where the card stands best: beside the thing, and never over it as long as there is room anywhere else. */
export function placeFor(thing: Box | null, card: { w: number; h: number }, view: { w: number; h: number }): { x: number; y: number } {
  const [right, bottom] = [view.w - card.w - EDGE, view.h - card.h - EDGE]
  const inside = (v: number, most: number) => Math.min(Math.max(EDGE, v), Math.max(EDGE, most))
  if (!thing) return { x: view.w <= NARROW ? inside((view.w - card.w) / 2, right) : EDGE * 2, y: bottom - (view.w <= NARROW ? 0 : EDGE) }
  if (view.w <= NARROW) return { x: inside((view.w - card.w) / 2, right), y: thing.y + thing.h / 2 > view.h / 2 ? inside(thing.y - card.h - GAP, Math.min(bottom, 64)) : bottom }
  const middle = inside(thing.y + thing.h / 2 - card.h / 2, bottom)
  if (thing.x + thing.w + GAP <= right) return { x: thing.x + thing.w + GAP, y: middle }
  if (thing.x - GAP - card.w >= EDGE) return { x: thing.x - GAP - card.w, y: middle }
  const along = inside(thing.x + thing.w - card.w, right)
  if (thing.y - GAP - card.h >= EDGE) return { x: along, y: thing.y - GAP - card.h }
  if (thing.y + thing.h + GAP <= bottom) return { x: inside(thing.x, right), y: thing.y + thing.h + GAP }
  // It fills the window. Then the card lies on its lower left corner, where the fewest words are.
  return { x: inside(thing.x + GAP, right), y: inside(thing.y + thing.h - card.h - GAP, bottom) }
}

export default function Tour() {
  const { places, store } = useApp()
  const me = useMe()
  const { page } = usePlace()
  const at = useTour(t => t.at) ?? 0
  const { go, end } = useTour.getState()
  const sound = useSound()
  const stops = useMemo(() => stopsFor(me.role, readMet()), [me.role])
  const i = Math.min(at, stops.length - 1)
  const stop = stops[i]!
  const last = i === stops.length - 1
  const [name] = useState(() => readMet().name?.split(' ')[0])
  const title = last && name ? `That is all, ${name}` : stop.title
  const card = useRef<HTMLDivElement>(null)
  const light = useRef<HTMLDivElement>(null)
  const place = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  useBall(place)

  // The page of this step
  useEffect(() => {
    if (places.get().page !== stop.page || Object.keys(places.get().params).some(k => ['b', 'room', 'new', 'line'].includes(k))) places.go(stop.page)
    window.scrollTo(0, 0)
    // What stands further down a page comes into view, and the page goes back to its top afterwards.
    let back = () => {}
    const frame = requestAnimationFrame(() => {
      if (!stop.at || first(stop.at)) return
      const el = document.querySelector(`[data-guide="${stop.at}"]`)
      const box = el?.parentElement?.closest('[data-guide="work"]')
      if (!el || !box) return
      const was = box.scrollTop
      el.scrollIntoView({ block: 'center' })
      back = () => void (box.scrollTop = was)
    })
    return () => {
      cancelAnimationFrame(frame)
      back()
    }
  }, [places, stop])

  // Everything else waits. Whoever goes on with the keyboard stays in the card.
  useEffect(() => {
    const mine = card.current!.parentElement!
    const others = [...document.body.children].filter(el => el !== mine && !el.hasAttribute('data-guide-layer') && !['SCRIPT', 'STYLE'].includes(el.tagName) && !el.hasAttribute('inert'))
    others.forEach(el => el.setAttribute('inert', ''))
    const from = document.activeElement
    next.current?.focus({ preventScroll: true })
    return () => {
      others.forEach(el => el.removeAttribute('inert'))
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true })
    }
  }, [])

  // The light and the card glide to where the thing is, and stay there while the page moves.
  const now = useRef<{ box: Box; on: number; x: number; y: number } | null>(null)
  useEffect(() => {
    let frame = 0
    let before = performance.now()
    const quick = still()
    const draw = (t: number) => {
      frame = requestAnimationFrame(draw)
      const [c, l] = [card.current, light.current]
      if (!c || !l) return
      const k = quick ? 1 : 1 - Math.exp((-Math.min(64, t - before) / 1000) * 7.5)
      before = t
      const thing = stop.at && places.get().page === stop.page ? first(stop.at) : null
      const to = placeFor(thing, { w: c.offsetWidth, h: c.offsetHeight }, { w: innerWidth, h: innerHeight })
      const n = (now.current ??= { box: thing ?? { x: 0, y: 0, w: innerWidth, h: innerHeight }, on: 0, x: to.x, y: to.y })
      const near = (a: number, b: number) => (Math.abs(a - b) < 0.3 ? b : a + (b - a) * k)
      if (thing) {
        // The first light does not come flying from somewhere. It opens where it belongs.
        if (n.on < 0.01) n.box = { x: thing.x - 30, y: thing.y - 30, w: thing.w + 60, h: thing.h + 60 }
        n.box = { x: near(n.box.x, thing.x), y: near(n.box.y, thing.y), w: near(n.box.w, thing.w), h: near(n.box.h, thing.h) }
      }
      n.on = near(n.on, thing ? 1 : 0)
      n.x = near(n.x, to.x)
      n.y = near(n.y, to.y)
      l.style.transform = `translate(${n.box.x}px, ${n.box.y}px)`
      l.style.width = `${n.box.w}px`
      l.style.height = `${n.box.h}px`
      l.style.opacity = String(n.on < 0.01 ? 0 : n.on)
      c.style.transform = `translate(${n.x}px, ${n.y}px)`
      ball.follow()
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [places, stop])

  const { line, turn: whose, words: hears } = useTalk()
  const on = line === 'on'
  /** They came here talking. */
  const [talks] = useState(on)
  /** At this step they have asked it to wait. */
  const [held, setHeld] = useState(-1)
  const [asked, setAsked] = useState<{ i: number; say: string } | null>(null)
  const answer = asked?.i === i ? asked.say : null
  const text = !i && talks ? `${stop.text} ${HOW}` : stop.text
  const words = answer ?? `${title}. ${text}`
  const begun = useRef(0)
  useEffect(() => talk.types(false), [])
  useEffect(() => {
    begun.current = performance.now()
    talk.says({ text: words, question: '', nods: false, whole: () => false }, sound.on)
  }, [words, asked, i, sound.on])
  useEffect(() => ball.is(whose === 'hears' ? 'listens' : whose), [whose])

  const leave = useCallback(() => {
    talk.hush()
    talk.close()
    ball.is('calm')
    // It goes to where it can always be found from now on.
    const box = document.querySelector('[data-guide="box"] [data-ball]')
    ball.into(box)
    end()
  }, [end])
  const said = useEffectEvent((heard: string) => {
    const t = asMeant(heard)
    if (endsTour(t)) return leave()
    const { look, entries } = store.state.getState()
    setAsked({ i, say: answerIn(t, readerNow()?.understand(t, { look, by: store.me, context: { screen: stop.page }, entries }) ?? null) })
  })
  const wishes = useEffectEvent((wish: 'back' | 'all' | 'on' | 'wait') => {
    if (wish === 'wait') return setHeld(i)
    if (wish === 'all' || (wish === 'on' && last)) return leave()
    setHeld(-1)
    if (wish === 'on') go(i + 1)
    else if (i) go(i - 1)
    // There is nothing before the first one, so it says that once more.
    else setAsked({ i, say: `${stop.title}. ${stop.text}` })
  })
  useEffect(() => talk.tell({ said: t => said(t), wish: w => wishes(w), loud: x => ball.loud(x), word: () => ball.word() }), [])
  // It has said everything about this place, and nobody wants to say anything to it.
  useEffect(() => {
    if (!on || whose !== 'listens' || !sound.on || held === i) return
    const t = setTimeout(() => (last ? leave() : go(i + 1)), Math.max(answer ? THINKS : LOOKS, begun.current + words.length * READS - performance.now()))
    return () => clearTimeout(t)
  }, [on, whose, sound.on, held, i, last, answer, words, leave, go])
  useEffect(() => {
    clearTimeout(closing)
    return () => void (closing = setTimeout(() => talk.close()))
  }, [])

  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') leave()
    else if (e.key === 'ArrowRight' && !last) go(i + 1)
    else if (e.key === 'ArrowLeft' && i) go(i - 1)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  // Somebody went away with the Back button of the browser. Then they do not want to be shown around any more.
  const came = useRef<string | null>(null)
  useEffect(() => {
    if (page === stop.page) came.current = stop.title
    else if (came.current === stop.title) leave()
  }, [page, stop, leave])

  return createPortal(
    <div className={s.tour} data-guide-tour="">
      <div ref={light} className={s.light} aria-hidden="true" />
      <div ref={card} role="dialog" aria-modal="true" aria-labelledby="tour-title" className={s.card} onKeyDown={keys}>
        <div ref={place} className={s.place} aria-hidden="true" />
        <div className={s.words} aria-live="polite">
          <div key={answer ? `${i} ${answer}` : i} className={s.fresh}>
            <h2 id="tour-title" className={s.title}>
              {title}
            </h2>
            <p>{answer ?? text}</p>
          </div>
        </div>
        <div className={s.acts}>
          <Button ref={next} kind="go" onClick={() => (last ? leave() : go(i + 1))}>
            {last ? 'Start' : 'Next'}
          </Button>
          {i > 0 && <Button onClick={() => go(i - 1)}>Back</Button>}
          <span className={s.count}>{hears && (whose === 'hears' || whose === 'thinks') ? hears.split(' ').slice(-3).join(' ') : `${i + 1} of ${stops.length}`}</span>
        </div>
        <div className={s.foot}>
          {!last && (
            <Button kind="bare" onClick={leave}>
              Skip the tour
            </Button>
          )}
          {talks && (
            <Button kind="bare" aria-pressed={on} onClick={() => (on ? talk.close('for good') : void talk.open())}>
              {on ? 'Microphone: on' : 'Microphone: off'}
            </Button>
          )}
          <Button
            kind="bare"
            aria-pressed={sound.on}
            onClick={() => {
              voice.wake()
              sound.set(!sound.on)
            }}
          >
            {sound.on ? 'Sound: on' : 'Sound: off'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
