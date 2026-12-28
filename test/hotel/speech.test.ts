// The microphone: it opens only when somebody presses, silence sends the sentence, and nobody is ever sent halfway.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Ear, joined, type EarNow, type Recognition } from '@/hotel/speech'

class Fake implements Recognition {
  lang = ''
  continuous = false
  interimResults = false
  onstart: Recognition['onstart'] = null
  onresult: Recognition['onresult'] = null
  onerror: Recognition['onerror'] = null
  onend: Recognition['onend'] = null
  start = vi.fn()
  stop = vi.fn()
  abort = vi.fn()
  hears(final: boolean, ...parts: string[]) {
    this.onresult?.({ results: parts.map((transcript, i) => Object.assign([{ transcript }], { isFinal: final || i < parts.length - 1 })) })
  }
}
let mic: Fake
let words: string[]
let sent: string[]
let states: EarNow[]
const ear = (make = (): Recognition | null => (mic = new Fake())) => {
  const e = new Ear(make)
  e.tell({ words: t => words.push(t), done: t => sent.push(t), now: n => states.push(n) })
  return e
}
beforeEach(() => {
  vi.useFakeTimers()
  words = []
  sent = []
  states = []
})
afterEach(() => void vi.useRealTimers())

describe('speaking', () => {
  it('shows the words as they come and sends them after a second of silence', () => {
    const e = ear()
    e.open()
    expect([mic.start.mock.calls.length, e.now.state]).toEqual([1, 'opening'])
    mic.onstart!()
    mic.hears(false, 'check')
    vi.advanceTimersByTime(900)
    mic.hears(false, 'check in')
    vi.advanceTimersByTime(900)
    mic.hears(true, 'check in priya')
    expect(words).toEqual(['check', 'check in', 'check in priya'])
    vi.advanceTimersByTime(999)
    expect(mic.stop).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(mic.stop).toHaveBeenCalledOnce()
    // The last word comes after the microphone has closed.
    mic.hears(true, 'check in priya nair')
    mic.onend!()
    expect(sent).toEqual(['check in priya nair'])
    expect(e.on).toBe(false)
    // An old microphone has nothing to say any more.
    mic.hears(true, 'something else')
    mic.onend!()
    expect([words.length, sent.length]).toEqual([4, 1])
  })
  it('waits as long as the button is held, and sends when it is let go', () => {
    const e = ear()
    e.open(true)
    mic.onstart!()
    mic.hears(true, 'close 109')
    vi.advanceTimersByTime(20_000)
    expect([mic.stop.mock.calls.length, sent.length]).toEqual([0, 0])
    e.finish()
    mic.hears(true, 'close 109', 'until monday')
    mic.onend!()
    expect(sent).toEqual(['close 109 until monday'])
  })
  it('goes on listening when it was only a short press', () => {
    const e = ear()
    e.open(true)
    // The browser asks for permission, and the finger is needed for that.
    e.letGo()
    mic.onstart!()
    mic.hears(true, 'who arrives today')
    vi.advanceTimersByTime(1000)
    mic.onend!()
    expect(sent).toEqual(['who arrives today'])
  })
  it('sends nothing when somebody stops it, and the words stay', () => {
    const e = ear()
    e.open()
    mic.onstart!()
    mic.hears(false, 'cancel the booking of')
    e.stop()
    mic.onend!()
    vi.advanceTimersByTime(10_000)
    expect([words, sent, e.now]).toEqual([['cancel the booking of'], [], { state: 'off', error: '' }])
    expect(mic.abort).toHaveBeenCalled()
    e.stop()
  })
  it('says why when it does not work', () => {
    const why = (error: string) => {
      const e = ear()
      e.open()
      mic.onerror!({ error })
      mic.onend!()
      return e.now.error
    }
    expect(why('not-allowed')).toBe('The microphone is blocked. Allow it in the browser, or type instead.')
    expect(why('network')).toBe('Voice needs an internet connection. You can type instead.')
    expect(why('audio-capture')).toBe('The microphone is not available here. You can type instead.')
    expect(why('no-speech')).toBe('I did not hear anything.')
    expect(why('aborted')).toBe('I did not hear anything.')
    expect(sent).toEqual([])
    const none = ear(() => null)
    none.open()
    expect(states.at(-1)!.error).toBe('The microphone is not available here. You can type instead.')
    // The next key or touch takes the sentence away.
    none.stop()
    expect(none.now).toEqual({ state: 'off', error: '' })
  })
  it('ends by itself when nobody says anything, and when a browser never answers', () => {
    const e = ear()
    e.open()
    mic.onstart!()
    vi.advanceTimersByTime(8000)
    expect(e.now).toEqual({ state: 'off', error: 'I did not hear anything.' })
    e.open()
    mic.onstart!()
    mic.hears(true, 'undo')
    vi.advanceTimersByTime(1000 + 2500)
    expect(sent).toEqual(['undo'])
    // Silence after some words is the end of the sentence, also for the browser.
    e.open()
    mic.onstart!()
    mic.hears(false, 'yes')
    mic.onerror!({ error: 'no-speech' })
    expect(sent).toEqual(['undo', 'yes'])
  })
  it('puts the parts together, also when a phone says everything again', () => {
    expect(joined(['check in ', ' priya nair'])).toBe('check in priya nair')
    expect(joined(['check', 'check in', 'Check in Priya'])).toBe('Check in Priya')
    expect(joined(['Check in Priya', 'check in'])).toBe('Check in Priya')
    expect(joined(['', '  '])).toBe('')
  })
})
