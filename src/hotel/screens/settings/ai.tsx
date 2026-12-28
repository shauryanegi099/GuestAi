'use client'
// What Guest AI can tell guests, and how it works with the people here.
import { useState } from 'react'
import { step } from '@/core/jobs'
import { readText } from '@/core/read'
import { Button } from '@/ui/button'
import { Switch } from '@/ui/choice'
import { Lines } from '@/ui/line'
import { useApp, useDark, useLook, useMe } from '../../app'
import { Go } from '../../frame/go'
import { SavesText } from '../../parts/saves'
import { useAwake } from '../../use-media'
import { canRead, readAloud, readsAloud } from '../../speech'
import { Half, OnlyManagers, Row, useAt, useOpenAt, Voice } from './half'
import { factsOf } from './view'
import s from './settings.module.css'

export function WhatItKnows() {
  const { store } = useApp()
  const look = useLook()
  const me = useMe()
  const dark = useDark('page')
  const [at] = useAt()
  const openAt = useOpenAt()
  const facts = factsOf(look.hotel)
  const next = facts.find(f => !f.answer && f.key !== at)
  const known = facts.filter(f => f.answer).length
  return (
    <Half
      part="ai"
      hotel={{ scene: { shot: { kind: 'building' } } }}
      says={
        me.role !== 'manager' ? (
          <OnlyManagers />
        ) : next && !facts.some(f => f.key === at) ? (
          <Voice acts={<Button kind={dark} onClick={() => openAt(next.key)}>Answer it</Button>}>Guests often ask: {next.question} Write it down once, and I can tell them.</Voice>
        ) : (
          <Voice idle>{known === facts.length ? 'I can answer what guests ask most often. Before an answer goes out, you always see it.' : 'I only tell guests what stands here. What is missing, I ask you.'}</Voice>
        )
      }
    >
      <h2 className={s.title}>What guests ask</h2>
      <Lines className={s.lines}>
        {facts.map(f => (
          <Row key={f.key} at={f.key} title={f.title} text={f.answer || 'Not answered yet'} quiet={!f.answer}>
            <SavesText autoFocus label={f.question} letters={300} least={2} now={f.answer} read={t => (t.trim() ? readText(t, 300, 'The answer') : { ok: true, value: '' })} steps={answer => [step('setHotel', { facts: { [f.key]: answer } })]} />
          </Row>
        ))}
      </Lines>
      <section className={s.section}>
        <h2 className={s.title}>How it works with you</h2>
        <Aloud />
        <p>{store.claude ? 'Claude helps with questions that need thinking. Everything simple is answered right here, at once.' : 'Everything simple is answered right here, at once. For questions that need thinking, Claude can be connected on the server.'}</p>
        {me.role === 'manager' && (
          <Go to="record" params={{ tab: 'may' }} className={s.link}>
            What it may do by itself
          </Go>
        )}
      </section>
    </Half>
  )
}

function Aloud() {
  const awake = useAwake()
  const [on, setOn] = useState<boolean | null>(null)
  if (!awake || !canRead()) return null
  return (
    <Switch
      text="Read answers aloud when I asked aloud"
      second="Only on this computer."
      on={on ?? readsAloud()}
      onChange={next => {
        readAloud(next)
        setOn(next)
      }}
    />
  )
}
