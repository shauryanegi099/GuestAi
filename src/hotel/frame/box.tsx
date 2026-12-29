'use client'
import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '@/ui/icon'
import { cx } from '@/ui/cx'
import { firstName } from '@/ai/button'
import { count } from '@/core/words'
import { Button } from '@/ui/button'
import { Acts } from '@/ui/say'
import { useApp, useHotel, useLook, useMe, useOpen, usePlace, useReader, useTalk } from '../app'
import { LONGEST, type Exchange, type Hint } from '../conversation'
import { readerComes } from '../mind'
import { useMark } from '../parts/mark'
import { pagesFor } from '../place'
import { useAwake, useMedia } from '../use-media'
import { Alive } from './alive'
import { useAloud } from './aloud'
import { Speak, useEar } from './ear'
import { useAttached } from './attached'
import s from './box.module.css'

/** Longer than Guest AI reads, so that it can say so. More than this only makes the page slow. */
const MOST = 2 * LONGEST
/** So long nobody types, then the older bookings on the server are searched too. */
const PAUSE = 300

const SIGN: Record<Hint['kind'], string> = { open: '', now: '', asks: 'Asks you first: ', answer: '', ask: '' }
const HOW: Partial<Record<Exchange['state'], string>> = { plan: 'Waits for your yes', done: 'Done', thinking: 'Looking', line: 'Looking', no: 'Left as it was', failed: 'Did not work', stopped: 'Stopped' }

/** One line above the box, and what taking it does. */
interface Line {
  key: string
  text: string
  sign?: string
  sub?: string
  take(): void
}

/** One field for finding and for asking. The lines above it say what Enter does. */
export function Box() {
  const { store, talk } = useApp()
  const me = useMe()
  const look = useLook()
  const entries = useHotel(n => n.entries)
  const { page, params } = usePlace()
  const open = useOpen()
  const reader = useReader()
  const awake = useAwake()
  const narrow = useMedia('(max-width: 1140px)')
  const touch = useMedia('(pointer: coarse)')
  const asked = useTalk(t => t.list.find(x => x.id === t.open) ?? null)
  const before = useTalk(t => t.list)
  const thinks = before.some(x => x.state === 'thinking')
  const [text, setText] = useState('')
  /** The cursor is in the field. */
  const [here, setHere] = useState(false)
  /** The lines are put away until the next letter: by Escape, or because something was asked and they would cover what comes. */
  const [away, setAway] = useState(false)
  /** What was asked today stands above the box. */
  const [earlier, setEarlier] = useState(false)
  /** The marked line. -1: none, as long as nothing is typed. */
  const [at, setAt] = useState(-1)
  const [older, setOlder] = useState(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const readsAnswer = useAloud()
  const ear = useEar({
    words: said => write(said),
    done(said) {
      take(talk.hints(said)[0], said)
      readsAnswer()
    },
  })

  const extra = useAttached({ on: me.role !== 'cleaner' && awake, ready: () => area.current?.focus() })
  const { file } = extra

  const booking = look.bookingNumbered(params.b)
  // A field has no dots at the end of what does not fit.
  const name = [booking ? look.name(booking) : ''].map(n => (n.length > (narrow ? 18 : 28) ? firstName(n) : n)).map(n => (n.length > (narrow ? 10 : 28) && !n.includes(' ') ? 'this guest' : n))[0]
  const words = file ? 'Say how, for example: all on floor 2' : booking ? `Ask about ${name}` : params.room ? `Ask about ${params.room}` : narrow ? 'Find a guest, or ask' : page === 'chat' ? 'Ask, or say what you need' : 'Find a guest, or just ask'

  // The page answers every letter at once. What it means may come a moment later.
  const later = useDeferredValue(text)
  const said = later.trim()
  const hints = useMemo((): Hint[] => {
    // Every one of these can change what the same words mean.
    void [look, entries, reader, asked, older]
    if (said || file) return talk.hints(said, undefined, file ?? undefined)
    return []
  }, [said, file, talk, look, entries, reader, asked, older])
  const near = here || ear.on
  // To know what is worth trying it tries it, which takes a moment in a large hotel. The box is open before that.
  const soon = useDeferredValue(near)
  const tries = useMemo(() => (!said && soon && reader && page !== 'chat' ? reader.examples(look, page ?? pagesFor(me.role)[0]!, me) : []), [said, soon, reader, look, page, me])

  const write = (next: string) => {
    setText(next.slice(0, MOST))
    setAt(next.trim() ? 0 : -1)
    setAway(false)
    setEarlier(false)
  }
  /** What comes now is not covered by the lines, nor by the keyboard of a phone. */
  const clear = () => {
    write('')
    setAway(true)
    if (touch) area.current?.blur()
  }
  const send = (words: string) => {
    const added = file ?? undefined
    clear()
    extra.set(null)
    if (reader) return talk.ask(words, added)
    // They were faster than the network.
    void readerComes().then(
      () => talk.ask(words, added),
      () => (write(words), extra.set(added ?? null)),
    )
  }
  const take = (h: Hint | undefined, words: string) => {
    if (h?.kind === 'open' && h.show) {
      clear()
      talk.show(null)
      return open.show(h.show)
    }
    if (words.trim() || file) send(words)
  }
  const lines: Line[] = said || file
    ? hints.map(h => ({ key: h.key, sign: SIGN[h.kind], text: h.text, sub: h.sub, take: () => take(h, text) }))
    : earlier
      ? before.map(x => ({
          key: `${x.id}`,
          text: x.asked,
          sub: HOW[x.state],
          take() {
            write('')
            talk.show(x.id)
          },
        }))
      : [
          ...tries.map(t => ({ key: t, text: t, take: () => write(t) })),
          ...(before.length && !ear.on && page !== 'chat'
            ? [
                {
                  key: 'earlier',
                  text: 'Earlier today',
                  sub: count(before.length, 'question'),
                  take() {
                    setEarlier(true)
                    setAt(before.length - 1)
                  },
                },
              ]
            : []),
        ]
  // An answer that is open stands there already.
  const shown = near && !away && lines.length > 0 && (!!said || !!file || !asked)
  const marked = Math.min(file ? Math.max(at, 0) : at, lines.length - 1)

  useEffect(() => {
    if (said.length < 2) return
    const t = setTimeout(() => void store.find(said).then(() => setOlder(n => n + 1), () => {}), PAUSE)
    return () => clearTimeout(t)
  }, [said, store])

  // The rooms it is about light up while somebody types, and while an answer is open.
  const stage = useMemo(() => {
    const own = shown && said ? hints[marked]?.stage : undefined
    // Whoever types a name in the calendar sees everybody who has it.
    const found = own && !own.steps ? hints.flatMap(h => (h.kind === 'open' && h.show?.booking ? [h.show.booking] : [])) : []
    return own && found.length > 1 ? { ...own, bookings: found } : own
  }, [shown, said, hints, marked])
  useMark(stage)
  // The newest question is the one next to the box.
  useEffect(() => {
    if (earlier) list.current?.scrollTo(0, list.current.scrollHeight)
  }, [earlier])

  const press = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return
    // "/", a name, Enter, and Cmd+Enter does what the guest needs next. With nothing written it is the key of the dark button here too.
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !text.trim() && !file) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (e.repeat) return
      if (file) return send(text)
      if (!text.trim()) return shown && lines[marked]?.take()
      // The lines above may still be about the words before the last letter.
      return take(later === text ? hints[marked] : talk.hints(text.trim())[0], text)
    }
    if (e.key === 'Escape') {
      if (shown) {
        e.preventDefault()
        if (said) return setAway(true)
        if (!earlier) return area.current?.blur()
        setEarlier(false)
        setAt(-1)
      } else if (!text && !asked && !params.b && !params.room && !params.new) {
        // With a guest open over the page Escape closes the guest.
        e.preventDefault()
        area.current?.blur()
      }
      return
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step && away && !text.includes('\n')) return setAway(false)
    if (step && shown && (!said || lines.length > 1) && !text.includes('\n')) {
      e.preventDefault()
      const next = marked < 0 ? (step > 0 ? 0 : lines.length - 1) : (marked + step + lines.length) % lines.length
      setAt(next)
      list.current?.children[next]?.scrollIntoView({ block: 'nearest' })
    }
  }
  return (
    <form
      data-guide="box"
      className={s.form}
      onSubmit={e => {
        e.preventDefault()
        if (text.trim() || file) take(file ? undefined : hints[marked], text)
        else area.current?.focus()
      }}
      onBlur={e => {
        if (e.currentTarget.contains(e.relatedTarget)) return
        setAway(false)
        ear.no()
        if (!earlier) return
        setEarlier(false)
        setAt(-1)
      }}
    >
      {ear.asks ? (
        <div className={cx(s.above, s.told)} role="group" aria-label="Speaking">
          <p>Your browser turns speech into words. Some browsers send the sound to their maker for that.</p>
          <Acts>
            <Button autoFocus onClick={ear.yes}>
              Speak
            </Button>
            <Button
              onClick={() => {
                ear.no()
                area.current?.focus()
              }}
            >
              Not now
            </Button>
          </Acts>
        </div>
      ) : extra.error ? (
        <p className={cx(s.above, s.told)} role="alert">
          {extra.error}
        </p>
      ) : ear.now.error ? (
        <p className={cx(s.above, s.told)} role="alert">
          {ear.now.error}
        </p>
      ) : (
        shown && (
          <ul ref={list} id="box-lines" className={s.above} role="listbox" aria-label={said || file ? 'What Enter does' : earlier ? 'Earlier today' : 'You could say'}>
            {lines.map((l, i) => (
              <li
                key={l.key}
                id={`box-${i}`}
                role="option"
                aria-selected={i === marked}
                className={s.hint}
                onPointerDown={e => e.preventDefault()}
                onPointerMove={e => e.pointerType === 'mouse' && i !== marked && setAt(i)}
                onClick={l.take}
              >
                <span className={s.what}>
                  {l.sign && <span className="soft">{l.sign}</span>}
                  {l.text}
                </span>
                {l.sub && <span className={s.sub}>{l.sub}</span>}
              </li>
            ))}
          </ul>
        )
      )}
      <div className={cx(s.box, (!!text || !!file) && !ear.on && s.has, !!file && s.with, extra.over && s.drops, ear.can && s.can, ear.on && s.hears)} onPointerDown={e => e.target === e.currentTarget && (e.preventDefault(), area.current?.focus())}>
        {file && (
          <span className={s.files}>
            <span className={s.file}>
              <span>{file.name}</span>
              <button type="button" aria-label={`Take ${file.name} away`} onClick={() => (extra.set(null), area.current?.focus())}>
                <Icon name="close" />
              </button>
            </span>
          </span>
        )}
        <Alive mood={ear.on ? 'listens' : thinks ? 'thinks' : 'calm'} className={s.ball} />
        <span className={s.grow} data-text={`${text} `}>
          <textarea
            ref={area}
            id="box"
            rows={1}
            value={text}
            placeholder={ear.on ? (ear.now.state === 'on' ? 'Listening' : 'One moment') : words}
            aria-label={words}
            role="combobox"
            aria-expanded={shown}
            aria-controls="box-lines"
            aria-autocomplete="list"
            aria-activedescendant={shown && marked >= 0 ? `box-${marked}` : undefined}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            // Before the page is awake nobody would hear what is typed.
            readOnly={!awake}
            onPointerDown={() => setAway(false)}
            onFocus={() => setHere(true)}
            onBlur={() => setHere(false)}
            onChange={e => write(e.target.value)}
            onKeyDown={press}
            onPaste={e => extra.paste(e, reader)}
          />
        </span>
        {extra.on && !ear.on && (
          <label className={s.clip} title="Add a list of guests" onPointerDown={e => e.preventDefault()}>
            <input type="file" accept={extra.kinds} aria-label="Add a file with a list of guests" onChange={extra.choose} />
            <Icon name={extra.busy ? 'note' : 'clip'} />
          </label>
        )}
        <span className={s.ends}>
          <button className={s.send} aria-label="Send" tabIndex={text || file ? 0 : -1}>
            <Icon name="send" />
          </button>
          {ear.can && <Speak is={ear} />}
        </span>
      </div>
      <p role="status" className="sr">
        {ear.now.state === 'on' && !text ? 'Listening' : shown && (said || file) && hints[marked] ? `Enter: ${SIGN[hints[marked]!.kind]}${hints[marked]!.text}` : ''}
      </p>
    </form>
  )
}
