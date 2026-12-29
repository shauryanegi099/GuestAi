'use client'
// The first conversation. One golden ball, what it says, and one place to answer: by talking, by typing, or with a press. Whoever talks presses one button at the beginning, and none after it. Nobody has to: Skip leads straight to the end.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type SyntheticEvent } from 'react'
import { cx } from '@/ui/cx'
import { Button } from '@/ui/button'
import { Icon, Mark } from '@/ui/icon'
import { canHear, nowTold, wasTold } from '@/hotel/speech'
import b from '@/hotel/frame/box.module.css'
import { ball } from './ball'
import { talk, useTalk } from './conversation'
import { useFlow } from './flow'
import { useBall } from './layer'
import { useSound } from './met'
import { CHOICES, HOLDER, MANY, numberOf, saysOf, textOf, type Turn } from './script'
import { voice } from './voice'
import s from './welcome.module.css'

const never = () => () => {}
/** A key is one long word. Anything else is a sentence. */
const isKey = (t: string) => t.length > 11 && !/\s/.test(t)

export function Welcome({ claude, cloud }: { claude: boolean; cloud: boolean }) {
  const place = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  /** Before the microphone is used for the first time, it says once where the sound goes. */
  const [asks, setAsks] = useState(false)
  const sound = useSound()
  const { now, first, busy, leaving, say, look, leave, back, skip } = useFlow(claude)
  const { line, turn: whose, words, error } = useTalk()
  const can = useSyncExternalStore(never, canHear, () => false)
  const { turn, there } = now
  const on = line === 'on'
  const end = turn.asks === 'end'
  useBall(place)

  useLayoutEffect(() => {
    voice.cloud = cloud
    // The white that lay over the page before is the white of this one.
    ball.bare()
  }, [cloud])
  const speak = useCallback((t: Turn) => {
    useSound.setState(({ on }) => ({ mute: on && !voice.may }))
    talk.says(saysOf(t), useSound.getState().on)
  }, [])
  useEffect(() => speak(turn), [turn, sound.on, speak])
  useEffect(() => ball.is(leaving || busy ? 'thinks' : whose === 'hears' ? 'listens' : whose), [leaving, busy, whose])
  // Whoever comes back from Cloudbeds with the key can paste it at once.
  useEffect(() => {
    if (turn.asks === 'key') field.current?.focus({ preventScroll: true })
  }, [turn.asks])
  // While they speak, the end of the sentence is the part to look at.
  useLayoutEffect(() => {
    if (words && field.current) field.current.scrollLeft = field.current.scrollWidth
  }, [words])
  // Whoever just begins to type means the field, wherever they have pressed before.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return talk.hush()
      // A browser that fills something in by itself sends a key without a name.
      if (e.key?.length !== 1 || e.key === ' ' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
      field.current?.focus({ preventScroll: true })
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  const write = (t: string) => {
    setText(t)
    talk.types(!!t)
  }
  /** They have answered without the microphone. If it is on, it stays on. */
  const answers = (what: () => void) => {
    voice.wake()
    talk.answered()
    setText('')
    setAsks(false)
    what()
  }
  const submit = (e: SyntheticEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (t) answers(() => void (turn.asks === 'key' && isKey(t) ? look(t) : say(t)))
  }
  const open = async () => {
    nowTold()
    const { mute } = useSound.getState()
    voice.wake()
    useSound.setState({ mute: false })
    if (!(await talk.open())) return
    setAsks(false)
    talk.greet(mute)
  }
  const press = () => {
    if (on && whose === 'speaks' && !talk.interrupts) return talk.hush()
    if (on) return talk.close('for good')
    if (wasTold()) void open()
    else setAsks(true)
  }

  const choices = CHOICES[turn.asks]
  const invites = can && !on && (asks || (turn.asks === 'name' && line !== 'rests'))
  const holder =
    line === 'rests' ? 'I stopped listening. Press here to go on'
    : invites && turn.asks === 'name' ? 'Or type your name'
    : !on || turn.asks === 'key' ? HOLDER[turn.asks]
    : whose === 'thinks' ? 'One moment'
    : whose === 'speaks' ? (talk.interrupts ? 'You can interrupt me' : 'Then it is your turn')
    : 'I am listening'

  return (
    <main className={s.page} data-leaving={leaving}>
      <h1 className="sr">Welcome to Guest AI</h1>
      <header className={s.head}>
        <span className={s.brand}>
          <Mark />
          Guest AI
        </span>
        <Button
          kind="bare"
          aria-pressed={sound.on && !sound.mute}
          onClick={() => {
            voice.wake()
            if (sound.on && sound.mute) speak(turn)
            else sound.set(!sound.on)
          }}
        >
          {sound.on && sound.mute ? 'Hear me' : sound.on ? 'Sound: on' : 'Sound: off'}
        </Button>
      </header>
      <div ref={place} className={s.place} />
      <Words key={textOf(turn)} turn={turn} />
      <div className={s.below}>
        <div role="alert">{error && <p className={s.error}>{error}</p>}</div>
        {invites ? (
          <div className={s.asks}>
            <div className={s.choices}>
              <Button kind="go" size="tall" aria-busy={line === 'opening'} onClick={() => void open()}>
                Talk to me
              </Button>
              {asks && (
                <Button size="tall" onClick={() => setAsks(false)}>
                  Not now
                </Button>
              )}
            </div>
            <p role="status">{line === 'opening' ? 'Your browser asks now whether I may hear you. Press Allow.' : 'Your browser turns speech into words. Some browsers send the sound to their maker for that.'}</p>
          </div>
        ) : end ? (
          <div className={s.choices}>
            <Button kind="go" size="tall" onClick={() => answers(() => void leave(there ? 'new' : 'demo'))}>
              {there ? 'Set up my hotel' : 'Show me around'}
            </Button>
            <Button size="tall" onClick={() => answers(() => void leave(there ? 'demo' : 'new'))}>
              {there ? 'Show me around' : 'Set up my hotel'}
            </Button>
          </div>
        ) : choices ? (
          <div className={s.choices} role="group" aria-label="Answers">
            {choices.map((c, i) => (
              <Button key={c} kind={turn.asks === 'bring' && !i ? 'go' : 'quiet'} size="tall" onClick={() => answers(() => void say(c))}>
                {c}
              </Button>
            ))}
          </div>
        ) : null}
        <form onSubmit={submit} className={s.form}>
          <div className={cx(b.box, text && b.has, whose === 'hears' && b.hears)} onClick={() => field.current?.focus()}>
            <input
              ref={field}
              id="box"
              // What somebody says may be read, a key may not.
              type={turn.asks === 'key' && !words ? 'password' : 'text'}
              className={s.field}
              value={text || words}
              maxLength={400}
              autoComplete={turn.asks === 'name' ? 'given-name' : turn.asks === 'key' ? 'new-password' : 'off'}
              enterKeyHint="send"
              aria-label={turn.question}
              placeholder={holder}
              onChange={e => write(e.target.value)}
            />
            <div className={b.ends}>
              <button type="submit" className={b.send} aria-label="Send" aria-disabled={!text.trim()} tabIndex={text ? 0 : -1}>
                <Icon name="send" />
              </button>
              {can && (
                <button type="button" className={cx(b.send, b.speak, s.mic)} data-line={line} data-turn={whose} aria-label={on ? 'Microphone: on' : 'Microphone: off'} aria-pressed={on} onClick={press}>
                  <Icon name="speak" />
                </button>
              )}
            </div>
          </div>
        </form>
        <div className={s.foot}>
          {!first && !busy && (
            <Button kind="bare" onClick={() => answers(back)}>
              Back
            </Button>
          )}
          {!end && (
            <>
              <span className={s.count}>
                {numberOf(turn.asks)} of {MANY}
              </span>
              <Button kind="bare" onClick={() => answers(skip)}>
                Skip
              </Button>
            </>
          )}
        </div>
      </div>
    </main>
  )
}

/** One word after the other, quicker than anybody speaks, so that nobody has to wait for the voice. */
function Words({ turn }: { turn: Turn }) {
  const say = turn.say.join(' ')
  const long = say.length + turn.question.length
  const first = say.split(' ')
  return (
    <div className={s.words} data-size={long < 64 ? 'large' : long < 150 ? 'middle' : 'small'}>
      <p className="sr" role="status">
        {textOf(turn)}
      </p>
      <p aria-hidden="true" className={cx('answer', s.said)}>
        {first.map((w, i) => (
          <Word key={i} at={i}>
            {w}
          </Word>
        ))}
      </p>
      <p aria-hidden="true" className={cx('answer', s.question)}>
        {turn.question.split(' ').map((w, i) => (
          <Word key={i} at={first.length + 3 + i}>
            {w}
          </Word>
        ))}
      </p>
    </div>
  )
}
const Word = ({ at, children }: { at: number; children: string }) => (
  <>
    <span className={s.word} style={{ animationDelay: `${at * 42}ms` }}>
      {children}
    </span>{' '}
  </>
)
