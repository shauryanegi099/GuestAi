import type { ReactNode } from 'react'
import { Hotel } from '@/hotel/hotel'
import { enter } from '@/server/enter'

// The hotel stays while its pages change: one connection, one 3D model, one conversation.
export default async function Layout({ children }: { children: ReactNode }) {
  return (
    <Hotel {...await enter(false)}>{children}</Hotel>
  )
}
