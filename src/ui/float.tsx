'use client'
// What floats above the page: a short list of actions, anything small beside what opened it, and the sheet. Escape and a press beside them close them, and the cursor goes back to where it was.
import { useId, type ComponentProps, type DOMAttributes, type FocusEvent, type MouseEvent, type ReactElement, type ReactNode, type RefObject } from 'react'
import { Dialog, DialogTrigger } from 'react-aria-components/Dialog'
import { Keyboard } from 'react-aria-components/Keyboard'
import { Menu as List, MenuItem, MenuTrigger } from 'react-aria-components/Menu'
import { Modal, ModalOverlay } from 'react-aria-components/Modal'
import { Popover as Float, type PopoverProps as FloatProps } from 'react-aria-components/Popover'
import { Pressable } from 'react-aria-components/Pressable'
import { Sheet as Pull, SheetBackdrop, SheetContent, SheetOverlay } from 'react-aria-components/Sheet'
import { Text } from 'react-aria-components/Text'
import { Button } from './button'
import { cx } from './cx'
import { Icon } from './icon'
import { Kept, pictureOf } from './kept'
import lit from './lit.module.css'
import { usePhone } from './phone'
import { still } from './still'
import s from './float.module.css'

/** What opens it: a <Button>, or anything else that hands its props to a real button. */
type Opener = ReactElement<DOMAttributes<HTMLButtonElement>>
interface Beside {
  button: Opener
  /** Where it goes if there is room. Otherwise it finds a place by itself. */
  place?: FloatProps['placement']
}
const surface = (more?: string) => cx(lit.light, s.float, more)
/** What is on its way out takes no press, no key and no letter any more. Otherwise a double click on "Book it" books twice. */
export const leaving = (p: ComponentProps<'div'>, { isExiting }: { isExiting: boolean }) => <div {...p} inert={isExiting} />
/** Only its picture leaves: what was chosen may already have changed what stands in it. */
const Small = ({ more, children, ...rest }: Omit<FloatProps, 'children' | 'className'> & { more?: string; children: ReactNode }) => (
  <Float {...rest} render={leaving} className={surface(more)} containerPadding={12}>
    {({ isExiting }) => (
      <Kept leaving={isExiting} className={s.all}>
        {!isExiting && children}
      </Kept>
    )}
  </Float>
)
const Opens = ({ button }: { button: Opener }) => <Pressable>{button as ReactElement<DOMAttributes<HTMLButtonElement>, string>}</Pressable>

export interface Action {
  key: string
  text: string
  /** A second line in small letters. */
  second?: ReactNode
  /** The keys that do the same: "Cmd+Z" */
  keys?: string
  /** The one that is current now, such as the open page. */
  now?: boolean
  /** It cannot be done now, and this is the reason. */
  why?: string | null
  /** It leads to another page. */
  href?: string
  onPick?(): void
}
/** A plain press on a link goes there without loading the site again. One that wants a new tab gets it. */
function follow(e: MouseEvent<HTMLAnchorElement>, before?: (e: MouseEvent<HTMLAnchorElement>) => void, onPick?: () => void) {
  before?.(e)
  if (!onPick || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  onPick()
}
export interface MenuProps extends Beside {
  /** What it is a list of, only heard. Without it, it has the name of its button. */
  label?: string
  actions: readonly Action[]
}
/** A short list of actions. */
export function Menu({ button, place = 'bottom start', label, actions }: MenuProps) {
  return (
    <MenuTrigger>
      <Opens button={button} />
      <Small more={s.list} placement={place} offset={6} crossOffset={place.includes('end') ? 4 : -4}>
        <List className={s.menu!} aria-label={label}>
          {actions.map(({ key, text, second, keys, now, why, href, onPick }) => (
            <MenuItem
              key={key}
              id={key}
              textValue={text}
              href={why ? undefined : href}
              className={cx(s.item, now && s.now, !!why && s.dead)}
              shouldCloseOnSelect={!why}
              onAction={why || href ? undefined : onPick}
              render={p => ('href' in p ? <a {...p} aria-current={now ? 'page' : undefined} onClick={e => follow(e, p.onClick, onPick)} /> : <div {...p} aria-current={now || undefined} aria-disabled={why ? true : undefined} />)}
            >
              <Text slot="label">{text}</Text>
              {(why || second) && (
                <Text slot="description" className={s.second}>
                  {why || second}
                </Text>
              )}
              {keys && <Keyboard className={s.keys}>{keys}</Keyboard>}
            </MenuItem>
          ))}
        </List>
      </Small>
    </MenuTrigger>
  )
}
interface Inside {
  /** What it is about, for screen readers. */
  label: string
  children: ReactNode | ((close: () => void) => ReactNode)
}
export interface PopoverProps extends Beside, Inside {
  /** Only if something else has to open or close it. */
  open?: boolean
  onOpen?(open: boolean): void
}
/** Anything small beside what opened it. */
export function Popover({ button, open, onOpen, ...rest }: PopoverProps) {
  return (
    <DialogTrigger isOpen={open} onOpenChange={onOpen}>
      <Opens button={button} />
      <Card {...rest} />
    </DialogTrigger>
  )
}
export interface PopoverOfProps extends Omit<PopoverProps, 'button'> {
  /** What it stands beside. */
  of: RefObject<Element | null>
  open: boolean
  onOpen(open: boolean): void
}
/** The same beside something that is no button, such as a bar in the calendar. */
export const PopoverOf = ({ of, open, onOpen, children, ...rest }: PopoverOfProps) => (
  <Card {...rest} triggerRef={of} isOpen={open} onOpenChange={onOpen}>
    {/* Without a button that opened it, the library does not know how to close it. */}
    {typeof children === 'function' ? children(() => onOpen(false)) : children}
  </Card>
)

const Card = ({ label, place = 'bottom', children, ...rest }: Inside & Omit<Beside, 'button'> & Pick<FloatProps, 'triggerRef' | 'isOpen' | 'onOpenChange'>) => (
  <Small {...rest} placement={place} offset={8}>
    <Dialog className={s.small} aria-label={label}>
      {({ close }) => <div>{typeof children === 'function' ? children(close) : children}</div>}
    </Dialog>
  </Small>
)

export interface SheetProps {
  open: boolean
  onOpen(open: boolean): void
  /** What it is about. It stands at the top. */
  title: string
  /** The title is only heard. */
  quiet?: boolean
  /** Something in it scrolls by itself, such as a long list. On a phone the sheet is as high as it can be and stays so. */
  fill?: boolean
  /** What somebody types belongs to whoever shows the sheet, so that it is still there when they open it again. */
  children: ReactNode
  /** Stands below it and never scrolls away: the button that finishes it. */
  foot?: ReactNode
  /** Where the cursor goes at the end, if what opened it may be gone by then. */
  back?: RefObject<HTMLElement | null>
}
/** The cursor starts at the dark button, unless a field has autoFocus. On a phone it comes from the bottom and can be pulled down. On a computer it floats in the middle, for the few things that need all the attention. */
export function Sheet({ open, onOpen, title, quiet, fill, children, foot, back }: SheetProps) {
  const phone = usePhone()
  const name = useId()
  // A busy Safari says of a sheet that still rises: seen, gone, seen. React Aria would take this for somebody who pulled it away.
  const meant = () => !!window.event || !document.getElementById(name)?.closest('[data-entering]:not([data-held])')
  const state = { isOpen: open, onOpenChange: (next: boolean) => (next || meant()) && onOpen(next), restoreFocus: back, render: leaving }
  const inside = (
    <>
      <Kept as="h2" leaving={!open} id={name} className={quiet ? 'sr' : cx('name', s.title)}>
        {open && title}
      </Kept>
      <Kept leaving={!open} className={s.rest}>
        {open && children}
      </Kept>
      <Kept leaving={!open} className={s.foot}>
        {open && foot}
      </Kept>
      <div className={s.close}>
        <Button kind="bare" round aria-label="Close" onClick={() => onOpen(false)}>
          <Icon name="close" />
        </Button>
      </div>
    </>
  )
  const dialog = { className: cx(s.sheet, quiet && s.untitled, fill && s.fill), 'aria-labelledby': name, render: (p: ComponentProps<'section'>) => <section {...p} onFocus={start} /> }
  if (!phone)
    return (
      <ModalOverlay {...state} isDismissable className={s.behind!}>
        <Modal className={surface(s.middle)}>
          <Dialog {...dialog}>{inside}</Dialog>
        </Modal>
      </ModalOverlay>
    )
  return (
    <SheetOverlay {...state} className={s.over!} snapPoints={['100%', GONE]} ref={mend}>
      <SheetBackdrop className={s.dim!} swipeAnimation={s.dimming} />
      <Pull className={surface(s.bottom)} overscrollPadding>
        <SheetContent {...dialog}>
          <span className={s.grip} aria-hidden="true" />
          {inside}
        </SheetContent>
      </Pull>
    </SheetOverlay>
  )
}

/** Let go below its half, it leaves. Without this place to rest it would have to be pulled over half of the screen. It lies as far below the edge as React Aria wants on an iPhone. */
const GONE = 'calc(100svh - 100lvh - 59px)'
/** The cursor comes in at the dark button, never at Close. */
function start(e: FocusEvent<HTMLElement>) {
  if (e.target === e.currentTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.querySelector<HTMLElement>('[data-go]')?.focus({ preventScroll: true })
}
/** What the sheet of React Aria does not do by itself. */
function mend(overlay: HTMLElement | null) {
  const scroller = overlay?.querySelector('[data-sheet-scroll]')
  if (!overlay || !scroller) return
  const leaves = () => overlay.hasAttribute('data-exiting')
  // Whoever types before the sheet is up makes the browser scroll the page behind it, to show where the letters go.
  const y = scrollY
  const off = new AbortController()
  const on = { signal: off.signal, passive: true }
  addEventListener('scroll', () => !leaves() && scrollY !== y && scrollTo(0, y), on)
  // Safari also stops the sheet then. Whenever it stands still in the wrong place, it goes on. Two movements at once get stuck in Chrome.
  let watch: ReturnType<typeof setTimeout> | undefined
  const goOn = (tries: number, last?: number) => {
    watch = setTimeout(() => {
      watch = undefined
      const [now, goal] = [scroller.scrollTop, leaves() ? 0 : scroller.scrollHeight - scroller.clientHeight]
      const there = Math.abs(goal - now) <= 1
      if (now !== last || overlay.style.clipPath) return goOn(tries, now)
      if (!tries || (there && !leaves())) return
      // React Aria waits for the end of a movement before it takes the sheet away, also when nothing moves.
      if (there) scroller.dispatchEvent(new Event('scrollend'))
      else scroller.scrollTo({ top: goal, behavior: still() || tries === 1 ? 'instant' : 'smooth' })
      goOn(tries - 1, now)
    }, 100)
  }
  const look = () => void (watch ?? goOn(5))
  overlay.addEventListener('input', look, on)
  overlay.addEventListener('react-aria-sheet-close', look, on)
  // From now on a finger can really have pulled it away, also while it still rises.
  overlay.addEventListener('touchstart', () => (overlay.dataset.held = ''), on)
  const exit = new MutationObserver(() => {
    // One that hangs on its way out would lie in front of the page for ever.
    look()
    // Safari takes the cursor out of its field, but not the marked text. With the next letter the page would scroll there.
    if (leaves()) getSelection()?.removeAllRanges()
  })
  exit.observe(overlay, { attributeFilter: ['data-exiting'] })
  // It waits for the end of its movement before it takes the cursor. Safari before 26.2 never says when that is.
  let quiet: ReturnType<typeof setTimeout>
  const moved = () => {
    clearTimeout(quiet)
    quiet = setTimeout(() => scroller.dispatchEvent(new Event('scrollend')), 120)
  }
  if (!('onscrollend' in window)) scroller.addEventListener('scroll', moved, on)
  return () => {
    off.abort()
    clearTimeout(watch)
    clearTimeout(quiet)
    exit.disconnect()
    sink(overlay)
  }
}
const named = (name: string, inside: Element) => inside.getElementsByClassName(name)[0]!
/** If the page has forgotten the sheet while it can still be seen, for example with the answer that was chosen in it, its picture goes down. */
function sink(overlay: HTMLElement) {
  const way = innerHeight - named(s.bottom!, overlay).getBoundingClientRect().top
  if (way < 1 || still()) return
  const { picture, settle } = pictureOf(overlay)
  picture.inert = true
  document.body.append(picture)
  settle(picture)
  const softly = { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
  // Not the sheet itself: Chrome would scroll after it, back to where it rests.
  picture.querySelector('[data-sheet-scroll]')!.animate({ transform: `translateY(${way}px)` }, softly)
  named(s.dim!, picture).animate({ opacity: 0 }, softly)
  picture.animate({ backgroundColor: 'transparent' }, softly).onfinish = () => picture.remove()
}
