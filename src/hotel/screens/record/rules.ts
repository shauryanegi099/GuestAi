// What Guest AI may do in this hotel, in three columns, and what the record says about these rules. Pure.
import { JOBS, jobOf, type JobName } from '@/core/jobs'
import { ruleOf } from '@/core/run'
import type { Look } from '@/core/look'
import type { Entry, Rule } from '@/core/types'
import { upperFirst } from '@/core/words'

/** What stands under the name of a column. */
export const RULE_TEXT: Record<Rule, string> = {
  do: 'One sentence, and it is done. Undo stands beside it.',
  ask: 'You see exactly what would happen before anything does.',
  never: 'It says who can do it instead.',
}
export interface Job {
  name: string
  text: string
  /** What it does, in one sentence. */
  help: string
  /** It needs to know this. */
  needs: string
  /** Why nobody can change this, or only in one direction. */
  fixed: string
  /** What a manager can choose. */
  rules: readonly Rule[]
}
/** Several jobs that belong together. The first group of a column has no title. */
export interface Group {
  title: string
  jobs: readonly Job[]
}
export interface Column {
  rule: Rule
  groups: readonly Group[]
}
/** The first sentence was written for people too. What the single words mean is only for Guest AI. */
const helpOf = (text: string) => (t => (/:/.test(t) || !/^[A-Z]/.test(t) ? '' : t))(/^.*?\.(?= |$)/.exec(text)?.[0] ?? '')
const ALWAYS = 'It always waits for a person. That cannot be loosened.'
/** No job can do this, so it stands in no list of jobs. */
const NOBODY: Job = { name: 'removeEntry', text: 'Remove something from the record', help: 'Nobody can, not even a manager. What was taken back stays in it, crossed out.', needs: '', fixed: 'There is no way to do this.', rules: [] }

export function columnsOf(l: Look): Column[] {
  const all = (Object.keys(JOBS) as JobName[]).map(name => {
    const j = jobOf(name)!
    const rule = ruleOf(l.hotel, name)
    const job: Job = { name, text: j.name, help: helpOf(j.help), needs: j.personOnly ? '' : upperFirst(j.needs), fixed: j.personOnly ? 'Only a person can ever do this.' : j.locked ? ALWAYS : '', rules: j.personOnly ? [] : j.locked ? ['ask', 'never'] : ['do', 'ask', 'never'] }
    return { rule, job, locked: !!j.locked && !j.personOnly, person: !!j.personOnly }
  })
  const jobs = (rule: Rule, more: (x: (typeof all)[number]) => boolean = () => true) => all.filter(x => x.rule === rule && more(x)).map(x => x.job)
  const groups = (...list: Group[]) => list.filter(g => g.jobs.length)
  return [
    { rule: 'do', groups: groups({ title: '', jobs: jobs('do') }) },
    { rule: 'ask', groups: groups({ title: 'Always, for everybody', jobs: jobs('ask', x => x.locked) }, { title: 'As long as you want it', jobs: jobs('ask', x => !x.locked) }) },
    { rule: 'never', groups: groups({ title: 'As this hotel wants it', jobs: jobs('never', x => !x.person) }, { title: 'Only ever a person', jobs: [...jobs('never', x => x.person), NOBODY] }) },
  ]
}

export interface Advice {
  job: JobName
  to: Rule
  text: string
  button: string
}
/** So many times is enough to know what somebody wants. */
const OFTEN = 5
const SOME = 3
/** What the last changes say about the rules. Where a manager has decided it, nobody asks again. */
export function adviceOf(l: Look, entries: readonly Entry[]): Advice | null {
  const seen = new Map<string, { all: number; back: number }>()
  for (const e of entries)
    if (e.via === 'ai' && (e.undo === 'yes' || e.undo === 'undone'))
      for (const j of new Set(e.jobs)) {
        const n = seen.get(j) ?? { all: 0, back: 0 }
        seen.set(j, { all: n.all + 1, back: n.back + Number(e.undo === 'undone') })
      }
  const found = [...seen].flatMap(([name, n]): (Advice & { n: number })[] => {
    const j = jobOf(name)
    if (!j || j.locked || j.personOnly || l.hotel.rules[name]) return []
    const job = name as JobName
    if (j.rule === 'ask' && n.all >= OFTEN && !n.back) return [{ job, to: 'do', n: n.all, text: `I have shown you "${j.name}" ${n.all} times, and you always said yes. Shall I do it at once from now on? You could still take it back.`, button: 'Do it at once' }]
    if (j.rule === 'do' && n.back >= SOME && n.back / n.all >= 0.3) return [{ job, to: 'ask', n: n.back, text: `You took back "${j.name}" ${n.back} of ${n.all} times. Shall I show it to you first from now on?`, button: 'Show it first' }]
    return []
  })
  return found.sort((a, b) => b.n - a.n)[0] ?? null
}
