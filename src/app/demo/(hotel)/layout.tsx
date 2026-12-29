import type { ReactNode } from 'react'
import { Arrive } from '../../arrive'

export default function Layout({ children }: { children: ReactNode }) {
  return <Arrive demo>{children}</Arrive>
}
