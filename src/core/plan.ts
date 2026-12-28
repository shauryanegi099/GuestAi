// Reads the plan of a building that comes from outside, such as from a browser. Nothing else looks at it before.
import { checkBuilding, type Building, type Wing } from './building'
import { readName, tidy, type Read } from './read'

type Raw = Record<string, unknown>
const isRaw = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x)
/** Only these fields. Whatever else is there did not come from our page. */
const only = (x: unknown, fields: readonly string[]): Raw => (isRaw(x) ? Object.fromEntries(fields.filter(k => Object.hasOwn(x, k) && x[k] !== undefined).map(k => [k, x[k]])) : {})
const FIELDS: Record<Wing['kind'], readonly string[]> = {
  rooms: ['floors', 'ridge', 'sides', 'roof'],
  shared: ['label', 'floors', 'ridge', 'rise', 'windows', 'dormers', 'water', 'glassEnd'],
  canopy: [],
}
const bad = (error: string) => ({ ok: false as const, error })

/** A building with nothing in it that does not belong there, or what is wrong with it in one sentence. */
export function readBuilding(raw: unknown): Read<Building> {
  if (!isRaw(raw) || !Array.isArray(raw['wings'])) return bad('This is not a building.')
  const wings: Raw[] = []
  // One part more than a building can have is enough to see that there are too many.
  for (const w of raw['wings'].slice(0, 41) as unknown[]) {
    const kind = isRaw(w) ? w['kind'] : null
    if (typeof kind !== 'string' || !Object.hasOwn(FIELDS, kind)) return bad('One part of the building is not complete.')
    const wing = only(w, ['id', 'kind', 'x', 'y', ...FIELDS[kind as Wing['kind']]])
    if (wing['sides'] !== undefined) wing['sides'] = only(wing['sides'], ['north', 'south', 'east', 'west'])
    if (wing['dormers'] !== undefined) wing['dormers'] = only(wing['dormers'], ['side', 'count'])
    if (typeof wing['label'] === 'string') {
      const label = tidy(wing['label'].slice(0, 1000)) ? readName(wing['label'], 'The name of a part of the building', 60, { digits: true }) : null
      if (label && !label.ok) return label
      if (label) wing['label'] = label.value
      else delete wing['label']
    }
    wings.push(wing)
  }
  const building = { floors: raw['floors'], wings } as unknown as Building
  const error = checkBuilding(building)
  // A copy, because whoever drew it may go on drawing.
  return error ? bad(error) : { ok: true, value: structuredClone(building) }
}
