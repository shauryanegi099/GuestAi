import type { Metadata } from 'next'
import { invited, OLD_LINK } from '@/server/accounts'
import { inside, place } from '../../public/doors'
import { Entry, Title } from '../../public/entry'
import s from '../../public/entry.module.css'
import { On } from '../../public/on'
import { Join } from './form'

// The address is a key, so no other website may learn it.
export const metadata: Metadata = { title: 'Your invitation', referrer: 'no-referrer', robots: { index: false } }

export default async function Page({ params }: PageProps<'/join/[token]'>) {
  const { token } = await params
  const [who, me] = [await invited(token), await inside()]
  return (
    <Entry place={place()}>
      {who ? (
        <Join token={token} hotel={who.hotel} name={who.name} email={who.email} other={me && me.id !== who.staffId ? me.name : null} />
      ) : (
        <>
          <Title below={OLD_LINK}>This link has ended</Title>
          <div className={s.acts}>
            <On to={me ? '/today' : '/sign-in'}>{me ? 'To your hotel' : 'Sign in'}</On>
          </div>
        </>
      )}
    </Entry>
  )
}
