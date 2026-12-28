'use client'
// The place above the box where the next step always is. Whatever is chosen further up puts its button here too, so nobody ever has to look for it.
import { createContext, isValidElement, use, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Fold } from '@/ui/fold'
import { Acts } from '@/ui/say'
import { useCursor } from '../parts/cursor'
import { plainEnter } from '../parts/enter'
import s from './foot.module.css'

interface PlaceNow {
  el: HTMLElement | null
  /** Whose buttons stand there: those of what was begun last. */
  top: string | undefined
  hold(id: string): () => void
}
const Place = createContext<PlaceNow | null>(null)
/** false: the question is already answered and only folds away. Its buttons are gone at once. */
const Asking = createContext(true)

export interface FootNow {
  place(el: HTMLElement | null): void
  /** Something is being chosen, so the usual buttons wait. */
  held: boolean
}
/** Around the panel and its foot. */
export function FootPlace({ children }: { children(foot: FootNow): ReactNode }) {
  const [el, place] = useState<HTMLElement | null>(null)
  const [holding, setHolding] = useState<readonly string[]>([])
  const hold = useCallback((id: string) => {
    setHolding(all => [...all, id])
    return () => setHolding(all => all.filter(x => x !== id))
  }, [])
  const top = holding.at(-1)
  const value = useMemo(() => ({ el, top, hold }), [el, top, hold])
  return <Place value={value}>{children({ place, held: top !== undefined })}</Place>
}

/** The buttons of what is being chosen. While they are here, the usual ones wait. */
export function InFoot({ says, children }: { says?: ReactNode; children: ReactNode }) {
  const place = use(Place)
  if (!place) throw new Error('InFoot belongs inside a FootPlace')
  const { el, top, hold } = place
  const asking = use(Asking)
  const id = useId()
  useLayoutEffect(() => (asking ? hold(id) : undefined), [asking, hold, id])
  return (
    el &&
    asking &&
    top === id &&
    createPortal(
      <>
        {says && <div className={s.says}>{says}</div>}
        <Acts className={s.acts}>{children}</Acts>
      </>,
      el,
    )
  )
}

/** question: what has to be answered first, with a key of its own. It unfolds above the buttons. children: the usual buttons. */
export function Foot({ place, held, says, question, children }: FootNow & { says?: ReactNode; question?: ReactNode; children?: ReactNode }) {
  const own = useRef<HTMLDivElement>(null)
  const cursor = useCursor(own)
  const asked = isValidElement(question) ? question.key : null
  useEffect(() => {
    const all = own.current
    // It may have been asked from a line further up. The answer is given here. A field may have the cursor already.
    if (!asked || !all || (document.activeElement instanceof HTMLInputElement && all.contains(document.activeElement))) return
    const open = [...all.querySelectorAll('[role="radiogroup"]')].find(g => !g.querySelector(':checked'))
    const to = all.querySelector<HTMLElement>('[data-first]:not(input)') ?? open?.querySelector<HTMLElement>('input') ?? all.querySelector<HTMLElement>('[data-go]')
    to?.focus({ preventScroll: true })
  }, [asked])
  /** Enter in a field gives the answer, as in every other question of a computer. Where several buttons are equal, it only goes to the first of them. */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!question || !plainEnter(e) || (e.target as HTMLInputElement).type === 'radio') return
    e.preventDefault()
    const go = own.current?.querySelector<HTMLElement>('[data-go]')
    if (go) go.click()
    else own.current?.querySelector<HTMLElement>(`.${s.acts} button`)?.focus()
  }
  return (
    <div ref={own} className={s.foot} {...cursor} onKeyDown={onKeyDown}>
      {/* Around the space and not in it: what folds away is still the last question. */}
      <Asking value={!!question}>
        <Fold open={!!question} className={s.question}>
          {question}
        </Fold>
      </Asking>
      <div ref={place} />
      {!held && (
        <>
          {says && <div className={s.says}>{says}</div>}
          {children && <Acts className={s.acts}>{children}</Acts>}
        </>
      )}
    </div>
  )
}
