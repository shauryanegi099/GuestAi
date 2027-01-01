'use client'
// What happens in the hotel on one day: a number for every kind, and the guests behind the number that is chosen.
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { Day } from '@/core/days'
import { count } from '@/core/words'
import { Button, buttonClass } from '@/ui/button'
import { Switch } from '@/ui/choice'
import { cx } from '@/ui/cx'
import { Icon, type IconName } from '@/ui/icon'
import { useKept, useLook } from '../../app'
import { Go } from '../../frame/go'
import { Act } from '../../parts/act'
import { useSteady } from '../../parts/steady'
import { guestsOf, isDone, leftOf, lineOf, listsOn, ordered, TILES, type Line, type Order, type Tile } from './board'
import { emptyText } from './lists'
import s from './today.module.css'

/** More are one press away. */
const FEW = 10

export function Activity({ day }: { day: Day }) {
  const look = useLook()
  const now = day === look.today
  const [chosen, setTile] = useKept<Tile>('today tile', 'arriving')
  const [order, setOrder] = useKept<Order>('today order', 'time')
  const [done, setDone] = useKept('today done', false)
  const lists = useMemo(() => listsOn(look, day), [look, day])
  const tiles = TILES.filter(t => !t.only || (now && (lists[t.key].length > 0 || t.key === chosen)))
  const tile = tiles.find(t => t.key === chosen) ?? tiles[0]!
  const row = useRef<HTMLDivElement>(null)
  const onKey = (e: KeyboardEvent) => {
    const at = tiles.indexOf(tile)
    const to = { ArrowRight: (at + 1) % tiles.length, ArrowLeft: (at + tiles.length - 1) % tiles.length, Home: 0, End: tiles.length - 1 }[e.key]
    if (to === undefined || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault()
    setTile(tiles[to]!.key)
    ;(row.current!.children[to] as HTMLElement).focus()
  }
  const { key } = tile
  const all = lists[key]
  // On the day itself whoever is done makes room for those who are not.
  const hides = now && (key === 'arriving' || key === 'leaving')
  const list = ordered(look, hides && !done ? all.filter(b => !isDone(key, b)) : all, order)
  return (
    <section data-rise="" className={cx(s.card, s.activity)} aria-labelledby="activity">
      <h2 id="activity">Activity</h2>
      <div ref={row} role="tablist" aria-label="Guests" className={s.tiles} onKeyDown={onKey}>
        {tiles.map(({ key, text }) => {
          const left = now ? leftOf(key, lists[key]) : 0
          return (
            <button key={key} type="button" role="tab" id={`today-${key}`} aria-controls="today-panel" aria-selected={key === tile.key} tabIndex={key === tile.key ? 0 : -1} className={s.tile} onClick={() => setTile(key)}>
              <span>{text}</span>{' '}
              <span className={s.number}>
                <b>{key === 'house' ? guestsOf(lists.house) : lists[key].length}</b>
                {key === 'house' && <Icon name="guest" />}
                {left > 0 && (
                  <i>
                    {left}
                    <span className="sr"> still to do</span>
                  </i>
                )}
              </span>
            </button>
          )
        })}
      </div>
      <div id="today-panel" role="tabpanel" aria-labelledby={`today-${tile.key}`}>
        <List key={`${tile.key} ${day} ${done}`} tile={tile.key} list={list} order={order} onOrder={setOrder} empty={!now ? tile.empty : tile.key === 'house' ? 'Nobody is in the hotel right now.' : emptyText(look, tile.key)} />
        <div className={s.foot}>
          {hides ? <Switch text={tile.key === 'arriving' ? 'View all arrivals' : 'View all departures'} on={done} onChange={setDone} /> : <span />}
          <span>
            {tile.key === 'arriving' ? 'Arriving guests' : tile.key === 'leaving' ? 'Leaving guests' : 'Guests'}: <b>{guestsOf(all)}</b>
          </span>
        </div>
      </div>
    </section>
  )
}

function List({ tile, list, order, onOrder, empty }: { tile: Tile; list: ReturnType<typeof ordered>; order: Order; onOrder(by: Order): void; empty: string }) {
  const look = useLook()
  const steady = useSteady(list, `${tile} ${order}`)
  const [all, setAll] = useState(false)
  if (!steady.rows.length) return <p className={s.empty}>{empty}</p>
  const by = (key: Order, text: string) => (
    <button type="button" aria-pressed={order === key} title={`Order by ${text.toLowerCase()}`} onClick={() => onOrder(order === key ? 'time' : key)}>
      {text}
      <Icon name="down" />
    </button>
  )
  return (
    <>
      <div className={cx(s.line, s.heads)} role="group" aria-label="Order">
        {by('name', 'Guest')}
        {by('room', 'Room')}
        <span>Stay</span>
        <span>Status</span>
      </div>
      <ul data-rows {...steady.bind}>
        {(all ? steady.rows : steady.rows.slice(0, FEW)).map(({ row }) => (
          <One key={row.id} line={lineOf(look, tile, look.booking(row.id) ?? row)} />
        ))}
      </ul>
      {steady.more > 0 && (
        <Button kind="bare" size="low" onClick={steady.renew}>
          {steady.more} new
        </Button>
      )}
      {!all && steady.rows.length > FEW && (
        <Button kind="bare" size="low" onClick={() => setAll(true)}>
          Show all {steady.rows.length}
        </Button>
      )}
    </>
  )
}

function One({ line: x }: { line: Line }) {
  const look = useLook()
  const sign = (icon: IconName, part: string, says: string, dot: boolean) => (
    <Go open={{ b: x.ref, line: part }} className={s.sign} aria-label={`${says}, ${x.name}`} title={says} data-dot={dot || undefined}>
      <Icon name={icon} />
    </Go>
  )
  return (
    <li className={cx(s.row, s.line)}>
      <Go open={{ b: x.ref }} data-row="" className={s.who}>
        <b>{x.name}</b>
        <span>
          {x.ref}
          {x.source && `, ${x.source}`}
        </span>
      </Go>
      <span className={s.cell}>
        <span>{x.room ? `${x.room} - ${x.type}` : x.type}</span>
        {x.clean ? <span className={cx(s.tag, x.clean.good && s.good)}>{x.clean.text}</span> : !x.room && <span className={s.tag}>No room yet</span>}
      </span>
      <span className={s.cell}>
        <span>{x.dates}</span>
        <span className={s.chips}>
          <span title={count(x.nights, 'night')}>
            {x.nights}
            <Icon name="moon" />
            <span className="sr">{x.nights === 1 ? 'night' : 'nights'}</span>
          </span>
          <span title={x.people === 1 ? '1 guest' : `${x.people} guests`}>
            {x.people}
            <Icon name="guest" />
            <span className="sr">{x.people === 1 ? 'guest' : 'guests'}</span>
          </span>
        </span>
      </span>
      <span className={s.status}>
        {x.act?.steps ? (
          <Act className={s.act} steps={x.act.steps}>
            {x.act.text}
          </Act>
        ) : x.act ? (
          <Go open={{ b: x.ref }} className={buttonClass({}, cx(s.act, s.opens))} aria-label={`${x.act.text}, ${x.name}`}>
            {x.act.text}
          </Go>
        ) : (
          x.status
        )}
      </span>
      <span className={s.signs}>
        {sign('page', 'notes', x.notes ? count(x.notes, 'note') : 'Notes', x.notes > 0)}
        {sign('card', 'bill', x.due > 0 ? `${look.money(x.due, true)} to pay` : 'Bill', x.due > 0)}
        {sign('chat', 'messages', x.waits ? 'Waiting for an answer' : 'Messages', x.waits)}
      </span>
    </li>
  )
}
