'use client'
// A new booking, in the order of a phone call: when, how many, how much, who. Whoever types while they listen says it in one sentence, and every part of it appears in its field.
import { useDeferredValue, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { shortDate, type Day } from '@/core/days'
import type { Look } from '@/core/look'
import { HORIZON, SOURCES, type Room } from '@/core/types'
import { count, people, upperFirst } from '@/core/words'
import { CountField } from '@/ui/amount'
import { Button } from '@/ui/button'
import { Choice } from '@/ui/choice'
import { cx } from '@/ui/cx'
import { DaysField, TimeField, type DayInfo } from '@/ui/days'
import { Field, TextArea } from '@/ui/field'
import { Line, Lines } from '@/ui/line'
import { useFinger, usePhone } from '@/ui/phone'
import { Pick } from '@/ui/pick'
import { useApp, useDark, useKept, useLook, useMe, useReader } from '../../app'
import { Panel } from '../../frame/panel'
import { Act } from '../../parts/act'
import { enterGoesOn } from '../../parts/enter'
import { isFree, readyText, wayTo } from '../../parts/guest'
import { useMark } from '../../parts/mark'
import { readDay, readTime } from '../../parts/when'
import type { Scene } from '../../theatre/theatre'
import { Foot, FootPlace } from '../foot'
import { beginWith, formOf, ideasFor, isEmpty, keyOf, knownFor, lastStay, movedText, planOf, type Begun, type Form, type Hand, type TypeLine, type Where } from './form'
import s from './new.module.css'

/** The room is chosen on another day. */
const LATER = 'later'
/** So many types stand there without asking for more. */
const FEW = 5

export function NewBooking({ what }: { what: string }) {
  const { kept, places, store } = useApp()
  const look = useLook()
  const me = useMe()
  const go = useDark('open')
  const reader = useReader()
  const finger = useFinger()
  const phone = usePhone()
  const first = useMemo(() => beginWith(look, what), [look, what])
  const [begun, setBegun] = useKept<Begun>(keyOf(what), first)
  /** What was left with a mistake in it, and what was missing when somebody wanted to book. */
  const [told, setTold] = useState<ReadonlySet<Where>>(new Set())
  const [rooms, setRooms] = useState(false)
  const [more, setMore] = useState(false)
  const body = useRef<HTMLDivElement>(null)

  // Typing comes first. What the sentence means may follow a moment later.
  const said = useDeferredValue(begun.said)
  const found = useMemo(() => (said.trim() && reader ? reader.draftFrom(said, look) : null), [said, reader, look])
  const f = useMemo(() => formOf(look, me, begun, found), [look, me, begun, found])
  const ways = useMemo(() => ideasFor(look, me, f), [look, me, f])
  // On a phone the form has to stay visible above them.
  const ideas = phone ? ways.slice(0, 2) : ways
  const known = useMemo(() => knownFor(look, f), [look, f])
  const careful = useMemo(() => {
    void look
    const o = f.step ? store.preview([...f.moves, f.step]) : null
    return o?.ok ? o.done.map(d => d.unusual).filter(Boolean).join(' ') : ''
  }, [f.step, f.moves, store, look])
  const moved = useMemo(() => movedText(look, f), [look, f])
  const scene = useMemo(() => sceneOf(look, f), [look, f])
  useMark(useMemo(() => {
    const steps = planOf(f)
    return steps.length ? { only: [], move: null, steps } : null
  }, [f]))

  const keep = (next: Begun) => {
    setBegun(next)
    // An empty form is not an unfinished booking.
    if (isEmpty(next, first)) kept.delete(keyOf(what))
  }
  const set = (hand: Hand) => keep({ ...begun, hand: { ...begun.hand, ...hand } })
  const again = () => {
    setBegun(first)
    kept.delete(keyOf(what))
    setTold(new Set())
    setRooms(false)
    setMore(false)
    body.current?.querySelector<HTMLElement>('textarea')?.focus()
  }
  const tell = (where: Where) => setTold(all => (all.has(where) ? all : new Set([...all, where])))
  const error = (where: Where) => (told.has(where) && f.wrong.find(w => w.where === where)?.error) || null
  const goTo = (where: Where) => {
    tell(where)
    if (where === 'note') setMore(true)
    // The field may only just be unfolding.
    setTimeout(() => body.current?.querySelector<HTMLElement>(`[data-where="${where}"] :is(input:not([type="radio"]), input:checked, textarea)`)?.focus())
  }
  /** What is missing is asked for one thing at a time, in the order of the call. */
  const ready = () => {
    // The last letters of the sentence are not understood yet, and the button does not say yet what they mean.
    if (said !== begun.said) return false
    const [first] = f.wrong
    if (first) goTo(first.where)
    return !first
  }
  /** It is booked, so nothing of it waits here any more. */
  const done = () => {
    kept.delete(keyOf(what))
    const { last } = store.state.getState()
    const made = last && store.look.h.all('bookings').filter(b => b.id.startsWith(`${last.seed}-`))
    const first = made?.reduce((a, b) => (b.ref < a.ref ? b : a), made[0]!)
    if (first) places.open({ b: first.ref })
    else places.close()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!(e.target as HTMLElement).matches('[data-said]')) return enterGoesOn(e)
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    const [first] = f.wrong
    if (first) goTo(first.where)
    else body.current?.closest('section')?.querySelector<HTMLElement>('[data-foot] [data-go]')?.focus()
  }

  const rest = found?.rest.filter(w => w.length > 2) ?? []
  const startAgain = !isEmpty(begun, first) && (
    <Button kind={phone || f.no ? 'bare' : 'quiet'} className={cx(phone && s.again)} onClick={again}>
      Start again
    </Button>
  )
  return (
    <FootPlace>
      {({ place, held }) => (
        <Panel
          id={`new ${what}`}
          room={f.room?.id ?? null}
          scene={scene}
          title="New booking"
          beside={<Night look={look} f={f} />}
          foot={
            <Foot
              place={place}
              held={held}
              says={
                (f.no || careful) && (
                  <p className="strong" role="status">
                    {f.no || careful}
                  </p>
                )
              }
            >
              {f.no ? (
                ideas.map((i, at) =>
                  i.steps ? (
                    <Act key={i.text} kind={at === 0 ? go : 'quiet'} steps={i.steps} onDone={done}>
                      {i.text}
                    </Act>
                  ) : (
                    <Button key={i.text} kind={at === 0 ? go : 'quiet'} onClick={() => (i.hand ? set({ ...i.hand, room: undefined }) : goTo(f.wrong.find(w => w.where !== 'type')?.where ?? 'name'))}>
                      {i.text}
                    </Button>
                  ),
                )
              ) : (
                <Act kind={go} steps={() => (f.step ? [...f.moves, f.step] : [])} ready={ready} onDone={done}>
                  {f.type && f.cost !== null ? `Book for ${look.money(f.cost)}` : 'Book'}
                </Act>
              )}
              {!phone && startAgain}
            </Foot>
          }
        >
          <div ref={body} className={s.form} onKeyDown={onKeyDown}>
            <TextArea
              label="Say it in one sentence, or fill it in"
              least={1}
              most={4}
              data-said=""
              data-keep=""
              autoFocus={!finger}
              spellCheck={false}
              value={begun.said}
              onChange={said => keep({ ...begun, said })}
              error={f.impossible || null}
              hint={exampleOf(look)}
              says={[f.besides, rest.length > 0 && `Not used: ${rest.join(', ')}.`].filter(Boolean).join(' ') || null}
            />
            <div data-where="dates">
              <DaysField
                labels={['Arrives', 'Leaves']}
                from={f.from}
                to={f.to}
                onChange={(from, to) => set({ from, to })}
                read={(text, which) => readDay(text, look.today, which === 'to' ? f.from : null)}
                today={look.today}
                min={look.today}
                max={look.today + HORIZON}
                info={day => priceOn(look, f, day)}
                error={error('dates')}
              />
            </div>
            <div className={s.people} data-where="people">
              <CountField label="People" min={1} max={99} what="People" value={f.people} onChange={people => set({ people })} onBlur={() => tell('people')} error={error('people')} />
              <p className={cx('soft', s.beside)}>{freeText(f)}</p>
            </div>
            <div data-where="type">
              <Types
                look={look}
                f={f}
                onChange={type => {
                  set({ type, room: undefined })
                  setRooms(false)
                }}
              />
            </div>
            {f.type && !f.no && f.from !== null && f.to !== null && (
              <div
                onKeyDown={e => {
                  // The first Escape leaves the choice as it was, the next one closes the form.
                  if (e.key !== 'Escape' || !rooms || e.defaultPrevented) return
                  e.preventDefault()
                  setRooms(false)
                }}
              >
                {rooms ? (
                  <Pick
                    label="Room"
                    opened
                    value={f.later ? LATER : (f.room?.id ?? null)}
                    onChange={key => {
                      set({ room: key === LATER ? null : key })
                      setRooms(false)
                    }}
                    options={[...f.free.map(r => ({ key: r.id, text: r.number, second: roomText(look, f, r) })), { key: LATER, text: 'Choose the room later' }]}
                  />
                ) : (
                  <>
                    <p className="small soft">Room</p>
                    <div className={s.row}>
                      <p>
                        {f.taken && `${f.taken} `}
                        {f.room ? (
                          <>
                            <b>{f.room.number}</b>, {roomText(look, f, f.room)}
                            {moved && `. ${moved}`}
                          </>
                        ) : (
                          'It is chosen later.'
                        )}
                      </p>
                      {!moved && (
                        <Button kind="bare" size="low" className={s.other} onClick={() => setRooms(true)}>
                          {f.room ? 'Another room' : 'Choose it now'}
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            <div data-where="name">
              <Field label="Guest name" autoComplete="off" value={f.name} onChange={name => set({ name })} error={error('name')} onBlur={() => f.name.trim() && tell('name')} />
              {/* Below, the foot says it when they already have a booking then. */}
              {f.guest ? (
                <div className={s.row}>
                  <p>{upperFirst(`${(!careful && lastStay(look, f.guest)) || 'is known here'}.`.replace(/^(was|is|comes) /, m => `They ${m === 'was ' ? 'were ' : m === 'is ' ? 'are ' : 'come '}`))}</p>
                  <Button kind="bare" size="low" className={s.other} onClick={() => set({ guest: null, name: f.name, email: '', phone: '' })}>
                    Somebody else
                  </Button>
                </div>
              ) : (
                known.length > 0 && (
                  <ul className={s.known} aria-label="Guests with this name">
                    {known.map(k => (
                      <li key={k.guest.id}>
                        <button type="button" onClick={() => set({ guest: k.guest.id, name: undefined, email: undefined, phone: undefined })}>
                          <b>{k.guest.name}</b> <span className="soft">{k.text}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              )}
            </div>
            <div className={s.two}>
              <div data-where="email">
                <Field label="Email, if they have one" type="email" value={f.email} onChange={email => set({ email })} onBlur={() => f.email.trim() && tell('email')} error={error('email')} />
                {f.meant && (
                  <Button kind="bare" size="low" className={s.meant} onClick={() => set({ email: f.meant! })}>
                    Did you mean {f.meant}?
                  </Button>
                )}
              </div>
              <div data-where="phone">
                <Field label="Phone" type="tel" value={f.phone} onChange={phone => set({ phone })} onBlur={() => f.phone.trim() && tell('phone')} error={error('phone')} />
              </div>
            </div>
            <Lines className={s.more}>
              <Line title="More" text={moreText(f)} open={more} onOpen={setMore} quiet>
                <div className={s.two}>
                  <Pick label="How it came" value={f.source} onChange={source => set({ source })} options={SOURCES.map(k => ({ key: k as string, text: k }))} />
                  <TimeField label="Arrives about" hint="For example 3 pm" value={f.eta} onChange={eta => set({ eta })} read={t => readTime(t, { late: true })} />
                </div>
                <div data-where="note">
                  <TextArea label="Note for the staff" letters={500} least={2} value={f.note} onChange={note => set({ note })} onBlur={() => tell('note')} error={error('note')} />
                </div>
              </Line>
            </Lines>
            {phone && startAgain}
          </div>
        </Panel>
      )}
    </FootPlace>
  )
}

/** What there is, and what it costs for the whole stay. What does not work says why, and can still be chosen: then the foot says what would. */
function Types({ look, f, onChange }: { look: Look; f: Form; onChange(type: string): void }) {
  const [all, setAll] = useState(false)
  const works = f.types.filter(t => !t.why || t.type === f.type)
  // A hotel with many types shows those that fit.
  const few = f.types.length <= FEW + 1 || all ? f.types : (works.length ? works : f.types).slice(0, FEW)
  const own = f.types.find(t => t.type === f.type)
  const shown = own && !few.includes(own) ? [...few, own] : few
  const words = (t: TypeLine) => [t.type.beds, t.cost === null ? 'for a night' : !t.why && `${t.left} left`, t.each !== null && !t.why && `${look.money(t.each)} a night${t.plus ? ' plus taxes' : ''}`].filter(Boolean).join(', ')
  return (
    <>
      <Choice
        label="Room type"
        className={s.types}
        value={f.type?.id ?? null}
        onChange={onChange}
        options={shown.map(t => ({
          key: t.type.id,
          text: t.type.name,
          second: (
            <>
              <span className={cx(s.cost, t.why ? 'soft' : 'strong')}>{t.why ?? look.money(t.cost ?? t.type.price)}</span>
              <span className={s.words}>{words(t)}</span>
            </>
          ),
        }))}
      />
      {shown.length < f.types.length && (
        <Button kind="bare" size="low" className={s.all} onClick={() => setAll(true)}>
          All {f.types.length} types
        </Button>
      )}
    </>
  )
}

/** The hotel on that night. Beside the form it says how full it is. */
function Night({ look, f }: { look: Look; f: Form }) {
  const [day, setDay] = useState(f.from)
  // While somebody types another day, the last one stays.
  if (f.from !== null && f.from !== day) setDay(f.from)
  if (day === null || day < look.today) return null
  const { sold, total, free } = look.night(day)
  return (
    <div className={s.night}>
      <p className="say">{day === look.today ? 'Tonight' : `The night of ${look.day(day)}`}</p>
      <p className="soft">
        {sold} of {total} rooms are sold, {free} {free === 1 ? 'is' : 'are'} free.
      </p>
    </div>
  )
}
/** The rooms that are still free for them stand out. The light falls from the one they get. */
function sceneOf(l: Look, f: Form): Scene {
  return {
    shot: { kind: 'building' },
    ...(f.from !== null && f.from > l.today && { rooms: Object.fromEntries(l.rooms.map(r => [r.id, l.stateOn(r, f.from!)])) }),
    only: f.free.length ? f.free.map(r => r.id) : null,
    lamp: f.room?.id ?? null,
  }
}

/** "For example: two queens for dana wirth, 8 jan to 10 jan, 4 people" */
function exampleOf(l: Look): string {
  const type = l.types.find(t => t.sleeps > 2) ?? l.types[0]
  const from = l.today + 14
  return `For example: ${type?.name.toLowerCase() ?? 'a room'} for dana wirth, ${shortDate(from, from).toLowerCase()} to ${shortDate(from + 2, from).toLowerCase()}, ${people(type?.sleeps ?? 2)}`
}
/** What a night costs, under its day: in the type that was chosen, or in the cheapest that is left. */
function priceOn(l: Look, f: Form, day: Day): DayInfo | undefined {
  if (day < l.today) return undefined
  const kinds = (f.type ? [f.type] : f.types.map(t => t.type)).filter(t => l.left(t.id, day) > 0)
  if (!kinds.length) return { full: true, says: f.type ? `no ${f.type.name} room is free` : 'no room is free' }
  return { text: l.money(Math.min(...kinds.map(t => l.price(t.id, day))), true) }
}
/** The first thing that a caller asks. */
function freeText(f: Form): string {
  if (f.from === null || f.to === null || f.to <= f.from) return 'Choose the dates to see free rooms and prices.'
  const free = f.types.filter(t => !t.why).reduce((n, t) => n + t.left, 0)
  return free ? `${count(free, 'room')} ${free === 1 ? 'is' : 'are'} free for ${f.people.trim() === '1' ? 'one person' : 'them'}.` : ''
}
function roomText(l: Look, f: Form, r: Room): string {
  const at = f.from !== null && f.from <= l.today ? (isFree(l, r) ? 'ready now' : readyText(l, r)) : ''
  return [wayTo(r), at && (at === 'ready now' ? at : at === 'not yet' ? 'not ready yet' : `ready ${at}`), l.trouble(r.id) && l.troubleText(r.id)].filter(Boolean).join(', ')
}
function moreText(f: Form): string {
  const came = f.source === 'Phone' || f.source === 'Email' ? `By ${f.source.toLowerCase()}` : f.source
  return [came, f.eta !== null && 'arrival time known', f.note.trim() && 'with a note'].filter(Boolean).join(', ')
}
