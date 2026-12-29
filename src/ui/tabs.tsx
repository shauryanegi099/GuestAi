'use client'
import type { KeyboardEvent } from 'react'
import { cx } from './cx'
import s from './tabs.module.css'

export interface Tab<K extends string> {
  key: K
  text: string
  count?: number
}
/** Words in a row, one of them the current one. They choose what a list shows. The panel they control has the id `${id}-panel`. */
export function Tabs<K extends string>({ id, label, tabs, value, onChange, tall, className }: { id: string; label: string; tabs: readonly Tab<K>[]; value: K; onChange(key: K): void; /** The numbers stand large above the words. */ tall?: boolean; className?: string }) {
  const move = (e: KeyboardEvent) => {
    const at = tabs.findIndex(t => t.key === value)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (to === undefined || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault()
    const next = tabs[(to + tabs.length) % tabs.length]!
    onChange(next.key)
    document.getElementById(`${id}-${next.key}`)?.focus()
  }
  return (
    <div role="tablist" aria-label={label} className={cx(s.tabs, tall && s.tall, className)} onKeyDown={move}>
      {tabs.map(t => (
        <button key={t.key} id={`${id}-${t.key}`} type="button" role="tab" aria-selected={t.key === value} aria-controls={`${id}-panel`} tabIndex={t.key === value ? 0 : -1} onClick={() => onChange(t.key)}>
          {/* The heavier word is as wide as the lighter one, so that nothing moves when another one is chosen. */}
          <span data-text={t.text}>{t.text}</span>
          {t.count !== undefined && (tall ? <b> {t.count}</b> : ` ${t.count}`)}
        </button>
      ))}
    </div>
  )
}
