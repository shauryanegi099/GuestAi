'use client'
// Seven questions, and the hotel grows while somebody answers them. The name comes first, because a registered hotel stands there at once. The person comes last: nobody gives an address before they have seen their own hotel.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react'
import { flushSync } from 'react-dom'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import type { Id } from '@/core/types'
import { drawingOf } from '@/hotel/building/drawing'
import { usePaint } from '@/hotel/building/paint'
import { Model } from '@/hotel/building/questions'
import { Hall, HallContext, Home } from '@/hotel/theatre/hall'
import type { Model as Hotel, Scene } from '@/hotel/theatre/theatre'
import { useAwake } from '@/hotel/use-media'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { leaveFor } from '@/ui/goes'
import { Mark } from '@/ui/icon'
import { Lit } from '@/ui/lit'
import { still } from '@/ui/still'
import { Code } from '../public/code'
import { Title } from '../public/entry'
import { readMet } from '@/guide/met'
import { isThere, keepThere } from '@/guide/there'
import { onTheWay, Under, useComing, type Coming } from './coming'
import { useTour } from '@/guide/tour-store'
import { send } from '../public/send'
import { Fall, useOff, useReady, useSky } from '../public/sky'
import { drawn, fromThere, given, KEEP, KINDS, lampOf, NAME, named, newDraft, NUMBERS, PARTS, setupOf, SHAPE, SIZE, sizeText, STEP_OF, STEPS, stepsOf, wrongAt, type Draft, type Drawn, type Who, type Wrong } from './draft'
import { zoneHere } from './guess'
import { forget, keep, kept, type Saved } from './keep'
import { Kinds } from './kinds'
import { Numbered, useChosen, type Chosen } from './numbers'
import { Keep, Named, Parted, Shaped, Sized } from './questions'
import s from './new.module.css'

/** What the dark button says before each question. */
const NEXT: Record<number, string> = { [SHAPE]: 'Next: what it looks like', [SIZE]: 'Next: how big is it', [PARTS]: 'Next: what else is in it', [NUMBERS]: 'Next: the room numbers', [KINDS]: 'Next: the kinds of rooms', [KEEP]: 'Next: keep it' }
/** The day goes by while somebody builds, from the morning to the first evening. */
const HOURS = [9, 10.5, 12, 13.5, 15, 17, 18.5]
const LOST = { owner: '', email: '', password: '' }
/** What somebody has told Guest AI in the welcome need not be typed again. */
const fresh = () => named(newDraft(zoneHere()), readMet().hotel ?? '', zoneHere())

const modelOf = (plan: Drawn, step: number): Hotel => ({
  building: plan.building,
  rooms: plan.rooms.map(({ id, number, floor, wing, side, slot }) => ({ id, number, floor, wing, side, slot })),
  states: Object.fromEntries(plan.rooms.map(r => [r.id, 'available' as const])),
  hour: HOURS[step - 1]!,
})

export function Setup({ other }: { other: string | null }) {
  const [draft, setDraft] = useState(() => newDraft('America/New_York'))
  const [reached, setReached] = useState(1)
  /** Whether this browser keeps it. */
  const [saved, setSaved] = useState(false)
  /** A hotel that somebody began another time. */
  const [found, setFound] = useState<Saved | null>(null)
  const [before, setBefore] = useState<Saved | null>(null)
  const [who, setWho] = useState<Who>(LOST)
  const [wrong, setWrong] = useState<(Wrong & { id: string }) | null>(null)
  const [making, setMaking] = useState(false)
  const [code, setCode] = useState('')
  const [open, setOpen] = useState<Id | null>('k1')
  const coming = useComing()

  // Only the browser knows what was begun here, and where the hotel is.
  const awake = useAwake()
  const [began, setBegan] = useState(false)
  if (awake && !began) {
    setBegan(true)
    const [old, there] = [kept(), isThere()]
    if (there) {
      // They have just found it in Cloudbeds, together with Guest AI.
      const { draft: filled, says } = fromThere(fresh(), there.hotel, zoneHere())
      setDraft(filled)
      setOpen(filled.kinds[0]!.id)
      coming.comes(there.key, says)
      setBefore(old)
    } else if (old) {
      setDraft(old.draft)
      setOpen(old.draft.kinds[0]!.id)
      if (old.here) {
        setReached(old.step)
        setSaved(true)
      } else setFound(old)
    } else setDraft(fresh())
    setWho({ ...LOST, owner: readMet().name ?? '' })
  }

  // It has arrived, so nobody else needs to know the key.
  useEffect(() => keepThere(null), [])

  const asked = Number(useSearchParams().get('step'))
  const steps = stepsOf(draft)
  const step = steps.filter(n => n <= Math.min(reached, asked || 1)).at(-1) ?? NAME
  const [last, next] = [steps.filter(n => n < step).at(-1), steps.find(n => n > step)]
  const plan = useMemo(() => drawn(draft), [draft])
  /** What a field has said when it was left a moment ago is not in the draft of this picture yet. */
  const latest = useRef(draft)
  useLayoutEffect(() => void (latest.current = draft), [draft])
  const chosen = useChosen(plan, () => setWrong(null))
  const way = useWay(step)
  const words = useRef<HTMLElement>(null)
  // Whoever comes back after the hotel was made begins a new one, and the address says so too.
  useEffect(() => {
    if (began && asked > step) history.replaceState(null, '', `/new${step > 1 ? `?step=${step}` : ''}`)
  }, [began, asked, step])

  const change = (next: Draft, to = reached) => {
    setDraft(next)
    setWrong(null)
    setSaved(keep(to, next))
  }
  const go = (to: number) => {
    const far = Math.max(reached, to)
    setReached(far)
    setSaved(keep(far, latest.current))
    setWrong(null)
    chosen.none()
    way(to)
  }
  /** Shows a mistake where it was made. */
  const point = (w: Wrong) => {
    const kind = w.at === undefined ? null : latest.current.kinds[w.at]?.id
    setWrong({ ...w, id: kind ? `${w.field}-${kind}` : w.field === 'rooms' ? 'which' : w.field })
    if (kind) setOpen(kind)
    if (w.step !== step) way(w.step)
  }
  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (making) return
    const form = e.currentTarget
    // What stands in a field counts when somebody leaves it, and Enter does not leave it.
    const at = document.activeElement
    if (at instanceof HTMLElement && form.contains(at)) flushSync(() => at.blur())
    const [now, bad] = [latest.current, [...form.querySelectorAll<HTMLElement>('[aria-invalid="true"]')].find(isSeen)]
    if (bad) return (bad.matches('input, textarea, button') ? bad : bad.querySelector<HTMLElement>('input, button'))?.focus()
    if (step < KEEP) {
      const w = wrongAt(now, drawn(now), step)
      return w ? point(w) : go(stepsOf(now).find(n => n > step)!)
    }
    const r = setupOf(now, drawn(now), who, Date.now())
    if (!r.ok) return point(r.wrong)
    setWrong(null)
    setMaking(true)
    const a = (await send<{ code?: string }>('/api/new', { setup: r.setup, password: who.password })) as { ok: boolean; error?: string; field?: keyof typeof STEP_OF; at?: number; code?: string }
    if (a.ok) {
      forget()
      setCode(a.code ?? ' ')
      // Everybody who is booked there comes over while they write down the code.
      return coming.bring(r.setup, now.kinds.map(k => k.there))
    }
    setMaking(false)
    point({ step: (a.field && STEP_OF[a.field]) ?? KEEP, field: a.field ?? '', error: a.error ?? '', taken: a.field === 'email', ...(a.at !== undefined && { at: a.at }) })
  }

  const asks = !found && !code
  useCursor(words, asks ? step : 0, wrong)
  const first = draft.kinds[0]!.id
  const brush = step === KINDS && draft.kinds.length > 1 ? (draft.kinds.find(k => k.id === open)?.id ?? null) : null
  // On the board every number has to stay readable, so no light falls across it.
  const lamp = asks && (step === NUMBERS || step === KINDS) ? null : lampOf(plan)
  const give = (ids: Id[]) => {
    if (!brush) return
    const now = new Set(ids)
    const was = plan.rooms.filter(r => r.typeId === brush).map(r => r.id)
    change(given(given(draft, was.filter(id => !now.has(id)), first), ids, brush))
  }
  return (
    <Stand
      hotel={modelOf(plan, asks ? step : KEEP)}
      drawing={plan}
      scene={
        making || code
          ? { shot: { kind: 'arrival' }, lamp }
          : asks && step === NUMBERS
            ? { shot: { kind: 'board' }, only: wrong?.rooms ?? (chosen.rooms.length ? chosen.rooms.map(r => r.id) : null), lamp }
            : asks && step === KINDS
              ? { shot: { kind: 'board' }, only: brush ? plan.rooms.filter(r => r.typeId === brush).map(r => r.id) : null }
              : { shot: { kind: 'building' }, lamp }
      }
      paint={
        !asks ? null
        : step === NUMBERS ? { ids: chosen.rooms.map(r => r.id), onChange: chosen.pick }
        : step === KINDS ? { ids: brush ? plan.rooms.filter(r => r.typeId === brush).map(r => r.id) : [], onChange: ids => (brush ? give(ids) : setOpen(plan.rooms.find(r => r.id === ids[0])?.typeId ?? null)) }
        : null
      }
      saved={saved && asks}
    >
      <Lit as="main" ref={words} className={s.words} data-step={asks ? step : undefined}>
        <div className={s.column}>
          {code ? (
            <Code code={code.trim()} wait={onTheWay(coming)} onGo={() => (useTour.getState().begin(), leaveFor('/today'))}>
              <Under coming={coming} />
            </Code>
          ) : found ? (
            <Found
              saved={found}
              plan={plan}
              onGo={() => {
                setReached(found.step)
                setSaved(keep(found.step, found.draft))
                way(found.step)
                setFound(null)
              }}
              onNew={() => {
                forget()
                setBefore(found)
                setFound(null)
                setDraft(fresh())
                setOpen('k1')
              }}
            />
          ) : (
            <>
              <Progress steps={steps} step={step} reached={reached} onGo={go} />
              <form method="post" noValidate onSubmit={submit} className={s.form}>
                <div key={step} className={s.question} data-question="">
                  <Question step={step} draft={draft} plan={plan} change={change} wrong={wrong} chosen={chosen} who={who} setWho={w => (setWho(w), setWrong(null))} other={other} open={open} setOpen={setOpen} coming={coming} />
                </div>
                <div className={s.foot}>
                  {wrong?.step === step && !wrong.field && (
                    <p role="alert" className={s.wrong}>
                      {wrong.error}
                    </p>
                  )}
                  <div className={s.acts}>
                    <Button submit kind="go" size="tall" aria-busy={making}>
                      {making ? 'Making your hotel' : next ? NEXT[next] : 'Keep my hotel'}
                    </Button>
                    {last && !making && (
                      <Button kind="bare" size="tall" onClick={() => go(last)}>
                        Back
                      </Button>
                    )}
                    {step === NAME && before && (
                      <Button
                        kind="bare"
                        size="tall"
                        onClick={() => {
                          setDraft(before.draft)
                          setReached(before.step)
                          setSaved(keep(before.step, before.draft))
                          setBefore(null)
                          way(before.step)
                        }}
                      >
                        Take the other one again
                      </Button>
                    )}
                  </div>
                </div>
              </form>
            </>
          )}
          <noscript>
            <p className={s.below}>This page works only with JavaScript turned on.</p>
          </noscript>
        </div>
      </Lit>
      <Fall on={words} room={lamp} />
    </Stand>
  )
}

/** Not in a line that is closed. */
const isSeen = (el: HTMLElement) => el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible'

export interface QuestionProps {
  draft: Draft
  plan: Drawn
  change(next: Draft): void
  wrong: Wrong | null
  chosen: Chosen
  who: Who
  setWho(who: Who): void
  /** Who is signed in with this browser now. */
  other: string | null
  /** The kind of room whose line is open. */
  open: Id | null
  setOpen(kind: Id | null): void
  /** Everything that comes from the program they have now. */
  coming: Coming
}
const QUESTIONS = [Named, Shaped, Sized, Parted, Numbered, Kinds, Keep]
function Question({ step, ...rest }: QuestionProps & { step: number }) {
  const One = QUESTIONS[step - 1]!
  return <One {...rest} />
}

/** A window for each question. Those of the answers that are there are lit. */
function Progress({ steps, step, reached, onGo }: { steps: number[]; step: number; reached: number; onGo(step: number): void }) {
  return (
    <nav className={s.steps} aria-label="The questions">
      <ol>
        {steps.map((n, i) => (
          <li key={n}>
            <button type="button" aria-label={`Question ${i + 1}: ${STEPS[n - 1]}`} title={STEPS[n - 1]} aria-current={n === step ? 'step' : undefined} disabled={n > reached} onClick={() => n !== step && onGo(n)} />
          </li>
        ))}
      </ol>
      <span aria-hidden="true">
        {steps.indexOf(step) + 1} of {steps.length}
      </span>
    </nav>
  )
}

function Found({ saved, plan, onGo, onNew }: { saved: Saved; plan: Drawn; onGo(): void; onNew(): void }) {
  const steps = stepsOf(saved.draft)
  return (
    <>
      <Title below={`${saved.draft.name.trim() ? `${saved.draft.name.trim()}, ` : ''}${sizeText(plan)}. You were at question ${steps.filter(n => n <= saved.step).length} of ${steps.length}.`}>Your hotel is still here</Title>
      <div className={cx(s.acts, s.alone)}>
        <Button kind="go" size="tall" onClick={onGo}>
          Go on
        </Button>
        <Button kind="bare" size="tall" onClick={onNew}>
          Start again
        </Button>
      </div>
    </>
  )
}

// ---- the hotel
interface StandProps {
  hotel: Hotel
  drawing: Drawn
  scene: Scene
  /** Rooms are chosen in the hotel. */
  paint: { ids: readonly Id[]; onChange(rooms: Id[]): void } | null
  saved: boolean
  children: ReactNode
}
function Stand({ hotel, drawing, scene, paint, saved, children }: StandProps) {
  const sky = useSky(hotel)
  useEffect(() => sky.theatre.set(hotel), [sky, hotel])
  return (
    <HallContext value={sky}>
      <div className={s.page}>
        <Hall />
        <header className={s.head}>
          <Link href="/" className={s.brand} aria-label="Guest AI, to the first page">
            <Mark />
            Guest AI
          </Link>
          <span role="status" className={cx(s.saved, saved && s.on)}>
            {saved && (
              <>
                Saved in this browser.<span className={s.wide}> Go on whenever you like.</span>
              </>
            )}
          </span>
        </header>
        <Place scene={scene} paint={paint} drawing={drawing} />
        {children}
      </div>
    </HallContext>
  )
}
function Place({ scene, paint, drawing }: Pick<StandProps, 'scene' | 'paint' | 'drawing'>) {
  const [ready, off] = [useReady(), useOff()]
  const hand = usePaint(paint?.ids ?? [], paint?.onChange ?? (() => {}))
  const paper = useMemo(() => drawingOf(drawing.building), [drawing.building])
  return (
    <div className={s.stage}>
      <Home className={cx(s.home, paint && s.paints)} scene={scene} bind={paint ? { hover: true, pick: true } : { turn: true }} {...(paint && hand)} />
      {/* The same building on paper, until the living one is there, and for good where it cannot live. */}
      <div className={cx(s.paper, ready && !off && s.gone)}>
        <Model of={paper} className={s.drawing} />
      </div>
    </div>
  )
}

// ---- the way through the questions
/** Every question is an address of its own, so the Back button of the browser goes to the question before. */
function useWay(step: number) {
  const trail = useRef<number[]>([])
  useEffect(() => {
    // Whoever goes back with the browser is at a place that they have seen.
    if (trail.current.at(-1) === step) return
    if (trail.current.at(-2) === step) trail.current.pop()
    else trail.current.push(step)
  }, [step])
  return useCallback((to: number) => {
    if (trail.current.at(-1) === to) return
    if (trail.current.at(-2) === to) history.back()
    else history.pushState(null, '', `/new${to > 1 ? `?step=${to}` : ''}`)
  }, [])
}
/** After a step the cursor stands where the answer goes. With a finger only the question is read out, or the keyboard would cover the hotel. */
function useCursor(words: RefObject<HTMLElement | null>, step: number, wrong: { id: string } | null) {
  const was = useRef(step)
  useEffect(() => {
    if (was.current === step) return
    was.current = step
    const page = words.current?.querySelector('[data-question]') ?? words.current
    const fields = [...(page?.querySelectorAll<HTMLInputElement>('input:not([data-later])') ?? [])]
    const typed = fields.filter(f => !['radio', 'checkbox'].includes(f.type))
    const field = matchMedia('(pointer: coarse)').matches ? null : (typed.find(f => !f.value) ?? fields.find(f => f.checked) ?? fields[0])
    ;(field ?? page?.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true })
  }, [words, step])
  useEffect(() => {
    const el = wrong?.id ? document.getElementById(`new-${wrong.id}`) : null
    el?.focus({ preventScroll: true })
    el?.scrollIntoView({ block: 'nearest', behavior: still() ? 'instant' : 'smooth' })
  }, [wrong])
}
