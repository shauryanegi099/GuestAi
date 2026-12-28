import type { ReactNode } from 'react'
import { Titled } from './titled'
import s from './door.module.css'

/** For pages that have nothing to show: the mark, drawn large. An open door, and in its light what happened and the way on. */
export function Door({ title, say, children }: { title: string; say: string; children: ReactNode }) {
  return (
    <main className={s.page}>
      <Titled title={title} />
      <div className={s.place}>
        <svg className={s.door} viewBox="0 0 120 150" aria-hidden="true">
          <path d="M4 150V4h112v146" />
        </svg>
        <div className={s.light} aria-hidden="true" />
        <div className={s.words}>
          <h1 className="answer">{title}</h1>
          <p className="say">{say}</p>
          <div className={s.acts}>{children}</div>
        </div>
      </div>
    </main>
  )
}
