// What Guest AI may do by itself: questions about its rules, and what somebody wants of them. Only a manager can change them, by hand.
import { jobOf, JOBS, type JobName } from '@/core/jobs'
import { ruleOf } from '@/core/run'
import { RULE, type Rule as May } from '@/core/types'
import { count } from '@/core/words'
import type { Reply } from '../types'
import type { Fit } from './grammar'
import { rows, say } from './help'
import { order, question, type Rule } from './rule'
import type { Talk } from './talk'

/** The page with the rules, open at one of them. Whoever cleans does not have it. */
const page = (t: Talk, job?: JobName | null): Partial<Reply> => (t.by.role === 'cleaner' ? {} : { show: { screen: 'record', at: { tab: 'may', ...(job && { at: job }) } } })

const SHORT: Record<May, string> = { do: 'At once', ask: 'After your yes', never: 'Only a person' }
/** What Guest AI does at once, what waits for a yes, and what only a person can do. */
export function mayDo(t: Talk, f: Fit): Reply {
  const all = (Object.keys(JOBS) as JobName[]).filter(n => jobOf(n)!.who.includes(t.by.role)).map(n => ({ name: jobOf(n)!.name, rule: ruleOf(t.look.hotel, n) }))
  const how = (rule: May) => all.filter(x => x.rule === rule)
  const only = f.said(t, 'not', 'never', 'only') ? 'never' : f.said(t, 'yes', 'ask', 'permission', 'approval', 'confirm') ? 'ask' : f.said(t, 'alone', 'without', 'once', 'yourself') ? 'do' : null
  const order = only ? how(only) : [...how('do'), ...how('ask'), ...how('never')]
  const [now, later, person] = [how('do').length, how('ask').length, how('never').length]
  return say(`I do ${count(now, 'kind')} of work at once. ${later} ${later === 1 ? 'waits' : 'wait'} for a yes${person ? `, and ${person} only a person can do` : ''}.`, { ...rows(order, x => ({ text: x.name, sub: SHORT[x.rule] })), ...page(t) })
}

/** Words for a kind of work. The first line that fits counts. */
const WORDS: [RegExp, JobName][] = [
  [/\bcheck(s|ing|ed)?\b.*\bin\b/, 'checkIn'],
  [/\bcheck(s|ing|ed)?\b.*\bout\b/, 'checkOut'],
  [/\bcancel/, 'cancel'],
  [/\bno shows?\b|\bdid not come\b/, 'noShow'],
  [/\brefund|\bmoney back\b/, 'refund'],
  [/\bdiscount/, 'discount'],
  [/\b(minimum|shortest) stays?\b/, 'minStay'],
  [/\b(prices?|rates?)\b/, 'setPrice'],
  [/\b(payments?|money|cash)\b/, 'pay'],
  [/\b(charg|bill)/, 'charge'],
  [/\b(messages?|writ(e|es|ing)|answer(s|ing)?|repl(y|ies|ying)|texts?|emails?)\b/, 'message'],
  [/\bswap/, 'swapRooms'],
  [/\b(cleaners?|lists?)\b/, 'cleaner'],
  [/\bclean/, 'clean'],
  [/\b(dates?|nights?|extend(ing)?|shorten(ing)?)\b/, 'changeDates'],
  [/\b(mov(e|es|ing)|giv(e|es|ing)|assign(s|ing)?|chang(e|es|ing))\b.*\b(guests?|people|rooms?|somebody|someone|anybody|anyone)\b/, 'moveGuest'],
  [/\b(clos(e|es|ing)|block(s|ing)?)\b/, 'block'],
  [/\b(open(s|ing)?|unblock(s|ing)?)\b/, 'unblock'],
  [/\bbook(s|ing|ings)?\b|\breservations?\b/, 'newBooking'],
  [/\bnotes?\b/, 'note'],
  [/\b(ids?|passports?)\b/, 'seeId'],
  [/\b(forget|delet(e|ing)|eras(e|ing)|remov(e|ing))\b.*\b(guests?|people|names?|data|details|somebody|someone|anybody|anyone)\b/, 'forget'],
]
function workIn(t: Talk, f: Fit): JobName | null {
  const c = f.where('TEXT')
  // "Checking people in by yourself": the last word stands behind the free words.
  const words = c ? t.words.slice(c.from, c.to + Number(['in', 'out'].includes(t.words[c.to]?.w ?? ''))).map(x => x.w).join(' ') : ''
  return WORDS.find(([like]) => like.test(words))?.[1] ?? null
}

/** "May you cancel bookings?" */
function mayIt(t: Talk, job: JobName): Reply {
  const j = jobOf(job)!
  if (!j.who.includes(t.by.role)) return say(`"${j.name}" is for the front desk.`)
  const told: Record<May, string> = {
    do: `Yes. "${j.name}" is something I do at once, and you can undo it.`,
    ask: `Only after your yes. Before "${j.name}" I show you what would happen.`,
    never: `No. "${j.name}" is something only a person does.`,
  }
  return say(told[ruleOf(t.look.hotel, job)], page(t, job))
}
/** "Ask me before you move somebody": what the rule is now, and where a person changes it. */
function wanted(t: Talk, f: Fit, to: May): Reply {
  const job = workIn(t, f)
  if (t.by.role !== 'manager') return say('Only a manager can change what Guest AI may do alone.', page(t, job))
  if (!job) return say('Only a person can change what Guest AI may do alone, so I leave that to you.', page(t))
  const j = jobOf(job)!
  const now = ruleOf(t.look.hotel, job)
  if (j.personOnly) return say(`"${j.name}" is something only a person can ever do. Nobody can change that.`, page(t, job))
  if (now === to) return say(`That is how it is already. The rule for "${j.name}" is "${RULE[now]}".`, page(t, job))
  if (j.locked && to === 'do') return say(`"${j.name}" always waits for a yes. Nobody can change that.`, page(t, job))
  return say(`Only a person can change my rules, so I leave that to you. The rule for "${j.name}" is "${RULE[now]}" now.`, page(t, job))
}

const ALONE = '(by yourself|yourself|alone|on your own|automatically|without asking [me]|without yes)'
export const mayQuestions: Rule[] = [
  question(`
    (are|is) (you|guest ai) allowed to TEXT [(in|out)] ${ALONE}
    (are|is) (you|guest ai) allowed to TEXT
    (may|can|do|could|will|would) (you|guest ai) TEXT [(in|out)] ${ALONE}
    may (you|guest ai) TEXT
    (do|will|would|must) you ask [me] [first] (before|when|if) [you] TEXT
  `, (f, t) => {
    const job = workIn(t, f)
    return job && mayIt(t, job)
  }),
  question('(which|what|how many) [of] [(your|my|our)] rules (can|may|could) (i|we|you|manager|anyone|somebody) change', (_, t) => {
    const open = (Object.keys(JOBS) as JobName[]).map(n => jobOf(n)!).filter(j => !j.personOnly && !j.locked)
    return say(`A manager can change ${count(open.length, 'rule')}. The others are about money, messages, and what cannot be taken back, so they always wait for a person.`, page(t))
  }),
]
export const mayOrders: Rule[] = [
  order(`
    always ask [me] [first] [again|(before|when|if) [you] TEXT]
    ask [me] [first] (before|when|if) [you] TEXT
    (stop|do not|never) TEXT [(in|out)] ${ALONE}
    (you|guest ai) (may not|must not|should not|may never) TEXT [(in|out)] ${ALONE}
  `, (f, t) => (f.get('TEXT') && !workIn(t, f) && !f.said(t, 'always') ? null : wanted(t, f, 'ask'))),
  order(`
    never ask [me] [first] [again|(before|when|if) [you] TEXT]
    (do not|stop|stop to) (ask|asking) [me] [again|(before|when|if|for|about|every time) [you] TEXT]
    stop asking [me]
    (do|allow|let) TEXT [(in|out)] without asking [me]
    (you|guest ai) (may|can|must|should) TEXT [(in|out)] ${ALONE}
  `, (f, t) => wanted(t, f, 'do')),
  order('(you|guest ai) (may not|must not|should not|may never) TEXT', (f, t) => wanted(t, f, 'never')),
  order('(change|edit|show) [(your|ai|my|our)] rules', (_, t) => say(t.by.role === 'manager' ? 'Only a person can change what Guest AI may do alone, so I leave that to you.' : 'Only a manager can change what Guest AI may do alone.', page(t))),
]
