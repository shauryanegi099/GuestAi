import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import '@/ui/tokens.css'
import '@/ui/base.css'
import { Parts } from './parts'

export const metadata: Metadata = { title: 'Parts' }

/** Every part in every state, for the people who build and test the site. /parts?only=field shows one of them. */
export default async function Page({ searchParams }: PageProps<'/parts'>) {
  if (process.env.NODE_ENV !== 'development') notFound()
  const { only } = await searchParams
  return <Parts only={typeof only === 'string' ? only : null} />
}
