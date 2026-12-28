'use client'
// The types of rooms, and which rooms are of which type. All rooms lie side by side in the hotel, so they are chosen there or written into the field.
import { useMemo, useState, type SyntheticEvent } from 'react'
import { JOBS, step } from '@/core/jobs'
import { bedsOf, typeName } from '@/core/jobs/hotel'
import { readCount, readMoney, readRoomNumber } from '@/core/read'
import type { Id, Room } from '@/core/types'
import { an, count } from '@/core/words'
import { Button } from '@/ui/button'
import { CountField, MoneyField } from '@/ui/amount'
import { Choice } from '@/ui/choice'
import { Field } from '@/ui/field'
import { Fold } from '@/ui/fold'
import { Lines } from '@/ui/line'
import { Pick } from '@/ui/pick'
import { Acts } from '@/ui/say'
import { show } from '@/ui/still'
import { useApp, useDark, useKept, useLook, useMe } from '../../app'
import { Go } from '../../frame/go'
import { askedFor, fieldText, type Asked } from '../../building/asked'
import { usePaint } from '../../building/paint'
import { numbersText } from '../../building/plan'
import { Act, useAct } from '../../parts/act'
import { useDraft } from '../../parts/draft'
import { Over } from '../../parts/over'
import { Saves, SavesMoney, useChosen } from '../../parts/saves'
import { goOnAt, Half, OnlyManagers, Row, useAt, Voice } from './half'
import { buildingText, chosenText, placesFor, typeRows, type TypeRow } from './view'
import s from './settings.module.css'

const people = (text: string) => readCount(text, 1, 20, 'People')
const minutes = (text: string) => readCount(text, 5, 480, 'Minutes')

export function TheRooms() {
  const { store, places } = useApp()
  const look = useLook()
  const me = useMe()
  const may = me.role === 'manager'
  const [at] = useAt()
  const [pointed, setPointed] = useState<Id | null>(null)
  const rows = useMemo(() => typeRows(look), [look])
  const [text, setText] = useKept('settings rooms', '')
  const [one, setOne] = useKept<readonly string[]>('settings rooms one', [])
  const [two, setTwo] = useKept<readonly string[]>('settings rooms two', [])
  const asked = useMemo(() => (may ? askedFor(look, text, one, two) : askedFor(look, '')), [look, text, one, two, may])
  const chosen = asked.rooms
  /** What stood in the field when they got their type. They are still seen, and the next press begins anew. */
  const [given, setGiven] = useState<string | null>(null)
  const held = given === text ? [] : chosen
  const write = (ids: readonly Id[]) => {
    setText(fieldText([...ids.flatMap(id => store.look.room(id)?.number ?? []), ...(given === text ? [] : asked.fresh)]))
    setGiven(null)
    // What can be done with them stands in the words beside the hotel.
    if (ids.length > held.length) requestAnimationFrame(() => show(document.getElementById('settings-chosen')))
  }
  const hand = usePaint(held.map(r => r.id), write)
  // Pointing at a type is enough to see where its rooms are.
  const seen = rows.find(r => r.type.id === pointed && r.rooms.length) ?? rows.find(r => r.type.id === at && r.rooms.length)
  const only = chosen.length ? chosen.map(r => r.id) : seen ? seen.rooms.map(r => r.id) : null
  const none = rows.find(r => !r.rooms.length)
  return (
    <Half
      part="rooms"
      hotel={{ scene: { shot: { kind: 'board' }, only }, bind: { hover: true, pick: may }, ...(may && hand) }}
      over={<Over says={id => (r => `${r.number}, ${look.type(r.typeId).name}`)(look.room(id)!)} />}
      says={
        !may ? (
          <OnlyManagers />
        ) : chosen.length ? (
          <Voice
            acts={
              <Button
                size="low"
                onClick={() => {
                  setText('')
                  goOnAt('settings-which')
                }}
              >
                Choose none
              </Button>
            }
          >
            {chosenText(look, chosen)}
          </Voice>
        ) : none && rows.length > 1 ? (
          <Voice>
            No room is {an(none.type.name)} yet. Press the rooms that are, and choose {none.type.name}.
          </Voice>
        ) : (
          <Voice idle>Press rooms in the hotel to give them another type or number. Pull over several to take them all.</Voice>
        )
      }
    >
      <Lines
        className={s.lines}
        onPointerOver={e => {
          if (e.pointerType !== 'mouse' || !(e.target instanceof Element)) return
          const line = e.target.closest('[role=listitem]')
          setPointed(rows[[...e.currentTarget.children].findIndex(x => x === line)]?.type.id ?? null)
        }}
        onPointerLeave={() => setPointed(null)}
      >
        {rows.map(row => (
          <Row key={row.type.id} at={row.type.id} title={row.type.name} text={row.text}>
            <Type row={row} />
          </Row>
        ))}
      </Lines>
      {may && <NewType />}
      {may && (
        <section id="settings-chosen" className={s.section}>
          <Field
            id="settings-which"
            label="Which rooms?"
            autoComplete="off"
            spellCheck={false}
            placeholder={rows.length ? example(look.rooms) : ''}
            value={text}
            onChange={setText}
            hint="Press them in the hotel, or write their numbers."
            error={asked.error || null}
            says={
              asked.perhaps[0] && (
                <span className={s.ask}>
                  Is {asked.perhaps[0]} one room or several?
                  <Button size="low" onClick={() => setOne([...one, asked.perhaps[0]!])}>
                    One room
                  </Button>
                  <Button size="low" onClick={() => setTwo([...two, asked.perhaps[0]!])}>
                    Several
                  </Button>
                </span>
              )
            }
          />
          <Fold open={chosen.length > 0}>
            {chosen.length > 0 && (
              <Chosen
                key={chosen.length === 1 ? chosen[0]!.id : 'several'}
                rooms={chosen}
                onGiven={() => {
                  // The numbers and not "king": that they are no longer.
                  const numbers = fieldText([...chosen.map(r => r.number), ...asked.fresh])
                  setText(numbers)
                  setGiven(numbers)
                }}
                onDone={() => {
                  setText(fieldText(asked.fresh))
                  goOnAt('settings-which')
                }}
              />
            )}
          </Fold>
          <Fold open={asked.fresh.length > 0 && !asked.perhaps.length}>{asked.fresh.length > 0 && !asked.perhaps.length && <Fresh asked={asked} onDone={() => setText(fieldText([...chosen.map(r => r.number), ...asked.fresh]))} />}</Fold>
        </section>
      )}
      <section className={s.section}>
        <p>
          <span className="soft">The building</span> {buildingText(look)}
        </p>
        {may && (
          <Button id="settings-building" kind="bare" onClick={() => places.into({ part: 'building', at: null })}>
            Change the building
          </Button>
        )}
      </section>
    </Half>
  )
}
const example = (rooms: readonly Room[]) => (rooms.length > 12 ? `${rooms[0]!.number}-${rooms[9]!.number}, ${rooms.at(-1)!.number}` : (rooms[0]?.number ?? ''))

function Type({ row: { type: t, rooms } }: { row: TypeRow }) {
  const look = useLook()
  const me = useMe()
  const [, setAt] = useAt()
  const set = (args: Omit<Parameters<typeof JOBS.setType.check>[1], 'type'>) => [step('setType', { type: t.id, ...args })]
  const why = JOBS.dropType.check(look, { type: t.id }, me)
  return (
    <>
      <div className={s.pair}>
        <Saves label="Name" now={t.name} read={typeName} steps={name => set({ name })} />
        <Saves label="Beds" now={t.beds} read={bedsOf} steps={beds => set({ beds })} placeholder="One king bed" />
      </div>
      <div className={s.three}>
        <SavesMoney code={look.hotel.currency} label="A night" now={t.price} steps={price => set({ price })} />
        <Saves label="People" inputMode="numeric" anew now={t.sleeps} read={people} steps={sleeps => set({ sleeps })} />
        <Saves label="Minutes to clean" inputMode="numeric" anew now={t.cleanMinutes} read={minutes} steps={cleanMinutes => set({ cleanMinutes })} />
      </div>
      <Acts>
        <Go to="prices" className={s.link}>
          Prices of single nights
        </Go>
        {!rooms.length && (
          <Act kind="bare" size="low" steps={[step('dropType', { type: t.id })]} why={why || undefined} onDone={() => setAt(null)}>
            Remove {t.name}
          </Act>
        )}
      </Acts>
    </>
  )
}

const NEW = { name: '', beds: '', price: '', sleeps: '2', cleanMinutes: '30' }
function NewType() {
  const look = useLook()
  const [at, setAt] = useAt()
  const act = useAct()
  const code = look.hotel.currency
  const d = useDraft('settings type', NEW, { name: typeName, beds: bedsOf, price: t => readMoney(t, code), sleeps: people, cleanMinutes: minutes })
  const open = at === 'new'
  const add = (e: SyntheticEvent) => {
    e.preventDefault()
    const a = d.all()
    if (!a) return
    act.run([step('addType', a)], undefined, () => {
      d.reset()
      setAt(null)
    })
  }
  return (
    <div className={s.add}>
      {!open && (
        <Button id="settings-new" kind="bare" onClick={() => setAt('new')}>
          Add a room type
        </Button>
      )}
      <Fold open={open} back="settings-new">
        {open && (
          <form noValidate onSubmit={add} className={s.fields}>
            <div className={s.pair}>
              <Field autoFocus label="Name" placeholder="King" {...d.bind('name')} />
              <Field label="Beds" placeholder="One king bed" {...d.bind('beds')} />
            </div>
            <div className={s.three}>
              <MoneyField code={code} label="A night" {...d.bind('price')} />
              <CountField label="People" what="People" min={1} max={20} {...d.bind('sleeps')} />
              <CountField label="Minutes to clean" what="Minutes" min={5} max={480} {...d.bind('cleanMinutes')} />
            </div>
            {act.error && <p role="alert">{act.error}</p>}
            <Acts>
              <Button submit why={act.away ?? undefined}>
                Add this type
              </Button>
              <Button
                kind="bare"
                onClick={() => {
                  d.reset()
                  setAt(null)
                }}
              >
                Leave it
              </Button>
            </Acts>
          </form>
        )}
      </Fold>
    </div>
  )
}

/** So many words still stand in a row. */
const FEW = 5
function Types({ value, onChange, label, error }: { value: Id | null; onChange(type: Id): void; label: string; error?: string | null }) {
  const look = useLook()
  const options = look.types.map(t => ({ key: t.id, text: t.name }))
  return options.length > FEW ? <Pick label={label} options={options} value={value} onChange={onChange} error={error} /> : <Choice kind="pills" label={label} options={options} value={value} onChange={onChange} error={error} />
}

/** What can be done with the rooms that are chosen. */
function Chosen({ rooms, onGiven, onDone }: { rooms: readonly Room[]; onGiven(): void; onDone(): void }) {
  const look = useLook()
  const me = useMe()
  const [first] = rooms
  const types = new Set(rooms.map(r => r.typeId))
  const now = types.size === 1 ? first!.typeId : null
  const type = useChosen<Id | null>(now, to => rooms.filter(r => r.typeId !== to).map(r => step('setRoom', { room: r.id, type: to! })), onGiven)
  const why = rooms.map(r => JOBS.dropRoom.check(look, { room: r.id }, me)).find(Boolean) || (rooms.length === look.rooms.length ? 'A hotel needs at least one room.' : '')
  return (
    <div className={s.about}>
      <Types label={rooms.length === 1 ? 'Its type' : 'Their type'} value={type.value} onChange={type.onChange} error={type.error} />
      {type.question}
      {rooms.length === 1 && <Saves className={s.short} label="Its number" now={first!.number} read={readRoomNumber} steps={number => [step('setRoom', { room: first!.id, number })]} />}
      <Acts className={s.left}>
        <Act kind="bare" size="low" steps={rooms.map(r => step('dropRoom', { room: r.id }))} why={why || undefined} onDone={onDone}>
          {rooms.length === 1 ? `Remove room ${first!.number}` : `Remove these ${rooms.length} rooms`}
        </Act>
      </Acts>
    </div>
  )
}

/** Numbers that no room has yet. */
function Fresh({ asked, onDone }: { asked: Asked; onDone(): void }) {
  const { store } = useApp()
  const look = useLook()
  const dark = useDark('page')
  const { fresh } = asked
  const [type, setType] = useState<Id | null>(look.types.length === 1 ? look.types[0]!.id : null)
  const [told, setTold] = useState(false)
  const placed = useMemo(() => placesFor(look, fresh, type ?? look.types[0]?.id ?? ''), [look, fresh, type])
  if (!look.types.length) return <p className={s.about}>Add a room type first.</p>
  if (placed.without)
    return (
      <div className={s.about}>
        <p>
          There is no free place for {placed.without}. {placed.rooms.length ? `Only ${numbersText(placed.rooms.map(r => r.number))} would fit. ` : ''}Make the building larger first, or check the number.
        </p>
      </div>
    )
  const steps = () => [step('addRooms', { rooms: placesFor(store.look, fresh, type!).rooms })]
  return (
    <div className={s.about}>
      <p>
        {numbersText(fresh)} {fresh.length === 1 ? 'does' : 'do'} not exist yet.
      </p>
      <Types label={fresh.length === 1 ? 'What type is it?' : 'What type are they?'} value={type} onChange={t => (setType(t), setTold(false))} error={told && !type ? 'Choose a type.' : null} />
      <Acts>
        <Act kind={dark} steps={steps} ready={() => !!type || (setTold(true), false)} onDone={onDone}>
          {fresh.length === 1 ? `Add room ${fresh[0]}` : `Add ${count(fresh.length, 'room')}`}
        </Act>
      </Acts>
    </div>
  )
}
