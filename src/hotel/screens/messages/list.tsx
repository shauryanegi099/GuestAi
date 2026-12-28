'use client'
// Who has written. The one that is open lies in the light, and the light runs on into the conversation.
import { useEffect, useMemo, useRef, useSyncExternalStore, type CSSProperties } from 'react'
import type { Look } from '@/core/look'
import type { Id } from '@/core/types'
import { cx } from '@/ui/cx'
import { useApp } from '../../app'
import { Go, isPlain } from '../../frame/go'
import { Rows } from '../../parts/rows'
import { useSteady } from '../../parts/steady'
import type { Draft } from '../../parts/write'
import { shortly, wordsOf, type Person } from './people'
import s from './messages.module.css'

/** The heading between those who wait and those who have their answer. */
const DONE = '#done'
type Row = Person | { id: typeof DONE; thread: null }

export interface ListProps {
  look: Look
  waiting: readonly Person[]
  done: readonly Person[]
  now: Id | null
  lit: boolean
  /** pass: only on the way with the arrow keys. */
  onChoose(id: Id, how: 'press' | 'pass'): void
  /** So many came while somebody was pointing at the list. */
  onFresh(fresh: { n: number; show(): void }): void
}
export function List({ look, waiting, done, now, lit, onChoose, onFresh }: ListProps) {
  const { kept } = useApp()
  const el = useRef<HTMLDivElement>(null)
  // Every answer that was begun and not sent, as one text, so that the list only changes when one of them does.
  const begun = useSyncExternalStore(
    kept.subscribe,
    () => waiting.map(p => (kept.get(`write ${p.id}`) as Draft | undefined)?.text.slice(0, 200).replace(/\s+/g, ' ').trim() ?? '').join('\n'),
    () => '',
  )
  const drafts = useMemo(() => {
    const lines = begun.split('\n')
    return new Map(waiting.map((p, i) => [p.id, lines[i]]))
  }, [begun, waiting])
  const all = useMemo((): Row[] => [...waiting, ...(waiting.length && done.length ? [{ id: DONE, thread: null } as const] : []), ...done], [waiting, done])
  const { rows: steady, bind, more, renew } = useSteady(all, 'messages')
  const rows = steady.map(r => r.row)
  const head = rows.findIndex(r => r.id === DONE)
  const at = rows.findIndex(r => r.id === now)

  const show = useRef(renew)
  useEffect(() => {
    show.current = renew
  })
  useEffect(() => onFresh({ n: more, show: () => show.current() }), [more, onFresh])

  // Whoever is open can be seen, also when somebody came here with a link.
  useEffect(() => {
    const box = el.current!
    const high = box.querySelector('li')?.clientHeight
    if (!high || box.scrollHeight <= box.clientHeight) return
    const [top, room] = [at * high, box.clientHeight - 80]
    if (at >= 0 && (top < box.scrollTop || top + high > box.scrollTop + room)) box.scrollTop = Math.max(0, top - room / 3)
    // Only when somebody else is open: the list itself never moves under anybody.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now])

  return (
    <div ref={el} className={s.list} onScroll={e => e.currentTarget.toggleAttribute('data-down', e.currentTarget.scrollTop > 2)}>
      <div className={s.rows}>
        <span className={cx(s.light, lit && at >= 0 && s.on)} style={{ '--at': Math.max(0, at) } as CSSProperties} aria-hidden="true" />
        <Rows
          label="Conversations"
          rows={rows}
          keyOf={r => r.id}
          isHead={r => r.thread === null}
          rowClass={r => (r.thread === null ? s.heading : undefined)}
          {...bind}
        >
          {(r, i) => {
            if (r.thread === null) return <h2 className={s.done}>Done</h2>
            const { open } = r.thread
            const draft = open && r.id !== now ? drafts.get(r.id) : ''
            return (
              <Go
                to="messages"
                params={{ t: r.id }}
                data-row=""
                aria-current={r.id === now || undefined}
                className={cx(s.person, open && s.waits, r.id === now && s.now)}
                onClick={e => {
                  if (!isPlain(e)) return
                  e.preventDefault()
                  onChoose(r.id, 'press')
                }}
                onFocus={e => {
                  // With the arrow keys the conversation comes along, as the eyes do.
                  const from = e.relatedTarget as Element | null
                  if (r.id !== now && from?.closest('[data-rows]') === e.currentTarget.closest('[data-rows]') && e.currentTarget.matches(':focus-visible')) onChoose(r.id, 'pass')
                }}
              >
                <b className="one-line">{look.writer(r.thread)}</b>
                <span className={s.at}>{shortly(look, r.at)}</span>
                <span className={cx('one-line', s.last)}>
                  {draft ? (
                    <>
                      <b>Not sent:</b> {draft}
                    </>
                  ) : (
                    wordsOf(r)
                  )}
                </span>
                <span className={s.via}>
                  {r.thread.via}
                  {/* Somebody points at the list, so it has not gone down to the others yet. */}
                  {!open && i < head ? ', done' : !open && <span className="sr">, done</span>}
                </span>
              </Go>
            )
          }}
        </Rows>
      </div>
    </div>
  )
}
