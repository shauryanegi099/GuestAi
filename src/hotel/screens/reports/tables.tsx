'use client'
import { iso } from '@/core/days'
import type { Look } from '@/core/look'
import { money, type Cents } from '@/core/money'
import type { Report, Totals } from '@/core/report'
import { count, percent, whole } from '@/core/words'
import { cx } from '@/ui/cx'
import { Go } from '../../frame/go'
import { barSays, isNight, paramsOf, partsFrom, sum, typeName, type Bar, type Part } from './view'
import s from './reports.module.css'

/** The same nights as the picture, in numbers. */
export function NightTable({ bars, all, code }: { bars: readonly Bar[]; all: Totals; code: string }) {
  const free = (b: Pick<Bar, 'rooms' | 'closed' | 'sold'>) => Math.max(0, b.rooms - b.closed - b.sold)
  return (
    <table className={cx(s.table, s.nights)}>
      <caption className="sr">How full the hotel is, night by night</caption>
      <thead>
        <tr>
          <th scope="col">Night</th>
          <th scope="col">Sold</th>
          <th scope="col">Free</th>
          <th scope="col">Closed</th>
          <th scope="col">Full</th>
          <th scope="col">From rooms</th>
        </tr>
      </thead>
      <tbody>
        {bars.map(b => (
          <tr key={b.from} className={cx(b.when === 'ahead' && 'soft')}>
            <th scope="row">
              <Go {...(isNight(b) ? { to: 'calendar' as const, params: { day: iso(b.from) } } : { to: 'reports' as const, params: paramsOf(b) })}>{b.name}</Go>
            </th>
            <td>{whole(b.sold)}</td>
            <td>{whole(free(b))}</td>
            <td>{whole(b.closed)}</td>
            <td>{b.full === null ? barSays(b, code).full : percent(b.full)}</td>
            <td>{money(b.cents, code)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Together</th>
          <td>{whole(all.sold)}</td>
          <td>{whole(free(all))}</td>
          <td>{whole(all.closed)}</td>
          <td>{all.full === null ? '' : percent(all.full)}</td>
          <td>{money(all.room, code)}</td>
        </tr>
      </tfoot>
    </table>
  )
}

/** What the rooms brought, by the kind of room or by where the guests came from. The glass under a name is its share of all nights sold. */
function Parts({ title, rows, unused, code }: { title: string; rows: readonly Part[]; unused: Cents; code: string }) {
  return (
    <table className={cx(s.table, s.parts)}>
      <caption>{title}</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr">Name</span>
          </th>
          <th scope="col">Nights</th>
          <th scope="col">From rooms</th>
          <th scope="col">Average</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(p => (
          <tr key={p.key} style={{ '--share': p.share } as React.CSSProperties}>
            <th scope="row">{p.name}</th>
            <td>{whole(p.nights)}</td>
            <td>{sum(p.cents, code)}</td>
            <td>{p.average === null ? '' : money(p.average, code)}</td>
          </tr>
        ))}
        {unused > 0 && (
          <tr className={cx('soft', s.plain)}>
            <th scope="row">Paid and not slept</th>
            <td />
            <td>{sum(unused, code)}</td>
            <td />
          </tr>
        )}
      </tbody>
    </table>
  )
}
/** What came in, and what stands on the bills besides the rooms. */
function Money({ report: r, all, code }: { report: Report; all: Totals; code: string }) {
  return (
    <table className={cx(s.table, s.parts, s.money)}>
      <caption>Money that came in</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr">How</span>
          </th>
          <th scope="col">Times</th>
          <th scope="col">Amount</th>
        </tr>
      </thead>
      <tbody>
        {r.money.map(m => (
          <tr key={m.text} className={s.plain}>
            <th scope="row">{m.text}</th>
            <td>{whole(m.count)}</td>
            <td>{sum(m.cents, code)}</td>
          </tr>
        ))}
        {!r.money.length && (
          <tr className={cx('soft', s.plain)}>
            <th scope="row" colSpan={3}>
              Nobody has paid anything in these days.
            </th>
          </tr>
        )}
      </tbody>
      {(r.money.length > 1 || all.other !== 0) && (
        <tfoot>
          {r.money.length > 1 && (
            <tr>
              <th scope="row">Together</th>
              <td />
              <td>{sum(all.received, code)}</td>
            </tr>
          )}
          {all.other !== 0 && (
            <tr className={s.other}>
              <th scope="row" colSpan={2}>
                {r.taxes.some(t => t.fee) ? 'Extras and fees' : 'Extras'} on the bills, less discounts
              </th>
              <td>{sum(all.other, code)}</td>
            </tr>
          )}
        </tfoot>
      )}
    </table>
  )
}

/** What an office asks for: every tax, what it was charged on, and what it comes to. */
function Taxes({ report: { taxes, free }, all, code }: { report: Report; all: Totals; code: string }) {
  return (
    <table className={cx(s.table, s.parts)}>
      <caption>{taxes.some(t => t.fee) ? 'Taxes and fees' : 'Taxes'}</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr">Name</span>
          </th>
          <th scope="col">Times</th>
          <th scope="col">Charged on</th>
          <th scope="col">Amount</th>
        </tr>
      </thead>
      <tbody>
        {taxes.map(t => (
          <tr key={`${t.id} ${t.rate}`} className={s.plain}>
            <th scope="row">
              {t.name} <span className="soft">{t.rate}</span>
            </th>
            <td>{whole(t.times)}</td>
            <td>{money(t.on, code)}</td>
            <td>{money(t.cents, code)}</td>
          </tr>
        ))}
        {free.nights > 0 && (
          <tr className={cx('soft', s.plain)}>
            <th scope="row">Guests who pay no taxes</th>
            <td>{whole(free.nights)}</td>
            <td>{money(free.cents, code)}</td>
            <td />
          </tr>
        )}
      </tbody>
      {taxes.filter(t => !t.fee).length > 1 && (
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>
              All taxes
            </th>
            <td>{money(all.taxes, code)}</td>
          </tr>
        </tfoot>
      )}
    </table>
  )
}

export function Origins({ look, report: r, all, code }: { look: Look; report: Report; all: Totals; code: string }) {
  const [types, sources] = [partsFrom(r.types, typeName(look)), partsFrom(r.sources, key => key)]
  return (
    <div className={s.origins}>
      <Parts title="Room types" code={code} {...types} />
      <Parts title="Where bookings came from" code={code} {...sources} />
      <Money report={r} all={all} code={code} />
      {(r.taxes.length > 0 || r.free.nights > 0) && <Taxes report={r} all={all} code={code} />}
    </div>
  )
}
export const nothingSold = (over: boolean, n: number) => (over ? `No room was sold in ${n === 1 ? 'this night' : `these ${count(n, 'night')}`}.` : `No room is sold ${n === 1 ? 'for this night' : `in these ${count(n, 'night')}`} yet.`)
