'use client'
import { useState } from 'react'
import { Button } from '@/ui/button'
import { Field } from '@/ui/field'
import { leaveFor } from '@/ui/goes'
import { Code } from '../../public/code'
import { Title } from '../../public/entry'
import { useForm } from '../../public/form'
import s from '../../public/entry.module.css'

const enter = () => leaveFor('/today')

/** other: who is signed in with this browser now. */
export function Join({ token, hotel, name, email: known, other }: { token: string; hotel: string; name: string; email: string; other: string | null }) {
  const [email, setEmail] = useState(known)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const form = useForm<{ code?: string }>('/api/join', { email: 'Type your email address.', password: 'Choose a password.' }, { token }, r => (r.code ? setCode(r.code) : enter()))
  const change = (set: (x: string) => void) => (x: string) => (set(x), form.typing())
  if (code) return <Code code={code} onGo={enter} />
  return (
    <>
      <Title below={`${name}, choose how you sign in.${other ? ` ${other} is signed in on this browser now, and will be signed out.` : ''}`}>{hotel}</Title>
      <form className={s.form} method="post" onSubmit={form.submit} noValidate>
        <Field label="Email" name="email" type="email" autoComplete="username" autoFocus={!known} value={email} onChange={change(setEmail)} error={form.says('email')} />
        <Field label="Password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters" autoFocus={!!known} value={password} onChange={change(setPassword)} error={form.says('password')} />
        <p role="alert" className={s.wrong}>
          {form.says()}
        </p>
        <Button submit kind="go" size="tall" className={s.go} aria-busy={form.asking}>
          {form.asking ? 'Signing in' : 'Save and sign in'}
        </Button>
      </form>
    </>
  )
}
