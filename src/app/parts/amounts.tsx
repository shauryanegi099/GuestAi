'use client'
import { money } from '@/core/money'
import { readCount, readMoney } from '@/core/read'
import { CountField, MoneyField } from '@/ui/amount'
import { useTyped } from '@/ui/typed'
import s from './parts.module.css'

export function Amounts() {
  const due = useTyped('224', t => readMoney(t, 'USD'))
  const large = useTyped('1248000.50', t => readMoney(t, 'USD', { max: 2_000_000_00 }))
  const crowns = useTyped('', t => readMoney(t, 'SEK'))
  const nights = useTyped('2', t => readCount(t, 1, 90, 'Nights'))
  const adults = useTyped('2', t => readCount(t, 1, 8, 'Adults'))
  const children = useTyped('0', t => readCount(t, 0, 6, 'Children'))
  return (
    <>
      <div className={s.two}>
        <MoneyField label="Amount" code="USD" {...due.bind} hint={due.value !== null && due.value < 224_00 ? `${money(224_00 - due.value, 'USD')} stays to pay` : undefined} />
        <MoneyField label="All rooms this year" code="USD" {...large.bind} hint={large.value !== null && money(large.value, 'USD')} />
      </div>
      <MoneyField label="Each night" code="SEK" {...crowns.bind} />
      <CountField label="Nights" min={1} max={90} {...nights.bind} hint="Leaves Sat 26 Dec." />
      <div className={s.two}>
        <CountField label="Adults" min={1} max={8} {...adults.bind} />
        <CountField label="Children" max={6} {...children.bind} />
      </div>
      <CountField label="Sleeps" max={8} {...adults.bind} disabled />
    </>
  )
}
