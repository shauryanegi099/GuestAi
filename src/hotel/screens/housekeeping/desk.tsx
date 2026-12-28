'use client'
// Which rooms are ready in time, who cleans which one when, and how clean every room is.
import { useEffect, useMemo, useState } from 'react'
import { useStore } from 'zustand'
import { step } from '@/core/jobs'
import type { Look } from '@/core/look'
import { CLEAN, type Id } from '@/core/types'
import { Button } from '@/ui/button'
import { Menu } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { usePhone } from '@/ui/phone'
import { Acts, Empty, Say } from '@/ui/say'
import { Tabs } from '@/ui/tabs'
import { useApp, useLook, useMe, usePlace } from '../../app'
import { Go } from '../../frame/go'
import { moment } from '../../open/booking/notes'
import { noticeText } from '../../open/room/state'
import { Act, useAct } from '../../parts/act'
import { Prepared } from '../../parts/prepared'
import { Refused } from '../../parts/refused'
import { useCardFor } from '../../parts/use-cards'
import { Says, Work } from '../../parts/work'
import type { Scene } from '../../theatre/theatre'
import { Hand } from './carry'
import { Lanes } from './lanes'
import { Table } from './table'
import { countsOf, forAll, hasCleaners, lanesOf, linesOf, loadOf, reported, restOf, shut, slotsOf, STATES, tabOf, titleOf, whyNot, whyNotGive, type Lane, type Line } from './view'
import s from './desk.module.css'

const NONE: ReadonlySet<Id> = new Set()

export function Desk() {
  const { store, theatre, places } = useApp()
  const look = useLook()
  const { params } = usePlace()
  const phone = usePhone()
  const tab = tabOf(params.tab)
  const lanes = useMemo(() => lanesOf(look), [look])
  const lines = useMemo(() => (tab === 'todo' ? [] : linesOf(look, tab, lanes)), [look, tab, lanes])
  const [hand] = useState(() => new Hand(store, theatre))
  const [picked, setPicked] = useState<{ tab: string; rooms: ReadonlySet<Id> }>({ tab, rooms: NONE })
  const [choosing, setChoosing] = useState(false)
  const [refused, setRefused] = useState<{ error: string; look: Look } | null>(null)
  // Only what is in the list now.
  const chosen = useMemo(() => (picked.tab !== tab || !picked.rooms.size ? [] : lines.filter(x => picked.rooms.has(x.room.id))), [picked, tab, lines])
  const choose = (rooms: ReadonlySet<Id>) => {
    setRefused(null)
    setPicked({ tab, rooms })
  }
  const todo = useMemo(() => slotsOf(lanes).map(j => j.room.id), [lanes])
  const scene = useMemo((): Scene => ({ shot: { kind: 'building' }, only: todo.length ? todo : null }), [todo])
  const counts = countsOf(look, lanes)
  const table = tab !== 'todo'
  return (
    <Work
      title={titleOf(look, lanes)}
      controls={
        <>
          <Tabs id="cleaning" label="Which rooms" tabs={counts} value={counts.some(x => x.key === tab) ? tab : 'todo'} onChange={key => places.set({ tab: key === 'todo' ? null : key })} />
          {table && phone && lines.length > 0 && (
            <Button
              kind="bare"
              onClick={() => {
                if (choosing) choose(NONE)
                setChoosing(!choosing)
              }}
            >
              {choosing ? 'Done' : 'Choose several'}
            </Button>
          )}
        </>
      }
      strip={{ scene, label: todo.length ? 'The hotel, with the rooms that are being prepared' : 'The hotel now' }}
      says={<Voice look={look} lanes={lanes} hand={hand} chosen={chosen} refused={refused && refused.look === look ? refused.error : ''} onRefused={error => setRefused({ error, look })} onEnd={() => choose(NONE)} />}
      memory={tab}
      className={choosing && phone ? s.choosing : undefined}
    >
      <div id="cleaning-panel" role="tabpanel" aria-labelledby={`cleaning-${tab}`}>
        {!table ? (
          <>
            {hasCleaners(look) || todo.length ? <Lanes look={look} hand={hand} onRefused={error => setRefused({ error, look })} /> : <Nobody />}
            <Reports look={look} />
          </>
        ) : lines.length ? (
          <Table look={look} tab={tab} lines={lines} chosen={new Set(chosen.map(x => x.room.id))} onChoose={choose} choosing={choosing && phone} onRefused={error => setRefused({ error, look })} />
        ) : (
          <Empty action={<Button onClick={() => places.set({ tab: 'all' })}>All rooms</Button>}>No rooms here.</Empty>
        )}
      </div>
    </Work>
  )
}

function Nobody() {
  const me = useMe()
  const { places } = useApp()
  return me.role === 'manager' ? (
    <Empty action={<Button onClick={() => places.go('settings', { part: 'people' })}>Add a colleague</Button>}>Nobody cleans rooms here yet. Somebody who does gets a list of their own.</Empty>
  ) : (
    <Empty>Nobody cleans rooms here yet. A manager can add them.</Empty>
  )
}

// ---- what the page says
interface VoiceProps {
  look: Look
  lanes: readonly Lane[]
  hand: Hand
  chosen: readonly Line[]
  refused: string
  onRefused(error: string): void
  onEnd(): void
}
function Voice({ look, lanes, hand, chosen, refused, onRefused, onEnd }: VoiceProps) {
  const me = useMe()
  const { places } = useApp()
  const no = useStore(hand.state, h => h.no)
  const card = useCardFor('housekeeping')
  // It was worked out for the hotel as it was a moment ago.
  useEffect(() => () => hand.quiet(), [look, hand])
  return (
    <Says>
      {chosen.length ? (
        <Several look={look} chosen={chosen} refused={refused} onRefused={onRefused} onEnd={onEnd} />
      ) : refused ? (
        <Say live>{refused}</Say>
      ) : no ? (
        <Refused key={no.error} look={look} no={no} onEnd={() => hand.quiet()} />
      ) : card ? (
        <Prepared key={card.id} card={card} />
      ) : (
        <>
          <Say>{restOf(look, lanes)}</Say>
          {me.role === 'manager' && !hasCleaners(look) && slotsOf(lanes).length > 0 && (
            <Acts>
              <Button onClick={() => places.go('settings', { part: 'people' })}>Add a colleague</Button>
            </Acts>
          )}
        </>
      )}
    </Says>
  )
}

/** The same for all rooms that are chosen. */
function Several({ look, chosen, refused, onRefused, onEnd }: Omit<VoiceProps, 'lanes' | 'hand'>) {
  const me = useMe()
  const phone = usePhone()
  const act = useAct(onRefused)
  const rooms = chosen.map(x => x.room)
  const loads = useMemo(() => new Map(lanesOf(look).flatMap(x => (x.staff ? [[x.staff.id, loadOf(x)] as const] : []))), [look])
  const does = ({ steps, left }: ReturnType<typeof forAll>) => (steps.length ? act.run(steps, undefined, left ? undefined : onEnd) : onRefused(left))
  const wordOf = (all: ReturnType<typeof forAll>) => (all.steps.length ? all.left || undefined : undefined)
  const marks = STATES.map(to => ({ to, all: forAll(rooms, r => whyNot(look, r, to, me), r => step('clean', { room: r.id, to })) }))
  const gives = [...look.cleaners.map(x => ({ id: x.id as Id | null, name: x.name })), { id: null, name: 'Nobody' }].map(x => ({ ...x, all: forAll(rooms, r => whyNotGive(look, r, x.id, me), r => step('cleaner', { room: r.id, staff: x.id })) }))
  return (
    <>
      <Say live>{refused || `${chosen.length} chosen.`}</Say>
      <Acts>
        <Menu
          place={phone ? 'bottom start' : 'top start'}
          label="Mark them as"
          button={
            <Button>
              Mark {chosen.length === 1 ? 'it' : 'them'} as
              <Icon name="down" />
            </Button>
          }
          actions={marks.map(({ to, all }) => ({ key: to, text: CLEAN[to], second: wordOf(all), why: all.steps.length ? null : all.left, onPick: () => does(all) }))}
        />
        {look.cleaners.length > 0 && (
          <Menu
            place={phone ? 'bottom start' : 'top start'}
            label="Who cleans them"
            button={
              <Button>
                Give {chosen.length === 1 ? 'it' : 'them'} to
                <Icon name="down" />
              </Button>
            }
            actions={gives.map(({ id, name, all }) => ({ key: id ?? '', text: name, second: wordOf(all) ?? (id ? loads.get(id) : undefined), why: all.steps.length ? null : all.left, onPick: () => does(all) }))}
          />
        )}
        {/* On a phone there is the word Done above. */}
        {!phone && (
          <Button kind="bare" onClick={onEnd}>
            Choose none
          </Button>
        )}
      </Acts>
    </>
  )
}

// ---- what was seen in the rooms
function Reports({ look }: { look: Look }) {
  const all = reported(look)
  const quiet = shut(look)
  if (!all.length && !quiet.length) return null
  return (
    <div className={s.seen}>
      {all.length > 0 && (
        <section aria-labelledby="reported">
          <h2 id="reported">Reported</h2>
          <ul>
            {all.map(({ notice: n, room }) => (
              <li key={n.id}>
                <Go open={{ room: room.number, line: 'problems' }} className={s.number}>
                  {room.number}
                </Go>
                <span className={s.text}>
                  {noticeText(n)} <span className="soft">{`${n.by}, ${moment(look, n.at)}`}</span>
                </span>
                <Act size="low" steps={[step('noticeDone', { notice: n.id, done: true })]}>
                  {n.kind === 'broken' ? 'It is fixed' : 'Dealt with'}
                </Act>
              </li>
            ))}
          </ul>
        </section>
      )}
      {quiet.length > 0 && (
        <section aria-labelledby="quiet">
          <h2 id="quiet">Do not disturb</h2>
          <ul>
            {quiet.map(r => (
              <li key={r.id}>
                <Go open={{ room: r.number, line: 'cleaning' }} className={s.number}>
                  {r.number}
                </Go>
                <span className={s.text}>
                  {look.name(look.guestIn(r.id)!)} {r.dndSince !== null && <span className="soft">{r.dndSince === look.today ? 'since today' : `since ${look.day(r.dndSince)}`}</span>}
                </span>
                <Act size="low" steps={[step('dnd', { room: r.id, on: false })]}>
                  Turn it off
                </Act>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
