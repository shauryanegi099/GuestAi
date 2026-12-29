'use client'
// Every booking there is, one line each. Whoever still needs something stands first, and the names of the columns sort.
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type FocusEvent } from 'react'
import { Bones, Lines } from '@/ui/bones'
import { Button } from '@/ui/button'
import { Empty } from '@/ui/say'
import { useApp, useDark, useHotel, useKept, useLook, usePlace } from '../../app'
import { BACK, usePast } from '../../parts/past'
import { Work } from '../../parts/work'
import type { Scene } from '../../theatre/theatre'
import { Controls } from './controls'
import { readFilter, sourcesOf, toParams, usual, isUsual, type Filter } from './filter'
import { beganOn, listOf, monthsBefore, owedBy, titleOf, wantsOlder } from './list'
import { Table } from './table'
import { Voice } from './voice'
import s from './bookings.module.css'

/** So many months more when they ask for older ones with a button. At the end of the list it is one after the other. */
const MANY = 3
const NOW: Scene = { shot: { kind: 'building' } }

/** How far back the list goes, and what is still on its way. */
function useOlder(f: Filter) {
  const live = useLook()
  const start = live.today - BACK
  const began = useMemo(() => beganOn(live), [live])
  const [kept, setBack] = useKept('bookings back', start)
  const wants = wantsOlder(f, live.today) && began < start
  const dates = typeof f.time === 'object' ? f.time : null
  /** Everybody who came on this day or later was asked for. */
  const back = !wants ? start : Math.max(began, dates ? dates.from : Math.min(kept, start))
  const past = usePast(back, !wants ? back : dates ? dates.to + 1 : start)
  // While one more month is on its way, the list goes back as far as before.
  const [since, setSince] = useState(back === start ? start : live.today)
  const here = past.state === 'here'
  // The connection is back. Nobody should have to press anything for that.
  const again = useEffectEvent(past.again)
  const failed = past.state === 'failed'
  useEffect(() => {
    if (!failed) return
    const back = () => again()
    addEventListener('online', back)
    return () => removeEventListener('online', back)
  }, [failed])
  if (here && !dates && since !== back) setSince(back)
  return {
    ...past,
    wants,
    here,
    since: here ? back : Math.max(back, Math.min(since, start)),
    /** Nothing is missing in this list. */
    all: !wants || (here && (!!dates || back === began)),
    more: (months: number) => here && setBack(monthsBefore(back, months)),
  }
}
export type Older = ReturnType<typeof useOlder>

export function Bookings() {
  const { places } = useApp()
  const { params } = usePlace()
  const away = useHotel(n => n.status === 'away')
  const go = useDark('page')
  const f = useMemo(() => readFilter(params), [params])
  const set = useCallback((next: Filter) => places.set(toParams(next)), [places])
  const older = useOlder(f)
  const { look, since, wants, all, here, state } = older
  const dates = typeof f.time === 'object'
  // Older ones follow at the end by themselves only where the end is the past. In every other order they would come in between.
  const follows = wants && f.time === 'past' && isUsual(f)
  // Days from long ago are shown when all of them are here, so that nothing moves.
  const waits = dates && !all && state === 'coming'
  const { items, many } = useMemo(() => (waits ? { items: [], many: 0 } : listOf(look, f, wants ? since : undefined)), [look, f, since, wants, waits])
  const sources = useMemo(() => sourcesOf(look, f.source), [look, f.source])
  const owed = useMemo(() => (f.pay ? owedBy(look, items) : 0), [look, f.pay, items])
  const key = JSON.stringify(toParams(f))
  const none = look.h.all('bookings').length === 0 && all
  const cursor = useCursor()
  const every = () => set({ time: 'all', status: null, source: null, pay: false, sort: usual('all') })
  return (
    <Work
      {...cursor}
      title={none ? 'Bookings' : titleOf(f, many, all)}
      controls={!none && <Controls look={look} f={f} sources={sources} began={Math.min(beganOn(look), look.today - BACK)} onChange={set} />}
      strip={{ scene: NOW, label: 'The hotel now' }}
      says={<Voice look={look} f={f} many={many} owed={owed} older={older} follows={follows} away={away} onMore={() => older.more(MANY)} />}
      memory={key}
    >
      {none ? (
        <Empty
          action={
            <Button kind={go} onClick={() => places.open({ new: true })}>
              New booking
            </Button>
          }
        >
          No bookings yet. The first one takes a minute.
        </Empty>
      ) : items.length ? (
        <Table look={look} items={items} f={f} name={`${key} ${since}`} view={key} onChange={set} />
      ) : (
        all && <Empty action={<Button onClick={every}>Every booking</Button>}>No booking matches. Choose &quot;Every booking&quot; to see them all.</Empty>
      )}
      {follows && !all && here && <End key={since} onSeen={() => older.more(1)} />}
      {!all && state !== 'failed' && (follows || waits) && (
        <div className="late">
          <p className="sr">Older bookings are coming.</p>
          <Bones>
            <Lines many={follows ? 4 : 14} />
          </Bones>
        </div>
      )}
      {!all && !items.length && !follows && !waits && <p className={s.coming}>No booking since {look.day(since)} matches.</p>}
    </Work>
  )
}

/** A button that has done its work is often gone a moment later. Then the cursor goes on from this page, not from the top of the window. */
function useCursor() {
  const last = useRef<Element | null>(null)
  useEffect(() => {
    const was = last.current
    if (!was || was.isConnected || (document.activeElement && document.activeElement !== document.body)) return
    last.current = null
    document.querySelector('main')?.focus({ preventScroll: true })
  })
  // A menu gives the cursor back by itself.
  return { onFocus: (e: FocusEvent) => void (e.currentTarget.contains(e.target) && (last.current = e.target)) }
}

/** The end of the list. As soon as it comes near, the next month is on its way. */
function End({ onSeen }: { onSeen(): void }) {
  const el = useRef<HTMLDivElement>(null)
  const seen = useEffectEvent(onSeen)
  useEffect(() => {
    const near = new IntersectionObserver(([e]) => e!.isIntersecting && seen(), { rootMargin: '600px' })
    near.observe(el.current!)
    return () => near.disconnect()
  }, [])
  return <div ref={el} className={s.end} />
}
