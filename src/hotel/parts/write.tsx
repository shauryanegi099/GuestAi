'use client'
// Where an answer to a guest is written. When Guest AI has written one, it stands in the field for somebody to read, change and send.
import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { firstName } from '@/ai/button'
import { step, type Step } from '@/core/jobs'
import { FACTS } from '@/core/jobs/hotel'
import { threadName } from '@/core/jobs/talk'
import type { Look } from '@/core/look'
import { readMessage, readText } from '@/core/read'
import { sentences } from '@/core/run'
import type { Id, Message, Thread } from '@/core/types'
import { Button, type ButtonProps } from '@/ui/button'
import { copyText } from '@/ui/clipboard'
import { TextArea } from '@/ui/field'
import { Fold } from '@/ui/fold'
import { Acts, Say } from '@/ui/say'
import { useTyped } from '@/ui/typed'
import { useApp, useLook, useMe, useReader } from '../app'
import { Act } from './act'
import { useAnswer, type Written } from './answer'
import s from './write.module.css'

export const LONGEST = 900

/** What somebody has begun to write. null: the words of Guest AI stand there, as they are. */
export interface Draft {
  text: string
  /** They want to write it themselves, without what Guest AI would do. */
  alone: boolean
  /** The last message they had seen. */
  after: Id | null
  /** The words of Guest AI with which it began. */
  from?: string
  /** Their own words, while they look at those of Guest AI again. */
  aside?: string
}

const keyOf = (thread: Id | null, booking: Id | null) => `write ${thread ?? booking}`
/** The last words in a conversation, of either side. */
const newestOf = (l: Look, thread: Id | null): Message | null => (thread ? l.h.by('messages', 'thread', thread).reduce<Message | null>((a, b) => (a && a.at > b.at ? a : b), null) : null)

/** What was begun and not sent yet. It is the same wherever this conversation is shown. */
export function useDraft(thread: Id | null, booking: Id | null = null): [Draft | null, (next: Draft | null) => void] {
  const { kept } = useApp()
  const key = keyOf(thread, booking)
  const draft = useSyncExternalStore(kept.subscribe, () => (kept.get(key) as Draft | undefined) ?? null, () => null)
  return [draft, useCallback((next: Draft | null) => void (next ? kept.set(key, next) : kept.delete(key)), [kept, key])]
}
/** Puts words into the field before it opens, below whatever somebody has already begun there. */
export function useBegin() {
  const { kept, store } = useApp()
  return useCallback(
    (thread: Id | null, booking: Id | null, words: string) => {
      const key = keyOf(thread, booking)
      const begun = (kept.get(key) as Draft | null | undefined)?.text
      kept.set(key, { text: !begun ? words : begun.includes(words) ? begun : `${begun}\n\n${words}`, alone: true, after: newestOf(store.look, thread)?.id ?? null } satisfies Draft)
    },
    [kept, store],
  )
}
/** Nobody should believe that a message has gone out when it has not. */
export const NO_MAIL = 'Guest AI cannot send email yet. This is only written down here.'

/** "Move Elena to 210, close 109 and send" */
const andSend = (button: string) => `${button.replace(/ and (?=[^,]*$)/, ', ')} and send`

export interface WriteProps {
  /** The conversation. null: there is none yet, and the first message to this booking begins it. */
  thread: Thread | null
  booking: Id | null
  label: string
  /** Whether its button is the dark one. */
  kind?: ButtonProps['kind']
  autoFocus?: boolean
  /** The field grows up to so many lines. */
  most?: number
  /** The id of what is answered, so that it is heard with the field. */
  about?: string
  /** What comes next when nobody waits here. It is the first button then, and the dark one. */
  next?: ReactNode
  /** One more way to help this guest. */
  more?: ReactNode
  /** It is sent, or needs no answer. */
  onSent?(): void
}
export function Write({ thread, booking, label, kind = 'quiet', autoFocus, most, about, next, more, onSent }: WriteProps) {
  const look = useLook()
  const reader = useReader()
  const { store, kept } = useApp()
  const own = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useDraft(thread?.id ?? null, booking)
  const [told, setTold] = useState(false)
  const [facts, setFacts] = useState(false)
  const answer = useAnswer(thread?.id ?? null)
  const last = newestOf(look, thread?.id ?? null)
  const who = thread ? firstName(threadName(look, thread)) : ''

  const touched = !!draft && (draft.alone || draft.text !== draft.from)
  // What was promised is not possible any more, and it stands in words that somebody has already changed.
  const old = touched && !draft.alone && !!answer && draft.from !== answer.text
  // Guest AI gives way to words that somebody has already written.
  const mine = !answer || old || (touched && draft.alone)
  const text = touched ? draft.text : (answer?.text ?? '')
  const does: readonly Step[] = useMemo(() => (mine || !answer ? [] : answer.steps), [mine, answer])
  const steps = useMemo(() => [...does, step('message', thread ? { thread: thread.id, text } : { booking: booking!, text })], [does, thread, booking, text])
  const says = useMemo(() => {
    void look
    const plan = touched ? null : store.preview(steps, 'ai')
    return plan?.ok ? sentences(plan.done) : undefined
  }, [touched, steps, store, look])
  const r = readMessage(text)
  // Somebody wrote again while this was typed: the guest, or a colleague who was faster.
  const again = touched && draft.text.trim() && draft.after !== (last?.id ?? null) ? last : null
  const waits = !thread || thread.open
  const over = !!answer?.over && !text

  const change = (to: string) => {
    setTold(false)
    // An empty field without anything to go back to is as if nobody had been here.
    if (!to && !answer?.text && !draft?.aside) return setDraft(null)
    const now = { after: last?.id ?? null, alone: !answer, ...(answer && { from: answer.text }), ...(draft?.aside && { aside: draft.aside }) }
    setDraft({ ...now, ...(touched && draft), ...(!text && { after: now.after }), text: to })
  }
  /** Something else stands in the field. What they had written themselves is not lost. */
  const put = (to: string, alone: boolean) => {
    setTold(false)
    const aside = (touched && draft.text.trim() && draft.text !== answer?.without ? draft.text : draft?.aside) || undefined
    setDraft({ text: to, alone, after: last?.id ?? null, ...(answer && { from: answer.text }), ...(aside && { aside }) })
    goOn()
  }
  const toField = () => requestAnimationFrame(() => own.current?.querySelector('textarea')?.focus({ preventScroll: true }))
  /** Other words stand there. On a phone the cursor would bring up the keyboard, and most often they are only read and sent. */
  const goOn = () => (matchMedia('(pointer: coarse)').matches ? requestAnimationFrame(() => own.current?.querySelector<HTMLElement>('[data-send]')?.focus({ preventScroll: true })) : toField())
  const done = () => {
    setTold(false)
    setDraft(null)
    onSent?.()
  }
  const send = (
    <Act
      key="send"
      kind={over || facts || (!waits && !text) ? 'quiet' : kind}
      data-send=""
      steps={steps}
      how={touched || !answer ? undefined : { via: 'ai', yes: true, expect: says }}
      ready={() => {
        setTold(!r.ok)
        if (!r.ok) toField()
        return r.ok
      }}
      onDone={done}
      // Nobody has to type it again.
      onLate={() => touched && !kept.has(keyOf(thread?.id ?? null, booking)) && setDraft(draft)}
    >
      {again?.from === 'hotel' ? 'Send mine too' : does.length && answer?.button ? andSend(answer.button) : 'Send'}
    </Act>
  )
  const end = thread?.open && (
    <Act key="end" kind={over ? kind : 'quiet'} steps={[step('thread', { thread: thread.id, open: false })]} onDone={done}>
      Mark as done
    </Act>
  )
  return (
    <div ref={own} data-write="" className={s.write}>
      {again ? (
        <Say small live className={s.says}>
          {again.from === 'guest' ? `${who} wrote again.` : `${firstName(again.by)} answered ${who} ${look.when(again.at)}.`} {old && 'What I had offered may not be right any more. '}Your text is still here.
        </Say>
      ) : old ? (
        <Say small live className={s.says}>
          The hotel has changed since you began, so what I had offered is not right any more. Your text is still here.
        </Say>
      ) : waits && thread && !reader ? (
        !touched && (
          <Say small className={s.says}>
            Writing an answer.
          </Say>
        )
      ) : (
        answer && !mine && <About answer={answer} kind={kind} facts={facts} onFacts={open => (setFacts(open), !open && goOn())} />
      )}
      <TextArea
        label={label}
        letters={LONGEST}
        least={2}
        most={most}
        autoFocus={autoFocus}
        aria-describedby={about}
        value={text}
        onChange={change}
        error={told && !r.ok ? r.error : null}
        hint={<Hint text={r.ok ? r.value : ''} thread={thread} booking={booking} />}
        onKeyDown={e => {
          if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return
          e.preventDefault()
          e.stopPropagation()
          if (!e.repeat) own.current?.querySelector<HTMLElement>(text ? '[data-send]' : '[data-go], [data-send]')?.click()
        }}
      />
      <Acts className={s.acts}>
        {!waits && !text && next}
        {over ? [end, send] : send}
        {(again || old) && answer?.text && <Button onClick={() => put(answer.text, false)}>Write a new answer</Button>}
        {!again && !old && touched && (draft.alone || !text.trim()) && answer?.text && <Button onClick={() => put(answer.text, false)}>Use the answer</Button>}
        {!again && !mine && does.length > 0 && <Button onClick={() => put(answer?.without ?? '', true)}>Only answer</Button>}
        {draft?.aside && !again && draft.aside !== text && <Button onClick={() => (setDraft({ ...draft, text: draft.aside!, alone: true, aside: undefined }), goOn())}>Back to my text</Button>}
        {more}
        {!over && end}
      </Acts>
    </div>
  )
}

/** What Guest AI says about its answer, and the facts it rests on. What it does not know can be written down for good. */
function About({ answer, kind, facts, onFacts }: { answer: Written; kind: ButtonProps['kind']; facts: boolean; onFacts(open: boolean): void }) {
  const me = useMe()
  const { missing } = answer
  const ask = missing && me.role === 'manager'
  return (
    <div className={s.says}>
      <Say small>
        {answer.says}
        {answer.used.length > 0 && <p className="small soft">Based on: {answer.used.join(', ')}</p>}
        {ask && !facts && (
          <Button size="low" className={s.once} onClick={() => onFacts(true)}>
            Write the answer once
          </Button>
        )}
      </Say>
      <Fold open={!!ask && facts}>{ask && facts && <Fact key={missing} name={missing} kind={kind} onClose={() => onFacts(false)} />}</Fold>
    </div>
  )
}
/** Kept with the facts of the hotel, and used for every guest who asks the same. */
function Fact({ name, kind, onClose }: { name: string; kind: ButtonProps['kind']; onClose(): void }) {
  const fact = useTyped('', t => readText(t, 300, 'The answer'))
  return (
    <div
      className={s.fact}
      onKeyDown={e => {
        if (e.key !== 'Escape' || e.defaultPrevented) return
        e.preventDefault()
        onClose()
      }}
    >
      <TextArea label={FACTS[name]} least={1} most={3} letters={300} autoFocus hint="Every guest who asks gets this answer." {...fact.bind} onBlur={undefined} />
      <Acts className={s.acts}>
        <Act kind={kind} ready={fact.show} steps={() => [step('setHotel', { facts: { [name]: fact.text } })]} onDone={onClose}>
          Keep this answer
        </Act>
        <Button onClick={onClose}>Leave it</Button>
      </Acts>
    </div>
  )
}

/** Nothing leaves the hotel yet, so the words have to get to the guest in another way. */
function Hint({ text, thread, booking }: { text: string; thread: Thread | null; booking: Id | null }) {
  const look = useLook()
  /** The words that were pressed last, and whether they are ready to be pasted. */
  const [copied, setCopied] = useState<{ text: string; done: boolean } | null>(null)
  const b = look.booking(booking)
  const email = look.h.get('guests', thread?.guestId ?? b?.guestId)?.email
  return (
    <>
      {NO_MAIL}
      {text && (
        <>
          {' '}
          <button type="button" className={s.link} onClick={() => void copyText(text).then(done => setCopied({ text, done }))}>
            {copied?.text !== text ? 'Copy the text' : copied.done ? 'Copied' : 'Mark it and copy it yourself'}
          </button>
          {email && (
            <a className={s.link} href={`mailto:${email}?subject=${encodeURIComponent(look.hotel.name)}&body=${encodeURIComponent(text)}`}>
              Open in your email
            </a>
          )}
        </>
      )}
    </>
  )
}
