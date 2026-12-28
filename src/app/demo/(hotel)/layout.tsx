import type { ReactNode } from 'react'
import { Hotel } from '@/hotel/hotel'
import { enter } from '@/server/enter'

export default async function Layout({ children }: { children: ReactNode }) {
  return (
    <Hotel {...await enter(true)}>{children}</Hotel>
  )
}
