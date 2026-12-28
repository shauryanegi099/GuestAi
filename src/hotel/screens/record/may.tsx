'use client'
// What Guest AI may do by itself, what it shows first, and what it never does. A manager changes it with one press, and nobody can loosen what has to wait for a person.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { step } from '@/core/jobs'
import { RULE, type Rule } from '@/core/types'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Popover } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { giveCursor } from '@/ui/press'
import { Acts, Say } from '@/ui/say'
import { useApp, useDark, useHotel, useKept, useLook, useMe, usePlace, useTalk } from '../../app'
import { useAct } from '../../parts/act'
import { Says } from '../../parts/work'
import { askWhom } from '../settings/view'
import { howIt } from './how'
import { adviceOf, columnsOf, RULE_TEXT, type Job } from './rules'
import { useRecord } from './older'
import type { Filter } from './view'
import s from './record.module.css'

const BY_AI: Filter = { who: 'ai', what: null, room: null, day: null }

/** Everything that it has done lately, as far as that is known here. */
const useItsWork = () => useRecord(BY_AI, JSON.stringify(BY_AI)).entries

export function May() {
  const look = useLook()
  const { role } = useMe()
  const last = useTalk(t => t.list.findLast(x => x.asked) ?? null)
  const work = useItsWork()
  const how = howIt(look, last, work.find(e => e.undo !== 'undo') ?? null)
  const columns = useMemo(() => columnsOf(look), [look])
  const { run, error, away } = useAct()
  /** This one has just been given another rule. It stands in another column now, and the cursor follows it. */
  const [moved, setMoved] = useState<string | null>(null)
  /** The one whose rule is open. An answer of Guest AI can lead to it. */
  const [shown, setShown] = useState<string | null>(null)
  const { places } = useApp()
  const wanted = usePlace().params['at']
  useEffect(() => {
    if (!wanted) return
    const wait = requestAnimationFrame(() => {
      document.getElementById(`job-${wanted}`)?.scrollIntoView({ block: 'center' })
      setShown(wanted)
    })
    return () => cancelAnimationFrame(wait)
  }, [wanted])
  const follow = useRef(false)
  useLayoutEffect(() => {
    if (!follow.current || !moved) return
    follow.current = false
    const id = moved
    // What was open closes first, and wants to give the cursor back to where it was.
    setTimeout(() => giveCursor(document.getElementById(`job-${id}`)))
  })
  return (
    <div id="record-panel" role="tabpanel" aria-labelledby="record-may" className={s.may}>
      <section>
        <h2 className={s.small}>{how.title}</h2>
        <ol className={s.path}>
          {how.stages.map(x => (
            <li key={x.title} className={s[x.state]} aria-current={x.state === 'here' ? 'step' : undefined}>
              <span className={s.dot} aria-hidden="true" />
              <h3>{x.title}</h3>
              <p>{x.text}</p>
            </li>
          ))}
        </ol>
      </section>
      {error && (
        <p role="alert" className="strong">
          {error}
        </p>
      )}
      <div className={s.columns}>
        {columns.map(c => (
          <section key={c.rule} aria-labelledby={`rule-${c.rule}`}>
            <h2 id={`rule-${c.rule}`} className="say">
              {RULE[c.rule]}
            </h2>
            <p className={s.about}>{RULE_TEXT[c.rule]}</p>
            {c.groups.map(g => (
              <div key={g.title} className={s.group}>
                {g.title && <h3 className={s.small}>{g.title}</h3>}
                <ul>
                  {g.jobs.map(j => (
                    <li key={j.name}>
                      <OneJob
                        job={j}
                        open={shown === j.name}
                        onOpen={open => {
                          setShown(open ? j.name : null)
                          if (!open && wanted) places.set({ at: null })
                        }}
                        now={c.rule}
                        boss={role === 'manager'}
                        away={away}
                        moved={moved === j.name}
                        onRule={rule =>
                          run([step('setRule', { job: j.name, rule })], undefined, () => {
                            follow.current = true
                            setMoved(j.name)
                          })
                        }
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}

interface OneJobProps {
  job: Job
  open: boolean
  onOpen(open: boolean): void
  now: Rule
  boss: boolean
  away: string | null
  moved: boolean
  onRule(rule: Rule): void
}
function OneJob({ job, open, onOpen, now, boss, away, moved, onRule }: OneJobProps) {
  const look = useLook()
  return (
    <Popover
      label={job.text}
      open={open}
      onOpen={onOpen}
      place="bottom start"
      button={
        <Button id={`job-${job.name}`} kind="bare" size="low" className={cx(s.job, moved && s.moved)}>
          {job.text}
        </Button>
      }
    >
      {close => (
        <div className={s.card}>
          <h3 className="strong">{job.text}</h3>
          {job.help && <p>{job.help}</p>}
          {job.needs && <p className="soft">What it has to know: {job.needs}.</p>}
          {job.fixed && <p className="soft">{job.fixed}</p>}
          {job.rules.length > 0 &&
            (boss ? (
              <div role="group" aria-label="What Guest AI does" className={s.rules}>
                {job.rules.map(r => (
                  <Button
                    key={r}
                    kind="bare"
                    aria-pressed={r === now}
                    why={r === now ? null : away}
                    onClick={() => {
                      close()
                      if (r !== now) onRule(r)
                    }}
                  >
                    <span className={s.tick}>{r === now && <Icon name="check" />}</span>
                    {RULE[r]}
                  </Button>
                ))}
              </div>
            ) : (
              <p>{askWhom(look)}</p>
            ))}
        </div>
      )}
    </Popover>
  )
}

/** What the page says: what it has learned about the rules, or why some of them stay as they are. */
export function MayVoice() {
  const look = useLook()
  const { role } = useMe()
  const work = useItsWork()
  const away = useHotel(n => n.status === 'away')
  const dark = useDark('page')
  const [put, setPut] = useKept('record advice', '')
  const { run, error } = useAct()
  const advice = role === 'manager' ? adviceOf(look, work) : null
  const name = advice && `${advice.job} ${advice.to}`
  if (!advice || name === put)
    return (
      <Says className={s.idle}>
        <Say>{role === 'manager' ? 'Money, cancellations and messages always wait for a person. That cannot be loosened.' : askWhom(look)}</Say>
      </Says>
    )
  return (
    <Says>
      <Say live>{error || advice.text}</Say>
      <Acts>
        <Button kind={dark} why={away ? 'That needs a connection.' : null} onClick={() => run([step('setRule', { job: advice.job, rule: advice.to })])}>
          {advice.button}
        </Button>
        <Button onClick={() => setPut(name!)}>Not now</Button>
      </Acts>
    </Says>
  )
}
