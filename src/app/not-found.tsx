import { headers } from 'next/headers'
import { whoHas } from '@/server/accounts'
import { tokenFor } from '@/server/web'
import { Door } from './public/door'
import { On } from './public/on'

/** The way on is where this person was, or could go: their hotel, their demo, or the first page. */
export default async function NotFound() {
  const asked = await headers()
  const demo = (asked.get('x-path') ?? '').startsWith('/demo')
  const me = await whoHas(tokenFor(asked, demo), demo)
  const [to, words] = !me ? ['/', 'To the first page'] : demo ? ['/demo/today', 'To the demo hotel'] : ['/today', 'To your hotel']
  return (
    <Door title="No such page" say="Nothing is at this address. It may have been typed wrong.">
      <On to={to!}>{words!}</On>
    </Door>
  )
}
