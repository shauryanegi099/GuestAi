import type { ReactNode } from 'react'
import { Arrive } from '../arrive'

// The hotel stays while its pages change: one connection, one 3D model, one conversation.
export default function Layout({ children }: { children: ReactNode }) {
  return <Arrive demo={false}>{children}</Arrive>
}
