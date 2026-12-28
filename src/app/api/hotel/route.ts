import { z } from 'zod'
import type { Me } from '@/server/accounts'
import { startFor } from '@/server/read'
import { getAs, json, postAs } from '@/server/web'

const start = async (me: Me, older: readonly string[]) => (await startFor(me, older)) ?? json({ error: 'This hotel is not here any more.' }, 401)

export const GET = getAs((me, q) => start(me, (q.get('older') ?? '').split(',').filter(Boolean).slice(0, 200)))
/** The same, with bookings and conversations from long ago that were open. An address is not long enough for all of them. */
export const POST = postAs(z.strictObject({ older: z.array(z.string().max(80)).max(200) }), (me, { older }) => start(me, older))
