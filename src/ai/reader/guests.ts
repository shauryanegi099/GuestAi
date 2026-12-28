// Everything about guests, in the order in which it is tried: when two rules fit, the first one counts.
import { arrivalRules } from './arrivals'
import { dateRules } from './dates'
import { detailRules } from './details'
import { moveRules } from './moves'
import type { Rule } from './rule'

export const guestRules: readonly Rule[] = [...moveRules, ...arrivalRules, ...dateRules, ...detailRules]
