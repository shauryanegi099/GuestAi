'use client'
import { sayTime } from '@/core/days'
import { step } from '@/core/jobs'
import type { Look } from '@/core/look'
import { readText } from '@/core/read'
import type { Booking } from '@/core/types'
import { TextArea } from '@/ui/field'
import { Acts } from '@/ui/say'
import { useTyped } from '@/ui/typed'
import { useKept, useLook } from '../../app'
import { Act } from '../../parts/act'
import { notesOf } from './lines'
import s from './booking.module.css'

const LONGEST = 500

/** "today at 9:12 am", "on Wed 23 Dec at 4:00 pm" */
export function moment(l: Look, at: number): string {
  const { day, minutes } = l.clock(at)
  return `${day === l.today ? 'today' : `on ${l.day(day)}`} at ${sayTime(minutes)}`
}

/** What colleagues should know about this stay. */
export function Notes({ b }: { b: Booking }) {
  const look = useLook()
  const [kept, keep] = useKept(`note ${b.id}`, '')
  const text = useTyped(kept, t => readText(t, LONGEST, 'The note'))
  const list = notesOf(look, b)
  if (look.guest(b).forgotten) return <p className="soft">The notes were removed with the personal details.</p>
  return (
    <div data-note="">
      <TextArea
        label={list.length ? 'Another note' : 'No notes yet. Staff see these, guests never do.'}
        letters={LONGEST}
        least={2}
        {...text.bind}
        onChange={next => {
          text.set(next)
          keep(next)
        }}
        onKeyDown={e => {
          if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return
          e.preventDefault()
          e.stopPropagation()
          e.currentTarget.closest('[data-note]')?.querySelector('button')?.click()
        }}
      />
      <Acts>
        <Act steps={() => [step('note', { booking: b.id, text: text.text })]} ready={text.show} onDone={() => (text.reset(''), keep(''))}>
          Save the note
        </Act>
      </Acts>
      {list.length > 0 && (
        <ul className={s.said}>
          {list.map(n => (
            <li key={n.id}>
              <p className={s.whole}>{n.text}</p>
              <p className="small soft">
                {n.by}, {moment(look, n.at)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
