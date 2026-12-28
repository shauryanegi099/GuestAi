import { whoCanSignIn } from '@/server/accounts'
import { getAs, json } from '@/server/web'

// For the list of colleagues: who can sign in already.
export const GET = getAs(async me => (me.role === 'manager' ? whoCanSignIn(me.hotelId) : json({ error: 'Only a manager can see that.' }, 403)))
