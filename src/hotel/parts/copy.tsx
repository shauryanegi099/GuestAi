'use client'
// Something to pass on or to keep, such as a link or a code: it can be read, marked with one press, and copied.
import { useId, useLayoutEffect, useState } from 'react'
import { Button } from '@/ui/button'
import { copyText } from '@/ui/clipboard'
import { giveCursor } from '@/ui/press'
import s from './copy.module.css'

const NOT = 'The browser does not allow it. Mark it and copy it yourself.'
export function Copy({ text, code, children }: { text: string; code?: boolean; /** "Copy the link" */ children: string }) {
  const id = useId()
  const [said, setSaid] = useState('')
  // It comes after a press on a button that is gone now, and copying is what comes next.
  useLayoutEffect(() => {
    if ((document.activeElement ?? document.body) === document.body) giveCursor(document.getElementById(id))
  }, [id])
  return (
    <div className={s.copy}>
      <p className={code ? s.code : s.text} data-copy="">
        {text}
      </p>
      <Button
        id={id}
        onClick={() => void copyText(text).then(done => setSaid(done ? 'Copied' : NOT))}
      >
        {said === 'Copied' ? said : children}
      </Button>
      <p role="status" className={said === NOT ? 'small' : 'sr'}>
        {said}
      </p>
    </div>
  )
}
