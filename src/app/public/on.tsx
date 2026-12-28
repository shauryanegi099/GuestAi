'use client'
import type { Route } from 'next'
import Link from 'next/link'
import { buttonClass } from '@/ui/button'

/** The one way on, on pages that are made on the server. */
export const On = ({ to, children }: { to: string; children: string }) => (
  <Link href={to as Route} className={buttonClass({ kind: 'go', size: 'tall' })}>
    {children}
  </Link>
)
