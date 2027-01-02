'use client'
// The answer of Guest AI. It grows out of the box, and it goes back into it.
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { ALL_SEEN, type Draft, type Reply, type Row } from '@/ai/types'
import { jobOf } from '@/core/jobs'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { giveCursor } from '@/ui/press'
import { Acts, Say } from '@/ui/say'
import { AWAY, useApp, useDark, useHotel, useLook, useMe, useOpen, usePlace, useTalk } from '../app'
import type { Exchange, Plan } from '../conversation'
import { fromDraft, keyOf } from '../open/new/form'
import { useMark } from '../parts/mark'
import { Papers } from '../parts/paper'
import { Homes } from '../parts/homes'
import { stageFor, stageOf } from '../scene'
import { opens } from '../shows'
import { keyName } from './keys'
import s from './answer.module.css'

/** More lines than this are a list to unfold. */
const FEW = 6
const LONG = 8000

export function AnswerPane() {
  const x = useTalk(t => t.list.find(y => y.id === t.open) ?? null)
  const { page } = usePlace()
  // What was asked for by its name is simply shown, see Follow.
  if (!x) return null
  return x.reply?.go && x.state === 'answer' ? <Follow key={`${x.id} ${x.at}`} x={x} /> : page === 'chat' ? null : <Answer key={x.id} x={x} />
}

/** The same in the chat: what somebody said at the right, and what became of it below. */
export function Turn({ x }: { x: Exchange }) {
  const [how, setHow] = useState(false)
  return (
    <li className={s.turn} data-turn={x.state}>
      <p className={s.mine}>
        {x.file ? x.asked.split('\n').map((line, i) => <span key={i}>{line}</span>) : x.asked}
        {x.file && <span className={s.file}>{x.file.name}</span>}
      </p>
      <div className={s.theirs}>
        {x.reply?.go && x.state === 'answer' ? <p className="soft">Opened.</p> : <Body x={x} />}
        {how && <How x={x} />}
        <Foot x={x} how={how} onHow={() => setHow(!how)} />
      </div>
    </li>
  )
}

/** "Open the calendar": the screen goes there, and that is the whole answer. */
function Follow({ x }: { x: Exchange }) {
  const { talk } = useApp()
  const open = useOpen()
  const go = useEffectEvent(() => {
    if (x.reply?.show) open.show(x.reply.show)
    talk.show(null)
  })
  useEffect(() => go(), [])
  return null
}

function Answer({ x }: { x: Exchange }) {
  const { talk } = useApp()
  const look = useLook()
  const [how, setHow] = useState(false)
  const pane = useRef<HTMLElement>(null)
  const r = x.reply
  const steps = x.state === 'plan' ? x.plan?.steps : undefined
  const show = x.state === 'answer' ? r?.show : undefined
  // The rooms it is about are lit as long as it is open.
  const stage = useMemo(() => (steps ? stageOf(look, steps) : stageFor(look, show)), [look, steps, show])
  useMark(stage)
  // What waits for a yes, or for a choice, is where the cursor of the keyboard goes next.
  const close = () => {
    const inside = pane.current?.contains(document.activeElement)
    talk.show(null)
    if (inside) document.getElementById('box')?.focus()
  }
  return (
    <section ref={pane} className={s.pane} aria-label="Answer">
      <header className={s.head}>
        <p className={s.asked}>
          {x.file ? x.asked.split('\n').map((line, i) => <span key={i}>{line}</span>) : x.asked}
          {x.file && <span className={s.file}>{x.file.name}</span>}
        </p>
        <Button kind="bare" size="low" round aria-label="Close the answer" onClick={close}>
          <Icon name="close" />
        </Button>
      </header>
      <div className={s.body}>
        <Body x={x} />
        {how && <How x={x} />}
      </div>
      <Foot x={x} how={how} onHow={() => setHow(!how)} />
    </section>
  )
}

function Body({ x }: { x: Exchange }) {
  const { talk } = useApp()
  const r = x.reply
  if (x.state === 'line') return <p className="soft">This waits until the question before it is answered.</p>
  if (x.state === 'thinking') return <Thinking x={x} />
  if (x.state === 'stopped') return <p>Stopped. Nothing was changed.</p>
  if (x.state === 'failed') return <p role="status">{x.error}</p>
  if (x.state === 'plan')
    return (
      <>
        <Proposal plan={x.plan!} say={r?.say ?? ''} />
        {!!r?.rows?.length && <Rows x={x} rows={r.rows} />}
        <Choose x={x} choices={r?.choose} />
      </>
    )
  if (x.state === 'done')
    return (
      <>
        {r?.say && <Say live>{r.say}</Say>}
        <Did lines={x.did} />
        {x.file && !!r?.rows?.length && <Rows x={x} rows={r.rows} />}
      </>
    )
  if (x.state === 'no') return <p>Left as it is.</p>
  if (!r) return null
  return (
    <>
      {r.say && <Say live>{r.say}</Say>}
      {r.map && <Homes map={r.map} />}
      {!!r.papers?.length && <Papers asks={r.papers} />}
      {!!r.rows?.length && <Rows x={x} rows={r.rows} />}
      <Choose x={x} choices={r.choose} />
      {!r.choose?.length && !r.rows?.length && !!r.examples?.length && (
        <>
          <p className="small soft">You could say:</p>
          <ul className={s.examples}>
            {r.examples.slice(0, 3).map(t => (
              <li key={t}>
                <button type="button" onClick={() => talk.ask(t)}>
                  {t}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

/** One press answers a question of Guest AI, or changes what waits for a yes. */
function Choose({ x, choices = [] }: { x: Exchange; choices?: Reply['choose'] }) {
  const { talk } = useApp()
  if (!choices.length) return null
  return (
    <div className={s.choose}>
      {choices.map(c => (
        <Button key={c.ask} onClick={() => talk.choose(x.id, c)} className={s.choice}>
          <span>{c.text}</span>
          {c.sub && <span className="small soft">{c.sub}</span>}
        </Button>
      ))}
    </div>
  )
}

/** The form opens with everything that was understood. It is a form of its own, so nothing that somebody else had begun is lost. */
function useDraft() {
  const { places, kept } = useApp()
  return (what: string, draft: Draft) => {
    if (!kept.has(keyOf(what))) kept.set(keyOf(what), fromDraft(draft))
    places.open({ new: what })
  }
}

/** Claude looks something up. What was written never moves, and there is no button before the end. */
function Thinking({ x }: { x: Exchange }) {
  const { store } = useApp()
  const p = x.progress
  const [long, setLong] = useState(false)
  const since = p?.since ?? 0
  useEffect(() => {
    const t = setTimeout(() => setLong(true), Math.max(0, since + LONG - store.now()))
    return () => clearTimeout(t)
  }, [since, store])
  return (
    <div role="status">
      <p className="soft">{p?.doing || 'Looking'}</p>
      {p?.text && <p className={s.coming}>{p.text}</p>}
      {long && !p?.text && <p className="soft">Still looking. You can go on working, I will put the answer here.</p>}
    </div>
  )
}

/** What was done. When it was a lot, the first lines are enough. */
function Did({ lines }: { lines: readonly string[] }) {
  const [all, setAll] = useState(false)
  const shown = all || lines.length <= FEW ? lines : lines.slice(0, FEW - 1)
  return (
    <>
      <ul className={s.done}>
        {shown.map((line, i) => (
          <li key={i}>
            <Icon name="check" /> {line}
          </li>
        ))}
      </ul>
      <More all={all} rest={lines.length - shown.length} onAll={setAll} />
    </>
  )
}

/** The button stays where it is, so that the keyboard does not lose its place. */
function More({ all, rest, onAll }: { all: boolean; rest: number; onAll(all: boolean): void }) {
  return rest > 0 || all ? (
    <Button kind="bare" size="low" aria-expanded={all} onClick={() => onAll(!all)}>
      {all ? 'Fewer lines' : `and ${rest} more`}
    </Button>
  ) : null
}

function Proposal({ plan, say }: { plan: Plan; say: string }) {
  const [all, setAll] = useState(false)
  // What was sent is gone, and everybody knows that. Everything else that is for good is said.
  const forGood = [...new Set(plan.steps.map(s => (s.job === 'message' ? '' : (jobOf(s.job)?.final ?? ''))))].filter(Boolean).join(' ')
  const shown = all || plan.says.length <= ALL_SEEN ? plan.says : plan.says.slice(0, 3)
  return (
    <div role="status">
      {plan.changed && <p className="strong">This changed a moment ago. Please read it again.</p>}
      {say && <Say>{say}</Say>}
      <ol className={s.steps}>
        {shown.map((line, i) => {
          const [first, ...more] = line.split('\n')
          return (
            <li key={i}>
              {plan.says.length > 1 && <span className="soft">{i + 1}</span>}
              <div>
                <p>{first}</p>
                {more.length > 0 && <p className={s.more}>{more.join('\n')}</p>}
              </div>
            </li>
          )
        })}
      </ol>
      <More all={all} rest={plan.says.length - shown.length} onAll={setAll} />
      {forGood && !plan.error && <p className="strong">{forGood}</p>}
      {plan.error && <p className="strong">{plan.error}</p>}
    </div>
  )
}

function Rows({ x, rows }: { x: Exchange; rows: readonly Row[] }) {
  const { talk } = useApp()
  const fill = useDraft()
  const look = useLook()
  const open = useOpen()
  const list = useRef<HTMLUListElement>(null)
  const [all, setAll] = useState((x.line ?? 0) >= FEW)
  const press = (r: Row, i: number) => {
    if (r.draft) {
      talk.show(null)
      return fill(`asked${x.id}-${i}`, r.draft)
    }
    talk.follows(x.id, i)
    open.show({ booking: r.booking, thread: r.thread, rooms: r.room ? [r.room] : undefined })
  }
  // Something was opened from here and is closed again. The keyboard goes on where it was.
  const back = useEffectEvent(() => {
    const free = !document.activeElement || document.activeElement === document.body
    if (x.line !== null && free) giveCursor(list.current?.children[x.line]?.querySelector('button') ?? null)
  })
  useEffect(() => back(), [])
  return (
    <>
      <ul ref={list} className={s.rows}>
        {(all ? rows : rows.slice(0, FEW)).map((r, i) => {
          // Somebody else may have removed it in the meantime.
          const there = r.draft || (r.booking && look.booking(r.booking)) || (r.thread && look.h.get('threads', r.thread)) || (r.room && look.room(r.room))
          const words = (
            <>
              <span className="strong">{r.text}</span>
              {r.sub && <span className="small soft">{r.sub}</span>}
            </>
          )
          return (
            <li key={i}>
              {there ? (
                <button type="button" className={s.row} onClick={() => press(r, i)}>
                  {words}
                </button>
              ) : (
                <div className={s.row}>{words}</div>
              )}
            </li>
          )
        })}
      </ul>
      <More all={all && rows.length > FEW} rest={all ? 0 : rows.length - FEW} onAll={setAll} />
    </>
  )
}

function How({ x }: { x: Exchange }) {
  const looked = x.reply?.looked ?? []
  return (
    <p className="small soft">
      {looked.length > 0 && `Looked at: ${looked.join(', ')}. `}
      {x.state === 'plan' ? 'Nothing happens before you say yes.' : x.state === 'done' ? 'It did not ask first because this can be taken back, or because you had said yes.' : 'Nothing was changed.'}
    </p>
  )
}

function Foot({ x, how, onHow }: { x: Exchange; how: boolean; onHow(): void }) {
  const { talk } = useApp()
  const me = useMe()
  const fill = useDraft()
  const { page, params } = usePlace()
  const look = useLook()
  const open = useOpen()
  const nights = useTalk(n => n.nights)
  const dark = useDark('answer')
  // In the chat more than one can wait. The dark button belongs to the newest question.
  const go = useTalk(t => t.open === x.id) ? dark : 'quiet'
  const away = useHotel(n => n.status === 'away')
  const r = x.reply
  if (x.state === 'line' || x.state === 'thinking')
    return (
      <Acts>
        <Button onClick={() => talk.stop(x.id)}>Stop</Button>
      </Acts>
    )
  const buttons = []
  if (x.state === 'plan') {
    if (!x.plan!.error)
      buttons.push(
        <Button key="yes" kind={go} keys={keyName('Enter')} why={away ? AWAY : null} onClick={() => talk.yes(x.id)}>
          {x.plan!.button}
        </Button>,
      )
    buttons.push(
      <Button key="no" onClick={() => talk.no(x.id)}>
        {x.plan!.error ? 'Leave it' : 'No'}
      </Button>,
    )
  }
  if (x.state === 'failed' || x.state === 'stopped')
    buttons.push(
      <Button key="again" onClick={() => talk.again(x.id)}>
        Try again
      </Button>,
    )
  if (x.state === 'answer' && r) {
    if (r.draft)
      buttons.push(
        <Button key="draft" onClick={() => (talk.show(null), fill(`asked${x.id}`, r.draft!))}>
          Fill in the booking
        </Button>,
      )
    else {
      const words = opens(r, { look, role: me.role, page, params, nights })
      if (words)
        buttons.push(
          // It has done what it was there for. When what it opens is closed, it is back, see makesRoom.
          <Button key="open" onClick={() => (open.show(r.show!), talk.show(null))}>
            {words}
          </Button>,
        )
    }
  }
  const { looked = [] } = r ?? {}
  if (!buttons.length && !looked.length && x.state !== 'plan') return null
  return (
    <Acts className={s.foot}>
      {buttons}
      {(looked.length > 0 || x.state === 'plan') && (
        <Button kind="bare" aria-expanded={how} className={s.how} onClick={onHow}>
          How
        </Button>
      )}
    </Acts>
  )
}
