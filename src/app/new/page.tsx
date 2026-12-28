import type { Metadata } from 'next'
import { inside } from '../public/doors'
import { Setup } from './setup'

export const metadata: Metadata = { title: 'Set up your hotel', description: 'Seven short questions, and your own building stands in front of you.' }

export default async function Page() {
  return <Setup other={(await inside())?.name ?? null} />
}
