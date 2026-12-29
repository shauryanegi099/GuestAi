'use client'
// The chats from before. Only whoever had them sees them. On a wide screen they stand at the left, otherwise behind a button.
import { useEffect, useRef, useState } from 'react'
import { clockIn } from '@/core/days'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Popover } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { useApp, useChats, useLook, useTalk } from '../../app'
import type { Chat } from '../../chats'
import { focusBox } from '../../frame/keys'
import s from './earlier.module.css'

export function Earlier() {
  const { chats } = useApp()
  const [open, setOpen] = useState(false)
  useEffect(() => void chats.load(), [chats])
  return (
    <>
      <nav className={s.side} aria-label="Your chats">
        <Fresh />
        <List />
      </nav>
      <div className={s.small}>
        <Popover button={<Button size="low">Chats</Button>} open={open} onOpen={setOpen} label="Your chats">
          <div className={s.pop}>
            <Fresh onDone={() => setOpen(false)} />
            <List onDone={() => setOpen(false)} />
          </div>
        </Popover>
      </div>
    </>
  )
}

function Fresh({ onDone }: { onDone?: () => void }) {
  const { chats } = useApp()
  const any = useTalk(t => t.list.length > 0)
  if (!any) return null
  const begin = () => {
    chats.begin()
    onDone?.()
    focusBox()
  }
  return (
    <Button kind="bare" size="low" className={s.fresh} onClick={begin}>
      <Icon name="plus" /> New chat
    </Button>
  )
}

/** Today, yesterday, the week before and everything older. */
function groupsOf(list: readonly Chat[], dayAt: (at: number) => number, today: number) {
  const groups: { name: string; chats: Chat[] }[] = [{ name: 'Today', chats: [] }, { name: 'Yesterday', chats: [] }, { name: 'Last 7 days', chats: [] }, { name: 'Earlier', chats: [] }]
  for (const c of list) {
    const ago = today - dayAt(c.at)
    groups[ago < 1 ? 0 : ago < 2 ? 1 : ago < 8 ? 2 : 3]!.chats.push(c)
  }
  return groups.filter(g => g.chats.length)
}

function List({ onDone }: { onDone?: () => void }) {
  const { chats, store } = useApp()
  const look = useLook()
  const { list, now, coming, error } = useChats(c => c)
  const [asks, setAsks] = useState<string | null>(null)
  /** The cursor goes along with the question and back again. */
  const all = useRef<HTMLDivElement>(null)
  const last = useRef<string | null>(null)
  useEffect(() => {
    const id = asks ?? last.current
    if (id) all.current?.querySelector<HTMLElement>(`[data-chat="${id}"] ${asks ? '[data-keep]' : 'button'}`)?.focus()
    last.current = asks
  }, [asks])
  const dayAt = (at: number) => clockIn(look.hotel.timezone, at).day
  const pick = async (id: string) => {
    await chats.pick(id)
    if (chats.state.getState().error) return
    onDone?.()
    focusBox()
  }
  return (
    <div ref={all} className={s.list}>
      {error && (
        <p className={s.error} role="status">
          {error}
        </p>
      )}
      {list?.length === 0 && <p className={cx('small soft', s.none)}>Your chats are kept here.</p>}
      {groupsOf(list ?? [], dayAt, dayAt(store.now())).map(g => (
        <section key={g.name}>
          <h2 className="small soft">{g.name}</h2>
          <ul>
            {g.chats.map(c =>
              asks === c.id ? (
                <li key={c.id} data-chat={c.id} className={s.asks}>
                  <p>Delete this chat for good?</p>
                  <Button size="low" onClick={() => (setAsks(null), void chats.remove(c.id), focusBox())}>
                    Delete
                  </Button>
                  <Button kind="bare" size="low" data-keep="" onClick={() => setAsks(null)}>
                    Keep
                  </Button>
                </li>
              ) : (
                <li key={c.id} data-chat={c.id} className={s.item}>
                  <button type="button" className={s.name} title={c.title} aria-current={(coming ?? now) === c.id || undefined} onClick={() => void pick(c.id)}>
                    {c.title}
                  </button>
                  <Button kind="bare" size="low" round className={s.gone} aria-label={`Delete the chat ${c.title}`} onClick={() => setAsks(c.id)}>
                    <Icon name="close" />
                  </Button>
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  )
}
