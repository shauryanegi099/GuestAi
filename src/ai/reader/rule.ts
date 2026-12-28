// A rule: the sentences that mean one thing, and what follows from them.
import type { Reply } from '../types'
import { shape, type Fit, type Shape } from './grammar'
import type { Talk } from './talk'

// Words that many rules use.
export const BOOKING = '(booking|reservation|stay)'
export const HER = '(her|him|them)'
export const SHE = '(she|he|they)'

export interface Rule {
  kind: 'order' | 'question'
  shapes: readonly Shape[]
  /** Reported or wished, not ordered: somebody has to say yes first. */
  wish: boolean
  /** One thing, although its end alone would be an order too: "104 has a leak, close it until Sunday". */
  whole?: boolean
  /** null: these words cannot mean it after all. */
  act(f: Fit, t: Talk): Reply | null
}
const rule = (kind: Rule['kind'], wish: boolean) => (says: string, act: Rule['act']): Rule => ({ kind, wish, act, shapes: says.split('\n').map(l => l.trim()).filter(Boolean).map(shape) })
export const order = rule('order', false)
export const wish = rule('order', true)
export const question = rule('question', false)
export const oneThing: typeof order = (says, act) => ({ ...order(says, act), whole: true })
