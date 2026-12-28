// One sentence, said by one person about one hotel. Everything the reader knows while it reads.
import type { Look } from '@/core/look'
import type { Actor, Booking, Entry, Room, RoomType, Staff, Thread } from '@/core/types'
import type { Context } from '../types'
import { isRoomNumber } from './names'
import { straighten, wordsOf, type Word } from './words'

/** Somebody who was mentioned. */
export interface Who {
  /** nobody: a name that this hotel does not know. */
  kind: 'name' | 'room' | 'booking' | 'pronoun' | 'nobody'
  /** As it was typed. */
  said: string
  /** The words it was said with, so that a clearer one can take their place. */
  from: number
  to: number
  /** Every booking it can mean. */
  bookings: readonly Booking[]
  /** First and last name, or a booking number. */
  full: boolean
  room?: Room
  /** "The guest in 116" is whoever sleeps there, and not who comes later today. */
  inside?: boolean
  /** Said as an owner: "Elena's", "her" */
  of?: boolean
  /** The name is an everyday word too, like "will" or "max". */
  maybe?: boolean
  /** Nobody was named: "check out". This word would stand before the name: "late check-out at 2 for …". */
  lead?: string
}
/** A room that was mentioned, by its number, by its guest, or as "it". */
export interface Place {
  room: Room | null
  said: string
  from: number
  to: number
  /** "Elena's room" */
  of?: Who
  /** A number that no room here has. */
  missing?: boolean
  /** "Close no 105": the number 105, or a change of mind. */
  maybe?: boolean
}
export interface Colleague {
  staff: readonly Staff[]
  maybe?: boolean
  said: string
  from: number
  to: number
}
/** A room type, or the few that it could be. */
export interface Kind {
  types: readonly RoomType[]
  said: string
  from: number
  to: number
}
export interface Writer {
  threads: readonly Thread[]
  said: string
  from: number
  to: number
}

export interface Asked {
  look: Look
  by: Actor
  context: Context
  entries: readonly Entry[]
  /** How much was done for this sentence so far, whatever way it was read. */
  effort?: { done: number }
}

/** Thrown when a sentence takes too long. It can only be nonsense then. */
export class TooMuch extends Error {}
const MOST_EFFORT = 200_000

export class Talk implements Asked {
  readonly look: Look
  readonly by: Actor
  readonly context: Context
  readonly entries: readonly Entry[]
  readonly text: string
  readonly words: readonly Word[]
  /** What was already found at a place in the words. */
  readonly known = new Map<string, unknown>()
  /** "strict": an everyday word is no name. "loose": it is, if somebody here is called that. "strangers": names that nobody here has count too, to say so. */
  names: 'strict' | 'loose' | 'strangers' = 'strict'
  /** "Check out" names nobody. "open": then the guest or the room that the person looks at is meant. "nobody": the answer asks who it is. */
  implied: false | 'open' | 'nobody' = false
  /** Something was chosen that the person did not say. They have to look at it first. */
  guessed = false
  /** What stands behind the colon, when this is only the part before it: "message Elena: is leaking". Whoever needs a text takes it as it is. */
  typed: { readonly text: string; taken: boolean } | null
  /** From this word on it was taken as a text, so nothing in it is an order. */
  textFrom: number | null = null
  readonly effort: { done: number }

  constructor(text: string, asked: Asked, from?: Talk) {
    this.look = asked.look
    this.by = asked.by
    this.context = asked.context
    this.entries = asked.entries
    this.effort = asked.effort ?? { done: 0 }
    this.text = from?.text ?? straighten(text)
    this.words = from?.words ?? wordsOf(this.text, isRoomNumber(asked.look))
    this.typed = from?.typed ?? null
  }
  /** The same words, when the hotel or the context has moved on. */
  next(asked: Partial<Asked>): Talk {
    return new Talk('', { look: this.look, by: this.by, context: this.context, entries: this.entries, effort: this.effort, ...asked }, this)
  }
  count() {
    if (++this.effort.done > MOST_EFFORT) throw new TooMuch()
  }
  /** The words from here to there, as they were typed. */
  raw(from: number, to: number) {
    return from < to ? this.text.slice(this.words[from]!.from, this.words[to - 1]!.to) : ''
  }
  /** The whole sentence, with other words in one place. Where nothing was said, they are put in. */
  swap(from: number, to: number, words: string) {
    if (from === to) return [this.raw(0, from), words, this.raw(from, this.words.length)].filter(Boolean).join(' ')
    return (this.text.slice(0, this.words[from]!.from) + words + this.text.slice(this.words[to - 1]!.to)).trim()
  }
  /** The sentence without some of its words. */
  without(from: number, to: number) {
    const start = from ? this.words[from - 1]!.to : 0
    return (this.text.slice(0, start) + (to < this.words.length ? ' ' + this.text.slice(this.words[to]!.from) : '')).trim()
  }
}
