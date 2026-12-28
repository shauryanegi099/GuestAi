import type { Metadata } from 'next'
import { NAMES, pageNamed } from '@/hotel/place'

export async function generateMetadata({ params }: PageProps<'/[screen]'>): Promise<Metadata> {
  const page = pageNamed((await params).screen)
  return page ? { title: NAMES[page] } : {}
}
// What is seen here comes from the layout, so that nothing is loaded or lost on the way to another page.
export default function Page() {
  return null
}
