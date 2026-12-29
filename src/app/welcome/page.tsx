import type { Metadata, Viewport } from 'next'
import { Welcome } from '@/guide/welcome'
import { claudeIsOn } from '@/server/read'
import { voiceIsOn } from '@/server/voice'

export const metadata: Metadata = { title: 'Welcome', description: 'Meet Guest AI: say what your hotel needs, and it does the work.' }
export const viewport: Viewport = { themeColor: '#FFFDFC' }

export default function Page() {
  return <Welcome claude={claudeIsOn()} cloud={voiceIsOn()} />
}
