'use client'
// The numbers stand on the rooms already. A room is pressed in the hotel or written into the field, and then gets another number or is no guest room at all.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Id } from '@/core/types'
import { count, list } from '@/core/words'
import { askedFor, fieldText } from '@/hotel/building/asked'
import { readList, type List } from '@/hotel/building/list'
import { numbersText } from '@/hotel/building/plan'
import { Numbers } from '@/hotel/building/questions'
import { useFinger } from '@/ui/phone'
import { Button } from '@/ui/button'
import { giveCursor } from '@/ui/press'
import { Field, TextArea } from '@/ui/field'
import { Fold } from '@/ui/fold'
import { show, still } from '@/ui/still'
import { Title } from '../public/entry'
import { broughtBack, inARow, inOrder, leftOut, numbered, withList, withoutList, type Draft, type Drawn, type DraftRoom } from './draft'
import type { QuestionProps } from './setup'
import s from './new.module.css'

export interface Chosen {
  rooms: DraftRoom[]
  /** What stands in the field. */
  text: string
  error: string | null
  /** "10-11" can be one room or two. */
  perhaps: string | null
  /** They have written the number of a room that is left out. */
  gone: DraftRoom | null
  answer(one: boolean): void
  write(text: string): void
  pick(rooms: readonly Id[]): void
  none(): void
}
export function useChosen(plan: Drawn, onChange: () => void): Chosen {
  /** ids: pressed in the hotel. Two rooms can have the same number for a while, so the text alone would not say which one. */
  const [now, setNow] = useState<{ text: string; ids: readonly Id[] | null; one: readonly string[]; two: readonly string[] }>({ text: '', ids: null, one: [], two: [] })
  const asked = useMemo(() => askedFor(plan, now.text, now.one, now.two), [plan, now])
  const pressed = now.ids && plan.rooms.filter(r => now.ids!.includes(r.id))
  const [strange] = asked.fresh
  const gone = (!pressed && strange && plan.out.find(r => r.number.toLowerCase() === strange.toLowerCase())) || null
  const set = (next: Partial<typeof now>) => {
    setNow({ ...now, ...next })
    onChange()
  }
  return {
    rooms: pressed ?? asked.rooms,
    text: pressed ? fieldText(pressed.map(r => r.number)) : now.text,
    error: pressed || gone ? null : asked.error || (strange && !asked.perhaps.length ? `There is no room ${strange} in the building.` : null),
    perhaps: pressed ? null : (asked.perhaps[0] ?? null),
    gone,
    answer: one => set(one ? { one: [...now.one, asked.perhaps[0]!] } : { two: [...now.two, asked.perhaps[0]!] }),
    write: text => set({ text, ids: null }),
    pick: ids => set({ ids: ids.length ? ids : null, text: '' }),
    none: () => setNow({ text: '', ids: null, one: [], two: [] }),
  }
}

export function Numbered({ draft, plan, change, wrong, chosen }: QuestionProps) {
  const { rooms, perhaps, gone } = chosen
  // A place that no line of their list has named was never a room to them.
  const named = useMemo(() => (draft.pasted.trim() ? new Set(readList(draft.pasted).rooms.map(r => r.number)) : null), [draft.pasted])
  const out = plan.out.filter(r => !named || named.has(r.number) || draft.own[r.id]?.number)
  const listed = Object.values(draft.own).flatMap(o => o.listed ?? [])
  const row = useMemo(() => inARow(plan.rooms), [plan])
  const finger = useFinger()
  /** The hotel as it was before somebody began to paste. */
  const [was, setWas] = useState<Draft | null>(null)
  const bringBack = (back: readonly DraftRoom[]) =>
    change(
      broughtBack(
        draft,
        back.map(r => r.id),
      ),
    )
  if (was)
    return (
      <Pasted
        was={was}
        draft={draft}
        change={change}
        onDone={() => {
          setWas(null)
          requestAnimationFrame(() => {
            giveCursor(document.getElementById('new-paste'))
            if (finger) document.querySelector('[data-question]')?.scrollTo(0, 0)
          })
        }}
      />
    )
  return (
    <>
      <Title below="They stand on the rooms already.">What are your room numbers?</Title>
      <Numbers answers={draft.answers} onChange={answers => change({ ...draft, answers })} own={listed.length ? { text: 'As in your list', numbers: listed.slice(0, 6) } : null} label="How are they counted?" building={plan.building} />
      <div className={s.group}>
        <Field
          id="new-which"
          data-later=""
          label="Is a room different?"
          autoComplete="off"
          spellCheck={false}
          placeholder={row.length ? `${row[2]}, or ${row[0]}-${row[3]}` : ''}
          value={chosen.text}
          onChange={chosen.write}
          hint="Press it in the hotel, or write its number. It can get another one, or be left out."
          error={wrong?.field === 'which' || wrong?.field === 'rooms' ? wrong.error : chosen.error}
          says={
            gone ? (
              <span className={s.ask}>
                {gone.number} is left out.
                <Button
                  size="low"
                  onClick={() => {
                    bringBack([gone])
                    giveCursor(document.getElementById('new-which'))
                  }}
                >
                  Bring it back
                </Button>
              </span>
            ) : perhaps && (
              <span className={s.ask}>
                Is {perhaps} one room or several?
                <Button size="low" onClick={() => chosen.answer(true)}>
                  One room
                </Button>
                <Button size="low" onClick={() => chosen.answer(false)}>
                  Several
                </Button>
              </span>
            )
          }
        />
        <Fold open={rooms.length > 0} back="new-which">
          {rooms.length > 0 && <Different key={rooms.length === 1 ? rooms[0]!.id : 'several'} rooms={rooms} draft={draft} plan={plan} change={change} chosen={chosen} />}
        </Fold>
        {out.length > 0 && (
          <p className={s.ask}>
            Left out: {numbersText(out.map(r => r.number))}.
            <Button
              size="low"
              onClick={() => {
                bringBack(out)
                giveCursor(document.getElementById('new-which'))
              }}
            >
              {out.length === 1 ? 'Bring it back' : 'Bring them back'}
            </Button>
          </p>
        )}
      </div>
      <Button
        id="new-paste"
        kind="bare"
        className={s.bare}
        onClick={() => {
          chosen.none()
          setWas(draft)
        }}
      >
        {draft.pasted ? 'Change your list' : 'Paste your own list'}
      </Button>
    </>
  )
}

function Different({ rooms, draft, plan, change, chosen }: Pick<QuestionProps, 'draft' | 'plan' | 'change' | 'chosen'> & { rooms: readonly DraftRoom[] }) {
  const [room] = rooms
  const finger = useFinger()
  const [typed, setTyped] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Returns whether the number is good. */
  const save = () => {
    if (typed === null || typed.trim() === room!.number) return true
    const r = numbered(draft, room!, typed)
    setError(r.ok ? null : r.error)
    if (!r.ok) return false
    // The room is still the chosen one, under its new number.
    chosen.pick([room!.id])
    change(r.value)
    setTyped(null)
    return true
  }
  const next = useMemo(() => (all => all[all.findIndex(r => r.id === room!.id) + 1])(inOrder(plan.rooms)), [plan, room])
  // On a phone it may open below what is seen. It has its place as soon as it is open.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!finger) return
    const timer = setTimeout(() => show(box.current), still() ? 0 : 360)
    return () => clearTimeout(timer)
  }, [finger])
  return (
    <div ref={box} className={s.different}>
      {rooms.length === 1 && (
        <Field
          className={s.short}
          label="Its number"
          autoComplete="off"
          spellCheck={false}
          anew
          data-its=""
          enterKeyHint={next ? 'next' : 'done'}
          // On a phone the keys stay when they are there already, and do not come up by themselves.
          autoFocus={finger ? !!document.activeElement?.closest('[data-its]') : !document.activeElement?.closest('#new-which')}
          value={typed ?? room!.number}
          onChange={text => {
            setTyped(text)
            setError(null)
          }}
          onBlur={save}
          onKeyDown={e => {
            if (e.key !== 'Enter') return
            // A whole floor is numbered with nothing but the number keys and Enter.
            e.preventDefault()
            if (save() && next) chosen.pick([next.id])
          }}
          error={error}
          hint={next && !finger ? 'Enter goes on to the next room.' : undefined}
        />
      )}
      <Button
        size="low"
        kind={rooms.length === 1 ? 'bare' : 'quiet'}
        onClick={() => {
          change(
            leftOut(
              draft,
              rooms.map(r => r.id),
            ),
          )
          chosen.none()
        }}
      >
        {rooms.length === 1 ? 'Leave it out' : `Leave out ${numbersText(rooms.map(r => r.number))}`}
      </Button>
    </div>
  )
}

/** The hotel follows the list with every line. */
function Pasted({ was, draft, change, onDone }: { was: Draft; draft: Draft; change(next: Draft): void; onDone(): void }) {
  const list = useMemo(() => readList(draft.pasted), [draft.pasted])
  const placed = useMemo(() => (draft.pasted.trim() ? withList(was, list) : null), [was, list, draft.pasted])
  const write = (pasted: string) => {
    const r = pasted.trim() ? withList(was, readList(pasted)) : null
    change({ ...(r?.ok ? r.value : was), pasted })
  }
  return (
    <>
      <Title below="From a table or an email, with the kinds and prices if you have them.">Paste your list</Title>
      <TextArea
        autoFocus
        label="One room on each line"
        placeholder={'101 King\n102 King\n103 Two queens, 120'}
        spellCheck={false}
        least={7}
        most={12}
        value={draft.pasted}
        onChange={write}
        error={placed && !placed.ok ? placed.error : null}
        says={placed?.ok && foundIn(list)}
      />
      <div className={s.ask}>
        <Button onClick={onDone}>Done</Button>
        {(draft.pasted || was.pasted) && (
          <Button
            kind="bare"
            onClick={() => {
              change(was.pasted ? withoutList(was) : was)
              onDone()
            }}
          >
            Take the list out again
          </Button>
        )}
      </div>
    </>
  )
}
/** "42 rooms and 3 kinds. One line was not clear: "ask Maria"." */
function foundIn({ rooms, kinds, unclear }: List): string {
  const lines = unclear.slice(0, 3).map(l => `"${l.length > 40 ? `${l.slice(0, 40).trim()}...` : l}"`)
  const odd = unclear.length && `${unclear.length === 1 ? 'One line was' : `${unclear.length} lines were`} not clear: ${list([...lines, ...(unclear.length > 3 ? [`${unclear.length - 3} more`] : [])])}.`
  return [`${list([count(rooms.length, 'room'), ...(kinds.length ? [count(kinds.length, 'kind')] : [])])}.`, odd].filter(Boolean).join(' ')
}
