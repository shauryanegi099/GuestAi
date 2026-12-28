import type { Metadata } from 'next'
import { place } from '../../public/doors'
import { Entry } from '../../public/entry'
import { wayTo } from '../../public/way'
import { Forgot } from '../form'

export const metadata: Metadata = { title: 'New password' }

export default async function Page({ searchParams }: PageProps<'/sign-in/forgot'>) {
  const to = wayTo((await searchParams).to)
  return (
    <Entry place={place()}>
      <Forgot to={to} />
    </Entry>
  )
}
