'use client'
// When even the frame of the website fails. It stands alone, so it brings its own letters, colours and title.
import '@fontsource-variable/geologica'
import '@/ui/tokens.css'
import '@/ui/base.css'
import Failed from './error'

export default function AllFailed() {
  return (
    <html lang="en">
      <head>
        <title>This page did not open | Guest AI</title>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
      </head>
      <body>
        <Failed />
      </body>
    </html>
  )
}
