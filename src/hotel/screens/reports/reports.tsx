'use client'
// How it goes: how full the hotel is, what the rooms bring, which rooms and which sources. The headline answers it in words, compared with the time before. Every number says how it comes about when somebody presses it.
import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { iso, type Day } from '@/core/days'
import type { Look } from '@/core/look'
import { totals, type DayNumbers, type Report } from '@/core/report'
import { percent } from '@/core/words'
import { Bone, Bones, Lines } from '@/ui/bones'
import { Button, buttonClass } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Menu } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { Acts, Say } from '@/ui/say'
import { useApp, useDark, useHotel, useKept, useLook, useNights, usePlace } from '../../app'
import { Go } from '../../frame/go'
import { saveFile } from '../../parts/file'
import { BACK } from '../../parts/past'
import { Says, Work } from '../../parts/work'
import type { Params } from '../../place'
import type { Scene } from '../../theatre/theatre'
import { roomsOn } from '../today/lists'
import { Chart } from './chart'
import { useNumbers } from './numbers'
import { PeriodButtons } from './period'
import { NightTable, nothingSold, Origins } from './tables'
import { answerOf, barsOf, beforeText, beginsAt, datesOf, figuresOf, fileOf, filesOf, isNight, paramsOf, readPeriod, shifted, standsOut, tenseOf, whyNot, type Bar, type Figure, type FileKind, type Period, type Preset } from './view'
import s from './reports.module.css'

/** The hotel at the top follows when the pointer rests a moment, not on every night it crosses. */
const RESTS = 80
/** The nights as they look while nothing is known about them. */
const unknown = (p: Period): DayNumbers[] => Array.from({ length: p.to - p.from }, (_, i) => ({ day: p.from + i, rooms: 0, sold: 0, closed: 0, room: 0, unused: 0, other: 0, taxes: 0, received: 0 }))

export function Reports() {
  const { places } = useApp()
  const look = useLook()
  const { params } = usePlace()
  const away = useHotel(n => n.status === 'away')
  const dark = useDark('page')
  const { today } = look
  const code = look.hotel.currency

  // ---- which nights. They stand in the address, and are still there when somebody comes back from another page.
  const [was, setWas] = useKept<Params>('reports nights', {})
  /** The number somebody asks about, the bar somebody points at, and the file that was saved last. */
  const [asked, setAsked] = useState<Figure['key'] | null>(null)
  const [point, setPoint] = useState<number | null>(null)
  const [saved, setSaved] = useState('')
  /** Nobody has ever booked here. */
  const fresh = !look.h.all('bookings').length && look.today - beginsAt(look) < BACK
  const own = params.show || params.from ? params : (was as Readonly<Record<string, string>>)
  const chosen = useMemo(() => readPeriod(own, look, fresh ? 'next14' : null), [own, look, fresh])
  useNights(chosen.from, chosen.to)
  const set = (p: Params) => {
    const next = { show: null, from: null, to: null, ...p }
    setWas(p)
    setPoint(null)
    setSaved('')
    places.set(next)
  }
  const goTo = (p: Period) => set(paramsOf(p))
  const goBack = useEffectEvent(() => set({ show: 'month' }))
  useEffect(() => {
    const back = (e: Event) => {
      e.preventDefault()
      goBack()
    }
    window.addEventListener('guest-ai:today', back)
    return () => window.removeEventListener('guest-ai:today', back)
  }, [])

  // ---- their numbers. While others are on their way, the last ones stay.
  const found = useNumbers(chosen)
  const then = shifted(chosen, -1)
  const compares = tenseOf(chosen, today) !== 'ahead' && then.to > beginsAt(look)
  const before = useNumbers(compares ? then : null)
  const [held, setHeld] = useState<{ p: Period; report: Report } | null>(null)
  if (found.report && found.report !== held?.report) setHeld({ p: chosen, report: found.report })
  const shown = useMemo(() => (found.report ? { p: chosen, report: found.report } : held), [found.report, chosen, held])
  const days = useMemo(() => shown?.report.days ?? unknown(chosen), [shown?.report, chosen])
  const all = useMemo(() => totals(days), [days])
  const old = useMemo(() => (before.report && found.report ? totals(before.report.days) : null), [before.report, found.report])
  const bars = useMemo(() => barsOf(days, today), [days, today])
  const waits = found.report ? null : found.state === 'coming' ? `Counting ${datesOf(chosen, today)}` : ' '
  const p = shown?.p ?? chosen
  const answer = answerOf(all, old, p, today)
  const nothing = !!shown && !all.sold && !all.room
  const figures = figuresOf(all, old, code)

  // ---- the picture, and the hotel at the top
  const [table, setTable] = useKept('reports table', false)
  const pointed = point === null ? null : bars[point]
  const [near, setNear] = useState<Bar | null>(null)
  useEffect(() => {
    const t = setTimeout(() => setNear(pointed ?? null), pointed ? RESTS : 240)
    return () => clearTimeout(t)
  }, [pointed])
  const { scene, moment, night } = useMemo(() => stripOf(look, near && isNight(near) ? near.from : null), [look, near])

  const save = (kind: FileKind) => {
    if (!shown) return
    const file = fileOf(look, shown.report, kind)
    saveFile(file, 'text/csv;charset=utf-8')
    setSaved(file.name)
  }
  const seen = useMemo(() => (shown && !waits ? standsOut(look, days, p) : null), [look, shown, waits, days, p])
  return (
    <Work
      className={s.page}
      title={
        fresh ? (
          'Nothing sold yet'
        ) : !shown ? (
          datesOf(chosen, today)
        ) : (
          <span className={cx(waits && s.waits)}>
            {answer.main}
            {answer.more && <span className={s.more}>{answer.more}</span>}
          </span>
        )
      }
      controls={
        <>
          <PeriodButtons look={look} chosen={chosen} onPreset={(k: Preset) => set({ show: k })} onPeriod={goTo} />
          {chosen.preset && <span className={s.dates}>{datesOf(chosen, today)}</span>}
        </>
      }
      strip={{ scene, label: `The hotel, ${moment}`, moment, params: night === null ? {} : { night: iso(night) } }}
      says={
        <Says className={cx(found.state !== 'failed' && !saved && s.last)}>
          {found.state === 'failed' ? (
            <>
              <Say live>
                {away ? 'There is no connection right now.' : 'The numbers did not load.'} <span className="soft">{away ? 'These nights are longer ago than this browser knows.' : 'Nothing is lost.'}</span>
              </Say>
              {!away && (
                <Acts>
                  <Button kind={dark} onClick={found.again}>
                    Try again
                  </Button>
                </Acts>
              )}
            </>
          ) : saved ? (
            <Say live>
              Saved to your downloads. <span className="soft">{saved}</span>
            </Say>
          ) : fresh ? (
            <>
              <Say>Numbers appear after the first booking.</Say>
              <Acts>
                <Go open={{ new: true }} className={buttonClass({ kind: dark })}>
                  New booking
                </Go>
              </Acts>
            </>
          ) : (
            seen && (
              <>
                <Say>
                  {seen.text} {seen.more && <span className="soft">{seen.more}</span>}
                </Say>
                {seen.night !== null && (
                  <Acts>
                    <Go to="prices" params={{ day: iso(seen.night) }} className={buttonClass({ kind: dark })}>
                      Look at its prices
                    </Go>
                  </Acts>
                )}
              </>
            )
          )}
        </Says>
      }
    >
      {nothing ? (
        !fresh && <p className={cx('say', s.nothing)}>{all.rooms > 0 && all.full === null ? 'All rooms are closed in these nights.' : nothingSold(tenseOf(p, today) === 'over', p.to - p.from)}</p>
      ) : !shown ? (
        <Bones className={s.figures}>
          {[96, 74, 82, 104].map(w => (
            <span key={w} className={s.soon}>
              <Bone w={w} h={22} />
              <Bone w={Math.round(w * 1.2)} h={11} />
            </span>
          ))}
        </Bones>
      ) : (
        <Figures all={figures} before={beforeText(then, today)} waits={!!waits} asked={asked} onAsk={setAsked} />
      )}
      {!fresh && (
        <div className={s.line}>
          <p role="status">{nothing ? '' : (figures.find(f => f.key === asked)?.how ?? `Press a number to see how it comes about. ${look.hotel.taxes.length ? 'What the rooms brought is without the taxes and fees on it.' : 'No taxes are set up, so all money is as it stands on the bills.'}`)}</p>
          <div>
            <Button kind="bare" size="low" onClick={() => setTable(!table)}>
              {table ? 'Show as picture' : 'Show as table'}
            </Button>
            <Menu
              label="Save a file"
              place="bottom end"
              button={
                <Button kind="bare" size="low" className={s.menu}>
                  Save a file
                  <Icon name="down" />
                </Button>
              }
              actions={filesOf(shown?.report ?? null).map(f => ({ key: f.key, text: f.text, second: f.second, why: shown ? null : 'The numbers are not here yet.', onPick: () => save(f.key) }))}
            />
          </div>
        </div>
      )}
      {table && shown && !fresh ? (
        <div className={cx(waits && s.waits)}>
          <NightTable bars={bars} all={all} code={code} />
        </div>
      ) : (
        <Chart
          bars={bars}
          code={code}
          point={point}
          onPoint={setPoint}
          waits={waits}
          empty={!shown || nothing}
          onStep={by => {
            if (!whyNot(look, chosen, by)) goTo(shifted(chosen, by))
          }}
        />
      )}
      {!shown && waits !== ' ' && (
        <Bones className={s.origins}>
          {[0, 1, 2].map(i => (
            <Lines key={i} many={4} className={s.few} />
          ))}
        </Bones>
      )}
      {shown && !nothing && (
        <div className={cx(waits && s.waits)}>
          <Origins look={look} report={shown.report} all={all} code={code} />
        </div>
      )}
    </Work>
  )
}

/** The hotel of that night. Nights that this browser does not know show the hotel of tonight. */
function stripOf(look: Look, day: Day | null): { scene: Scene; moment: string; night: Day | null } {
  const { today } = look
  const known = day !== null && day !== today && day > today - BACK && day >= beginsAt(look)
  const n = look.night(known ? day : today)
  const open = n.total - n.closed
  return {
    scene: { shot: { kind: 'building' }, ...(known && { rooms: roomsOn(look, day) }) },
    moment: `${known ? `Night of ${look.day(day)}` : 'Tonight'}, ${open ? `${percent(Math.min(1, n.sold / open))} full` : 'all rooms closed'}`,
    night: known ? day : null,
  }
}

function Figures({ all, before, waits, asked, onAsk }: { all: readonly Figure[]; before: string; waits: boolean; asked: Figure['key'] | null; onAsk(key: Figure['key'] | null): void }) {
  return (
    <section className={cx(s.figures, waits && s.waits)} aria-label="In numbers">
      {all.map(f => (
        <button key={f.key} type="button" aria-pressed={f.key === asked} onClick={() => onAsk(f.key === asked ? null : f.key)}>
          <span className="name">{f.value}</span>
          <span>{f.text}</span>
          {f.was && (
            <span className={s.was}>
              {f.was} {before}
            </span>
          )}
        </button>
      ))}
    </section>
  )
}
