import type { Metadata, Route } from 'next'
import { redirect } from 'next/navigation'
import { inside, place } from '../public/doors'
import { Entry } from '../public/entry'
import { wayTo } from '../public/way'
import { SignIn } from './form'

export const metadata: Metadata = { title: 'Sign in' }

/** Whoever is signed in already goes straight to the hotel. to: the page they asked for. */
export default async function Page({ searchParams }: PageProps<'/sign-in'>) {
  const to = wayTo((await searchParams).to)
  if (await inside()) redirect(to as Route)
  return (
    <Entry place={place()}>
      <SignIn to={to} />
    </Entry>
  )
}
