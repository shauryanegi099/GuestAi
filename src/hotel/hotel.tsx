'use client'
import { useEffect, useState, type ReactNode } from 'react'
import { MotionConfig } from 'motion/react'
import type { Prepared } from '@/ai/types'
import { AppContext, type App } from './app'
import { askClaude } from './ask'
import { makesRoom } from './beside'
import { Chats } from './chats'
import { Conversation } from './conversation'
import { Frame } from './frame/frame'
import { Kept } from './kept'
import { readerNow } from './mind'
import { Places } from './place'
import { HotelStore, type Start } from './store'
import { Light } from './theatre/light'
import { HallContext } from './theatre/hall'
import { follow, Theatre } from './theatre/theatre'

function make(start: Start, path: string, cards: readonly Prepared[]): App {
  const store = new HotelStore(start)
  const theatre = new Theatre()
  const talk = new Conversation({ store, claude: askClaude, read: (text, x) => readerNow()?.understand(text, x) ?? { say: 'One moment. I am not quite here yet.', lost: true } })
  const kept = new Kept(`${start.me.hotelId} ${start.me.id}`, `guest-ai begun${start.me.demo ? ' demo' : ''}`)
  return {
    store,
    theatre,
    light: new Light(theatre),
    talk,
    chats: new Chats({ talk, store, kept }),
    places: new Places(path, start.me.demo),
    kept,
    cards,
  }
}

/** The whole hotel. path: the address as the visitor asked for it. cards: what needs somebody now, as the server sees it. */
export function Hotel({ start, path, cards, children }: { start: Start; path: string; cards: readonly Prepared[]; children: ReactNode }) {
  const [app] = useState(() => make(start, path, cards))
  useEffect(() => {
    app.kept.load()
    const ends = [app.store.open(), app.talk.open(), app.chats.open(), app.places.listen(), makesRoom(app.places, app.talk), follow(app.theatre, app.store)]
    return () => ends.forEach(end => end())
  }, [app])
  return (
    <AppContext value={app}>
      <HallContext value={app}>
        <MotionConfig reducedMotion="user">
          <Frame />
        </MotionConfig>
      </HallContext>
      {children}
    </AppContext>
  )
}
