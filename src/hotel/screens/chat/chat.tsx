'use client'
// A page only for talking with Guest AI: everything that was said, one below the other, with the papers it has made, and the chats from before at the left. The box at the bottom is the one of every page.
import { useEffect, useMemo, useRef } from 'react'
import { firstName } from '@/ai/button'
import { useApp, useChats, useLook, useMe, usePlace, useReader, useTalk } from '../../app'
import { Turn } from '../../frame/answer'
import { focusBox } from '../../frame/keys'
import { Earlier } from './earlier'
import s from './chat.module.css'

export function Chat() {
  const { talk } = useApp()
  const list = useTalk(t => t.list)
  const here = useChats(c => c.now)
  const coming = useChats(c => c.coming)
  const { params } = usePlace()
  const items = useRef<HTMLOListElement>(null)
  const { id, state } = list.at(-1) ?? {}
  const quiet = 'b' in params || 'room' in params || 'new' in params
  useEffect(() => {
    // "Yes" and "that guest" mean the newest answer, also when it was asked on another page.
    const { open, list } = talk.state.getState()
    const last = list.at(-1)
    // "Open the calendar" has done what it was there for. Shown again, it would leave this page once more.
    if (open === null && last && !(last.reply?.go && last.state === 'answer')) talk.show(last.id)
  }, [talk, here, coming])
  useEffect(() => {
    if (!quiet) focusBox()
  }, [quiet])
  // What was asked last goes to the top, and its answer grows below it.
  useEffect(() => {
    if (id !== undefined && !quiet) items.current?.lastElementChild?.scrollIntoView({ block: 'start' })
  }, [id, state, quiet])
  return (
    <>
      <Earlier />
      {list.length ? (
        <div className={s.chat} data-guide="work">
          <h1 className="sr">Ask AI</h1>
          <ol ref={items} className={s.list}>
            {list.map(x => (
              <Turn key={x.id} x={x} />
            ))}
          </ol>
        </div>
      ) : coming ? (
        <div className={s.begin}>
          <h1 className="sr">Ask AI</h1>
          <p className="soft" role="status">
            Opening the chat
          </p>
        </div>
      ) : (
        <Begin />
      )}
    </>
  )
}

/** Nothing was asked yet: what it can do, in sentences that work right now. */
function Begin() {
  const { talk } = useApp()
  const look = useLook()
  const me = useMe()
  const reader = useReader()
  const groups = useMemo(() => {
    if (!reader) return []
    return reader.offers(look).map(g => ({ ...g, asks: g.asks.filter(a => reader.works(look, 'chat', me, a)).slice(0, 4) })).filter(g => g.asks.length)
  }, [reader, look, me])
  return (
    <div className={s.begin} data-guide="work">
      <h1 className="answer">What can I do for you{me.name ? `, ${firstName(me.name)}` : ''}?</h1>
      <p className="soft">Ask about the hotel, give me work, or let me write a paper. I ask before anything that matters.</p>
      <div className={s.groups}>
        {groups.map(g => (
          <section key={g.title}>
            <h2>{g.title}</h2>
            <ul>
              {g.asks.map(a => (
                <li key={a}>
                  <button type="button" onClick={() => talk.ask(a)}>
                    {a}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
