'use client'
// What a night costs. Press a price and type another one, or draw over many nights and change them all. The table shows the new prices before anybody says yes, and the hotel above shows how full that night is.
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useStore } from 'zustand'
import { fromIso, iso, type Day } from '@/core/days'
import type { Step } from '@/core/jobs'
import { amountText, type Cents } from '@/core/money'
import { HORIZON, type Id } from '@/core/types'
import { count } from '@/core/words'
import { Button, buttonClass } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Menu, Sheet } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { useFinger, usePhone } from '@/ui/phone'
import { Acts, Empty, Say } from '@/ui/say'
import { useApp, useDark, useHotel, useKept, useLook, useMe, usePlace } from '../../app'
import { Go } from '../../frame/go'
import { useAct } from '../../parts/act'
import { Says, Work } from '../../parts/work'
import type { Scene } from '../../theatre/theatre'
import { useAwake } from '../../use-media'
import { DateButtons, DateTitle, GoTo, viewsAt } from '../calendar/dates'
import { isView, NIGHTS, type View } from '../calendar/grid'
import { Sight } from '../calendar/sight'
import cal from '../calendar/calendar.module.css'
import { roomsOn } from '../today/lists'
import { Form, FormButtons, type FormHandle } from './form'
import { Nights } from './nights'
import { Table, type Point, type TableHandle } from './table'
import { between, cellOf, FRESH, ideaSays, ideasOf, isOne, newsOf, nightsText, proposedBy, resultOf, resultOfIdeas, typesText, usualOf, type Choice, type Idea, type Typed } from './view'
import s from './prices.module.css'

const views = viewsAt('guest-ai prices')
/** The hotel above follows the pointer when it rests a moment, not on every night it crosses. */
const RESTS = 80

/** What somebody has begun. It is still there when they come back from another page. */
interface Begun {
  choice: Choice
  typed: Typed
  /** The price when they began. */
  seen: Cents | null
  /** They began with many nights, so a phone asks which ones. */
  many: boolean
}
interface Was {
  day: Day | null
  depth: number
}
const dayIn = (text: string | undefined): Day | null => (!text ? null : /^\d{4,6}$/.test(text) ? Number(text) : fromIso(text))

export function Prices() {
  const look = useLook()
  if (!look.types.length) return <None />
  return <Board />
}
function None() {
  const manager = useMe().role === 'manager'
  return (
    <Work title="Prices">
      <Empty
        action={
          manager && (
            <Go to="settings" params={{ part: 'rooms' }} className={buttonClass({ kind: 'go' })}>
              Add a room type
            </Go>
          )
        }
      >
        Prices need a room type first.
      </Empty>
    </Work>
  )
}

function Board() {
  const { kept, places, store, theatre } = useApp()
  const look = useLook()
  const me = useMe()
  const { params } = usePlace()
  const phone = usePhone()
  const finger = useFinger()
  const awake = useAwake()
  const dark = useDark('page')
  const entries = useHotel(n => n.entries)
  const saved = useSyncExternalStore(views.subscribe, views.get, () => null)
  const view = isView(params.show) ? params.show : saved
  const [sight] = useState(() => {
    const was = kept.get('prices') as Was | undefined
    const [origin, end] = [look.today, look.today + HORIZON + 1]
    const first = Math.min(end - NIGHTS.two, Math.max(origin, dayIn(params.day) ?? was?.day ?? origin))
    return new Sight(origin, end, first, NIGHTS[view ?? 'two'], was?.depth)
  })
  const table = useRef<TableHandle>(null)
  const list = useRef<(key: string) => void>(null)
  const form = useRef<FormHandle>(null)
  const [work, setWork] = useKept<Begun | 'ideas' | null>('prices work', null)
  const [typeId, setType] = useKept<Id | null>('prices type', null)
  const type = look.types.find(t => t.id === typeId) ?? look.types[0]!
  const [point, setPoint] = useState<Point | null>(null)
  const [warned, setWarned] = useState<string | null>(null)
  const [told, setTold] = useState(false)
  const [no, setNo] = useState('')
  const act = useAct(setNo)

  // ---- what would happen
  const ideas = useMemo(() => ideasOf(look), [look])
  /** A type that is gone is not meant any more. */
  const own = work && work !== 'ideas' ? work : null
  const choice = useMemo(() => own && { ...own.choice, types: own.choice.types.filter(id => look.h.get('types', id)) }, [own, look])
  const result = useMemo(() => (work === 'ideas' ? resultOfIdeas(look, ideas) : own && choice ? resultOf(look, me, choice, own.typed) : null), [work, own, choice, look, me, ideas])
  const marked = useStore(theatre.state, t => t.marked)
  const proposed = useMemo(() => proposedBy(look, marked?.steps), [look, marked])
  const slip = own && result?.odd ? `${own.typed.how} ${own.typed.unit} ${own.typed.text}` : null
  const anyway = slip !== null && warned === slip
  // Somebody has stopped typing something that looks like a slip. It is asked before they press.
  useEffect(() => {
    if (!slip) return
    const t = setTimeout(() => setWarned(slip), 700)
    return () => clearTimeout(t)
  }, [slip])

  // ---- where it stands, also in the address
  const wrote = useRef(params.day)
  useEffect(
    () =>
      sight.onRest(() => {
        const day = sight.now.first === store.look.today ? null : iso(sight.now.first)
        wrote.current = day ?? undefined
        places.set({ day })
      }),
    [sight, places, store],
  )
  const go = (day: Day) => {
    table.current?.go(day)
    list.current?.(String(day))
  }
  const goTo = useEffectEvent(go)
  useEffect(() => {
    if (params.day === wrote.current) return
    wrote.current = params.day
    goTo(dayIn(params.day) ?? store.look.today)
  }, [params.day, store])
  useEffect(
    () => () => {
      const { first } = sight.now
      kept.set('prices', { day: first === store.look.today ? null : first, depth: sight.depth } satisfies Was)
    },
    [kept, sight, store],
  )
  useEffect(() => {
    const back = (e: Event) => {
      e.preventDefault()
      goTo(store.look.today)
    }
    window.addEventListener('guest-ai:today', back)
    return () => window.removeEventListener('guest-ai:today', back)
  }, [store])

  // ---- choosing and typing
  /** The field gets the cursor in the next picture, when it is there. With a finger it would bring up the keyboard over the table. */
  const wants = useRef(false)
  useLayoutEffect(() => {
    if (!wants.current || !form.current) return
    wants.current = false
    form.current.focus()
  })
  const begin = (choice: Choice, typed: Typed = FRESH, many = false) => {
    setNo('')
    setTold(false)
    setWarned(null)
    setWork({ choice, typed, seen: isOne(choice) ? look.price(choice.types[0]!, choice.from) : null, many })
  }
  const leave = () => {
    setWork(null)
    setNo('')
    setTold(false)
    if (!phone) table.current?.focus()
  }
  /** false: something still has to be said or asked, and the words are there now. */
  const save = (then: () => void): boolean => {
    if (!result) return false
    setTold(true)
    if (!result.count || act.away) return false
    if (slip && !anyway) {
      setWarned(slip)
      return false
    }
    let done = false
    act.run(result.steps, undefined, () => {
      done = true
      then()
    })
    return done
  }
  const choose = (next: Choice, how: 'press' | 'drag', done: boolean) => {
    if (how === 'press' && own && choice && isOne(choice) && own.typed.text !== null && result?.count && JSON.stringify(next) !== JSON.stringify(choice)) {
      // As in every table: whoever goes on to another price has finished with this one.
      if (!save(() => {})) return
    }
    const typed: Typed = !own ? FRESH : how === 'drag' || (choice && !isOne(choice)) ? own.typed : { ...own.typed, text: null }
    begin(next, typed)
    if (done && !finger) wants.current = true
  }
  /** It is only shown. Whoever presses a little beside a price must not change it by that. */
  const tryIdea = (i: Idea) => {
    begin(between(look, i, i), { ...FRESH, text: amountText(i.cents, look.hotel.currency) })
    if (!finger) wants.current = true
  }
  const change = (part: Partial<{ choice: Choice; typed: Typed }>) => {
    if (!own) return
    setNo('')
    setTold(false)
    setWork({ ...own, ...part, ...(part.choice && { seen: null }) })
  }
  const submit = (by: 'enter' | 'press') => {
    if (!choice || !own) return
    const { typed } = own
    save(() => {
      const next = choice.from + 1
      // As in a table of numbers: Enter goes on to the next night.
      if (by === 'enter' && !phone && isOne(choice) && typed.how !== 'stay' && next <= look.today + HORIZON) {
        begin({ ...choice, from: next, to: next }, { ...typed, text: null })
        wants.current = true
      } else leave()
    })
  }
  const run = (steps: readonly Step[], then = () => {}) => {
    setNo('')
    if (!act.away) act.run(steps, undefined, then)
  }

  // ---- the hotel above
  const [near, setNear] = useState<Point | null>(null)
  useEffect(() => {
    const t = setTimeout(() => setNear(point), point ? RESTS : 240)
    return () => clearTimeout(t)
  }, [point])
  const { today } = look
  const night = Math.max(today, near?.day ?? choice?.from ?? today)
  const kind = near ? near.type : choice?.types.length === 1 ? choice.types[0]! : null
  const scene = useMemo((): Scene => {
    const only = kind && look.types.length > 1 ? look.rooms.filter(r => r.typeId === kind).map(r => r.id) : null
    return { shot: { kind: 'building' }, ...(night !== today && { rooms: roomsOn(look, night) }), ...(only && { only }) }
  }, [look, night, kind, today])
  const [sold, total] = useMemo(() => {
    const n = kind && look.h.get('types', kind) ? look.nightOf(kind, night)! : look.night(night)
    return [n.sold, n.total]
  }, [look, kind, night])
  const moment = `${kind ? `${look.h.get('types', kind)?.name}, ` : ''}${night === today ? (kind ? 'tonight' : 'Tonight') : `${kind ? 'night' : 'Night'} of ${look.day(night)}`}, ${sold} of ${total} sold`

  // ---- what stands in the form
  const one = choice && isOne(choice) && look.h.get('types', choice.types[0]!) ? choice : null
  const parts = own && choice && result && { choice, result, anyway, go: dark, away: act.away }
  const inside = parts && (
    <Form
      ref={form}
      {...parts}
      look={look}
      typed={own.typed}
      told={told}
      no={no}
      news={newsOf(look, me, parts.choice, own.seen, entries)}
      idea={one ? cellOf(look, look.type(one.types[0]!), one.from).idea : null}
      usual={usualOf(look, parts.choice)}
      sheet={phone}
      fixed={phone && !own.many}
      id="prices-form"
      onChoice={choice => change({ choice })}
      onTyped={typed => change({ typed })}
      onSave={submit}
      onDo={steps => run(steps, leave)}
      onLeave={leave}
    />
  )
  const pointed = near?.type && look.h.get('types', near.type) && near.day >= today ? cellOf(look, look.type(near.type), near.day).idea : null
  const changeMany = () => {
    if (work) return void (wants.current = !finger)
    const from = phone ? today : Math.max(today, sight.now.first)
    begin({ types: phone ? [type.id] : look.types.map(t => t.id), from, to: from + (phone ? 6 : sight.now.nights - 1), week: 'all' }, FRESH, true)
    wants.current = !finger && !phone
  }
  const many = (
    <Button onClick={changeMany} className={s.many}>
      Change many nights
    </Button>
  )
  const info = (day: Day) => (day < today ? undefined : { text: look.money(look.price(type.id, day), true), says: look.money(look.price(type.id, day), true) })
  const forTable = !awake || !phone
  const forPhone = !awake || phone
  return (
    <Work
      own
      className={s.page}
      title={
        <>
          {forTable && (
            <span className={s.onTable}>
              <DateTitle look={look} sight={sight} view={view} narrow="week" onGo={go} />
            </span>
          )}
          {forPhone && (
            <span className={s.onPhone}>
              {look.types.length > 1 ? (
                <Menu
                  label="Room type"
                  button={
                    <button type="button" className={cal.dates}>
                      {type.name}
                      <Icon name="down" />
                    </button>
                  }
                  actions={look.types.map(t => ({ key: t.id, text: t.name, second: `usually ${look.money(t.price, true)}`, now: t.id === type.id, onPick: () => setType(t.id) }))}
                />
              ) : (
                type.name
              )}
            </span>
          )}
        </>
      }
      controls={
        <>
          {forTable && (
            <span className={s.onTable}>
              <DateButtons
                look={look}
                sight={sight}
                view={view}
                narrow="week"
                begins="Prices begin tonight. What is over cannot change."
                onGo={go}
                onView={(v: View) => {
                  views.set(v)
                  places.set({ show: v })
                }}
              />
            </span>
          )}
          {forPhone && (
            <span className={s.onPhone}>
              <GoTo look={look} from={today} min={today} max={today + HORIZON} info={info} onGo={go} button={<Button>Go to a date</Button>} />
            </span>
          )}
          {many}
        </>
      }
      says={
        <Says className={cx(s.says, parts && !phone && s.busy)}>
          {parts && !phone ? (
            inside
          ) : work === 'ideas' && result ? (
            <>
              <Say live>{result.count ? <>{count(result.count, 'price')} would change. <span className="soft">{no || result.says}</span></> : result.error}</Say>
              <Acts>
                {result.count > 0 && (
                  <Button kind={dark} why={act.away} onClick={() => run(result.steps, leave)}>
                    Change {count(result.count, 'price')}
                  </Button>
                )}
                <Button onClick={leave}>{result.count ? 'Leave them' : 'All right'}</Button>
              </Acts>
            </>
          ) : ideas.length ? (
            <>
              <Say live={!!no}>
                {no || (
                  <>
                    {count(ideas.length, 'price')} could fit better.{' '}
                    <span className="soft">
                      {pointed
                        ? ideaSays(look, { type: near!.type!, day: near!.day, cents: pointed.price, why: pointed.why })
                        : ideas.length === 1
                          ? ideaSays(look, ideas[0]!)
                          : phone
                            ? 'The underlined numbers are ideas.'
                            : 'The underlined numbers are ideas. Press one to try it.'}
                    </span>
                  </>
                )}
              </Say>
              <Acts>
                <Button kind={dark} onClick={() => setWork('ideas')}>
                  {ideas.length === 1 ? 'Show it' : `Show all ${ideas.length}`}
                </Button>
              </Acts>
            </>
          ) : (
            <p className={cx('soft', s.hint)}>
              The prices fit how full the nights are. {phone ? 'Touch a night to change its price.' : finger ? 'Touch a price to change it.' : 'Press a price to change it, or draw over several nights.'}
            </p>
          )}
        </Says>
      }
      strip={{ scene, label: `The hotel, ${moment}`, moment, params: night === today ? {} : { night: iso(night) } }}
    >
      {forTable && <span className={cx(cal.edge, s.edge)} aria-hidden="true" />}
      {forTable && (
        <Table
          ref={table}
          look={look}
          sight={sight}
          view={view}
          choice={choice}
          result={result}
          proposed={proposed}
          onChoose={choose}
          onDrop={leave}
          onSave={() => submit('press')}
          onIdea={tryIdea}
          onPoint={setPoint}
        />
      )}
      {forPhone && (
        <div className={cx(s.onPhone, s.list)}>
          <Nights look={look} type={type} proposed={proposed ?? (work === 'ideas' ? result!.next : null)} goTo={list} onPick={day => begin(between(look, { type: type.id, day }, { type: type.id, day }))} />
        </div>
      )}
      {phone && (
        <Sheet
          open={!!parts}
          onOpen={open => !open && leave()}
          title={own?.many ? 'Change many nights' : choice ? `${typesText(look, choice.types)}, ${nightsText(look, choice.from, choice.to)}` : ''}
          foot={parts && <FormButtons {...parts} how={own.typed.how} form="prices-form" onLeave={leave} />}
        >
          {inside}
        </Sheet>
      )}
    </Work>
  )
}
