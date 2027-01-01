// Drawn on 20 pixels with one line of 1.5. A new one only where no word fits.
import { cx } from './cx'
import s from './icon.module.css'

const PATHS = {
  find: 'M3.5 8.8a5.3 5.3 0 1 0 10.6 0a5.3 5.3 0 1 0 -10.6 0M12.8 12.8l4 4',
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  close: 'm5 5 10 10M15 5 5 15',
  check: 'm4.6 10.6 3.6 3.6 7.2-8',
  send: 'M10 16V4.4M5 9.2l5-5 5 5',
  stop: 'M6 6h8v8H6z',
  speak: 'M10 2.6a2.6 2.6 0 0 1 2.6 2.6v3.8a2.6 2.6 0 0 1-5.2 0V5.2A2.6 2.6 0 0 1 10 2.6zM4.4 9.4a5.6 5.6 0 0 0 11.2 0M10 15v2.6',
  back: 'm12 4.6-5.4 5.4 5.4 5.4',
  next: 'm8 4.6 5.4 5.4L8 15.4',
  down: 'm4.8 7.6 5.2 5.2 5.2-5.2',
  up: 'm4.8 12.4 5.2-5.2 5.2 5.2',
  menu: 'M3.4 7.2h13.2M3.4 12.8h13.2',
  out: 'M7 5h8v8M15 5 5.4 14.6',
  clip: 'm14.9 9.2-5.3 5.3a3.1 3.1 0 0 1-4.4-4.4l6-6a2.1 2.1 0 0 1 3 3l-5.9 5.9a1 1 0 0 1-1.5-1.5l5.2-5.2',
  guest: 'M10 9.8a3.1 3.1 0 1 0 0-6.2a3.1 3.1 0 0 0 0 6.2M4.2 16.6a5.8 5.8 0 0 1 11.6 0',
  moon: 'M16.2 11.8A6.6 6.6 0 1 1 8.2 3.8a5.2 5.2 0 0 0 8 8z',
  day: 'M3.6 5h12.8v11.4H3.6zM3.6 8.8h12.8M7 3v3.4M13 3v3.4',
  page: 'M4.2 3.8h11.6v8L11.4 16.2H4.2zM15.8 11.8h-4.4v4.4',
  card: 'M3 5.2h14v9.6H3zM3 8.6h14M5.8 12h2.6',
  chat: 'M3.8 4.2h12.4v9H9.6L6.4 16v-2.8H3.8z',
  note: 'M10 3.2a6.8 6.8 0 1 0 0 13.6a6.8 6.8 0 0 0 0-13.6M10 9.4v3.8M10 6.7v.1',
} as const
export type IconName = keyof typeof PATHS

/** A picture beside words, or alone inside a button that has a name. It is never read aloud. */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={cx(s.icon, className)} viewBox="0 0 20 20" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

/** An open door and the light that falls out of it. Guest AI speaks with this, and with nothing else. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg className={cx(s.mark, className)} viewBox="0 0 22 22" aria-hidden="true">
      <path className={s.door} d="M4.4 13.6V2.4h8.8v11.2" />
      <path d="M3.55 15.4h10.5l5.6 4.8H8.7z" />
    </svg>
  )
}
