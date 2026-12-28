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
