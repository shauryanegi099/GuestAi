'use client'
// The account of whoever is here: how they are called, how they get in, and how they leave.
import Link from 'next/link'
import type { Route } from 'next'
import { useEffect, useState, type SyntheticEvent } from 'react'
import { step } from '@/core/jobs'
import { readEmail, readName, readPassword } from '@/core/read'
import { Button, buttonClass } from '@/ui/button'
import { Field } from '@/ui/field'
import { Lines } from '@/ui/line'
import { Acts } from '@/ui/say'
import { useDark, useLook, useMe } from '../../app'
import { useLeave } from '../../frame/house'
import { Copy } from '../../parts/copy'
import { Saves } from '../../parts/saves'
import { useServer } from '../../parts/server'
import { Half, Row, useAt, useOpenAt, Voice } from './half'
import { askWhom, ROLE_NAMES, ROLE_SAYS, type Team } from './view'
import s from './settings.module.css'

const LOST = 'The server cannot be reached. Try again.'
interface Answer {
  ok: boolean
  error?: string
  field?: string
  code?: string
}

export function You() {
  const look = useLook()
  const me = useMe()
  const dark = useDark('page')
  const server = useServer()
  const { busy, error, signOut } = useLeave()
  const [at] = useAt()
  const openAt = useOpenAt()
  const p = look.h.get('staff', me.id)
  const manages = me.role === 'manager'
  const set = (args: { name?: string; email?: string }) => [step('setStaff', { staff: me.id, ...args })]
  /** null: not known yet. */
  const [hasCode, setHasCode] = useState<boolean | null>(null)
  const asks = manages && !me.demo
  useEffect(() => {
    if (!asks) return
    let on = true
    server('/api/team').then(a => on && setHasCode((a as Team).code.includes(me.id)), () => {})
    return () => {
      on = false
    }
  }, [asks, server, me.id])
  return (
    <Half
      part="you"
      hotel={{ scene: { shot: { kind: 'building' } } }}
      says={
        me.demo ? (
          <Voice
            acts={
              <Link className={buttonClass({ kind: dark })} href={'/new' as Route}>
                Set up your own hotel
              </Link>
            }
          >
            This is a demo hotel. It is yours alone, nothing in it is real, and it has no passwords.
          </Voice>
        ) : asks && hasCode === false && at !== 'code' ? (
          <Voice acts={<Button kind={dark} onClick={() => openAt('code')}>Get a recovery code</Button>}>If you forget your password, only a recovery code lets you back in. You have none yet.</Voice>
        ) : (
          <Voice idle>
            You are {ROLE_NAMES[me.role].toLowerCase()} here: {ROLE_SAYS[me.role].toLowerCase()}.
          </Voice>
        )
      }
    >
      <Lines className={s.lines}>
        <Row at="name" title="Name" text={p?.name ?? me.name}>
          <Saves autoFocus label="Your name" now={p?.name ?? me.name} read={t => readName(t)} steps={name => set({ name })} />
        </Row>
        {!me.demo && (
          <Row at="email" title="Email" text={p?.email || 'None'} quiet={!p?.email}>
            <Saves autoFocus type="email" label="Your email address" now={p?.email ?? ''} read={t => readEmail(t, { needed: true })} steps={email => set({ email })} hint="You sign in with it, from the next time on." />
          </Row>
        )}
        {!me.demo && (
          <Row all at="password" title="Password" text="Choose another one" quiet>
            <Password />
          </Row>
        )}
        {asks && (
          <Row at="code" title="Recovery code" text={hasCode === null ? '' : hasCode ? 'You have one' : 'None yet'} quiet={!hasCode}>
            <Code has={!!hasCode} onMade={() => setHasCode(true)} />
          </Row>
        )}
      </Lines>
      {!manages && <p className="soft">{askWhom(look).replace('change this', 'change your name or email')}</p>}
      {error && <p role="alert">{error}</p>}
      <Acts>
        <Button aria-busy={busy} onClick={() => void signOut()}>
          {me.demo ? 'Leave the demo' : 'Sign out'}
        </Button>
      </Acts>
    </Half>
  )
}

/** Whoever keeps their passwords in the browser: it learns from this whose password it is. */
export function Whose() {
  const { email } = useMe()
  return <input hidden readOnly name="email" autoComplete="username" value={email} />
}

function Password() {
  const look = useLook()
  const me = useMe()
  const server = useServer()
  const [old, setOld] = useState('')
  const [next, setNext] = useState('')
  const [wrong, setWrong] = useState<{ field: string; error: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const point = (field: string, error: string) => {
    setWrong({ field, error })
    document.getElementById(`own-${field}`)?.focus()
  }
  const change = async (e: SyntheticEvent) => {
    e.preventDefault()
    if (busy) return
    if (!old) return point('old', 'Enter the password you have now.')
    const r = readPassword(next, [look.hotel.name, me.name, me.email])
    if (!r.ok) return point('next', next ? r.error : 'Choose a new password.')
    if (old === next) return point('next', 'That is the one you have now.')
    setBusy(true)
    setWrong(null)
    const a = (await server('/api/password', { old, next }).catch(() => ({ ok: false, error: LOST }))) as Answer
    setBusy(false)
    if (!a.ok) return point(a.field === 'next' ? 'next' : 'old', a.error ?? LOST)
    setOld('')
    setNext('')
    setDone(true)
  }
  const typing = (set: (text: string) => void) => (text: string) => {
    set(text)
    setWrong(null)
    setDone(false)
  }
  return (
    <form noValidate method="post" onSubmit={change} data-keys="" className={s.fields}>
      <Whose />
      <div className={s.pair}>
        {/* They know this one, so nothing to show it stands between the two fields. */}
        <Field id="own-old" type="password" end="" autoComplete="current-password" label="Your password now" value={old} onChange={typing(setOld)} error={wrong?.field === 'old' ? wrong.error : null} />
        <Field id="own-next" type="password" autoComplete="new-password" label="The new one" hint="At least 10 characters. A few words are easy to remember." value={next} onChange={typing(setNext)} error={wrong?.field === 'next' ? wrong.error : null} />
      </div>
      <Acts>
        <Button submit aria-busy={busy}>
          Change the password
        </Button>
        <p role="status">{done && 'Your password is changed. Everywhere else you were signed out.'}</p>
      </Acts>
    </form>
  )
}

function Code({ has, onMade }: { has: boolean; onMade(): void }) {
  const server = useServer()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const make = async (e: SyntheticEvent) => {
    e.preventDefault()
    if (busy) return
    if (!password) return setError('Enter your password.')
    setBusy(true)
    const a = (await server('/api/recovery', { password }).catch(() => ({ ok: false, error: LOST }))) as Answer
    setBusy(false)
    if (!a.ok || !a.code) return setError(a.error ?? LOST)
    setPassword('')
    setCode(a.code)
    onMade()
  }
  if (code)
    return (
      <>
        <p>Keep this code. It works once, and it is shown only now.</p>
        <Copy code text={code}>
          Copy the code
        </Copy>
      </>
    )
  return (
    <form noValidate method="post" onSubmit={make} data-keys="" className={s.fields}>
      <Whose />
      <p className="soft">{has ? 'A new code takes the place of the one you have.' : 'With this code you get back in if you forget your password.'}</p>
      <Field className={s.short} type="password" autoComplete="current-password" label="Your password" value={password} onChange={t => (setPassword(t), setError(''))} error={error || null} />
      <Acts>
        <Button submit aria-busy={busy}>
          {has ? 'Make a new code' : 'Make a code'}
        </Button>
      </Acts>
    </form>
  )
}
