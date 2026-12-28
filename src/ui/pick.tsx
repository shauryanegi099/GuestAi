'use client'
// One of a longer list, such as a country, a time zone or a room. It looks like a field, and typing finds.
// The list is our own: the one of React Aria sends copies of keys and of the focus around, and browsers act on them. Firefox marks the typed text again, so the next letter wipes it out, and WebKit goes back to the last page on Backspace.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type MouseEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { Popover as Float } from 'react-aria-components/Popover'
import { count, searchKey } from '@/core/words'
import { useAuto } from './auto'
import { cx } from './cx'
import { Around, Box, inputClass, labelOf, ring, saidBy, whole, type AroundProps } from './field'
import { find, type Group, type Option } from './find'
import { leaving, PopoverOf, Sheet } from './float'
import { Icon } from './icon'
import { useFinger, usePhone } from './phone'
import { giveCursor, useFresh } from './press'
import float from './float.module.css'
import lit from './lit.module.css'
import s from './pick.module.css'

export type { Option } from './find'

export interface PickProps<K extends string> extends Omit<AroundProps, 'label' | 'says'> {
  label: string
  options: readonly Option<K>[]
  value: K | null
  onChange(key: K): void
  /** Stands there while nothing is chosen. */
  placeholder?: string
  id?: string
  autoFocus?: boolean
  /** The list is open from the beginning, because a press on something else has asked for it. */
  opened?: boolean
}
/** So many are seen at one glance. Where a finger opens the list, more have a field to find them. */
const FEW = 8
const lineOf = (list: string, key: string) => `${list}-${key.replaceAll(' ', '_')}`

export function Pick<K extends string>({ options, value, onChange, placeholder = 'Choose', id: given, autoFocus, opened = false, ...around }: PickProps<K>) {
  const phone = usePhone()
  const finger = useFinger()
  const made = useId()
  const id = given ?? made
  const lines = useId()
  const auto = useAuto(id, autoFocus || opened)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(opened)
  const tooSoon = useFresh(String(open))
  /** null: nothing was typed since it opened, so everything is there. */
  const [typed, setTyped] = useState<string | null>(null)
  /** Where the keys or the pointer went. */
  const [at, setAt] = useState<K | null>(null)
  /** Chosen in a sheet a moment ago. The page does not know it yet. */
  const [taken, setTaken] = useState<K | null>(null)

  const few = options.length <= FEW
  const inField = !phone && !finger
  const groups = find(options, typed ?? '')
  const rows = groups.flatMap(g => g.options)
  const chosen = options.find(o => o.key === (taken ?? value))
  /** The marked line: Enter takes it. Before anybody moves, it is the best one, or the one that is chosen. */
  const mark = at ?? (typed ? rows[0]?.key : finger ? null : (value ?? (few && !inField ? rows[0]?.key : null))) ?? null

  const show = (on: boolean) => {
    setOpen(on)
    // Not when it closes: while the list leaves, it stays as it was.
    if (!on) return
    setTyped(null)
    setAt(null)
  }
  const take = (key: K) => {
    if (taken !== null) return
    const tell = () => key !== value && onChange(key)
    if (inField) {
      tell()
      return show(false)
    }
    // In a sheet they see the mark on their line before it leaves. The page hears of it when the cursor is back in the field: if it takes the field away then, it knows where to go on.
    setTaken(key)
    requestAnimationFrame(() => {
      flushSync(() => show(false))
      setTaken(null)
      tell()
    })
  }
  const type = (text: string) => {
    setOpen(true)
    setTyped(text)
    setAt(null)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    // An input method is at work, or the keys belong to the page.
    if (e.nativeEvent.isComposing || e.metaKey || e.ctrlKey) return
    const i = rows.findIndex(o => o.key === (mark ?? value))
    const to = { ArrowDown: i + 1, ArrowUp: i < 0 ? rows.length - 1 : i - 1, PageDown: i + FEW, PageUp: i - FEW, Home: 0, End: rows.length - 1 }[e.key]
    if (!open) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      show(true)
    } else if (to !== undefined) {
      const next = rows[Math.max(0, Math.min(to, rows.length - 1))]
      if (next) {
        setAt(next.key)
        reveal(list.current, document.getElementById(lineOf(lines, next.key)))
      }
    } else if (e.key === 'Escape') show(false)
    else if (e.key === 'Tab') {
      // Going on takes the marked one along.
      if (mark !== null && inField) take(mark)
      return
    } else if (e.key === 'Enter' || (e.key === ' ' && e.target === list.current)) {
      if (mark !== null) take(mark)
      else if (!typed) show(false)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  const leave = () => {
    // They typed its whole name, or so much that only one is left. That is what they meant.
    const sure = open && typed ? (rows.length === 1 ? rows[0] : rows.find(o => searchKey(o.text) === searchKey(typed))) : undefined
    if (sure) take(sure.key)
    else show(false)
  }
  /** React Aria wants to close it with everything that scrolls, also with the last bit of a movement that ended before the press. It stays as long as it touches its field. */
  const scrolled = () => {
    const [field, found] = [box.current, list.current].map(e => e?.getBoundingClientRect())
    if (!field || !found || Math.abs(Math.max(found.top - field.bottom, field.top - found.bottom)) > 24) show(false)
  }
  // When it closes, what is chosen is marked in the field, so typing takes its place.
  useLayoutEffect(() => {
    const field = document.getElementById(id)
    if (!open && field === document.activeElement && field instanceof HTMLInputElement) field.select()
  }, [open, id])
  const was = useRef(open)
  useEffect(() => {
    // Not earlier: React Aria lets nobody into the page until its own effects have run.
    if (was.current && !open && !inField) giveCursor(document.getElementById(id))
    was.current = open
  }, [open, inField, id])

  const field: ComponentProps<'input'> = {
    role: 'combobox',
    'aria-expanded': open && rows.length > 0,
    'aria-controls': open && rows.length > 0 ? lines : undefined,
    'aria-autocomplete': 'list',
    'aria-activedescendant': open && mark !== null ? lineOf(lines, mark) : undefined,
    autoComplete: 'off',
    autoCorrect: 'off',
    spellCheck: false,
    onChange: e => type(e.target.value),
    onKeyDown,
  }
  const found = <List ref={list} id={lines} label={around.label} groups={groups} typed={typed} value={taken ?? value} mark={mark} onMark={key => setAt(key)} onTake={take} onKeyDown={few && !inField ? onKeyDown : undefined} />
  const heard = (
    <span className="sr" role="status">
      {open && typed && rows.length > 0 && count(rows.length, 'match', 'matches')}
    </span>
  )

  if (!inField) {
    const inside = (
      <>
        {!few && (
          <div className={s.find}>
            <Box start={<Icon name="find" />}>
              <input {...field} className={inputClass} value={typed ?? ''} aria-label="Find" placeholder="Find" enterKeyHint="done" data-go={finger ? undefined : ''} />
              {ring}
            </Box>
            {heard}
          </div>
        )}
        {found}
      </>
    )
    return (
      <Around id={id} {...around}>
        <div ref={box}>
          <Box end={<Icon name="down" />}>
            <button
              id={id}
              type="button"
              className={cx(inputClass, s.closed, !chosen && s.none)}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-labelledby={`${labelOf(id)} ${id}`}
              aria-describedby={saidBy(id, around)}
              onClick={e => {
                // Safari does not give the cursor to a button that is pressed, and it has to come back here.
                e.currentTarget.focus()
                show(true)
              }}
            >
              {chosen?.text ?? placeholder}
            </button>
            {ring}
          </Box>
        </div>
        {phone ? (
          <Sheet open={open} onOpen={show} title={around.label} fill={!few}>
            {inside}
          </Sheet>
        ) : (
          <PopoverOf of={box} label={around.label} place="bottom start" open={open} onOpen={show}>
            <div className={s.beside}>{inside}</div>
          </PopoverOf>
        )}
      </Around>
    )
  }

  // While the list is closed, a press opens it and marks the text, so that typing takes its place. Left to itself, the browser would put the cursor between the letters, even after the click.
  const down = (e: MouseEvent<HTMLInputElement>) => {
    if (open || e.button !== 0) return
    e.preventDefault()
    e.currentTarget.focus()
  }
  const press = (e: MouseEvent<HTMLInputElement>) => {
    if (open) return
    show(true)
    e.currentTarget.select()
  }
  return (
    <Around id={id} {...around}>
      <div ref={box}>
        <Box
          end={
            <button type="button" tabIndex={-1} className={s.toggle} aria-hidden="true" onMouseDown={e => e.preventDefault()} onClick={() => (document.getElementById(id)?.focus(), tooSoon() || show(!open))}>
              <Icon name="down" />
            </button>
          }
        >
          <input {...field} {...auto} id={id} className={cx(inputClass, s.input)} value={(open ? typed : null) ?? chosen?.text ?? ''} placeholder={placeholder} aria-describedby={saidBy(id, around)} aria-invalid={around.error ? true : undefined} onFocus={whole.onFocus} onMouseDown={down} onClick={press} onBlur={leave} />
          {ring}
        </Box>
        {heard}
      </div>
      {/* A press on it leaves the cursor in the field. */}
      <Float render={leaving} className={cx(lit.light, float.float, s.float)} triggerRef={box} isOpen={open} onOpenChange={scrolled} isNonModal placement="bottom start" offset={6} crossOffset={-8} containerPadding={12} maxHeight={336} onMouseDown={e => e.preventDefault()}>
        {found}
      </Float>
    </Around>
  )
}

/** Only the list moves, never what is around it. One line more stays in sight, so that they see that it goes on. */
function reveal(list: HTMLElement | null, line: HTMLElement | null) {
  if (!list || !line) return
  const more = 48
  list.scrollTop = Math.max(line.offsetTop + line.offsetHeight + more - list.clientHeight, Math.min(list.scrollTop, line.offsetTop - more))
}

interface ListProps<K extends string> {
  ref: RefObject<HTMLDivElement | null>
  id: string
  label: string
  groups: Group<Option<K>>[]
  typed: string | null
  value: K | null
  mark: K | null
  onMark(key: K): void
  onTake(key: K): void
  /** Only if no field has the cursor: then the list itself has it. */
  onKeyDown?(e: KeyboardEvent): void
}
function List<K extends string>({ ref, id, label, groups, typed, value, mark, onMark, onTake, onKeyDown }: ListProps<K>) {
  const pointer = useRef('')
  // It opens with the chosen one in the middle. With every letter it begins at the top again, where the best one is.
  useLayoutEffect(() => {
    const list = ref.current
    const chosen = typed === null ? list?.querySelector<HTMLElement>('[aria-selected=true]') : null
    if (list) list.scrollTop = chosen ? chosen.offsetTop - (list.clientHeight - chosen.offsetHeight) / 2 : 0
  }, [typed, ref])

  if (groups.length === 0) return <p className={s.nothing}>{typed ? `Nothing found for "${typed.trim()}".` : 'There is nothing to choose from.'}</p>
  const keyAt = (e: MouseEvent) => (e.target as Element).closest<HTMLElement>('[role=option]')?.dataset.key as K | undefined
  const row = (o: Option<K>) => <Row key={o.key} id={lineOf(id, o.key)} option={o} chosen={o.key === value} marked={o.key === mark} />
  return (
    <div
      ref={ref}
      id={id}
      role="listbox"
      aria-label={label}
      className={s.list}
      tabIndex={onKeyDown ? 0 : -1}
      data-go={onKeyDown ? '' : undefined}
      aria-activedescendant={onKeyDown && mark !== null ? lineOf(id, mark) : undefined}
      onKeyDown={onKeyDown}
      onMouseMove={e => {
        // Browsers send this also when the list moves under a pointer that lies still.
        const place = `${e.screenX} ${e.screenY}`
        const key = keyAt(e)
        if (pointer.current && pointer.current !== place && key !== undefined && key !== mark) onMark(key)
        pointer.current = place
      }}
      onClick={e => {
        const key = keyAt(e)
        if (key !== undefined) onTake(key)
      }}
    >
      {groups.map((g, i) =>
        g.name === null ? (
          g.options.map(row)
        ) : (
          <div key={g.name} role="group" aria-labelledby={`${id}-group-${i}`}>
            <div id={`${id}-group-${i}`} role="presentation" className={s.group}>
              {g.name}
            </div>
            {g.options.map(row)}
          </div>
        ),
      )}
    </div>
  )
}
function Row({ id, option, chosen, marked }: { id: string; option: Option; chosen: boolean; marked: boolean }) {
  return (
    <div id={id} role="option" aria-selected={chosen} data-key={option.key} data-marked={marked || undefined} className={s.row}>
      <span className={s.text}>
        {option.text}
        {option.second && <span className={s.second}>{option.second}</span>}
      </span>
      {chosen && <Icon name="check" />}
    </div>
  )
}
