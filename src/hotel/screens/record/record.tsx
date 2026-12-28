'use client'
// Every change of the hotel, and who made it, with the hotel beside it: a line shows its rooms, and a room shows its lines. The other half says what Guest AI may do by itself.
import { useEffect, useMemo, useState } from 'react'
import { HORIZON, type Id } from '@/core/types'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { Say } from '@/ui/say'
import { Tabs } from '@/ui/tabs'
import { useApp, useLook, useMe, usePlace } from '../../app'
import { One } from '../../parts/one'
import { Over } from '../../parts/over'
import { Says, Work } from '../../parts/work'
import { Home } from '../../theatre/hall'
import type { Scene } from '../../theatre/theatre'
import { GoTo } from '../calendar/dates'
import { List } from './list'
import { May, MayVoice } from './may'
import { useRecord } from './older'
import { ALL, dayText, isAll, nearOf, NONE, peopleOf, readFilter, roomsOf, titleOf, toParams, WHAT, WHAT_KEYS, type Filter } from './view'
import s from './record.module.css'

const TABS = [
  { key: 'done', text: 'What was done' },
  { key: 'may', text: 'What it may do' },
] as const
const FRONT: Scene = { shot: { kind: 'front' } }
const HAND = { hover: true, pick: true } as const

export function Record() {
  const { places, talk } = useApp()
  const { params } = usePlace()
  const look = useLook()
  const me = useMe()
  useEffect(() => talk.see({ screen: 'record' }), [talk])
  const may = params['tab'] === 'may'
  // The same filter is the same thing, however often the hotel changes.
  const key = JSON.stringify(readFilter(look, params))
  const f = useMemo(() => JSON.parse(key) as Filter, [key])
  const set = (to: Partial<Filter>) => places.set(toParams(look, to))
  return (
    <Work
      own={!may}
      className={cx(s.page, !may && s.done)}
      title={may ? 'What Guest AI may do' : titleOf(look, f, me.id)}
      controls={
        <>
          <Tabs id="record" label="What to see" tabs={TABS} value={may ? 'may' : 'done'} onChange={t => places.set({ tab: t === 'may' ? t : null, at: null })} />
          {!may && <Filters f={f} onChange={set} />}
        </>
      }
      strip={may ? { scene: FRONT, label: 'The hotel now. It leads to Rooms.' } : undefined}
      says={may && <MayVoice />}
    >
      {may ? <May /> : <Done f={f} id={key} onChange={set} />}
    </Work>
  )
}

interface FilterProps {
  f: Filter
  onChange(to: Partial<Filter>): void
}

function Filters({ f, onChange }: FilterProps) {
  const look = useLook()
  const me = useMe()
  return (
    <div className={s.filters}>
      <One label="Whose changes" text={f.who === 'ai' ? 'Guest AI' : f.who ? look.h.get('staff', f.who)!.name : 'Everybody'} on={!!f.who} actions={peopleOf(look, me.id).map(p => ({ ...p, now: (f.who ?? '') === p.key, onPick: () => onChange({ who: p.key || null }) }))} />
      <One label="What was changed" text={f.what ? WHAT[f.what] : 'Everything'} on={!!f.what} actions={[{ key: '', text: 'Everything', now: !f.what, onPick: () => onChange({ what: null }) }, ...WHAT_KEYS.map(g => ({ key: g, text: WHAT[g], now: f.what === g, onPick: () => onChange({ what: g }) }))]} />
      <GoTo
        look={look}
        from={f.day ?? look.today}
        min={look.today - HORIZON}
        max={look.today}
        onGo={day => onChange({ day: day === look.today ? null : day })}
        button={
          <Button className={cx(s.day, f.day !== null && s.on)}>
            {dayText(look, f.day)}
            <Icon name="down" />
          </Button>
        }
      />
      {!isAll(f) && (
        <Button kind="bare" className={s.reset} title={ALL} onClick={() => onChange(NONE)}>
          <Icon name="close" />
          <span>{ALL}</span>
        </Button>
      )}
    </div>
  )
}

function Done({ f, id, onChange }: FilterProps & { id: string }) {
  const look = useLook()
  const me = useMe()
  const seen = useRecord(f, id)
  const { entries } = seen
  /** The rooms of the line under the pointer or the cursor. */
  const [lit, setLit] = useState<readonly Id[] | null>(null)
  const touched = useMemo(() => (isAll(f) ? [] : f.room ? [f.room] : roomsOf(look, entries)), [look, f, entries])
  const only = lit?.length ? lit : touched
  const near = useMemo(() => nearOf(look, entries), [look, entries])
  return (
    <>
      <Home scene={{ shot: { kind: 'board' }, only: only.length ? only : null }} bind={HAND} onRoom={room => onChange({ room: f.room === room ? null : room })} className={s.hotel} />
      <Over says={room => near(room)} />
      <Says className={s.idle}>
        <Say>{f.room ? 'Press another room, or the same one again to see all of them.' : 'Press a room, and I show only what happened there.'}</Say>
      </Says>
      <p className="sr" role="status">
        {titleOf(look, f, me.id)}
      </p>
      <List key={id} f={f} id={id} seen={seen} onLit={setLit} />
    </>
  )
}
