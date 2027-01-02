'use client'
// The papers of the hotel, see core/sheets.ts. The same paper is shown on the screen and printed. The one for the printer is only there while somebody prints, and then it is all there is: the page around it is not printed (ui/base.css).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sheetOf, type Sheet, type SheetAsk } from '@/core/sheets'
import { count } from '@/core/words'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { useLook } from '../app'
import s from './paper.module.css'

/** A computer that saves it as a file calls it by the name of the page. */
function printIt(name: string, onDone?: () => void) {
  const was = document.title
  document.title = name
  // Some browsers never say that they are done. Whoever moves the mouse or types is back on the page, which stands still while the window of the printer is open.
  const back = ['pointermove', 'pointerdown', 'keydown'] as const
  let over = false
  const done = () => {
    over = true
    removeEventListener('afterprint', done)
    for (const e of back) removeEventListener(e, done, true)
    // Meanwhile the page can have got another name.
    if (document.title === name) document.title = was
    onDone?.()
  }
  addEventListener('afterprint', done)
  print()
  // Where print() does not wait, the window is only about to open.
  setTimeout(() => {
    if (!over) for (const e of back) addEventListener(e, done, true)
  }, 1500)
}

export function OnPaper({ sheet: { title, name, under, hotel, facts, table, none, sums, text, write } }: { sheet: Sheet }) {
  const side = (i: number) => (table?.right.includes(i) ? s.sum : undefined)
  return (
    <article className={s.sheet}>
      <p className={s.title}>{title}</p>
      <header className={s.top}>
        <div>
          <p className={s.name}>{name}</p>
          {under.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </div>
        <div className={s.hotel}>
          <p className="strong">{hotel.name}</p>
          {hotel.lines.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </div>
      </header>
      {facts.length > 0 && (
        <dl className={s.facts}>
          {facts.map(f => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.text}</dd>
            </div>
          ))}
        </dl>
      )}
      {!table && none && <p>{none}</p>}
      {table && !text.length ? null : <Words text={table ? [] : text} />}
      {table && (
        <table className={s.table}>
          {table.head.some(Boolean) && (
            <thead>
              <tr>
                {table.head.map((h, i) => (
                  <th key={i} scope="col" className={side(i)}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, n) => (
                  <td key={n} className={side(n)}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {sums.length > 0 && (
        <dl className={s.sums}>
          {sums.map((x, i) => (
            <div key={i} className={cx(x.strong && s.strong)}>
              <dt>{x.text}</dt>
              <dd>{x.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {table && <Words text={text} />}
      {write.length > 0 && (
        <div className={s.write}>
          {write.map(w => (
            <p key={w}>{w}</p>
          ))}
        </div>
      )}
    </article>
  )
}
const Words = ({ text }: { text: string[] }) => (text.length ? <div className={s.words}>{text.map((x, i) => <p key={i}>{x}</p>)}</div> : null)

/** For the printer. Every paper begins on a page of its own. */
const ToPrint = ({ sheets }: { sheets: readonly Sheet[] }) =>
  createPortal(
    // Without anybody who prints it, it is not heard either.
    <div data-paper="" aria-hidden="true" className={s.paper}>
      {sheets.map((x, i) => (
        <OnPaper key={i} sheet={x} />
      ))}
    </div>,
    document.body,
  )

/** The paper that was printed last stays until the printer is done with it. Two at once would both be printed. */
let gone: (() => void) | null = null
/** Prints as soon as the papers are there. Safari and Chrome both take the page as it is at that moment. */
export function usePrint(sheets: readonly Sheet[], onDone?: () => void) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!on) return
    const t = setTimeout(() => {
      printIt(sheets.length > 1 ? `${sheets.length} papers, ${sheets[0]!.hotel.name}` : sheets[0]!.file, () => {
        setOn(false)
        onDone?.()
      })
    }, 30)
    return () => clearTimeout(t)
    // What is on the paper when it is pressed counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on])
  const print = () => {
    gone?.()
    gone = () => setOn(false)
    // Whoever closes the window of the printer without a word to the page can press again.
    setOn(false)
    setTimeout(() => setOn(true))
  }
  return { print, paper: on ? <ToPrint sheets={sheets} /> : null }
}

/** The papers of an answer: to look at one after the other, and to print them together. */
export function Papers({ asks }: { asks: readonly SheetAsk[] }) {
  const look = useLook()
  const sheets = useMemo(() => asks.flatMap(a => sheetOf(look, a) ?? []), [look, asks])
  const [at, setAt] = useState(0)
  const [all, setAll] = useState(false)
  const { print, paper } = usePrint(sheets)
  const view = useRef<HTMLDivElement>(null)
  /** There is more of it than can be seen. */
  const [long, setLong] = useState(false)
  useLayoutEffect(() => {
    const { scrollHeight = 0, clientHeight = 0 } = view.current ?? {}
    if (!all) setLong(scrollHeight > clientHeight + 4)
  }, [all, at, sheets])
  const sheet = sheets[Math.min(at, sheets.length - 1)]
  if (!sheet) return <p>This booking is not here any more.</p>
  return (
    <div className={s.papers}>
      <div ref={view} className={cx(s.view, (all || !long) && s.whole)} role="group" aria-label={`${sheet.title}, ${sheet.name}`}>
        <OnPaper sheet={sheet} />
      </div>
      <div className={s.acts}>
        <Button onClick={print}>{sheets.length > 1 ? `Print all ${sheets.length}` : 'Print or save as PDF'}</Button>
        {long && (
          <Button kind="bare" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Show less' : 'Show all of it'}
          </Button>
        )}
        {sheets.length > 1 && (
          <span className={s.turn}>
            <Button kind="bare" round aria-label="The one before" onClick={() => setAt((at + sheets.length - 1) % sheets.length)}>
              <Icon name="back" />
            </Button>
            <span role="status" className="small soft">
              {at + 1} of {count(sheets.length, 'paper')}
            </span>
            <Button kind="bare" round aria-label="The next one" onClick={() => setAt((at + 1) % sheets.length)}>
              <Icon name="next" />
            </Button>
          </span>
        )}
      </div>
      {paper}
    </div>
  )
}
