import type { Metadata, Route } from 'next'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { pageNamed } from '@/hotel/place'
import { whoHas } from '@/server/accounts'
import { tokenFor } from '@/server/web'
import { OpenDemo } from './open'

export const metadata: Metadata = { title: 'The demo hotel' }

/** Whoever has a demo already goes straight back into it. to: what was asked for, such as "calendar?day=2026-10-24". */
export default async function Page({ searchParams }: PageProps<'/demo'>) {
  const { to } = await searchParams
  const [name = '', query] = String(to).split('?', 2)
  const asked = pageNamed(name)
  const page = asked ?? 'today'
  const path = `/demo/${page}${asked && query ? `?${new URLSearchParams(query)}` : ''}`
  if (await whoHas(tokenFor(await headers(), true), true)) redirect(path as Route)
  return <OpenDemo to={path} page={page} />
}
