'use client'
// The bill: every night, every charge and every payment. Nothing is ever hidden, and what was taken back stays visible.
import { useState, type ReactNode } from 'react'
import { sayTime } from '@/core/days'
import type { BillRow } from '@/core/look'
import { nightsOn } from '@/core/paper'
import { taxRate, type Charge } from '@/core/tax'
import type { Booking } from '@/core/types'
import { count, list } from '@/core/words'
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

export function Bill({ b, onAsk }: { b: Booking; onAsk(what: Question): void }) {
  const look = useLook()
  const [open, setOpen] = useState<string | null>(null)
  const { rows, taxes, spared, charged, paid, due } = look.bill(b)
  const nights = nightsOn(look, b)
  const isPaid = ({ line }: BillRow) => line.kind === 'payment' || line.kind === 'refund'
  const inside = taxes.filter(c => c.tax.included)
  const known = !look.guest(b).forgotten
  const live = b.status !== 'cancelled' && b.status !== 'noshow'
  const when = (at: number) => {
    const { day, minutes } = look.clock(at)
    return `${day === look.today ? 'today' : `on ${look.day(day)}`} at ${sayTime(minutes)}`
  }
  const minus = (cents: number) => look.money(cents).replace(/^-/, '−')
  /** Pressing it says more about it, and what can be done with it. */
  const entry = (key: string, text: ReactNode, more: ReactNode) => (
    <>
      <button type="button" className={s.entry} aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
        {text}
      </button>
      <Fold open={open === key} quick>
        <div className={s.about}>{more}</div>
      </Fold>
    </>
  )
  const line = ({ line, gone }: BillRow) => (
    <tr key={line.id} className={cx(gone && s.gone)}>
      <td>
        {entry(
          line.id,
          line.text,
          <>
            <span className="soft">
              {line.by}, {when(line.at)}
              {gone && '. Taken back'}
            </span>
            {!gone && !line.of && (
              <Act size="low" steps={[step('voidLine', { line: line.id })]} onDone={() => setOpen(null)}>
                Take it back
              </Act>
            )}
          </>,
        )}
      </td>
      <td className={s.sum}>{minus(line.cents)}</td>
    </tr>
  )
  const tax = ({ tax: t, cents, on }: Charge) => (
    <tr key={t.id}>
      <td>
        {entry(
          t.id,
          `${t.name} ${taxRate(t, look.hotel.currency)}`,
          <>
            <span className="soft">
              {t.per === 'percent' ? `Of ${look.money(on)}` : `${t.most === null ? 'For every night' : `For the first ${count(t.most, 'night')}`}`}
              {t.fee && '. The hotel keeps it'}
            </span>
            {!t.fee && known && (
              <Button size="low" onClick={() => onAsk('free')}>
                No taxes for this guest
              </Button>
            )}
          </>,
        )}
      </td>
      <td className={s.sum}>{look.money(cents)}</td>
    </tr>
  )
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
          {rows.filter(r => !isPaid(r)).map(line)}
          {taxes.filter(c => !c.tax.included).map(tax)}
          {b.taxFree && (
            <tr>
              <td>
                {entry(
                  'free',
                  'No taxes',
                  <>
                    <span className="soft">{b.taxFree}</span>
                    {known && (
                      <Act size="low" steps={[step('exempt', { booking: b.id, why: null })]} onDone={() => setOpen(null)}>
                        Charge them again
                      </Act>
                    )}
                  </>,
                )}
              </td>
              <td className={s.sum}>{spared ? minus(-spared) : ''}</td>
            </tr>
          )}
          {rows.filter(isPaid).map(line)}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{due > 0 ? 'Still to pay' : due < 0 ? 'The hotel has to give back' : charged || paid ? 'Paid in full' : 'Nothing to pay'}</th>
            <td className={s.sum}>{look.money(Math.abs(due))}</td>
          </tr>
        </tfoot>
      </table>
      {inside.length > 0 && (
        <p className={s.inside}>
          {list(inside.map(({ tax: t, cents }) => `${t.name} ${taxRate(t, look.hotel.currency)}`.concat(` (${look.money(cents)})`)))} {inside.length === 1 ? 'is' : 'are'} in these prices.
          {known && !b.taxFree && inside.some(c => !c.tax.fee) && (
            <Button size="low" kind="bare" onClick={() => onAsk('free')}>
              No taxes for this guest
            </Button>
          )}
        </p>
      )}
      {known && (
        <Acts>
          {due > 0 && <Button onClick={() => onAsk('pay')}>Take a payment</Button>}
          <Button onClick={() => onAsk('add')}>{live ? 'Add something' : 'Add a fee'}</Button>
          {charged > 0 && <Button onClick={() => onAsk('less')}>Discount</Button>}
          {(b.status === 'booked' || b.status === 'in') && <Button onClick={() => onAsk('price')}>Another price</Button>}
          {(charged !== 0 || paid !== 0) && <Button onClick={() => onAsk('print')}>Print</Button>}
        </Acts>
      )}
    </>
  )
}
