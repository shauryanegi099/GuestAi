// What Guest AI answers, whoever worked it out: the reader in the browser, or Claude on the server. It can only answer and propose steps. The jobs do the rest.
import type { Day } from '@/core/days'
import type { Step } from '@/core/jobs'
import type { SheetAsk } from '@/core/sheets'
import type { Id } from '@/core/types'

export const SCREENS = ['today', 'calendar', 'rooms', 'bookings', 'housekeeping', 'messages', 'prices', 'payments', 'reports', 'record', 'settings', 'chat'] as const
export type Screen = (typeof SCREENS)[number]

/** A plan with so many steps is shown whole. Of a longer one only the first sentences are seen, until somebody unfolds it. */
export const ALL_SEEN = 4

/** What the person is looking at, or spoke about last, so that "her" and "it" mean something. */
export interface Context {
  screen?: Screen
  booking?: Id
  room?: Id
  thread?: Id
  day?: Day
  /** The nights that the page shows: from <= night < to. A question that names no time means them. */
  nights?: { from: Day; to: Day } | undefined
}

/** What the screens should bring forward while somebody reads the answer. */
export interface Show {
  screen?: Screen
  booking?: Id
  /** The part of the booking that matters. */
  part?: 'stay' | 'bill' | 'notes' | 'messages'
  rooms?: Id[]
  thread?: Id
  /** Nights: from <= night < to. */
  from?: Day
  to?: Day
  /** What else the address of that page says: {who: 'ai'} in the record, {part: 'rooms'} in the settings. */
  at?: Readonly<Record<string, string>>
}

/** A new booking, as far as it is known. */
export interface Draft {
  guest: Id | null
  name: string
  email: string
  phone: string
  type: Id | null
  room: Id | null
  from: Day | null
  to: Day | null
  people: number | null
  note: string
}

/** Something in the answer that can be opened. */
export interface Row {
  text: string
  sub: string
  booking?: Id
  room?: Id
  thread?: Id
  /** Opens the booking form with these details. */
  draft?: Draft
}

/** More than one thing could be meant. */
export interface Choice {
  text: string
  sub?: string
  /** The sentence to read instead. */
  ask: string
  /** Claude has asked, so the sentence is for Claude. */
  claude?: boolean
}

export interface Reply {
  /** One or two plain sentences. May be empty when the steps say it all. */
  say: string
  /** The plan. It was tried out on the hotel and works. */
  steps?: Step[]
  /** A person has to say yes first, even if the rules would let Guest AI do these steps alone. */
  unsure?: boolean
  rows?: Row[]
  choose?: Choice[]
  /** Opens the booking form with this filled in, because something is still missing. */
  draft?: Draft
  /** A text is asked for. What is typed next is the text, letter by letter, and stands behind these words: "note for booking 4104:". */
  text?: string
  show?: Show
  /** The person asked to see exactly this, so the screen goes there at once and the words are not needed. */
  go?: boolean
  /** What "her" and "it" mean in the next sentence. */
  context?: Context
  /** What was looked at to answer, in a few words each. */
  looked?: string[]
  /** Papers to look at, print or save. The browser writes them from the hotel, so every number on them is right. */
  papers?: SheetAsk[]
  /** How many bookings come from where, drawn as a map of the US. The keys are as in core/places.ts. */
  map?: Record<string, number>
  /** The entry of the record to take back. */
  undo?: Id
  /** Not understood, or only half. A cleverer reader may try. Without one, say explains it and examples help. */
  lost?: boolean
  examples?: string[]
}

/** Work that Guest AI has already prepared, before anybody asked. */
export interface Prepared {
  /** Stays the same while it is about the same thing, so that a card does not jump or come back after it was put away. */
  id: string
  /** Most urgent first. now: a guest is waiting or will be. today: before tonight. soon: worth a look. */
  when: 'now' | 'today' | 'soon'
  screens: Screen[]
  title: string
  why: string
  /** Only what Guest AI would do about it, for places where the screen already shows what is the matter. */
  offer?: string
  steps?: Step[]
  show: Show
  /** The words on its button, for example "Move him to 210". */
  button: string
}

/** An answer to a guest, written for a person to read, change and send. */
export interface Answer {
  text: string
  /** The facts it rests on, in a few words each. */
  used: string[]
  /** Something a person should know before answering, for example that the message tries to give orders. */
  warn?: string
  /** What would really help the guest, besides the words. */
  steps?: Step[]
  /** The words on the button for those steps. */
  button?: string
  /** The text for somebody who sends the answer and does not do the steps. Missing: the text promises nothing that they would have to do. */
  withoutSteps?: string
  /**
   * What is left for a person to write. Missing: the answer is complete.
   * rest: some of the message has no answer yet. all: nothing that is known answers it. thanks: the guest only said thank you, so nobody has to answer.
   */
  left?: 'rest' | 'all' | 'thanks'
}
