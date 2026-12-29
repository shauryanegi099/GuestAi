'use client'
// What somebody is asked about a building. The large hotel beside it answers at once.
import { useId, useMemo, useState } from 'react'
import { FORMS, MOST_FLOORS, placesOf, SHARED_PARTS, type Building, type Form, type NumberStyle } from '@/core/building'
import { knownAs } from '@/core/known'
import { readCount } from '@/core/read'
import { CountField } from '@/ui/amount'
import { Checks, Choice } from '@/ui/choice'
import { cx } from '@/ui/cx'
import { drawingOf, sampleOf, type Drawing } from './drawing'
import { FORM_NAMES, MOST_ON_FLOOR, PART_NAMES, STYLES, type Answers } from './plan'
import s from './building.module.css'

export interface AsksProps {
  answers: Answers
  onChange(next: Answers): void
}

/** A building on paper. */
export function Model({ of, className = s.model }: { of: Drawing; className?: string }) {
  return (
    <svg viewBox={of.box.join(' ')} className={cx(s.paper, className)} aria-hidden="true">
      {of.faces.map((f, i) => (
        <path key={i} d={f.d} className={s[f.tone]} />
      ))}
    </svg>
  )
}

/** Five small white models, and the drawing of this very hotel if it has one. */
export function Shapes({ answers, onChange, own, ownName = FORM_NAMES.own, label, quiet }: AsksProps & { own?: Building | null; ownName?: string; label: string; quiet?: boolean }) {
  const id = useId()
  const forms: (Form | 'own')[] = own ? ['own', ...FORMS] : [...FORMS]
  return (
    <div>
      <p id={id} className={quiet ? 'sr' : s.label}>
        {label}
      </p>
      <div role="radiogroup" aria-labelledby={id} className={cx(s.shapes, own && s.six)}>
        {forms.map(form => (
          <label key={form} className={s.shape}>
            <input type="radio" name={id} checked={answers.form === form} onChange={() => onChange({ ...answers, form })} />
            <i />
            <Model of={form === 'own' ? drawingOf(own!) : sampleOf(form)} />
            <span data-text={form === 'own' ? ownName : FORM_NAMES[form]}>{form === 'own' ? ownName : FORM_NAMES[form]}</span>
          </label>
        ))}
      </div>
      {own && answers.form === 'own' && knownAs(own) && (
        <a className={s.credit} href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank">
          Building outline © OpenStreetMap contributors
        </a>
      )}
    </div>
  )
}

/** A number that changes the building with every digit that makes sense. What does not is only told, never corrected. */
function Count({ label, value, max, what, onChange, autoFocus }: { label: string; value: number; max: number; what: string; onChange(n: number): void; autoFocus?: boolean }) {
  const [typed, setTyped] = useState<string | null>(null)
  const [told, setTold] = useState(false)
  const read = readCount(typed ?? String(value), 1, max, what)
  return (
    <CountField
      label={label}
      min={1}
      max={max}
      what={what}
      autoFocus={autoFocus}
      value={read.ok && read.value !== value ? String(value) : (typed ?? String(value))}
      onChange={text => {
        const next = readCount(text, 1, max, what)
        setTyped(text)
        // "0" on the way to nothing is wrong at once, an empty field only when they leave it.
        setTold(!next.ok && text.trim() !== '')
        if (next.ok) onChange(next.value)
      }}
      onBlur={() => (read.ok ? setTyped(null) : setTold(true))}
      error={told && !read.ok ? read.error : null}
    />
  )
}
export function Size({ answers, onChange, autoFocus }: AsksProps & { autoFocus?: boolean }) {
  return (
    <div className={s.size}>
      <Count label="Floors with rooms" what="Floors" value={answers.floors} max={MOST_FLOORS} autoFocus={autoFocus} onChange={floors => onChange({ ...answers, floors })} />
      <Count label="Rooms on each floor" what="Rooms on each floor" value={answers.perFloor} max={MOST_ON_FLOOR} onChange={perFloor => onChange({ ...answers, perFloor })} />
    </div>
  )
}

export function Roofs({ answers, onChange }: AsksProps) {
  return <Choice kind="pills" label="The roof" options={[{ key: 'pitched', text: 'Pitched' }, { key: 'flat', text: 'Flat' }]} value={answers.roof} onChange={roof => onChange({ ...answers, roof })} />
}
export function Parts({ answers, onChange, label }: AsksProps & { label: string }) {
  return <Checks className={s.parts} label={label} options={SHARED_PARTS.map(key => ({ key, text: PART_NAMES[key] }))} value={answers.shared} onChange={shared => onChange({ ...answers, shared })} />
}

/** Six rooms on both sides of a corridor. */
const WAYS: Record<NumberStyle, readonly number[]> = { sides: [2, 4, 6, 1, 3, 5], order: [6, 5, 4, 1, 2, 3] }
/** own: how the numbers are called that follow none of the usual ways, if the hotel has some, and the first of them. */
export function Numbers({ answers, onChange, own, label, building }: AsksProps & { own?: { text: string; numbers: readonly string[] } | null; label: string; building: Building }) {
  const id = useId()
  const { numbers } = answers
  const lowest = numbers?.lowest ?? 1
  // With rooms on one side only there is nothing to choose.
  const facing = useMemo(() => placesOf(building).some(p => p.along !== p.paired), [building])
  const now = numbers ? (facing ? numbers.style : 'order') : 'own'
  const ways = [
    ...(own ? [{ key: 'own' as const, text: own.text, six: own.numbers }] : []),
    ...STYLES.filter(({ key }) => facing || key === 'order').map(({ key, text }) => ({ key, text, six: WAYS[key].map(n => `${lowest}0${n}`) })),
  ]
  return (
    <div className={s.numbers}>
      {ways.length > 1 && (
        <div>
          <p id={id} className={s.label}>
            {label}
          </p>
          <div role="radiogroup" aria-labelledby={id} className={s.ways}>
            {ways.map(({ key, text, six }) => (
              <label key={key} className={s.shape}>
                <input type="radio" name={id} checked={now === key} onChange={() => onChange({ ...answers, numbers: key === 'own' ? null : { style: key, lowest } })} />
                <i />
                <b className={s.corridor} aria-hidden="true">
                  {six.slice(0, 6).map((n, i) => (
                    <u key={i}>{n}</u>
                  ))}
                </b>
                <span data-text={text}>{text}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {numbers && (
        <Choice
          kind="pills"
          label="The lowest floor begins with"
          options={[{ key: '1', text: '101' }, { key: '0', text: '001' }]}
          value={String(lowest)}
          onChange={key => onChange({ ...answers, numbers: { ...numbers, lowest: key === '0' ? 0 : 1 } })}
        />
      )}
    </div>
  )
}
