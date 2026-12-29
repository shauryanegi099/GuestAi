import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { connection } from 'next/server'
import { preload } from 'react-dom'
import '@fontsource-variable/geologica'
import geologica from '@fontsource-variable/geologica/files/geologica-latin-wght-normal.woff2'
import '@/ui/tokens.css'
import '@/ui/base.css'
import { ByHand } from '@/ui/hand'
import { GuideLayer } from '@/guide/layer'
import { Coming } from './coming'

export const metadata: Metadata = {
  title: { default: 'Guest AI', template: '%s | Guest AI' },
  description: 'A live model of your own hotel, and an assistant that does the work when you say so.',
  // Phones make links of numbers that look like a telephone number, such as an amount or a booking.
  formatDetection: { telephone: false, date: false, address: false, email: false },
}

export const viewport: Viewport = { themeColor: '#E3DEE1', width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page is made when it is asked for. The security policy allows only scripts that carry the number of this one visit (src/proxy.ts), and a page made in advance cannot know it.
  await connection()
  // The browser learns about the font together with the page, and not only when it reads the styles.
  preload(geologica, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' })
  return (
    <html lang="en">
      <body>
        {children}
        <Coming />
        <GuideLayer />
        <ByHand />
      </body>
    </html>
  )
}
