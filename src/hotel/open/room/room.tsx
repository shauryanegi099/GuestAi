'use client'
// One open room: what it is right now, who has it next, how clean it is, and what is broken. Its lines show, and its foot acts, as in an open booking.
import { useEffect, useMemo, useRef } from 'react'
import { step } from '@/core/jobs'
import { readText } from '@/core/read'
import { CLEAN, type Clean, type Id, type Room } from '@/core/types'
import { Button } from '@/ui/button'
import { Choice } from '@/ui/choice'
import { cx } from '@/ui/cx'
import { Field } from '@/ui/field'
import { Line, Lines } from '@/ui/line'
import { usePhone } from '@/ui/phone'
import { Pick } from '@/ui/pick'
import { Acts, Say } from '@/ui/say'
import { still } from '@/ui/still'
import { Hours, Tube } from '@/ui/tube'
import { useTyped } from '@/ui/typed'
import { useApp, useDark, useHotel, useKept, useLook, useMe, usePlace } from '../../app'
import { Go } from '../../frame/go'
import { Panel } from '../../frame/panel'
import { Act, useAct } from '../../parts/act'
import { roomDay, scaleEnd } from '../../parts/day'
import { wayTo } from '../../parts/guest'
import { useOffer, useRoomCard } from '../../parts/use-cards'
import type { Scene } from '../../theatre/theatre'
import { History } from '../booking/changes'
import { span } from '../booking/lines'
import { after } from '../booking/next'
import { moment } from '../booking/notes'
import { Quiet } from '../booking/room'
import { Do, type On } from '../do'
import { Foot, FootPlace } from '../foot'
import { RoomsBeside } from './beside'
import { Close, useClose, type CloseNow } from './close'
import { before, footOf, keysText, linesFor, noticeText, situation, textOf, TITLES, type RoomLine } from './state'
import b from '../booking/booking.module.css'
import s from './room.module.css'

/** Longer than this, nobody reads a report in a corridor. */
const LONGEST = 200

export function OpenRoom({ number }: { number: string }) {
  const { places } = useApp()
  const go = useDark('open')
  const room = useLook().roomNumbered(number)
  if (room) return <Shown key={room.id} room={room} />
  return (
    <Panel
      id={`no room ${number}`}
      room={null}
      title="No room has this number"
      foot={
        <Button kind={go} onClick={() => places.close()}>
          Close
        </Button>
      }
    >
      <p className={cx('say', b.situation)}>Type the number into the box below, and it opens here.</p>
    </Panel>
  )
}

function Shown({ room }: { room: Room }) {
  const { places, talk } = useApp()
  const phone = usePhone()
  const { params } = usePlace()
  const look = useLook()
  const me = useMe()
  const go = useDark('open')
  const last = useHotel(n => n.last)
  const body = useRef<HTMLDivElement>(null)
  /** A button in the foot has opened a line. */
  const going = useRef(false)
  const lines = linesFor(me)
  const line = lines.find(l => l === params.line) ?? null
  const close = useClose(room, line === 'closing')
  const on = useMemo(
    (): On<RoomLine> => ({
      ask: () => {},
      later: () => {},
      tell: () => {},
      line: line => {
        going.current = true
        places.set({ line })
      },
    }),
    [places],
  )
  useEffect(() => {
    const el = line && body.current?.querySelector<HTMLElement>('[role="listitem"] > button[aria-expanded="true"]')?.parentElement
    if (!el) return
    const show = () => el.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' })
    show()
    if (going.current) el.querySelector<HTMLElement>('[role="group"] :is(input, textarea, button):not([tabindex="-1"])')?.focus({ preventScroll: true })
    going.current = false
    // Now it has its full height.
    const t = setTimeout(show, 380)
    return () => clearTimeout(t)
  }, [line])

  const type = look.type(room.typeId)
  const { says, more } = situation(look, room, me)
  // What was done a moment ago leaves something to do by hand.
  const keys = last && last.state !== 'refused' && last.next !== 'again' ? keysText(look, room, last.steps) : ''
  const foot = useMemo(() => footOf(look, room, me), [look, room, me])
  const card = useRoomCard(room)
  const { how } = useOffer(card)
  const plan = line === 'closing' ? close.plan : null
  const scene = useMemo((): Scene | undefined => {
    const to = plan?.moves.flatMap(m => (m.to ? [m.to.id] : [])) ?? []
    return to.length ? { shot: { kind: 'building' }, only: [room.id, ...to], lamp: room.id, move: to.length === 1 ? { from: room.id, to: to[0]! } : null } : undefined
  }, [plan, room.id])
  // "Close it", and "check them out": Guest AI knows what is open.
  const guest = look.guestIn(room.id)?.id
  useEffect(() => talk.see({ room: room.id, booking: guest }), [talk, room.id, guest])
  // Everything else has its line. The buttons stay on one row.
  const most = card ? 1 : phone ? 2 : 3
  const quiet = foot.quiet.filter(p => !('line' in p && p.line === line)).slice(0, most)
  const price = me.role === 'cleaner' ? '' : `. ${look.money(look.price(room.typeId, look.today))} tonight`
  const inside: Record<RoomLine, React.ReactNode> = {
    guests: <Guests room={room} />,
    cleaning: <Cleaning room={room} />,
    problems: <Problems room={room} on={on} />,
    closing: <Close room={room} close={close as CloseNow} onClose={() => places.set({ line: null })} />,
    changes: <History of="room" id={room.id} />,
  }
  return (
    <FootPlace>
      {({ place, held }) => (
        <Panel
          id={`room ${room.id}`}
          room={room.id}
          scene={scene}
          title={room.number}
          sub={`${type.name}, ${wayTo(room)}, sleeps ${type.sleeps}${price}`}
          beside={<RoomsBeside room={room} />}
          foot={
            (card || foot.go || quiet.length > 0) && (
              <Foot
                place={place}
                held={held}
                says={
                  card && (
                    <Say small live>
                      {card.offer ?? card.why}
                    </Say>
                  )
                }
              >
                {card ? (
                  <Act kind={go} steps={card.steps!} how={how}>
                    {card.button}
                  </Act>
                ) : (
                  foot.go && <Do kind={go} press={foot.go} on={on} />
                )}
                {quiet.map(p => (
                  <Do key={p.text} press={p} on={on} />
                ))}
              </Foot>
            )
          }
        >
          <div ref={body} className={b.body}>
            <div className={b.situation}>
              <p className="say">{says}</p>
              {(keys || more) && <p className={keys ? 'strong' : 'soft'}>{keys || more}</p>}
            </div>
            <Day room={room} />
            <Lines className={b.lines}>
              {lines.map(name => {
                const { text, quiet, strong } = textOf(look, room, name)
                const open = line === name
                return (
                  <Line key={name} title={TITLES[name]} text={strong ? <b>{text}</b> : text} quiet={quiet} open={open} onOpen={o => places.set({ line: o ? name : null })}>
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

/** The rest of its day, when something still happens in it. */
function Day({ room }: { room: Room }) {
  const look = useLook()
  const to = scaleEnd(look)
  const day = useMemo(() => roomDay(look, room.id, to), [look, room.id, to])
  if (day.parts.length < 2) return null
  return (
    <div className={s.day}>
      <Tube big from={look.time} to={to} parts={day.parts} comes={day.comes} />
      <Hours now from={look.time} to={to} />
    </div>
  )
}

/** Who has it from now on, and who had it before. */
function Guests({ room }: { room: Room }) {
  const look = useLook()
  const inside = look.guestIn(room.id)
  const ahead = look.ahead(room.id).filter(x => x.bookingId === null || x.bookingId !== inside?.id).sort((x, y) => x.from - y.from)
  const past = before(look, room)
  const rows = [...(inside ? [{ key: inside.id, b: inside, from: inside.from, to: inside.to, reason: '' }] : []), ...ahead.map(x => ({ key: x.id, b: look.booking(x.bookingId), from: x.from, to: x.to, reason: x.reason }))]
  return (
    <>
      {rows.length ? (
        <ul className={s.rows}>
          {rows.map(r => (
            <li key={r.key}>
              {r.b ? (
                <Go open={{ b: r.b.ref }}>
                  <span className="one-line">{look.name(r.b)}</span>
                  <span className="soft">{span(look, r.from, r.to)}</span>
                </Go>
              ) : (
                <p>
                  <span className="one-line">Closed: {r.reason}</span>
                  <span className="soft">{span(look, r.from, r.to)}</span>
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>Nobody has it from today on.</p>
      )}
      {past.length > 0 && (
        <>
          <p className={cx('small soft', s.before)}>Before</p>
          <ul className={s.rows}>
            {past.map(r => (
              <li key={`${r.b.id} ${r.from}`}>
                <Go open={{ b: r.b.ref }}>
                  <span className="one-line">{look.name(r.b)}</span>
                  <span className="soft">{span(look, r.from, r.to)}</span>
                </Go>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

const NOBODY = 'nobody'
/** All four states, and who has it. A press counts at once, and can be taken back. */
function Cleaning({ room }: { room: Room }) {
  const look = useLook()
  const me = useMe()
  const act = useAct()
  const why = useMemo(() => Object.fromEntries((Object.keys(CLEAN) as Clean[]).map(to => {
    const o = to === room.clean ? null : after(look, [step('clean', { room: room.id, to })], me)
    return [to, o && !o.ok ? o.error : null]
  })), [look, room, me])
  const closed = look.closedOn(room.id)
  const inside = look.guestIn(room.id)
  const work = room.clean === 'dirty' || room.clean === 'cleaning' || room.cleanerId
  return (
    <div className={s.form}>
      <Choice label="How clean it is" value={room.clean} onChange={to => act.run([step('clean', { room: room.id, to })])} options={(Object.keys(CLEAN) as Clean[]).map(key => ({ key, text: CLEAN[key], why: act.away ?? why[key] }))} />
      {me.role !== 'cleaner' && work && !closed && look.cleaners.length > 0 && <Who room={room} onChange={staff => act.run([step('cleaner', { room: room.id, staff })])} />}
      {act.error && <p className="strong">{act.error}</p>}
      {inside && inside.waitingSince === null && <Quiet room={room} />}
    </div>
  )
}

/** Who cleans it. A few names stand side by side, many are a list to search in. */
function Who({ room, onChange }: { room: Room; onChange(staff: Id | null): void }) {
  const look = useLook()
  const all = {
    label: 'Who cleans it',
    value: room.cleanerId ?? NOBODY,
    onChange: (staff: Id) => onChange(staff === NOBODY ? null : staff),
    options: [...look.cleaners.map(x => ({ key: x.id, text: x.name })), { key: NOBODY, text: 'Nobody yet' }],
  }
  return look.cleaners.length > 5 ? <Pick {...all} /> : <Choice kind="pills" {...all} />
}

/** What somebody saw in it, and the place to say something new. */
function Problems({ room, on }: { room: Room; on: On<RoomLine> }) {
  const look = useLook()
  const me = useMe()
  const [kept, keep] = useKept(`report ${room.id}`, '')
  const text = useTyped(kept, t => readText(t, LONGEST, 'The report'))
  const all = look.notices(room.id)
  const desk = me.role !== 'cleaner'
  const inside = look.guestIn(room.id)
  const seen = (kind: 'inside' | 'empty', words: string) => !all.some(n => n.kind === kind) && <Act steps={[step('notice', { room: room.id, kind })]}>{words}</Act>
  return (
    <div className={s.form}>
      {all.length > 0 && (
        <ul className={b.said}>
          {all.map(n => (
            <li key={n.id} className={s.report}>
              <div>
                <p className={b.whole}>{noticeText(n)}</p>
                <p className="small soft">
                  {n.by}, {moment(look, n.at)}
                </p>
              </div>
              {desk && (
                <Act size="low" steps={[step('noticeDone', { notice: n.id, done: true })]}>
                  {n.kind === 'broken' ? 'It is fixed' : 'Dealt with'}
                </Act>
              )}
            </li>
          ))}
        </ul>
      )}
      {desk && all.some(n => n.kind === 'broken') && !look.closure(room.id) && (
        <Acts>
          <Button onClick={() => on.line('closing')}>Close the room until it is fixed</Button>
        </Acts>
      )}
      <Field
        label={all.length ? 'Something else' : 'What is wrong?'}
        {...text.bind}
        onChange={next => {
          text.set(next)
          keep(next)
        }}
        onKeyDown={e => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          e.currentTarget.closest('[role="group"]')?.querySelector<HTMLElement>('[data-report]')?.click()
        }}
      />
      <Acts>
        <Act data-report="" steps={() => [step('notice', { room: room.id, kind: 'broken', text: text.text })]} ready={text.show} onDone={() => (text.reset(''), keep(''))}>
          Report it
        </Act>
        {!desk && (inside ? seen('empty', 'Nobody seems to live here') : seen('inside', 'Somebody is still inside'))}
      </Acts>
    </div>
  )
}
