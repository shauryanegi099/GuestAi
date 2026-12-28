// What the pages before the hotel have to know from the server.
import 'server-only'
import { headers } from 'next/headers'
import { whoHas } from '@/server/accounts'
import { tokenFor } from '@/server/web'
import type { Place } from './entry'
import { story } from './story'

/** Who is signed in to a real hotel with this browser. */
export const inside = async () => whoHas(tokenFor(await headers(), false), false)
/** The hotel beside the fields. It is always the demo hotel: on a computer that many people use, the page should not tell whose hotel this is. */
export function place(): Place {
  const { building, rooms, fill, lit } = story()
  return { building, rooms, fill, room: lit?.room ?? rooms[0]!.id }
}
