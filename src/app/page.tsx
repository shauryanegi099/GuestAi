import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { whoHas } from '@/server/accounts'
import { voiceIsOn } from '@/server/voice'
import { tokenFor } from '@/server/web'
import { siteOf } from './public/site'
import { Public } from './public/public'
import { story } from './public/story'

const TITLE = 'Guest AI: your hotel shows you what it needs'
const WORDS = 'A live model of your own building, and an assistant that does the work when you say so.'

export async function generateMetadata(): Promise<Metadata> {
  return { metadataBase: siteOf(await headers()), title: { absolute: TITLE }, description: WORDS, openGraph: { type: 'website', siteName: 'Guest AI', title: TITLE, description: WORDS, url: '/' }, twitter: { card: 'summary_large_image' }, alternates: { canonical: '/' } }
}

export default async function Page() {
  return <Public story={story()} inside={!!(await whoHas(tokenFor(await headers(), false), false))} cloud={voiceIsOn()} />
}
