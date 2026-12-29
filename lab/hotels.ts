// Hotels to try the engine with.
import { buildingFrom, numberOf, placesOf, PRESQUE_ISLE, type Building, type BuildingAnswers } from '../src/core/building'
import type { RoomState, StageRoom } from '../src/stage/types'

const make = (form: BuildingAnswers['form'], floors: number, roomsPerFloor: number, roof: BuildingAnswers['roof'], shared: BuildingAnswers['shared']) => () => buildingFrom({ form, floors, roomsPerFloor, roof, shared })
export const HOTELS: Record<string, () => Building> = {
  presque: () => PRESQUE_ISLE,
  // The hotel that was drawn, with far more rooms than its corridor has space for.
  crowded: () => ({ ...PRESQUE_ISLE, wings: PRESQUE_ISLE.wings.map(w => (w.kind === 'rooms' ? { ...w, sides: { south: 29, north: 29 } } : w)) }),
  six: make('straight', 2, 3, 'pitched', ['reception']),
  motel: make('straight', 1, 12, 'flat', ['reception', 'pool']),
  straight: make('straight', 3, 16, 'pitched', ['reception', 'restaurant']),
  corner: make('corner', 4, 20, 'pitched', ['reception', 'restaurant', 'pool']),
  u: make('u', 3, 34, 'pitched', ['reception', 'restaurant', 'pool', 'hall']),
  courtyard: make('courtyard', 4, 28, 'flat', ['reception', 'restaurant', 'pool']),
  tower: make('tower', 14, 8, 'flat', ['reception', 'restaurant']),
  big: make('u', 5, 60, 'flat', ['reception', 'restaurant', 'pool', 'hall']),
  high: make('tower', 30, 10, 'flat', ['reception', 'restaurant', 'hall']),
}
export function hotelFrom(name: string): Building {
  const [form, floors, rooms, roof, shared] = name.split('-')
  const known = HOTELS[name]
  if (known) return known()
  return buildingFrom({ form: form as BuildingAnswers['form'], floors: Number(floors ?? 3), roomsPerFloor: Number(rooms ?? 20), roof: (roof ?? 'pitched') as BuildingAnswers['roof'], shared: (shared ?? 'reception').split('.').filter(Boolean) as BuildingAnswers['shared'] })
}
export const roomsOf = (b: Building): StageRoom[] => placesOf(b).map(p => ({ id: `r${numberOf(p)}`, number: numberOf(p), wing: p.wing, floor: p.floor, side: p.side, slot: p.slot }))

/** The mix of the demo hotel: 34 occupied, 13 available, 6 in service, 3 closed of 56. */
export function statesOf(rooms: StageRoom[], seed = 3): Record<string, RoomState> {
  const fixed: Record<string, RoomState> = { r109: 'occupied', r209: 'occupied', r223: 'available', r215: 'service', r126: 'service', r118: 'service', r226: 'closed', r122: 'closed', r105: 'available' }
  let s = seed * 7919
  const next = () => ((s = (s * 48271) % 2147483647) / 2147483647)
  return Object.fromEntries(
    rooms.map(r => {
      const x = next()
      return [r.id, (seed === 3 ? fixed[r.id] : undefined) ?? (x < 0.61 ? 'occupied' : x < 0.84 ? 'available' : x < 0.95 ? 'service' : 'closed')]
    }),
  )
}
