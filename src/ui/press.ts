// The second press of a double click lands on whatever lies there by then, and a second Enter on whatever has the cursor by then. If the first one closed a list, moved a line or answered a question, nobody hears of the second. A button that is still there but means something else now asks useFresh.
import { useLayoutEffect, useRef } from 'react'
import { show } from './still'

const TOO_SOON = 400
/** The second press of a double click is where the first one was. Somebody quick, who presses something else next, is not one of them. */
const NEAR = 24
/** It was pressed and not reached with the keyboard, so no ring. */
export const UNSEEN: FocusOptions = { focusVisible: false }

interface Press {
  at: number
  x: number
  y: number
  /** With the keyboard. */
  key: boolean
  /** What lay under the pointer when it went down: the click itself names something else if a list has opened since. With the keyboard, what had the cursor. */
  on: Element | null
}
let last: Press | null = null
let before: Press | null = null
const double = (a: Press, b: Press) => b.at - a.at < TOO_SOON && (a.key || b.key ? a.key === b.key : Math.hypot(a.x - b.x, a.y - b.y) < NEAR)

/** The last thing they touched was a key. */
let keys = false

if (typeof document !== 'undefined') {
  let on: Element | null = null
  let stray = false
  let strayKey = false
  /** Since the last press they went on by themselves, with Tab for example. So the next one is meant, however quick it is. */
  let moved = false
  // The clock of the event knows when somebody pressed, also when the computer was busy then. In WebKit under test it counts from another day.
  const timeOf = (e: Event) => Math.min(e.timeStamp, performance.now())
  const press = (e: MouseEvent, key: boolean): Press => ({ at: timeOf(e), x: e.clientX, y: e.clientY, key, on: key ? document.activeElement : on })
  const stop = (e: Event) => {
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  const drop = (e: Event) => stray && stop(e)
  const down = (e: PointerEvent) => {
    keys = false
    const target = e.target instanceof Element ? e.target : null
    const first = last?.key ? null : last?.on
    stray = !!last && !!first && double(last, press(e, false)) && !first.contains(target) && !first.contains(document.elementFromPoint(last.x, last.y))
    if (!stray) on = target?.closest('button, a, label, input, textarea, [role=option], [role^=menuitem]') ?? target
    drop(e)
  }
  const click = (e: MouseEvent) => {
    const key = e.detail === 0
    if (!key) drop(e)
    before = moved ? null : last
    last = press(e, key)
    moved = false
  }
  /** Enter in a field presses nothing itself, but a moment later the cursor may be on the next button. */
  let answered: { at: number; on: Element } | null = null
  /** What had the cursor when the key went down, and when it did so for the first time: a key that is held down goes down again and again. */
  let below: Element | null = null
  let began: Element | null = null
  const enter = (e: KeyboardEvent) => {
    const presses = e.key === 'Enter' || e.key === ' '
    if (e.type === 'keydown') below = document.activeElement
    if (e.type === 'keydown' && !e.repeat) {
      keys = true
      began = below
      const now = below
      const field = !!now?.matches('input, textarea')
      const left = (first: { at: number; on: Element | null } | null) => !!first?.on && timeOf(e) - first.at < TOO_SOON && !first.on.contains(now)
      // From field to field everybody may be as quick as they like.
      strayKey = presses && ((!moved && !!last?.key && left(last)) || (!field && left(answered)))
      moved ||= !presses
      if (!strayKey) answered = field && e.key === 'Enter' ? { at: timeOf(e), on: now! } : null
    }
    // A key that is held down presses once, and never what has the cursor since. Only in a long text it makes one new line after the other.
    if (presses && (strayKey || (e.repeat && (below !== began || (e.key === 'Enter' && !below?.matches('textarea')))))) stop(e)
  }
  /** If the cursor moves on while the key goes down, a browser would press the new button with the same key. */
  const rest = (e: KeyboardEvent) => e.key === 'Enter' && !below?.contains(document.activeElement) && stop(e)
  addEventListener('keypress', rest, true)
  addEventListener('keydown', enter, true)
  addEventListener('keyup', enter, true)
  addEventListener('pointerdown', down, true)
  for (const type of ['mousedown', 'pointerup', 'mouseup']) addEventListener(type, drop, true)
  addEventListener('click', click, true)
}

/** Safari gives the cursor not to a button that is pressed, but to the page or the dialog around it. Then Escape reaches nobody, and what opens does not know where to return the cursor to. */
export function takeCursor(button: HTMLElement) {
  const at = document.activeElement
  if (at !== button && at?.contains(button)) button.focus(UNSEEN)
}

/** For a cursor that moves without being asked to. Safari would show a ring also to somebody who uses a mouse. */
export function giveCursor(to: HTMLElement | null) {
  to?.focus({ preventScroll: true, ...(!keys && UNSEEN) })
  show(to)
}

/**
 * meaning: what the button does now, for example its words. The answer says whether the press that arrives now was meant for something that stood here before.
 * One calm press always counts, however new the button is.
 */
export function useFresh(meaning: string) {
  const since = useRef(-Infinity)
  useLayoutEffect(() => {
    since.current = performance.now()
  }, [meaning])
  return () => !!before && !!last && last.at - since.current < TOO_SOON && double(before, last)
}
