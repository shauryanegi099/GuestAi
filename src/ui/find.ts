import { searchKey } from '@/core/words'

export interface Option<K extends string = string> {
  key: K
  text: string
  /** A second line in small letters. */
  second?: string
  /** The heading it stands under. Options with the same heading have to follow each other. */
  group?: string
  /** Other words that find it, such as "USA America". */
  also?: string
}
export interface Group<O> {
  name: string | null
  options: O[]
}

/** 0: its name begins like this. 1: one of its words does. 2: it stands in the middle. null: it does not stand there. */
function rank(o: Option, want: string, words: readonly string[]) {
  const name = searchKey(o.text)
  const all = ` ${name} ${searchKey(`${o.second ?? ''} ${o.also ?? ''} ${o.group ?? ''}`)}`
  if (!words.every(w => all.includes(w))) return null
  return name.startsWith(want) ? 0 : words.every(w => all.includes(` ${w}`)) ? 1 : 2
}
/** What fits to the typed words, without looking at accents and capitals. The best comes first, and what is equally good stays in its order. */
export function find<O extends Option>(options: readonly O[], typed: string): Group<O>[] {
  const want = searchKey(typed)
  const words = want.split(' ')
  const found = options.map(o => ({ o, at: want ? rank(o, want, words) : 0 })).filter((x): x is { o: O; at: number } => x.at !== null)
  const groups: { name: string | null; at: number; rows: typeof found }[] = []
  for (const x of found) {
    const name = x.o.group ?? null
    const last = groups.at(-1)
    if (last && last.name === name) {
      last.rows.push(x)
      last.at = Math.min(last.at, x.at)
    } else groups.push({ name, at: x.at, rows: [x] })
  }
  const best = (a: { at: number }, b: { at: number }) => a.at - b.at
  return groups.sort(best).map(g => ({ name: g.name, options: g.rows.sort(best).map(x => x.o) }))
}
