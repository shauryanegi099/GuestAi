'use client'
// One of a few, several of a list, on or off. Real radio buttons and checkboxes underneath, so the keys work as everywhere, and the words are part of the button.
import { useId, useRef, useState, type ReactNode } from 'react'
import { cx } from './cx'
import { Around, groupBy, type AroundProps } from './field'
import { Icon } from './icon'
import { Note } from './note'
import { UNSEEN } from './press'
import s from './choice.module.css'

interface Words {
  text: string
  /** A second line in small letters. */
  second?: ReactNode
  /** It cannot be chosen now, and this is the reason. It is said, never only grey. */
  why?: string | null
}
export interface Option<K extends string> extends Words {
  key: K
}

interface ItemProps extends Words {
  kind: 'round' | 'square' | 'switch' | 'pill'
  name?: string
  /** The words are only heard, because something beside it already says them. */
  quiet?: boolean
  on: boolean
  onPick(on: boolean): void
}
function Item({ kind, name, quiet, text, second, why, on, onPick }: ItemProps) {
  const own = useRef<HTMLLabelElement>(null)
  const [told, setTold] = useState(false)
  const pill = kind === 'pill'
  return (
    <label ref={own} className={cx(s.item, s[kind], !!why && s.dead)}>
      <input
        type={name ? 'radio' : 'checkbox'}
        role={kind === 'switch' ? 'switch' : undefined}
        name={name}
        checked={on}
        aria-disabled={why ? true : undefined}
        onChange={e => {
          // Safari leaves the cursor where it was. The arrows would do nothing, and a phone would keep its keyboard open.
          if (document.activeElement !== e.target) e.target.focus(UNSEEN)
          if (why) setTold(true)
          else onPick(e.target.checked)
        }}
      />
      {!pill && <span className={s.mark}>{kind === 'square' && <Icon name="check" />}</span>}
      <span className={cx(s.words, quiet && 'sr')} data-text={pill ? text : undefined}>
        {text}
        {pill ? (
          <span className="sr">{why && `. ${why}`}</span>
        ) : (
          (why || second) && (
            <>
              {' '}
              <span className={s.second}>{why || second}</span>
            </>
          )
        )}
      </span>
      {/* Lines say the reason in their second line already. */}
      {pill && why && told && <Note of={own} text={why} onClose={() => setTold(false)} />}
    </label>
  )
}

export interface ChoiceProps<K extends string> extends AroundProps {
  options: readonly Option<K>[]
  value: K | null
  onChange(key: K): void
  /** lines: one below the other, with a round mark. pills: a few short words in a row. */
  kind?: 'lines' | 'pills'
}
/** One of up to about five, all of them visible. For more there is Pick. */
export function Choice<K extends string>({ options, value, onChange, kind = 'lines', ...around }: ChoiceProps<K>) {
  const id = useId()
  return (
    <Around {...around} id={id} group>
      <div role="radiogroup" {...groupBy(id, around)} className={s[kind]}>
        {options.map(({ key, ...words }) => (
          <Item key={key} {...words} kind={kind === 'pills' ? 'pill' : 'round'} name={id} on={key === value} onPick={() => onChange(key)} />
        ))}
      </div>
    </Around>
  )
}

export interface ChecksProps<K extends string> extends AroundProps {
  options: readonly Option<K>[]
  value: readonly K[]
  /** The chosen ones, in the order of the options. */
  onChange(keys: K[]): void
}
/** Several of a list. */
export function Checks<K extends string>({ options, value, onChange, ...around }: ChecksProps<K>) {
  const id = useId()
  return (
    <Around {...around} id={id} group>
      <div role="group" {...groupBy(id, around)} aria-invalid={undefined} className={s.lines}>
        {options.map(({ key, ...words }) => (
          <Item key={key} {...words} kind="square" on={value.includes(key)} onPick={on => onChange(options.map(o => o.key).filter(k => (k === key ? on : value.includes(k))))} />
        ))}
      </div>
    </Around>
  )
}

export interface OnOffProps extends Words {
  quiet?: boolean
  on: boolean
  onChange(on: boolean): void
}
/** One thing that is so or not so. */
export const Check = ({ onChange, ...rest }: OnOffProps) => <Item {...rest} kind="square" onPick={onChange} />
/** Something that is on or off, and works at once. */
export const Switch = ({ onChange, ...rest }: OnOffProps) => <Item {...rest} kind="switch" onPick={onChange} />
