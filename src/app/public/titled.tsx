'use client'
import { useEffect } from 'react'

/** The name of the tab, for pages that cannot give one from the server. The next page brings its own again. */
export function Titled({ title }: { title: string }) {
  useEffect(() => {
    document.title = `${title} | Guest AI`
  }, [title])
  return null
}
