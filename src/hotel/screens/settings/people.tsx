'use client'
// Who works here, what they do, and how they get in.
import { useEffect, useState, type SyntheticEvent } from 'react'
import { JOBS, step } from '@/core/jobs'
import { readEmail, readName } from '@/core/read'
import type { Id, Role, Staff } from '@/core/types'
import { Button } from '@/ui/button'
import { Choice } from '@/ui/choice'
import { Field } from '@/ui/field'
import { Fold } from '@/ui/fold'
import { Lines } from '@/ui/line'
import { Acts } from '@/ui/say'
import { useApp, useDark, useLook, useMe } from '../../app'
import { Go } from '../../frame/go'
import { Act, useAct } from '../../parts/act'
import { Copy } from '../../parts/copy'
import { useDraft } from '../../parts/draft'
import { Saves, useChosen } from '../../parts/saves'
import { useServer } from '../../parts/server'
import { Half, OnlyManagers, Row, useAt, useOpenAt, Voice } from './half'
import { nextToInvite, personText, ROLE_NAMES, ROLE_SAYS, teamOf, type Team } from './view'
import { Whose } from './you'
import s from './settings.module.css'

const ROLES = (['manager', 'desk', 'cleaner'] as const).map(key => ({ key, text: ROLE_NAMES[key], second: ROLE_SAYS[key] }))
const LOST = 'The server cannot be reached. Try again.'

/** Who can sign in. Only the server knows, and only managers may ask. null: not known, or it makes no sense in a demo. */
function useTeam(of: string): [Team | null, () => void] {
  const me = useMe()
  const server = useServer()
  const [team, setTeam] = useState<Team | null>(null)
  const [turn, setTurn] = useState(0)
  const asks = me.role === 'manager' && !me.demo
  useEffect(() => {
    if (!asks) return
    let on = true
    server('/api/team').then(a => on && setTeam(a as Team), () => {})
    return () => {
      on = false
    }
  }, [asks, server, of, turn])
  return [team, () => setTurn(n => n + 1)]
}

export function People() {
  const look = useLook()
  const me = useMe()
  const dark = useDark('page')
  const [at, setAt] = useAt()
  const openAt = useOpenAt()
  const may = me.role === 'manager'
  const { here, gone } = teamOf(look, me)
  const [team, again] = useTeam([...here, ...gone].map(p => `${p.id} ${p.email} ${p.active}`).join())
  /** Links are shown once. They stay as long as this page does. */
  const [links, setLinks] = useState<Readonly<Record<Id, string>>>({})
  const person = here.find(p => p.id === at)
  const rooms = person?.role === 'cleaner' ? look.order(person.id).map(r => r.id) : []
  const next = nextToInvite(look, me, team)
  return (
    <Half
      part="people"
      hotel={{ scene: rooms.length ? { shot: { kind: 'board' }, only: rooms } : { shot: { kind: 'building' } } }}
      says={
        !may ? (
          <OnlyManagers />
        ) : here.length === 1 && at !== 'new' ? (
          <Voice acts={<Button kind={dark} onClick={() => setAt('new')}>Add a colleague</Button>}>Only you work here so far.</Voice>
        ) : person && rooms.length ? (
          <Voice idle>
            {person.name} has {rooms.length === 1 ? 'one room' : `${rooms.length} rooms`} to clean.
          </Voice>
        ) : next && at !== next.id && at !== 'new' ? (
          <Voice acts={<Button kind={dark} onClick={() => openAt(next.id)}>Make a link for {next.name.split(' ')[0]}</Button>}>{next.name} cannot sign in yet.</Voice>
        ) : (
          <Voice idle>{me.demo ? 'In this demo nobody else can sign in. In your own hotel, everybody gets a link.' : 'Everybody signs in with their own password. Nobody else sees it, and you cannot either.'}</Voice>
        )
      }
    >
      <Lines className={s.lines}>
        {here.map(p => (
          <Row key={p.id} at={p.id} title={p.name} text={personText(p, me, team)}>
            <Person p={p} team={team} link={links[p.id] ?? ''} onLink={link => (setLinks({ ...links, [p.id]: link }), again())} />
          </Row>
        ))}
      </Lines>
      {may && <NewPerson />}
      {may && gone.length > 0 && (
        <section className={s.section}>
          <p className="soft">Worked here before</p>
          <ul className={s.gone}>
            {gone.map(p => (
              <li key={p.id}>
                <span>{p.name}</span>
                <Act kind="bare" size="low" steps={[step('setStaff', { staff: p.id, active: true })]}>
                  Bring back
                </Act>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Half>
  )
}

function Person({ p, team, link, onLink }: { p: Staff; team: Team | null; link: string; onLink(link: string): void }) {
  const look = useLook()
  const me = useMe()
  const [, setAt] = useAt()
  const set = (args: { name?: string; email?: string; role?: Role; active?: boolean }) => [step('setStaff', { staff: p.id, ...args })]
  const role = useChosen(p.role, role => set({ role }))
  const own = p.id === me.id
  return (
    <>
      <div className={s.pair}>
        <Saves label="Name" now={p.name} read={t => readName(t)} steps={name => set({ name })} />
        <Saves label="Email" type="email" now={p.email} read={t => readEmail(t, { needed: !!p.email && !!team?.can.includes(p.id) })} steps={email => set({ email })} hint={own ? 'You sign in with it.' : 'They sign in with it.'} />
      </div>
      <Choice label={own ? 'What you do' : 'What they do'} options={ROLES} value={role.value} onChange={role.onChange} error={role.error} />
      {role.question}
      {!own && !me.demo && <Invite p={p} can={!!team?.can.includes(p.id)} invited={!!team?.invited.includes(p.id)} link={link} onLink={onLink} />}
      <Acts className={own ? undefined : s.left}>
        {own ? (
          <Go to="settings" params={{ part: 'you' }} className={s.link}>
            Your password and more
          </Go>
        ) : (
          <Act kind="bare" size="low" steps={set({ active: false })} why={JOBS.setStaff.check(look, { staff: p.id, active: false }, me) || undefined} onDone={() => setAt(null)}>
            {p.name.split(' ')[0]} no longer works here
          </Act>
        )}
      </Acts>
    </>
  )
}

interface Made {
  ok: boolean
  path?: string
  error?: string
  field?: string
}
/** The link with which somebody chooses a password. Guest AI sends no emails, so the manager passes it on. */
function Invite({ p, can, invited, link, onLink }: { p: Staff; can: boolean; invited: boolean; link: string; onLink(link: string): void }) {
  const server = useServer()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** null: nobody has asked for the own password yet. */
  const [own, setOwn] = useState<string | null>(null)
  const make = async (e?: SyntheticEvent) => {
    e?.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const a = (await server('/api/invite', { staff: p.id, ...(own && { password: own }) }).catch(() => ({ ok: false, error: LOST }))) as Made
    setBusy(false)
    if (a.ok && a.path) {
      setOwn(null)
      return onLink(`${location.origin}${a.path}`)
    }
    if (a.field === 'password' && own === null) return setOwn('')
    setError(a.error ?? LOST)
  }
  const first = p.name.split(' ')[0]!
  if (link)
    return (
      <div className={s.link1}>
        <p>Send this link to {first}. It works once, for 7 days, and it is shown only now.</p>
        <Copy text={link}>Copy the link</Copy>
      </div>
    )
  if (own !== null)
    return (
      <form noValidate method="post" onSubmit={make} data-keys="" className={s.fields}>
        <Whose />
        <Field
          autoFocus
          className={s.short}
          type="password"
          autoComplete="current-password"
          label={can ? `${first} can sign in already. Your own password, to make another link` : 'Your own password, because this is a manager'}
          value={own}
          onChange={t => (setOwn(t), setError(''))}
          error={error || null}
        />
        <Acts>
          <Button submit aria-busy={busy}>
            Make the link
          </Button>
          <Button kind="bare" onClick={() => (setOwn(null), setError(''))}>
            Leave it
          </Button>
        </Acts>
      </form>
    )
  return (
    <div className={s.link1}>
      <p className="soft">
        {can ? `If ${first} forgets the password, a new link lets them choose another one.` : invited ? `${first} has not used the link yet. A new one takes its place.` : `With a link ${first} chooses a password and can sign in.`}
      </p>
      <Button onClick={() => void make()} aria-busy={busy}>
        {can || invited ? 'Make a new link' : 'Make a link'}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

function NewPerson() {
  const { store } = useApp()
  const [at, setAt] = useAt()
  const openAt = useOpenAt()
  const act = useAct()
  const d = useDraft('settings person', { name: '', email: '', role: 'desk' }, { name: t => readName(t), email: t => readEmail(t), role: t => ({ ok: true, value: t as Role }) })
  const open = at === 'new'
  const add = (e: SyntheticEvent) => {
    e.preventDefault()
    const a = d.all()
    if (!a) return
    act.run([step('addStaff', a)], undefined, () => {
      d.reset()
      // The next step is their link, and it stands in their line.
      const made = store.look.h.all('staff').find(p => p.active && p.name === a.name)
      if (made) openAt(made.id)
      else setAt(null)
    })
  }
  return (
    <div className={s.add}>
      {!open && (
        <Button id="settings-new" kind="bare" onClick={() => setAt('new')}>
          Add a colleague
        </Button>
      )}
      <Fold open={open} back="settings-new">
        {open && (
          <form noValidate onSubmit={add} className={s.fields}>
            <div className={s.pair}>
              <Field autoFocus label="Name" autoComplete="off" {...d.bind('name')} />
              <Field type="email" label="Email" autoComplete="off" hint="It can also wait." {...d.bind('email')} />
            </div>
            <Choice label="What they do" options={ROLES} value={d.typed.role as Role} onChange={role => d.set('role', role)} />
            {act.error && <p role="alert">{act.error}</p>}
            <Acts>
              <Button submit why={act.away ?? undefined}>
                Add them
              </Button>
              <Button kind="bare" onClick={() => (d.reset(), setAt(null))}>
                Leave it
              </Button>
            </Acts>
          </form>
        )}
      </Fold>
    </div>
  )
}
