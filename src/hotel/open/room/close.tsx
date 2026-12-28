'use client'
// A room closes: what is broken, until when, and who needs another room because of it. One press does all of it, and nothing happens before somebody has seen it.
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { firstName } from '@/ai/button'
import type { Day } from '@/core/days'
import { step } from '@/core/jobs'
import type { Look } from '@/core/look'
import { readReason } from '@/core/read'
import { HORIZON, type Id, type Room, type Stay } from '@/core/types'
import { count, upperFirst } from '@/core/words'
import { Button } from '@/ui/button'
import { Check, Choice } from '@/ui/choice'
import { DaysField, type DayInfo } from '@/ui/days'
import { Field, TextArea } from '@/ui/field'
import { Pick } from '@/ui/pick'
import { Acts } from '@/ui/say'
import { still } from '@/ui/still'
import { useDark, useKept, useLook, useMe } from '../../app'
import { Act } from '../../parts/act'
import { enterGoesDown, enterGoesOn } from '../../parts/enter'
import { isFree, readyText, wayTo } from '../../parts/guest'
import { Ways } from '../../parts/ways'
import { readDay } from '../../parts/when'
import { NO_MAIL } from '../../parts/write'
import { after } from '../booking/next'
import { InFoot } from '../foot'
import { closeText, closing, movesText, otherDays, REASONS, usualEnds, type Closing, type Move, type Wish } from './closing'
import { opened } from './state'
import s from './room.module.css'

const OTHER = 'Other'
/** What somebody has begun to fill in. It stays when they look at something else in between. */
interface Begun {
  /** One of the usual reasons, or OTHER with words of their own. */
  reason: string | null
  own: string
  from: Day | null
  to: Day | null
  rooms: Record<Id, Id>
  words: Record<Id, string | null>
}
/** What was reported is probably the reason. */
function begin(l: Look, room: Room): Begun {
  const said = opened(l, room)?.reason ?? l.notices(room.id).find(n => n.kind === 'broken')?.text ?? ''
  const usual = REASONS.find(r => said.toLowerCase().includes(r.toLowerCase()))
  return { reason: usual ?? (said ? OTHER : null), own: usual ? '' : said.slice(0, 80), from: l.today, to: null, rooms: {}, words: {} }
}

export interface CloseNow {
  now: Begun
  set(more: Partial<Begun>): void
  /** It is done, or they do not want it any more. */
  end(): void
  why: { ok: true; value: string } | { ok: false; error: string }
  wish: Wish | null
  /** What would happen. A moment behind the typing. */
  plan: Closing | null
}
/** The panel holds it, because the hotel shows the plan while somebody reads it. */
export function useClose(room: Room, on: boolean): CloseNow {
  const look = useLook()
  const me = useMe()
  const [kept, keep] = useKept<Begun | null>(`close ${room.id}`, null)
  const [first] = useState(() => begin(look, room))
  const now = kept ?? first
  const why = now.reason === OTHER ? readReason(now.own, 80, 'The reason') : now.reason ? { ok: true as const, value: now.reason } : { ok: false as const, error: 'Choose what it is.' }
  const reason = why.ok ? why.value : 'Repairs'
  const { from, to, rooms, words } = now
  const wish = useMemo((): Wish | null => (from === null || to === null || to <= from ? null : { why: reason, from: Math.max(from, look.today), to, rooms, words }), [from, to, reason, rooms, words, look.today])
  const late = useDeferredValue(on ? wish : null)
  const plan = useMemo(() => (late ? closing(look, me, room, late) : null), [look, me, room, late])
  return { now, set: more => keep({ ...now, ...more }), end: () => keep(null), why, wish, plan }
}

export function Close({ room, close, onClose }: { room: Room; close: CloseNow; onClose(): void }) {
  const closure = useLook().closure(room.id)
  return closure ? <Closed key={`${closure.id} ${closure.to}`} room={room} closure={closure} /> : <Begin room={room} close={close} onClose={onClose} />
}

/** Who has it on that day, so that nobody closes it over their heads without seeing it. */
function hasIt(l: Look, room: Room, day: Day): DayInfo | undefined {
  if (day < l.today) return undefined
  const b = l.hadOn(room.id, day)
  return b ? { text: firstName(l.name(b)), taken: true, says: `${l.person(b)} has ${room.number}` } : undefined
}

function Begin({ room, close, onClose }: { room: Room; close: CloseNow; onClose(): void }) {
  const look = useLook()
  const me = useMe()
  const go = useDark('open')
  const { now, set, why, wish, plan } = close
  const [told, setTold] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  // A guest who has nowhere to go is a question of days. Everything else the hotel can say best.
  const stuck = plan && !plan.steps && plan.moves.some(m => !m.to)
  const others = useMemo(() => (wish && stuck ? otherDays(look, me, room, wish) : []), [look, me, room, wish, stuck])
  const end = () => {
    close.end()
    onClose()
  }
  // Who moves, and what they will read, has to be seen before anybody presses the button for it.
  const moving = !!plan?.moves.length
  useEffect(() => {
    if (moving) body.current?.querySelector('[data-moves]')?.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' })
  }, [moving])
  /** What is missing is asked for one thing at a time. */
  const ready = () => {
    if (why.ok && wish) return true
    setTold(true)
    const where = why.ok ? 'days' : 'reason'
    setTimeout(() => {
      const all = [...(body.current?.querySelectorAll<HTMLElement>(`[data-where="${where}"] input`) ?? [])]
      ;(where === 'days' ? all.at(-1) : (all.find(e => (e as HTMLInputElement).type === 'text') ?? all.find(e => (e as HTMLInputElement).checked) ?? all[0]))?.focus()
    })
    return false
  }
  return (
    <div ref={body} className={s.form} onKeyDown={enterGoesOn}>
      <div data-where="reason" className={s.reason}>
        <Choice kind="pills" label="What is broken?" value={now.reason} onChange={reason => set({ reason })} options={[...REASONS, OTHER].map(text => ({ key: text, text }))} error={told && !now.reason ? 'Choose what it is.' : null} />
        {now.reason === OTHER && <Field label="What is it?" autoFocus={!now.own} value={now.own} onChange={own => set({ own })} error={told && !why.ok ? why.error : null} />}
      </div>
      <div data-where="days">
        <DaysField
          labels={['Closed from', 'Open again on']}
          from={now.from}
          to={now.to}
          onChange={(from, to) => set({ from, to })}
          read={(text, which) => readDay(text, look.today, which === 'to' ? now.from : null)}
          today={look.today}
          min={look.today}
          max={look.today + HORIZON}
          order="The room has to open after it closes."
          info={day => hasIt(look, room, day)}
          says={({ from, to }) => (from === null || to === null ? null : `Closed for ${count(to - from, 'night')}`)}
          hint="Until when? A closed room needs an end date. You can change it later."
          error={told && now.to === null ? 'A closed room needs an end date.' : null}
        />
        {now.to === null && (
          <Acts className={s.usual}>
            {usualEnds(look, now.from ?? look.today).map(({ text, to }) => (
              <Button key={text} size="low" onClick={() => set({ from: now.from ?? look.today, to })}>
                {text}
              </Button>
            ))}
          </Acts>
        )}
      </div>
      {plan && plan.moves.length > 0 && (
        <section data-moves="" className={s.moves} aria-label="Who gets another room">
          <p className="strong">{movesText(look, room, plan)}</p>
          {plan.moves.map(m => (
            <Moves key={m.b.id} room={room} m={m} many={plan.moves.length > 1} onRoom={to => set({ rooms: { ...now.rooms, [m.b.id]: to } })} onWords={words => set({ words: { ...now.words, [m.b.id]: words } })} onOwn={() => set({ words: Object.fromEntries(Object.entries(now.words).filter(([id]) => id !== m.b.id)) })} />
          ))}
        </section>
      )}
      {plan && !plan.steps && !stuck ? (
        <Ways error={plan.error} wanted={step('block', { room: room.id, from: wish?.from ?? look.today, to: wish?.to ?? look.today + 1, why: why.ok ? why.value : 'Repairs' })} onDone={end} onClose={end} />
      ) : (
        <InFoot
          says={
            plan && (plan.error || plan.unusual) ? (
              <p className="strong" role="status">
                {plan.error || plan.unusual}
              </p>
            ) : null
          }
        >
          {stuck ? (
            others.map((o, i) => (
              <Button key={o.text} kind={i === 0 ? go : 'quiet'} onClick={() => set({ from: o.from, to: o.to })}>
                {o.text}
              </Button>
            ))
          ) : (
            // What stands there may still have been about the last letters.
            <Act kind={go} steps={() => (wish && closing(look, me, room, wish).steps) || []} ready={ready} onDone={end}>
              {wish && plan ? closeText(look, room, wish, plan) : `Close ${room.number}`}
            </Act>
          )}
          <Button onClick={end}>Leave it</Button>
        </InFoot>
      )}
    </div>
  )
}

/** One guest who has the room in those days: where they go, and what they read about it. */
function Moves({ room, m, many, onRoom, onWords, onOwn }: { room: Room; m: Move; many: boolean; onRoom(to: Id): void; onWords(words: string | null): void; onOwn(): void }) {
  const look = useLook()
  const first = firstName(look.name(m.b))
  const says = (r: Room) => {
    const ready = isFree(look, r) ? 'ready now' : readyText(look, r)
    const when = m.b.from > look.today ? '' : ready === 'not yet' ? ', not ready yet' : ready === 'ready now' ? ', ready now' : `, ready ${ready}`
    return `${look.type(r.typeId).name}, ${wayTo(r)}${when}${look.trouble(r.id) ? `. ${look.troubleText(r.id)}` : ''}`
  }
  return (
    <div className={s.move}>
      {many && (
        <p>
          <b>{look.name(m.b)}</b> <span className="soft">{m.inside ? `in ${room.number} until ${look.day(m.b.to)}` : look.span(m.b.from, m.b.to)}</span>
        </p>
      )}
      {m.to ? <Pick label={`New room for ${look.name(m.b)}`} value={m.to.id} onChange={onRoom} hint={upperFirst(says(m.to))} options={m.rooms.map(r => ({ key: r.id, text: r.number, second: upperFirst(says(r)) }))} /> : <p className="soft">No other room fits.</p>}
      {m.words !== undefined && (
        <>
          <Check text={`Write to ${first}`} on={m.words !== null} onChange={on => (on ? onOwn() : onWords(null))} />
          {m.words !== null && <TextArea label={`Message to ${first}`} quiet least={2} value={m.words} onChange={onWords} hint={NO_MAIL} />}
        </>
      )}
    </div>
  )
}

/** It is closed already, or will be. The end can move, and it can open again. */
function Closed({ room, closure }: { room: Room; closure: Stay }) {
  const look = useLook()
  const me = useMe()
  const go = useDark('open')
  const [to, setTo] = useState<Day | null>(null)
  const later = closure.from > look.today
  const wanted = useMemo(() => (to === null || to === closure.to ? null : step('openOn', { room: room.id, to })), [to, closure.to, room.id])
  const o = useMemo(() => (wanted ? after(look, [wanted], me) : null), [look, wanted, me])
  const back = () => setTo(null)
  return (
    <div className={s.form} onKeyDown={enterGoesDown}>
      <DaysField
        mode="day"
        labels={['Open again on']}
        from={to ?? closure.to}
        to={to ?? closure.to}
        onChange={day => setTo(day)}
        read={text => readDay(text, look.today, closure.from)}
        today={look.today}
        min={Math.max(closure.from, look.today) + 1}
        max={look.today + HORIZON}
        info={day => hasIt(look, room, day)}
        says={() => null}
        hint={null}
      />
      <Acts>
        {later ? <Act steps={[step('unblock', { room: room.id })]}>Keep it open after all</Act> : <Act steps={[step('unblock', { room: room.id, clean: true })]}>Open it now, it is clean already</Act>}
      </Acts>
      {wanted && o?.ok && (
        <InFoot>
          <Act kind={go} steps={[wanted]} onDone={back}>
            {to! > closure.to ? 'Keep it closed until' : 'Open it on'} {look.day(to!)}
          </Act>
          <Button onClick={back}>Leave it</Button>
        </InFoot>
      )}
      {wanted && o && !o.ok && <Ways error={o.error} wanted={wanted} onDone={back} onClose={back} />}
    </div>
  )
}
