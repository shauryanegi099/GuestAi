'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/ui/button'
import { Menu } from '@/ui/float'
import { Ball } from '@/ui/ball'
import { Icon } from '@/ui/icon'
import { cx } from '@/ui/cx'
import { count } from '@/core/words'
import type { Screen } from '@/ai/types'
import { useApp, useLoads, useLook, useMe, usePlace } from '../app'
import { NAMES, pagesFor } from '../place'
import { Go } from './go'
import { House } from './house'
import s from './head.module.css'

/** What the front desk needs all day stands in the head. The rest is one press further, so that the head stays calm. Guest AI has its own place at the right. */
const REST: readonly Screen[] = ['prices', 'payments', 'reports', 'record', 'settings']

/** How much waits on three of the pages. */
function useWaiting(): Partial<Record<Screen, { n: number; says: string }>> {
  const look = useLook()
  return useMemo(() => {
    const [loose, dirty, letters] = [look.unplaced().length, look.counts().service, look.h.all('threads').filter(t => t.open).length]
    return {
      bookings: { n: loose, says: `${count(loose, 'booking')} without a room` },
      housekeeping: { n: dirty, says: `${count(dirty, 'room')} to prepare` },
      messages: { n: letters, says: `${count(letters, 'guest')} waiting for an answer` },
    }
  }, [look])
}

export function Head() {
  const { places, kept } = useApp()
  // A booking that was begun before the page loaded again
  useLoads()
  const { page } = usePlace()
  const me = useMe()
  const waiting = useWaiting()
  const [menu, setMenu] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const nav = useRef<HTMLElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 6)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  useEffect(() => {
    if (!menu) return
    nav.current?.querySelector<HTMLElement>('[aria-current]')?.focus()
    const away = (e: Event) => {
      if (e.target instanceof Node && !nav.current?.contains(e.target) && !button.current?.contains(e.target)) setMenu(false)
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
    }
  }, [menu])
  const close = () => {
    setMenu(false)
    button.current?.focus()
  }
  return (
    <header className={cx(s.head, scrolled && s.scrolled)}>
      <House />
      <button ref={button} type="button" className={s.menu} aria-expanded={menu} aria-controls="pages" onClick={() => setMenu(!menu)}>
        <Icon name="menu" />
        <span className={s.where}>{page ? NAMES[page] : 'Pages'}</span>
      </button>
      <nav
        ref={nav}
        id="pages"
        aria-label="Pages"
        className={cx(s.nav, menu && s.shown)}
        onKeyDown={e => {
          if (e.key !== 'Escape' || !menu) return
          e.preventDefault()
          close()
        }}
      >
        <ul>
          {[...pagesFor(me.role)].sort((a, b) => Number(REST.includes(a)) - Number(REST.includes(b))).map(p => {
            const w = waiting[p]
            return (
              <li key={p} className={REST.includes(p) || p === 'chat' ? s.rest : undefined}>
                <Go
                  to={p}
                  aria-current={p === page ? 'page' : undefined}
                  onClick={() => {
                    if (menu) close()
                  }}
                >
                  <span data-text={NAMES[p]}>{NAMES[p]}</span>
                  {!!w?.n && (
                    <>
                      <i aria-hidden="true">{w.n}</i>
                      <span className="sr">, {w.says}</span>
                    </>
                  )}
                </Go>
              </li>
            )
          })}
          {me.role !== 'cleaner' && (
            <li className={s.more}>
              <Menu
                label="More pages"
                button={
                  <button type="button" className={cx(s.moreButton, page && REST.includes(page) && s.here)}>
                    {page && REST.includes(page) ? NAMES[page] : 'More'}
                    <Icon name="down" />
                  </button>
                }
                actions={REST.map(p => ({ key: p, text: NAMES[p], now: p === page, href: places.href(p), onPick: () => places.go(p) }))}
              />
            </li>
          )}
        </ul>
      </nav>
      <div className={s.tools}>
        {me.role !== 'cleaner' && (
          <Go to="chat" className={s.ask} aria-current={page === 'chat' ? 'page' : undefined} aria-label={NAMES.chat}>
            <Ball small />
            <span>{NAMES.chat}</span>
          </Go>
        )}
        {me.role !== 'cleaner' && (
          <Button kind="bare" keys="N" aria-label={kept.has('new booking') ? 'Continue booking' : 'New booking'} onClick={() => places.open({ new: true })}>
            <Icon name="plus" />
            <span>{kept.has('new booking') ? 'Continue booking' : 'New booking'}</span>
          </Button>
        )}
      </div>
    </header>
  )
}
