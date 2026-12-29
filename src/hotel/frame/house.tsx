'use client'
// The name of the hotel. Behind it: who is signed in, and in the demo everything about the demo.
import type { Route } from 'next'
import Link from 'next/link'
import { useState } from 'react'
import { Button as Trigger } from 'react-aria-components/Button'
import { Dialog, DialogTrigger } from 'react-aria-components/Dialog'
import { Popover } from 'react-aria-components/Popover'
import type { Role } from '@/core/types'
import { Button, buttonClass } from '@/ui/button'
import { Acts } from '@/ui/say'
import { cx } from '@/ui/cx'
import { leaveFor } from '@/ui/goes'
import { useTour } from '@/guide/tour-store'
import { useApp, useHotel, useMe } from '../app'
import { addressIn, madeFor, type Me } from '../store'
import { closeCurtain } from '../theatre/hall'
import s from './house.module.css'

export const ROLE: Record<Role, string> = { manager: 'manager', desk: 'front desk', cleaner: 'housekeeping' }
const VIEWS: [Role, string][] = [['manager', 'Manager'], ['desk', 'Front desk'], ['cleaner', 'Housekeeping']]

/** Asks the server for something that ends with another page, or says why not. */
async function send(me: Me, path: string, body: unknown): Promise<string> {
  const r = await fetch(addressIn(me.demo, path), { method: 'POST', headers: { 'Content-Type': 'application/json', ...madeFor(me) }, body: JSON.stringify(body) }).catch(() => null)
  const a = (await r?.json().catch(() => null)) as { ok?: boolean; error?: string } | null | undefined
  return a?.ok ? '' : (a?.error ?? 'The server cannot be reached. Try again.')
}
/** Out of this hotel, or into it as somebody else. */
export function useLeave() {
  const { kept, chats } = useApp()
  const me = useMe()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function leave(path: string, body: unknown, to: string) {
    setBusy(true)
    // The last words of a chat are on their way. Afterwards nobody would take them any more.
    await Promise.race([chats.flush(), new Promise(done => setTimeout(done, 2000))])
    const wrong = await send(me, path, body)
    // A page load, not a link: nothing of the person before may stay.
    if (!wrong) {
      kept.forget()
      if (!path.endsWith('/as')) closeCurtain()
      return leaveFor(to, true)
    }
    setBusy(false)
    setError(wrong)
  }
  return { busy, error, leave, signOut: () => leave('/api/sign-out', {}, me.demo ? '/' : '/sign-in') }
}

export function House() {
  const name = useHotel(n => n.look.hotel.name)
  return (
    <DialogTrigger>
      <Trigger className={s.name!}>{name}</Trigger>
      <Popover className={s.pop!} placement="bottom start" offset={6} crossOffset={-10}>
        <Dialog className={s.card!} aria-label={name}>
          {({ close }) => <Who name={name} close={close} />}
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}

function Who({ name, close }: { name: string; close(): void }) {
  const me = useMe()
  const { busy, error, leave: act, signOut } = useLeave()
  const [sure, setSure] = useState(false)
  return (
    <>
      <p className={s.title}>{name}</p>
      <p className="soft">
        You are {me.name}, {ROLE[me.role]}
      </p>
      {me.demo && <p className={s.note}>This is a demo hotel. It is yours alone, nothing in it is real and nothing is sent.</p>}
      {me.demo && (
        <div className={s.views} role="group" aria-label="See it as">
          <span className="small soft">See it as</span>
          {VIEWS.map(([role, text]) => (
            <button key={role} type="button" className={cx(buttonClass({ kind: 'bare' }), s.view)} aria-pressed={role === me.role} onClick={() => role !== me.role && void act('/api/demo/as', { role }, role === 'cleaner' ? '/demo/housekeeping' : '/demo/today')}>
              {text}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="strong">
          {error}
        </p>
      )}
      {sure ? (
        <>
          <p className={s.note}>This deletes your changes in the demo hotel.</p>
          <Acts>
            <Button kind="go" onClick={() => void act('/api/demo/again', {}, '/demo/today')} aria-busy={busy}>
              Start again
            </Button>
            <Button onClick={() => setSure(false)}>Keep it</Button>
          </Acts>
        </>
      ) : (
        <Acts>
          <Button
            onClick={() => {
              close()
              useTour.getState().begin()
            }}
          >
            Show me around
          </Button>
          {me.demo && me.role === 'manager' && <Button onClick={() => setSure(true)}>Start the demo again</Button>}
          {me.demo && (
            <Link className={buttonClass()} href={'/new' as Route}>
              Set up your own hotel
            </Link>
          )}
          <Button onClick={() => void signOut()}>{me.demo ? 'Leave the demo' : 'Sign out'}</Button>
        </Acts>
      )}
    </>
  )
}
