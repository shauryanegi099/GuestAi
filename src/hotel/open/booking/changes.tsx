'use client'
// Everything that was ever done with this booking or room, and by whom. The bill and the dates can be explained with it to any guest.
import { useEffect, useState, type ReactNode } from 'react'
import type { Booking, Entry, Id } from '@/core/types'
import { Button } from '@/ui/button'
import { Ball } from '@/ui/ball'
import { useHotel, useLook } from '../../app'
import { useServer } from '../../parts/server'
import { cameBy } from './lines'
import { moment } from './notes'
import s from './booking.module.css'

/** So many stand there without asking for more. */
const FEW = 12

export function Changes({ b }: { b: Booking }) {
  const look = useLook()
  return (
    <History of="booking" id={b.id}>
      Booked {moment(look, b.madeAt)}
      {cameBy(b.source)}.
    </History>
  )
}

/** children: how it began. It stands at the end, and also while the rest is on its way. */
export function History({ of, id, children }: { of: 'booking' | 'room'; id: Id; children?: ReactNode }) {
  const look = useLook()
  const ask = useServer()
  // A new change of the hotel may be one of these.
  const newest = useHotel(n => n.entries[0]?.id)
  const [list, setList] = useState<readonly Entry[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const [all, setAll] = useState(false)
  useEffect(() => {
    let on = true
    ask(`/api/log?${of}=${encodeURIComponent(id)}`).then(
      a => {
        if (!on) return
        setList((a as { entries: Entry[] }).entries)
        setFailed(false)
      },
      () => on && setFailed(true),
    )
    return () => {
      on = false
    }
  }, [ask, of, id, newest, tries])
  const made = children && <p className="soft">{children}</p>
  if (failed && !list)
    return (
      <>
        <p>The changes did not load.</p>
        <Button size="low" onClick={() => setTries(n => n + 1)}>
          Try again
        </Button>
      </>
    )
  if (!list) return made ?? <p className="soft">Looking for them.</p>
  if (!list.length && !made) return <p className="soft">Nothing was done with it yet.</p>
  const shown = all ? list : list.slice(0, FEW)
  return (
    <>
      {shown.length > 0 && <ul className={s.said}>
        {shown.map(e => (
          <li key={e.id} className={s.change}>
            {e.via === 'ai' && <Ball small className={s.by} />}
            {e.lines.map((line, i) => (
              <p key={i} className={e.undo === 'undone' ? 'soft' : undefined}>
                {line}
                {e.undo === 'undone' && i === 0 && '. Taken back'}
              </p>
            ))}
            <p className="small soft">
              {e.via === 'ai' ? `Guest AI, for ${e.by}` : e.by}, {moment(look, e.at)}
            </p>
          </li>
        ))}
      </ul>}
      {list.length > shown.length && (
        <Button kind="bare" size="low" className={s.edge} onClick={() => setAll(true)}>
          Show all {list.length}
        </Button>
      )}
      {made}
    </>
  )
}
