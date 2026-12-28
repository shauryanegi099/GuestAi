'use client'
// One sentence that appears beside something and leaves by itself, such as the reason why a button cannot be pressed.
import { useEffect, useEffectEvent, type RefObject } from 'react'
import { Popover } from 'react-aria-components/Popover'
import s from './float.module.css'

export function Note({ of, text, onClose }: { of: RefObject<Element | null>; text: string; onClose(): void }) {
  const close = useEffectEvent(onClose)
  useEffect(() => {
    // Long enough to read it twice.
    const t = setTimeout(close, 2500 + text.length * 60)
    return () => clearTimeout(t)
  }, [text])
  return (
    <Popover className={s.note!} triggerRef={of} isOpen isNonModal onOpenChange={open => !open && onClose()} placement="top" offset={8}>
      <p role="status">{text}</p>
    </Popover>
  )
}
