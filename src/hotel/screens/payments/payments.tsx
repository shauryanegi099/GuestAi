'use client'
// The money: what came in and how, who still owes some, and every payment. A press opens the bill that it belongs to.
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { Day } from '@/core/days'
import { sayTime } from '@/core/days'
import type { Look } from '@/core/look'
import { paidIn } from '@/core/report'
import type { Booking } from '@/core/types'
import { count, whole } from '@/core/words'
import { Bones, Lines } from '@/ui/bones'
import { Button, buttonClass } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Fold } from '@/ui/fold'
import { Menu, PopoverOf } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { Acts, Say } from '@/ui/say'
import { useApp, useDark, useHotel, useKept, useLook, useNights, usePlace } from '../../app'
import { Go, isPlain } from '../../frame/go'
import { usePast } from '../../parts/past'
import { Rows } from '../../parts/rows'
import { saveFile } from '../../parts/file'
import { Says, Work } from '../../parts/work'
import type { Params } from '../../place'
import { shifted } from '../reports/view'
import { Own } from '../reports/period'
import { canGoOn, fileOf, inWords, itemsOf, nameOf, owingOf, paramsOf, readTimes, saysOf, sumOf, TIMES, titleOf, waysOf, type Chosen, type Item, type Owes, type Period, type Time } from './view'
import s from './payments.module.css'

const NOW = { shot: { kind: 'building' as const } }
/** So many who owe something are always there. */
const FEW = 5

export function Payments() {
  const { places } = useApp()
  const live = useLook()
  const { params } = usePlace()
  const away = useHotel(n => n.status === 'away')
  const dark = useDark('page')
  const [was, setWas] = useKept<Params>('payments days', {})
  const [saved, setSaved] = useState('')
  const own = params.show || params.from ? params : (was as Readonly<Record<string, string>>)
  const chosen = useMemo(() => readTimes(own, live), [own, live])
  useNights(chosen.from, chosen.to)
  const past = usePast(chosen.from, chosen.to)
  const { look } = past
  const set = (p: Params) => {
    setWas(p)
    setSaved('')
    places.set({ show: null, from: null, to: null, ...p })
  }
  const goBack = useEffectEvent(() => set({ show: 'today' }))
  useEffect(() => {
    const back = (e: Event) => {
      e.preventDefault()
      goBack()
    }
    window.addEventListener('guest-ai:today', back)
    return () => window.removeEventListener('guest-ai:today', back)
  }, [])

  const here = past.state === 'here'
  const all = useMemo(() => paidIn(look, chosen.from, chosen.to), [look, chosen.from, chosen.to])
  const items = useMemo(() => itemsOf(look, all, chosen), [look, all, chosen])
  const ways = useMemo(() => waysOf(all), [all])
  const owing = useMemo(() => owingOf(live), [live])
  const yesterday = useMemo(() => (chosen.time === 'today' ? sumOf(paidIn(live, live.today - 1, live.today)) : 0), [live, chosen.time])
  const [worst] = owing.now
  const save = () => {
    const file = fileOf(look, all, chosen)
    saveFile(file, 'text/csv;charset=utf-8')
    setSaved(file.name)
  }
  return (
    <Work
      title={here ? titleOf(look, all, chosen) : nameOf(chosen, live.today)}
      controls={
        <>
          <Times look={live} chosen={chosen} onTime={t => set({ show: t })} onPeriod={p => set(paramsOf(p))} />
          <Button kind="bare" why={!here ? 'These days are not here yet.' : all.length ? null : 'There is nothing to save.'} onClick={save}>
            Save a file
          </Button>
        </>
      }
      strip={{ scene: NOW, label: 'The hotel now' }}
      memory={`${chosen.from} ${chosen.to}`}
      says={
        <Says className={cx(past.state !== 'failed' && !saved && !worst && s.quiet)}>
          {past.state === 'failed' ? (
            <>
              <Say live>
                {away ? 'There is no connection right now.' : 'These days did not load.'} <span className="soft">Nothing is lost.</span>
              </Say>
              {!away && (
                <Acts>
                  <Button kind={dark} onClick={past.again}>
                    Try again
                  </Button>
                </Acts>
              )}
            </>
          ) : saved ? (
            <Say live>
              Saved to your downloads. <span className="soft">{saved}</span>
            </Say>
          ) : worst && params.b !== String(worst.b.ref) ? (
            <>
              <Say>
                {live.person(worst.b)} still has to pay {live.money(worst.due)}. <span className="soft">{sentence(worst.why)}</span>
              </Say>
              <Acts>
                <Go open={{ b: worst.b.ref, line: 'bill' }} className={buttonClass({ kind: dark })}>
                  Open the bill
                </Go>
              </Acts>
            </>
          ) : (
            <Say>Press a payment to open its bill.</Say>
          )}
        </Says>
      }
    >
      <div className={s.page}>
        <Owing look={live} owing={owing} />
        <Ways look={look} ways={ways} sum={sumOf(all)} yesterday={yesterday} />
        <section className={s.list} aria-label="Payments">
          <h2 className={s.name}>Payments {inWords(chosen, live.today)}</h2>
          {!here && past.state === 'coming' ? (
            <Bones>
              <Lines many={10} />
            </Bones>
          ) : items.length ? (
            <Table look={look} live={live} items={items} name={`${chosen.from} ${chosen.to}`} />
          ) : (
            here && <p className="soft">Nobody has paid anything {inWords(chosen, live.today)}{chosen.to > live.today ? ' yet' : ''}.</p>
          )}
        </section>
        <Online />
      </div>
    </Work>
  )
}
const sentence = (text: string) => `${text[0]!.toUpperCase()}${text.slice(1)}.`

function Times({ look, chosen, onTime, onPeriod }: { look: Look; chosen: Chosen; onTime(t: Time): void; onPeriod(p: Period): void }) {
  const [open, setOpen] = useState(false)
  const at = useRef<HTMLSpanElement>(null)
  const { today } = look
  return (
    <span className={s.times} ref={at}>
      <Button round aria-label="Earlier" title="Earlier" onClick={() => onPeriod(shifted(chosen, -1))}>
        <Icon name="back" />
      </Button>
      <Menu
        label="Which days"
        button={
          <Button className={s.menu}>
            {nameOf(chosen, today)}
            <Icon name="down" />
          </Button>
        }
        actions={[...(Object.keys(TIMES) as Time[]).map(t => ({ key: t, text: TIMES[t], now: t === chosen.time, onPick: () => onTime(t) })), { key: 'own', text: 'Other days', now: !chosen.time, onPick: () => setOpen(true) }]}
      />
      <Button round aria-label="Later" title="Later" why={canGoOn(chosen, today) ? null : 'Later days have not happened yet.'} onClick={() => onPeriod(shifted(chosen, 1))}>
        <Icon name="next" />
      </Button>
      <PopoverOf of={at} open={open} onOpen={setOpen} label="Other days" place="bottom start">
        {close => (
          <Own
            look={look}
            words={['Press the first day.', 'Now the last day.']}
            max={today}
            onPeriod={(p: { from: Day; to: Day }) => {
              close()
              onPeriod(p)
            }}
          />
        )}
      </PopoverOf>
    </span>
  )
}

// ---- who still owes
function Owing({ look, owing: { now, back, later } }: { look: Look; owing: ReturnType<typeof owingOf> }) {
  const [all, setAll] = useState(false)
  const first = now.slice(0, FEW)
  const rest = [...now.slice(FEW), ...later]
  const sum = rest.reduce((n, x) => n + x.due, 0)
  return (
    <section className={s.owing} aria-label="Still to pay">
      <h2 className={s.name}>Still to pay</h2>
      {!now.length && !back.length && <p className="soft">{later.length ? 'Nobody who has left or leaves today owes anything.' : 'Nobody owes anything.'}</p>}
      <ul>
        {first.map(x => (
          <Debt key={x.b.id} look={look} x={x} />
        ))}
        {back.map(x => (
          <Debt key={x.b.id} look={look} x={x} />
        ))}
      </ul>
      {rest.length > 0 && (
        <>
          <Button kind="bare" size="low" className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Show only what is due now' : now.length > FEW ? `${count(rest.length, 'more guest')}, ${look.money(sum)}` : `${count(rest.length, 'guest')} in the hotel will pay ${look.money(sum)}`}
          </Button>
          <Fold open={all}>
            <ul>
              {rest.map(x => (
                <Debt key={x.b.id} look={look} x={x} />
              ))}
            </ul>
          </Fold>
        </>
      )}
    </section>
  )
}
function Debt({ look, x: { b, due, why } }: { look: Look; x: Owes }) {
  const { params } = usePlace()
  return (
    <li className={s.debt}>
      <Go open={{ b: b.ref, line: 'bill' }} className={s.guest} aria-current={params.b === String(b.ref) || undefined}>
        {look.name(b)}
      </Go>
      <span className="soft">{due < 0 ? `the hotel gives it back, ${why}` : why}</span>
      <b>{look.money(due).replace(/^-/, '−')}</b>
    </li>
  )
}

// ---- how they paid
function Ways({ look, ways, sum, yesterday }: { look: Look; ways: ReturnType<typeof waysOf>; sum: number; yesterday: number }) {
  const minus = (cents: number) => look.money(cents).replace(/^-/, '−')
  return (
    <section className={s.ways} aria-label="How they paid">
      <h2 className={s.name}>How they paid</h2>
      {ways.length ? (
        <table>
          <tbody>
            {ways.map(w => (
              <tr key={w.way}>
                <th scope="row">{w.way}</th>
                <td className="soft">{whole(w.times)}</td>
                <td>{minus(w.cents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {ways.length > 1 && (
              <tr>
                <th scope="row">Together</th>
                <td />
                <td>{minus(sum)}</td>
              </tr>
            )}
            {yesterday > 0 && (
              <tr className={s.before}>
                <th scope="row">Yesterday</th>
                <td />
                <td>{look.money(yesterday)}</td>
              </tr>
            )}
          </tfoot>
        </table>
      ) : (
        <p className="soft">Card, cash and bank transfers are counted here.</p>
      )}
    </section>
  )
}

/** The place where a payment service will be. Nothing here pretends to work. */
function Online() {
  return (
    <section className={s.online} aria-label="Card payments online">
      <h2 className={s.name}>Card payments online</h2>
      <p>Not connected yet.</p>
      <p className="soft">Take cards on your own machine and write it down on the bill, as with cash. When a payment service is connected:</p>
      <ul className="soft">
        <li>Guests can pay when they book on your page.</li>
        <li>You can send a link, and they pay from home.</li>
        <li>A card can be kept for guests who do not come.</li>
      </ul>
    </section>
  )
}

// ---- every payment
function Table({ look, live, items, name }: { look: Look; live: Look; items: readonly Item[]; name: string }) {
  return (
    <div role="table" aria-label="Payments" aria-rowcount={items.length}>
      <Rows key={name} label="Payments" cells={0} rows={items} keyOf={x => x.id} isHead={x => x.kind === 'head'} rowClass={x => cx(s.row, x.kind === 'head' ? s.head : s.line, x.kind === 'paid' && x.p.gone && s.gone)}>
        {x =>
          x.kind === 'head' ? (
            <span role="cell">
              {x.text} <span>{look.money(x.cents).replace(/^-/, '−')}</span>
            </span>
          ) : (
            <Line look={look} live={live} item={x} />
          )
        }
      </Rows>
    </div>
  )
}
function Line({ look, live, item: { p, booking: b } }: { look: Look; live: Look; item: Extract<Item, { kind: 'paid' }> }) {
  const { store, places } = useApp()
  const { params } = usePlace()
  const [busy, setBusy] = useState(false)
  const room = b && look.roomOf(b)
  const cents = look.money(p.cents || -p.line.cents).replace(/^-/, '−')
  return (
    <>
      <span role="cell" className={s.time}>
        {sayTime(p.minutes)}
      </span>
      <span role="cell" className={s.who}>
        {b ? (
          <Go
            open={{ b: b.ref, line: 'bill' }}
            data-row=""
            className={cx(s.guest, busy && s.open)}
            aria-label={`${look.name(b)}, ${cents}, ${saysOf(p)}${p.gone ? ', taken back' : ''}`}
            aria-current={params.b === String(b.ref) || undefined}
            onPointerDown={() => old(live, b) && void store.bring(b.id).catch(() => {})}
            onClick={e => {
              if (!old(live, b) || !isPlain(e)) return
              // Whoever was here long ago is fetched first, so that the panel opens with everything in it.
              e.preventDefault()
              setBusy(true)
              const show = () => {
                setBusy(false)
                places.open({ b: b.ref, line: 'bill' })
              }
              void store.bring(b.id).then(show, show)
            }}
          >
            {look.name(b)}
          </Go>
        ) : (
          'Unknown'
        )}
      </span>
      <span role="cell" className={s.room}>
        {room?.number ?? ''}
      </span>
      <span role="cell" className={s.way}>
        {saysOf(p)}
      </span>
      <span role="cell" className={s.by}>
        {p.gone ? 'Taken back' : p.line.by}
      </span>
      <span role="cell" className={s.cents}>
        {cents}
      </span>
    </>
  )
}
const old = (live: Look, b: Booking) => !live.booking(b.id)
