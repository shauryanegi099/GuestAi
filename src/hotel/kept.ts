// What pages want to find again when somebody comes back to them. Words that somebody has begun to type also survive when the page loads again: for the same person, in this tab only.

/** One more whenever a draft looks different from before, so that no page reads an old one. */
const SHAPE = 2
/** A new booking and its confirmation, an answer to a guest, a note, a report, the closing of a room, a new colleague or another building. And which chat goes on here, see chats.ts. Never a password. */
const TYPED = /^(new booking|letter|write|note|report|close|settings|chat)( |$)/
/** Some browsers allow nobody to keep anything. Then the next page simply does not know. */
const quietly = <T>(f: () => T): T | null => {
  try {
    return f()
  } catch {
    return null
  }
}

export class Kept extends Map<string, unknown> {
  /** How often drafts have come back from the page before. */
  loads = 0
  private readonly heard = new Set<() => void>()

  /** of: the hotel and the person. */
  constructor(private readonly of: string, private readonly at = 'guest-ai begun') {
    super()
  }
  override set(key: string, value: unknown) {
    const was = this.get(key)
    super.set(key, value)
    if (TYPED.test(key)) this.write()
    // The same answer can stand in the conversation and in the open booking beside it.
    if (was !== value) this.tell()
    return this
  }
  override delete(key: string) {
    const was = super.delete(key)
    if (was && TYPED.test(key)) this.write()
    if (was) this.tell()
    return was
  }
  private tell() {
    for (const f of this.heard) f()
  }
  private write() {
    const items = [...this].filter(([key, value]) => TYPED.test(key) && value !== null && value !== undefined && value !== '')
    quietly(() => (items.length ? sessionStorage.setItem(this.at, JSON.stringify({ shape: SHAPE, of: this.of, items })) : sessionStorage.removeItem(this.at)))
  }
  /** After the first picture, because the server cannot know what was typed here. */
  load() {
    const text = quietly(() => sessionStorage.getItem(this.at))
    if (!text) return
    const was = quietly(() => JSON.parse(text) as { shape: number; of: string; items: [string, unknown][] })
    // Somebody else has typed here before. It is not for these eyes.
    if (was?.of !== this.of || was.shape !== SHAPE || !Array.isArray(was.items)) return this.forget()
    for (const [key, value] of was.items) if (!this.has(key)) super.set(key, value)
    this.loads++
    this.tell()
  }
  /** Whoever signs out leaves nothing behind. */
  forget() {
    for (const key of [...this.keys()]) if (TYPED.test(key)) super.delete(key)
    quietly(() => sessionStorage.removeItem(this.at))
  }
  subscribe = (tell: () => void) => {
    this.heard.add(tell)
    return () => void this.heard.delete(tell)
  }
}
