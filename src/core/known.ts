// The registered hotels: their own building is ready in 3D, exactly as it stands. Every other hotel chooses the shape that comes closest, in the set-up.
import { PRESQUE_ISLE, type Building } from './building'

export interface Known {
  id: string
  name: string
  /** How its name begins, as people write it or as a microphone understands it. */
  is: RegExp
  building: Building
  timezone: string
  currency: string
}
export const KNOWN: readonly Known[] = [
  { id: 'presque-isle', name: 'Presque Isle Hotel', is: /^(?:the\s+)?pres(?:que?|k|qu'?)[\s-]*(?:isle|ile|île|aisle|eel|isl)(?!\p{L})/iu, building: PRESQUE_ISLE, timezone: 'America/New_York', currency: 'USD' },
]
/** What can follow without making it another hotel. "Presque Isle Bakery Rooms" is somebody else. */
const REST = ['hotel', 'inn', 'motel', 'and', '&', 'conference', 'convention', 'events', 'center', 'centre', 'in', 'maine', 'me', 'usa']
/** The hotel with this name. Also while somebody is still typing the last word of it. */
export const knownHotel = (name: string): Known | null => {
  const said = name.trim()
  return KNOWN.find(k => (m => m && said.slice(m[0].length).toLowerCase().split(/[\s,.-]+/).every(w => REST.some(r => r.startsWith(w))))(k.is.exec(said))) ?? null
}
export const knownBy = (id: string | null): Known | null => KNOWN.find(k => k.id === id) ?? null
/** The registered hotel that this building was drawn for, however many rooms and floors it has by now. */
export const knownAs = (building: Building): Known | null => KNOWN.find(k => k.building.wings.length === building.wings.length && k.building.wings.every((w, i) => (o => !!o && o.id === w.id && `${o.x} ${o.y}` === `${w.x} ${w.y}`)(building.wings[i]))) ?? null
