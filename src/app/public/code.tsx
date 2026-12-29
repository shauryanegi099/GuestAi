'use client'
import { useState, type ReactNode } from 'react'
import { Button } from '@/ui/button'
import { copyText } from '@/ui/clipboard'
import { Title } from './entry'
import s from './entry.module.css'

/** A manager sees the recovery code once, right after choosing a password. Also for the end of a set-up. children: something that happens meanwhile. wait: why they cannot go on yet. */
export function Code({ code, onGo, wait, children }: { code: string; onGo(): void; wait?: string | null; children?: ReactNode }) {
  const [copied, setCopied] = useState<'' | 'Copied' | 'The browser does not allow it. Write it down instead.'>('')
  return (
    <>
      <Title below="This recovery code lets you in if you forget your password. It works once, and it is shown only now.">Keep this code</Title>
      <p className={s.code} data-code>
        {code}
      </p>
      <p role="status" className={copied === 'Copied' ? 'sr' : 'small'}>
        {copied}
      </p>
      {children}
      <div className={s.acts}>
        <Button
          size="tall"
          onClick={() => void copyText(code).then(done => setCopied(done ? 'Copied' : 'The browser does not allow it. Write it down instead.'))}
        >
          {copied === 'Copied' ? 'Copied' : 'Copy the code'}
        </Button>
        <Button kind="go" size="tall" why={wait} onClick={onGo}>
          Go to the hotel
        </Button>
      </div>
    </>
  )
}
