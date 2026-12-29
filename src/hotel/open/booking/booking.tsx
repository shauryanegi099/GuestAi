'use client'
// One open booking. Its lines show what is, and its foot acts: there the next step always stands, at the same place.
import { useEffect, useMemo, useRef, useState, type FocusEvent } from 'react'
import type { ArgsOf, Step } from '@/core/jobs'
import { tooLate } from '@/core/jobs/guests'
import { isOpen, type Look } from '@/core/look'
import type { Booking, Id } from '@/core/types'
import { people } from '@/core/words'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Line, Lines } from '@/ui/line'
import { Say } from '@/ui/say'
import { still } from '@/ui/still'
import { useApp, useDark, useHotel, useLook, useMe, usePlace } from '../../app'
import { Panel } from '../../frame/panel'
import { Act } from '../../parts/act'
import { enterGoesDown } from '../../parts/enter'
import { useCardOf, useOffer } from '../../parts/use-cards'
import { useBegin } from '../../parts/write'
import { Do, type On } from '../do'
import { Foot, FootPlace } from '../foot'
import { Arrive } from './arrive'
import { Ask } from './ask'
import { Beside } from './beside'
import { Bill } from './bill'
import { Changes } from './changes'
import { Letter, useConfirm } from './confirm'
import { Dates } from './dates'
import { Guest } from './guest'
import { cameBy, textOf, threadsOf, TITLES } from './lines'
import { Messages } from './messages'
import { footAfter, footOf, justNow, LINES, situation, type LineName, type Question } from './next'
import { Notes } from './notes'
import { RoomLine } from './room'
import s from './booking.module.css'

export function OpenBooking({ number }: { number: string }) {
  const b = useNumbered(number)
  const found = useFound(number, b)
  return b ? <Shown b={b} /> : <Nobody number={number} found={found} />
}

/** When two people book in the same moment, one of the two bookings gets another number. Whoever is open stays open, and the address follows. */
function useNumbered(number: string): Booking | null {
  const { places } = useApp()
  const look = useLook()
  const b = look.bookingNumbered(number)
  const [held, hold] = useState({ number, id: b?.id ?? null })
  if (held.number !== number || (!held.id && b)) hold({ number, id: b?.id ?? null })
  const same = held.number === number && held.id && held.id !== b?.id ? look.booking(held.id) : null
  const ref = same ? String(same.ref) : null
  useEffect(() => {
    if (ref) places.set({ b: ref })
  }, [ref, places])
  return same ?? b
}

/** Bookings from long ago are not in this browser until somebody asks for one. */
function useFound(number: string, b: Booking | null): 'looking' | 'none' | 'gone' {
  const { store } = useApp()
  const [none, setNone] = useState<string | null>(null)
  const [seen, setSeen] = useState<string | null>(null)
  if (b && seen !== number) setSeen(number)
  const missing = !b
  useEffect(() => {
    if (!missing) return
    let on = true
    const done = () => on && setNone(number)
    void store.find(number).then(done, done)
    return () => {
      on = false
    }
  }, [store, number, missing])
  // It stays here for as long as somebody may look at it.
  const over = b && !isOpen(b) ? b.id : null
  useEffect(() => {
    if (over) void store.bring(over).catch(() => {})
  }, [store, over])
  return seen === number ? 'gone' : none === number ? 'none' : 'looking'
}
function Nobody({ number, found }: { number: string; found: 'looking' | 'none' | 'gone' }) {
  const { places } = useApp()
  const go = useDark('open')
  const title = found === 'looking' ? <span className="late">Looking for booking {number}</span> : found === 'gone' ? 'That booking is gone' : 'No booking has this number'
  return (
    <Panel
      id={`none ${number} ${found}`}
      room={null}
      title={title}
      sub={found === 'gone' ? 'It may have been undone.' : undefined}
      foot={
        found !== 'looking' && (
          <Button kind={go} onClick={() => places.close()}>
            Close
          </Button>
        )
      }
    >
      {found === 'none' && <p className={cx('say', s.situation)}>Look for the name of the guest in the box below.</p>}
    </Panel>
  )
}

/** What somebody has begun with this guest. With another guest everything begins afresh. */
interface Mine {
  of: Id
  asked: Question | null
  /** They pay later. */
  later: boolean
  /** The room they are looking at instead of their own. */
  at: Id | null
  /** How often words were put into the message from somewhere else. */
  told: number
  /** Somebody points at the dark button. */
  peek: boolean
  /** How often a button led to the days. Then the calendar is open at once. */
  days: number
}
const fresh = (of: Id): Mine => ({ of, asked: null, later: false, at: null, told: 0, peek: false, days: 0 })

/** A colleague may have answered it in the meantime. */
function stands(l: Look, b: Booking, q: Question): boolean {
  switch (q) {
    case 'pay': return l.bill(b).due > 0
    case 'leave': return b.status === 'in'
    case 'cancel':
    case 'noshow': return b.status === 'booked'
    case 'price': return isOpen(b)
    case 'free': return !b.taxFree && l.hotel.taxes.some(t => !t.fee) && !l.guest(b).forgotten
    case 'add':
    case 'less':
    case 'print': return !l.guest(b).forgotten
  }
}

const TWICE: readonly LineName[] = ['notes', 'messages', 'guest', 'changes']

function Shown({ b }: { b: Booking }) {
  const { places, store, talk } = useApp()
  const { params } = usePlace()
  const look = useLook()
  const me = useMe()
  const begin = useBegin()
  const go = useDark('open')
  const last = useHotel(n => n.last)
  const body = useRef<HTMLDivElement>(null)
  /** A button somewhere else has opened a line. */
  const going = useRef(false)
  const [all, setMine] = useState(() => fresh(b.id))
  const mine = all.of === b.id ? all : fresh(b.id)
  const on = useMemo((): On & { set(more: Partial<Mine>): void } => {
    const change = (next: (m: Mine) => Partial<Mine>) => setMine(m => ((m = m.of === b.id ? m : fresh(b.id)), { ...m, ...next(m) }))
    const set = (more: Partial<Mine>) => change(() => more)
    return {
      set,
      ask: asked => set({ asked }),
      line: line => {
        change(m => ({ at: null, asked: null, days: m.days + Number(line === 'dates') }))
        going.current = true
        places.set({ line })
      },
      later: () => set({ later: true }),
      tell: words => {
        const now = store.look.booking(b.id)
        begin((now && threadsOf(store.look, now)[0]?.id) ?? null, b.id, words)
        change(m => ({ told: m.told + 1, at: null, asked: null }))
        going.current = true
        places.set({ line: 'messages' })
      },
    }
  }, [b.id, places, store, begin])

  // Whoever moves gives back the key to the room they had until now.
  const room = look.roomOf(b)
  const number = room?.number ?? null
  // "Check them out", "move her", "close this room": Guest AI knows what is open.
  const roomId = room?.id
  const thread = threadsOf(look, b)[0]?.id
  useEffect(() => talk.see({ booking: b.id, room: roomId, thread }), [talk, b.id, roomId, thread])
  const [was, setWas] = useState({ of: b.id, now: number, before: null as string | null })
  if (was.of !== b.id || was.now !== number) setWas({ of: b.id, now: number, before: was.of === b.id ? was.now : null })

  const confirm = useConfirm(b)
  const just = confirm?.just ?? justNow(look, b, last, was.before)
  const inFoot: On = {
    ...on,
    anew: () => {
      confirm?.anew()
      // On a phone the letter may be far above its button.
      body.current?.querySelector('[data-letter]')?.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' })
    },
  }
  const foot = useMemo(() => (just ? footAfter(look, b, just, mine.later, me) : footOf(look, b, me)), [look, b, me, just, mine.later])
  const question = mine.asked && stands(look, b, mine.asked) ? mine.asked : null
  const work = useCardOf(b)
  // Its button is the dark one only if the hotel itself has no next step.
  const card = foot.go || just ? null : work
  const { how } = useOffer(card)
  const plan = useMemo((): readonly Step[] | null => card?.steps ?? (foot.go && 'steps' in foot.go ? foot.go.steps : null), [card, foot])
  // Without a room of their own, the view is already in the one that the dark button would give them.
  const offered = !room && plan?.flatMap(x => (x.job === 'moveGuest' ? [(x.args as ArgsOf<'moveGuest'>).room] : []))[0]
  const line = LINES.find(l => l === params.line) ?? null
  useEffect(() => {
    const el = line && body.current?.querySelector<HTMLElement>('[role="listitem"] > button[aria-expanded="true"]')?.parentElement
    if (!el) return
    const show = () => el.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' })
    show()
    // Whoever pressed a button further down wants to choose now.
    if (going.current) el.querySelector<HTMLElement>('[role="group"] :is(input, textarea, button):not([tabindex="-1"])')?.focus({ preventScroll: true })
    going.current = false
    // Now it has its full height.
    const t = setTimeout(show, 380)
    return () => clearTimeout(t)
  }, [line, b.id])
  const expected = b.status === 'booked' && b.from <= look.today && !tooLate(look, b)
  const point = {
    onPointerEnter: () => on.set({ peek: true }),
    onPointerLeave: () => on.set({ peek: false }),
    // The cursor is put there when the booking opens. Only whoever goes there with the keys wants to know.
    onFocus: (e: FocusEvent<HTMLElement>) => e.relatedTarget instanceof Element && !!e.currentTarget.closest('section')?.contains(e.relatedTarget) && on.set({ peek: true }),
    onBlur: () => on.set({ peek: false }),
  }

  const inside: Record<LineName, React.ReactNode> = {
    // While the confirmation is open, the dates are in it already.
    dates: <Dates b={b} opened={mine.days} on={on} onTell={confirm?.letter ? undefined : on.tell} />,
    bill: <Bill b={b} onAsk={on.ask} />,
    room: <RoomLine b={b} look={mine.at} onLook={at => on.set({ at, asked: null })} />,
    notes: <Notes b={b} />,
    messages: <Messages key={mine.told} b={b} kind={card || foot.go || question ? 'quiet' : go} on={on} />,
    guest: <Guest b={b} />,
    changes: <Changes b={b} />,
  }
  return (
    <FootPlace>
      {({ place, held }) => (
        <Panel
          id={`b${b.ref}`}
          room={mine.at ?? room?.id ?? (offered || null)}
          title={look.name(b)}
          sub={`${room ? `Room ${room.number}` : look.type(b.typeId).name}, ${people(b.people)}, ${look.nights(b)}. Booking ${b.ref}${b.outside ? ` (${b.outside})` : ''}${cameBy(b.source)}`}
          beside={<Beside b={b} />}
          foot={
            <Foot
              key={b.id}
              place={place}
              held={held}
              question={question && <Ask key={question} what={question} b={b} onClose={() => on.ask(null)} />}
              says={
                card ? (
                  <Say small live>
                    {card.offer ?? card.why}
                  </Say>
                ) : (
                  foot.says
                )
              }
            >
              {card ? (
                <Act kind={go} steps={card.steps!} how={how} {...point}>
                  {card.button}
                </Act>
              ) : (
                foot.go && <Do kind={go} press={foot.go} on={inFoot} onDone={confirm?.end} {...point} />
              )}
              {foot.quiet.map(p => (
                <Do key={p.text} press={p} on={inFoot} onDone={confirm?.end} />
              ))}
            </Foot>
          }
        >
          <div key={b.id} ref={body} className={s.body} onKeyDown={held ? enterGoesDown : undefined}>
            {(!expected || b.from < look.today || just) && (
              <div className={s.situation}>
                <p className="say">{just?.says ?? situation(look, b)}</p>
                {just?.more && <p className="soft">{just.more}</p>}
                {confirm?.letter && <Letter {...confirm.letter} />}
                {b.status === 'in' && room && look.trouble(room.id) && <p className="strong">{look.troubleText(room.id)}</p>}
              </div>
            )}
            {expected && !just && <Arrive b={b} foot={foot} plan={plan} peek={mine.peek && !question} on={on} />}
            <Lines className={s.lines}>
              {LINES.map(name => {
                const { text, quiet, strong } = textOf(look, b, name)
                const open = line === name
                // What is written in full below does not stand here twice.
                const said = open && TWICE.includes(name) ? '' : strong ? <b>{text}</b> : text
                return (
                  <Line key={name} title={TITLES[name]} text={said} quiet={quiet} open={open} onOpen={o => (on.set({ at: null }), places.set({ line: o ? name : null }))}>
                    {inside[name]}
                  </Line>
                )
              })}
            </Lines>
          </div>
        </Panel>
      )}
    </FootPlace>
  )
}
