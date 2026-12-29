'use client'
// The bill on paper. It is only there while somebody prints, and then it is all there is: the page around it is not printed (ui/base.css).
import { useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import type { Look } from '@/core/look'
import { fullDay } from '@/core/days'
import { paperOf, type PaperRow } from '@/core/paper'
import type { Booking } from '@/core/types'
import s from './paper.module.css'

/** A computer that saves it as a file calls it by the name of the page. */
export function printIt(name: string, onDone?: () => void) {
  const was = document.title
  document.title = name
  addEventListener(
    'afterprint',
    () => {
      document.title = was
      onDone?.()
    },
    { once: true },
  )
  print()
}

export function PaperBill({ look, b, to }: { look: Look; b: Booking; to: string }) {
  const p = useMemo(() => paperOf(look, b), [look, b])
  const money = (cents: number) => look.money(cents).replace(/^-/, '−')
  const line = (r: PaperRow) => (
    <tr key={r.key}>
      <td>
        {r.text} <span className="soft">{r.more}</span>
      </td>
      <td>{r.cents || r.key !== 'free' ? money(r.cents) : ''}</td>
    </tr>
  )
  const sum = (text: string, cents: number) => (
    <tr className={s.sum}>
      <th scope="row">{text}</th>
      <td>{money(cents)}</td>
    </tr>
  )
  // Without anybody who prints it, it is not heard either.
  useEffect(() => {
    document.querySelector('[data-paper]')?.setAttribute('aria-hidden', 'true')
  }, [])
  return createPortal(
    <div data-paper="" className={s.paper}>
      <header>
        <div>
          <p className={s.name}>{p.hotel.name}</p>
          {p.hotel.address.map(x => (
            <p key={x}>{x}</p>
          ))}
          {p.hotel.reach && <p>{p.hotel.reach}</p>}
          {p.hotel.taxNumber && <p>Tax number {p.hotel.taxNumber}</p>}
        </div>
        <div className={s.right}>
          <p className={s.name}>Bill {p.number}</p>
          <p>{fullDay(p.day)}</p>
        </div>
      </header>
      <p className={s.to}>{to}</p>
      <p>{p.stay}</p>
      <table>
        <tbody>{p.rows.map(line)}</tbody>
        {p.onTop.length > 0 && (
          <tbody>
            {sum('Together', p.sum)}
            {p.onTop.map(line)}
          </tbody>
        )}
        <tbody>
          {sum('Total', p.total)}
          {p.paid.map(line)}
        </tbody>
        <tfoot>{sum(p.due > 0 ? 'Still to pay' : p.due < 0 ? 'To give back' : 'Paid in full', Math.abs(p.due))}</tfoot>
      </table>
      {p.inside.length > 0 && <p>In these prices: {p.inside.map(r => `${r.text}, ${r.more}: ${money(r.cents)}`).join('. ')}.</p>}
    </div>,
    document.body,
  )
}
