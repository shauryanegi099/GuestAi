'use client'
// The bill: every night, every charge and every payment. Nothing is ever hidden, and what was taken back stays visible.
import { useState } from 'react'
import { sayTime } from '@/core/days'
import type { Look } from '@/core/look'
import type { Booking } from '@/core/types'
import { count } from '@/core/words'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Fold } from '@/ui/fold'
import { Acts } from '@/ui/say'
import { step } from '@/core/jobs'
import { useLook } from '../../app'
import { Act } from '../../parts/act'
import { span } from './lines'
import type { Question } from './next'
import s from './booking.module.css'

interface Nights {
  from: number
  to: number
  cents: number
  used: boolean
}
/** Nights in a row that cost the same are one line. */
function nightsOf(l: Look, b: Booking): Nights[] {
  const out: Nights[] = []
  for (const n of l.bill(b).nights) {
    const last = out.at(-1)
    if (last && last.cents === n.cents && last.used === n.used && last.to === n.day) last.to = n.day + 1
    else out.push({ from: n.day, to: n.day + 1, cents: n.cents, used: n.used })
  }
  return out
}

export function Bill({ b, onAsk }: { b: Booking; onAsk(what: Question): void }) {
  const look = useLook()
  const [open, setOpen] = useState<string | null>(null)
  const { rows, charged, paid, due } = look.bill(b)
  const nights = nightsOf(look, b)
  const known = !look.guest(b).forgotten
  const live = b.status !== 'cancelled' && b.status !== 'noshow'
  const when = (at: number) => {
    const { day, minutes } = look.clock(at)
    return `${day === look.today ? 'today' : `on ${look.day(day)}`} at ${sayTime(minutes)}`
  }
  return (
    <>
      <table className={s.bill}>
        <tbody>
          {nights.map(n => (
            <tr key={n.from}>
              <td>
                {count(n.to - n.from, 'night')}
                {n.used ? '' : ' not used'} <span className="soft">{n.to - n.from > 1 ? `${span(look, n.from, n.to - 1)}, ${look.money(n.cents)} each` : look.day(n.from)}</span>
              </td>
              <td className={s.sum}>{look.money(n.cents * (n.to - n.from))}</td>
            </tr>
          ))}
          {rows.map(({ line, gone }) => (
            <tr key={line.id} className={cx(gone && s.gone)}>
              <td>
                <button type="button" className={s.entry} aria-expanded={open === line.id} onClick={() => setOpen(open === line.id ? null : line.id)}>
                  {line.text}
                </button>
                <Fold open={open === line.id} quick>
                  <div className={s.about}>
                    <span className="soft">
                      {line.by}, {when(line.at)}
                      {gone && '. Taken back'}
                    </span>
                    {!gone && !line.of && (
                      <Act size="low" steps={[step('voidLine', { line: line.id })]} onDone={() => setOpen(null)}>
                        Take it back
                      </Act>
                    )}
                  </div>
                </Fold>
              </td>
              <td className={s.sum}>{look.money(line.cents).replace(/^-/, '−')}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{due > 0 ? 'Still to pay' : due < 0 ? 'The hotel has to give back' : charged || paid ? 'Paid in full' : 'Nothing to pay'}</th>
            <td className={s.sum}>{look.money(Math.abs(due))}</td>
          </tr>
        </tfoot>
      </table>
      {known && (
        <Acts>
          {due > 0 && <Button onClick={() => onAsk('pay')}>Take a payment</Button>}
          <Button onClick={() => onAsk('add')}>{live ? 'Add something' : 'Add a fee'}</Button>
          {charged > 0 && <Button onClick={() => onAsk('less')}>Discount</Button>}
          {(b.status === 'booked' || b.status === 'in') && <Button onClick={() => onAsk('price')}>Another price</Button>}
        </Acts>
      )}
    </>
  )
}
