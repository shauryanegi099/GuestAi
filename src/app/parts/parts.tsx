'use client'
import Link from 'next/link'
import { useRef, useState, type ReactNode } from 'react'
import { readEmail, readName, readPassword, readPhone, readText } from '@/core/read'
import { fullDay } from '@/core/days'
import { count } from '@/core/words'
import { STATE, type RoomState } from '@/core/types'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Check, Checks, Choice, Switch } from '@/ui/choice'
import { Days } from '@/ui/days'
import { Field, TextArea } from '@/ui/field'
import { Menu, Popover, PopoverOf, Sheet, type Action } from '@/ui/float'
import { Fold } from '@/ui/fold'
import { Glass, type GlassProps } from '@/ui/glass'
import { Icon } from '@/ui/icon'
import { Line, Lines } from '@/ui/line'
import { Lit } from '@/ui/lit'
import { usePhone } from '@/ui/phone'
import { Step, Steps } from '@/ui/steps'
import { Hours, Tube, type TubePart } from '@/ui/tube'
import { useTyped } from '@/ui/typed'
import { Amounts } from './amounts'
import { Calendars, DayFields } from './calendars'
import { Picks } from './picks'
import { LONG, TODAY } from './read'
import { Together } from './together'
import s from './parts.module.css'

/** The same example twice: on the ground and in the light. */
function Both({ children }: { children: ReactNode }) {
  return (
    <div className={s.both}>
      <div className={s.side} data-on="ground">
        {children}
      </div>
      <Lit className={s.side} data-on="light">
        {children}
      </Lit>
    </div>
  )
}

function Fields() {
  const name = useTyped('', t => readName(t, 'The guest name'))
  const long = useTyped(LONG, t => readName(t, 'The guest name'))
  const email = useTyped('', readEmail, { optional: true })
  const phone = useTyped('', readPhone, { optional: true })
  const secret = useTyped('', t => readPassword(t))
  const note = useTyped('Travelling with a six year old.\nAsked for a quiet room.', t => readText(t, 500, 'The note'))
  const [free, setFree] = useState('')
  return (
    <>
      <Field label="Guest name" name="guest" autoComplete="off" placeholder="First and last name" {...name.bind} />
      <Field label="Guest name" {...long.bind} />
      <div className={s.two}>
        <Field label="Email if you have it" type="email" hint="For the confirmation." {...email.bind} />
        <Field label="Phone" type="tel" {...phone.bind} />
      </div>
      <Field label="Password" type="password" autoComplete="current-password" {...secret.bind} />
      <div className={s.two}>
        <Field label="Price" value={free} onChange={setFree} start="$" end="for one night" />
        <Field label="Only heard" quiet value="No words above it" onChange={() => {}} readOnly />
      </div>
      <TextArea label="Note" hint="Staff see these, guests never do." letters={500} {...note.bind} />
      <button type="button" className="strong" onClick={() => [name, email, phone, secret, note].forEach(f => f.show())}>
        Show what is missing
      </button>
    </>
  )
}

const STATES: (RoomState | null)[] = ['occupied', 'available', 'service', 'closed', null]
const word = (state: RoomState | null) => (state ? STATE[state] : 'No room yet')
function Glasses() {
  const [at, setAt] = useState(0)
  const state = STATES[at % STATES.length]!
  return (
    <>
      {(['medium', 'small', 'dot'] as GlassProps['size'][]).map(size =>
        [false, true].map(calm => (
          <div key={`${size}${calm}`} className={s.row}>
            {STATES.map(state => (
              <span key={word(state)} className={s.sign}>
                <Glass state={state} size={size} calm={calm} />
                <span className="small">{size === 'dot' ? 215 : word(state)}</span>
              </span>
            ))}
          </div>
        )),
      )}
      <div className={s.row}>
        {STATES.map((state, i) => (
          <span key={word(state)} className={s.sign}>
            <Glass state={state} size="large" number={['215', '118', '1204', 'A-1204/2', undefined][i]} />
            <span className="small">{word(state)}</span>
          </span>
        ))}
      </div>
      <div className={s.row}>
        {(['large', 'medium', 'small', 'dot'] as const).map(size => (
          <Glass key={size} state={state} size={size} number="215" />
        ))}
        <Button onClick={() => setAt(at + 1)}>Change it</Button>
        <span role="status">{word(state)}</span>
      </div>
    </>
  )
}

// A day from 11:20 am to 8 pm
const [NOW, NIGHT] = [680, 1200]
const day = (out: number, clean: number, ready: number, comes: number | null): TubePart[] => [
  { kind: 'occupied', from: 0, to: out },
  { kind: 'service', from: clean, to: ready },
  { kind: 'available', from: ready, to: comes ?? 1440 },
  ...(comes === null ? [] : [{ kind: 'coming' as const, from: Math.max(ready, comes), to: 1440 }]),
]
function Tubes() {
  const [sooner, setSooner] = useState(false)
  const mei = sooner ? day(0, NOW, 740, 780) : day(0, 780, 840, 780)
  return (
    <>
      <div className={s.plan}>
        <Tube from={NOW} to={NIGHT} parts={mei} comes={780} big glow />
        <Hours from={NOW} to={NIGHT} now />
      </div>
      <Button onClick={() => setSooner(!sooner)}>Clean 215 {sooner ? 'later' : 'next'}</Button>
      <div className={s.plan}>
        <Tube from={NOW} to={NIGHT} parts={mei} comes={780} />
        <Tube from={NOW} to={NIGHT} parts={day(720, 760, 830, 900)} comes={900} />
        <Tube from={NOW} to={NIGHT} parts={day(700, 1010, 1080, null)} />
        <Tube from={NOW} to={NIGHT} parts={day(0, 0, 0, 1200)} comes={1200} />
        <Tube from={NOW} to={NIGHT} parts={day(0, 0, 0, 680)} comes={680} />
        <Tube from={NOW} to={NIGHT} parts={[{ kind: 'occupied', from: 0, to: 2000 }]} />
        <Hours from={NOW} to={NIGHT} now />
      </div>
      {[
        [710, 1260, true],
        [360, 1440, false],
        [0, 2880, false],
        [1290, 1560, true],
      ].map(([from, to, now]) => (
        <Hours key={Number(from)} from={Number(from)} to={Number(to)} now={!!now} />
      ))}
    </>
  )
}

function Checklist() {
  const [seen, setSeen] = useState(false)
  const [clean, setClean] = useState(false)
  const [paid, setPaid] = useState(false)
  const next = clean ? (seen ? 'pay' : 'id') : 'ready'
  return (
    <>
      <Steps>
        <Step state="done" action={<Button>Other rooms</Button>}>
          215 is theirs
        </Step>
        <Step
          state={clean ? 'done' : 'here'}
          more={
            !clean && (
              <div>
                <div className={s.plan}>
                  <Tube from={NOW} to={960} parts={day(0, 780, 840, 780)} comes={780} big />
                  <Tube from={NOW} to={960} parts={day(0, 720, 780, 840)} comes={840} big />
                  <Hours from={NOW} to={960} now />
                </div>
                <Button kind="go" onClick={() => setClean(true)}>
                  Clean 215 next
                </Button>
              </div>
            )
          }
        >
          {clean ? '215 is ready' : '215 is ready at 2:00 pm, an hour after they arrive.'}
        </Step>
        <Step state={seen ? 'done' : next === 'id' ? 'here' : 'open'} action={<Button onClick={() => setSeen(!seen)}>{seen ? 'Not seen' : 'I have seen it'}</Button>}>
          {seen ? 'ID seen' : 'Nobody has seen their ID'}
        </Step>
        <Step state={paid ? 'done' : next === 'pay' ? 'here' : 'open'} action={!paid && <Button onClick={() => setPaid(true)}>Take payment</Button>}>
          {paid ? '$1,248,000.50 is paid' : `$1,248,000.50 to pay, now or when ${LONG} leaves`}
        </Step>
      </Steps>
      <Button kind="bare" onClick={() => (setClean(false), setSeen(false), setPaid(false))}>
        From the beginning
      </Button>
    </>
  )
}

function SevenLines() {
  const [open, setOpen] = useState<string | null>(null)
  const note = useTyped('', t => readText(t, 500, 'The note'))
  const [answer, setAnswer] = useState('')
  const [sent, setSent] = useState(0)
  const send = () => {
    setSent(sent + 1)
    setAnswer('')
    setOpen(null)
  }
  const lines: [string, string, ReactNode, boolean?][] = [
    ['Dates', 'Thu 24 to Sun 27 Dec', <p key="1" style={{ height: 360 }}>The calendar opens here.</p>],
    ['Bill', '$1,248,000.50 to pay', <p key="2">Every entry of the bill.</p>],
    ['Room', '118, Two queens, floor 1', <p key="3">Other rooms.</p>],
    ['Notes', 'No notes', <TextArea key="4" label="Note" {...note.bind} />, true],
    [
      'Messages',
      sent ? `${count(sent, 'answer')} sent` : 'Could we come around noon? We land at eleven and the little one will be tired by then',
      <div key="5" className={s.stack}>
        <TextArea label="Answer" autoFocus value={answer} onChange={setAnswer} />
        <Button onClick={send}>Send</Button>
      </div>,
    ],
    ['Guest', 'maximiliana.wolfeschlegelsteinhausen@hohenfels-bergerdorff.example.com', <p key="6">{LONG}</p>],
    ['Changes', 'Booked 2 Dec, Booking.com', <p key="7">Who changed what.</p>],
  ]
  return (
    <Lines aria-label="More about this booking">
      {lines.map(([title, text, more, quiet]) => (
        <Line key={title} title={title} text={text} quiet={quiet} open={open === title} onOpen={o => setOpen(o ? title : null)}>
          {more}
        </Line>
      ))}
    </Lines>
  )
}

/** The first only hides what is in it. In the second it is gone once it is answered. */
function Folds() {
  const [sure, setSure] = useState(false)
  const [asked, setAsked] = useState(false)
  const [price, setPrice] = useState('129')
  const [times, setTimes] = useState(0)
  return (
    <>
      <div>
        <Button aria-expanded={sure} onClick={() => setSure(!sure)}>
          Remove their details
        </Button>
        <Fold open={sure}>
          <p className={s.after}>The name, the notes and all messages of {LONG} are removed. Nobody can bring them back.</p>
          <div className={cx(s.row, s.after)}>
            <Button onClick={() => setSure(false)}>Remove for good</Button>
            <Button onClick={() => setSure(false)}>Keep them</Button>
          </div>
        </Fold>
      </div>
      <div>
        <Button onClick={() => setAsked(true)}>Another price</Button>
        <Fold open={asked}>
          {asked && (
            <Field
              className={s.after}
              label="Price for a night"
              hint="Enter answers."
              autoFocus
              inputMode="decimal"
              start="$"
              value={price}
              onChange={setPrice}
              onKeyDown={e => {
                if (e.key !== 'Enter') return
                setTimes(times + 1)
                setAsked(false)
              }}
            />
          )}
        </Fold>
        <p className={s.after} role="status">
          {times ? `Answered ${count(times, 'time')}` : 'Not answered yet'}
        </p>
      </div>
    </>
  )
}

function Choices() {
  const [room, setRoom] = useState<string | null>(null)
  const [way, setWay] = useState('card')
  const [days, setDays] = useState<string[]>(['mon'])
  const [quiet, setQuiet] = useState(true)
  const [open, setOpen] = useState(false)
  const [tried, setTried] = useState(false)
  return (
    <>
      <Choice
        label="Which room"
        value={room}
        onChange={setRoom}
        error={tried && !room ? 'No room is chosen yet.' : null}
        options={[
          { key: '118', text: '118, Two queens', second: 'Ready now, floor 1' },
          { key: '216', text: '216, Two queens', second: `${LONG} leaves at 11:00 am, and it is ready at 1:30 pm at the earliest` },
          { key: '305', text: '305, Two queens', why: 'Closed until Fri 15 Jan. The shower leaks.' },
          { key: 'none', text: 'Later' },
        ]}
      />
      <Button onClick={() => setTried(true)}>Give them this room</Button>
      <Choice
        label="Paid with"
        kind="pills"
        value={way}
        onChange={setWay}
        options={[
          { key: 'card', text: 'Card' },
          { key: 'cash', text: 'Cash' },
          { key: 'bank', text: 'Bank transfer', why: 'There are only two days until they arrive.' },
          { key: 'other', text: 'Something else' },
        ]}
      />
      <Checks
        label="Not on these days"
        hint="Prices stay as they are."
        value={days}
        onChange={setDays}
        options={[
          { key: 'mon', text: 'Mondays' },
          { key: 'fri', text: 'Fridays', second: 'Usually the dearest night' },
        ]}
      />
      <Check text="Send them the new confirmation" on={open} onChange={setOpen} />
      <Switch text="Do not disturb" second="Nobody cleans the room until this is off." on={quiet} onChange={setQuiet} />
      <Switch text="Guest AI answers messages" why="No address for messages is set up yet." on={false} onChange={() => {}} />
    </>
  )
}

function Floats() {
  const [did, setDid] = useState('Nothing yet')
  /** Whatever is done twice says so. */
  const tell = (what: string) => setDid(d => (d.startsWith(what) ? `${d}, again` : what))
  const [sheet, setSheet] = useState<'short' | 'long' | null>(null)
  const [bar, setBar] = useState(false)
  const own = useRef<HTMLButtonElement>(null)
  const phone = usePhone()
  const name = useTyped('', t => readName(t, 'The guest name'))
  const actions: Action[] = [
    { key: 'dates', text: 'Change dates', onPick: () => tell('Change dates') },
    // What is chosen changes the list in the same moment.
    { key: 'room', text: 'Other rooms', second: did.startsWith('Other rooms') ? undefined : 'Six are free for the whole stay', now: true, onPick: () => tell('Other rooms') },
    { key: 'undo', text: 'Undo', keys: 'Cmd+Z', onPick: () => tell('Undo') },
    { key: 'cancel', text: 'Cancel booking', why: 'They are here already. Check them out instead.', onPick: () => tell('This must never happen') },
    { key: 'page', text: `Open ${LONG}`, href: '/parts?only=float' },
  ]
  return (
    <>
      <div className={s.row}>
        <Menu button={<Button>More</Button>} actions={actions} />
        <Menu button={<Button round aria-label="Pages"><Icon name="menu" /></Button>} place="bottom end" actions={Array.from({ length: 30 }, (_, i) => ({ key: String(i), text: `Page ${i + 1}`, now: i === 4, onPick: () => tell(`Page ${i + 1}`) }))} />
        <Popover button={<Button>How</Button>} label="How this was done">
          {close => (
            <>
              <p>It looked at 24 rooms and took the one that leaves the fewest empty nights behind.</p>
              <Button className={s.after} onClick={() => (tell('Good'), close())}>
                Good
              </Button>
            </>
          )}
        </Popover>
        <Popover button={<Button>Go to a date</Button>} label="Go to a date" place="bottom end">
          {close => (
            <Days
              mode="day"
              from={TODAY}
              to={null}
              today={TODAY}
              min={TODAY - 7}
              months={phone ? 1 : 2}
              label="Go to a date"
              info={day => ({ text: day % 9 ? String(day % 9) : 'full', quiet: day % 9 === 0, says: `${count(day % 9, 'room')} free` })}
              onChange={day => {
                if (day !== null) tell(fullDay(day))
                close()
              }}
            />
          )}
        </Popover>
        <button type="button" ref={own} className={s.middle} onClick={() => setBar(!bar)}>
          Callum Reid
        </button>
        <PopoverOf of={own} open={bar} onOpen={setBar} label="Callum Reid" place="top">
          {bar && (
            <>
              <p className="strong">Callum Reid</p>
              <p>Fri 25 to Sun 27 Dec, 2 nights</p>
            </>
          )}
        </PopoverOf>
      </div>
      <p role="status">{did}</p>
      <div className={s.row}>
        <Button why="Room 204 is not ready yet. Lena is in it, about 12 more minutes.">Check in</Button>
        <Button onClick={() => setSheet('short')}>A short sheet</Button>
        <Button onClick={() => setSheet('long')}>A long sheet</Button>
      </div>
      <Sheet
        open={sheet === 'short'}
        onOpen={o => setSheet(o ? 'short' : null)}
        title="Who is it?"
        foot={
          <Button kind="go" size="tall" onClick={() => name.show() && (tell(`${name.value} is written down`), setSheet(null))}>
            Write it down
          </Button>
        }
      >
        <Field label="Guest name" autoFocus hint="It is still there when this is opened again." {...name.bind} />
      </Sheet>
      <Sheet open={sheet === 'long'} onOpen={o => setSheet(o ? 'long' : null)} title={`Everything about ${LONG}`} foot={<Button kind="go">Done</Button>}>
        {/* Gone in the moment it closes, as when a page forgets what it was about. */}
        {sheet === 'long' && Array.from({ length: 40 }, (_, i) => <p key={i}>Line {i + 1} of what happened to this booking.</p>)}
        <Menu button={<Button>More</Button>} actions={actions} />
      </Sheet>
    </>
  )
}

const PARTS: Record<string, { title: string; show: () => ReactNode }> = {
  field: { title: 'Field, TextArea', show: () => <Fields /> },
  glass: { title: 'Glass', show: () => <Glasses /> },
  tube: { title: 'Tube, Hours', show: () => <Tubes /> },
  steps: { title: 'Steps', show: () => <Checklist /> },
  line: { title: 'Lines', show: () => <SevenLines /> },
  fold: { title: 'Fold', show: () => <Folds /> },
  choice: { title: 'Choice, Checks, Switch', show: () => <Choices /> },
  days: { title: 'Days', show: () => <Calendars /> },
  dayfield: { title: 'DaysField, TimeField', show: () => <DayFields /> },
  float: { title: 'Menu, Popover, Sheet', show: () => <Floats /> },
  pick: { title: 'Pick', show: () => <Picks /> },
  amount: { title: 'MoneyField, CountField', show: () => <Amounts /> },
  together: { title: 'All of it in a sheet', show: () => <Together /> },
}

export function Parts({ only }: { only: string | null }) {
  return (
    <main className={s.page}>
      <h1 className="answer">Parts</h1>
      <nav className={s.head} aria-label="Parts">
        <Link href={{ pathname: '/parts' }}>All</Link>
        {Object.entries(PARTS).map(([key, p]) => (
          <Link key={key} href={{ pathname: '/parts', query: { only: key } }}>
            {p.title}
          </Link>
        ))}
      </nav>
      {Object.entries(PARTS)
        .filter(([key]) => !only || key === only)
        .map(([key, { title, show: Show }]) => (
          <section key={key} id={key} className={s.part} aria-labelledby={`${key}-title`}>
            <h2 id={`${key}-title`} className="name">
              {title}
            </h2>
            <Both>
              <Show />
            </Both>
          </section>
        ))}
    </main>
  )
}
