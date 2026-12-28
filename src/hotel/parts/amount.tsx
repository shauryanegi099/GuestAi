'use client'
// An amount of money, typed as people type it.
import { useState, type ComponentProps } from 'react'
import { amountText, currencyOf, type Cents } from '@/core/money'
import { readMoney, type Read } from '@/core/read'
import { Field } from '@/ui/field'
import { useLook } from '../app'

export interface AmountNow {
  /** What it means now. null: it cannot be read yet. */
  value: Cents | null
  /** Shows what is wrong. false: something is. */
  show(): boolean
  field: Pick<ComponentProps<typeof Field>, 'value' | 'onChange' | 'onBlur' | 'error' | 'start' | 'inputMode'>
}
/** first: what stands in it until somebody types. It follows the bill until then. read: more than digits, such as "10%". */
export function useAmount(first: Cents | null, read?: (text: string) => Read<Cents>): AmountNow {
  const { currency } = useLook().hotel
  const [typed, setTyped] = useState<string | null>(null)
  const [told, setTold] = useState(false)
  const text = typed ?? (first === null ? '' : amountText(first, currency))
  const meant = typed === null && first !== null ? { ok: true as const, value: first } : (read ?? (t => readMoney(t, currency)))(text)
  return {
    value: meant.ok ? meant.value : null,
    show() {
      setTold(true)
      return meant.ok
    },
    field: {
      value: text,
      onChange: next => {
        setTyped(next)
        setTold(false)
      },
      onBlur: () => setTold(typed !== null),
      error: told && !meant.ok ? meant.error : null,
      start: currencyOf(currency).symbol,
      inputMode: 'decimal',
    },
  }
}
