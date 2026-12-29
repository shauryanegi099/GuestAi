'use client'
import { useState } from 'react'
import Link from 'next/link'
import type { Route } from 'next'
import { Button, buttonClass } from '@/ui/button'
import { Field } from '@/ui/field'
import { leaveFor } from '@/ui/goes'
import { Code } from '../public/code'
import { Title } from '../public/entry'
import { useForm } from '../public/form'
import { addressTyped, keepAddress } from '../public/typed'
import s from '../public/entry.module.css'

const EMAIL = 'Type your email address.'

/** A whole new page, so that nothing of the time before signing in is left. */
const enter = (to: string) => leaveFor(to)
const withTo = (path: string, to: string) => (to === '/today' ? path : `${path}?to=${encodeURIComponent(to)}`) as Route

export function SignIn({ to }: { to: string }) {
  const [email, setEmail] = useState(addressTyped)
  const [password, setPassword] = useState('')
  const form = useForm('/api/sign-in', { email: EMAIL, password: 'Type your password.' }, {}, () => enter(to))
  const change = (set: (x: string) => void) => (x: string) => (set(x), form.typing())
  return (
    <>
      <Title>Sign in</Title>
      <form className={s.form} method="post" onSubmit={form.submit} noValidate>
        <Field label="Email" name="email" type="email" autoComplete="username" autoFocus enterKeyHint="next" value={email} onChange={change(x => setEmail(keepAddress(x)))} error={form.says('email')} />
        <Field label="Password" name="password" type="password" autoComplete="current-password" enterKeyHint="go" value={password} onChange={change(setPassword)} error={form.says('password')} />
        <p role="alert" className={s.wrong}>
          {form.says()}
        </p>
        <Button submit kind="go" size="tall" className={s.go} aria-busy={form.asking}>
          {form.asking ? 'Signing in' : 'Sign in'}
        </Button>
      </form>
      <div className={s.under}>
        <Link href={withTo('/sign-in/forgot', to)} className={buttonClass({ kind: 'bare' })}>
          Forgot your password?
        </Link>
        <Link href={'/new' as Route} prefetch={false} className={buttonClass({ kind: 'bare' })}>
          Set up your hotel
        </Link>
      </div>
    </>
  )
}

export function Forgot({ to }: { to: string }) {
  const [email, setEmail] = useState(addressTyped)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [next, setNext] = useState('')
  const form = useForm<{ code: string }>('/api/recover', { email: EMAIL, code: 'Type the code that you wrote down.', password: 'Choose a new password.' }, {}, r => setNext(r.code))
  const change = (set: (x: string) => void) => (x: string) => (set(x), form.typing())
  if (next) return <Code code={next} onGo={() => enter(to)} />
  return (
    <>
      <Title below="Managers have a recovery code. Everybody else asks a manager for a new link.">New password</Title>
      <form className={s.form} method="post" onSubmit={form.submit} noValidate>
        <Field label="Email" name="email" type="email" autoComplete="username" autoFocus={!addressTyped()} value={email} onChange={change(x => setEmail(keepAddress(x)))} error={form.says('email')} />
        <Field label="Recovery code" name="code" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoFocus={!!addressTyped()} placeholder="ABCD-EFGH-JKLM-NPQR" value={code} onChange={change(setCode)} error={form.says('code')} />
        <Field label="New password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters" value={password} onChange={change(setPassword)} error={form.says('password')} />
        <p role="alert" className={s.wrong}>
          {form.says()}
        </p>
        <Button submit kind="go" size="tall" className={s.go} aria-busy={form.asking}>
          {form.asking ? 'Signing in' : 'Save and sign in'}
        </Button>
      </form>
      <div className={s.under}>
        <Link href={withTo('/sign-in', to)} className={buttonClass({ kind: 'bare' })}>
          Back to signing in
        </Link>
      </div>
    </>
  )
}
