// Asks Claude through our own server, and reads the answer while it is being written.
import type { Attached } from '@/ai/list'
import type { Context, Reply } from '@/ai/types'
import type { Piece } from '@/ai/claude/talk'
import { addressIn, madeFor, type Me } from './store'

export interface Asked {
  text: string
  file?: Attached | undefined
  context?: Context
  /** What was said before, oldest first. */
  before?: { asked: string; said: string }[]
  /** The question is about the demo hotel. */
  demo?: boolean
  /** Whom this page was made for. */
  me?: Pick<Me, 'id' | 'hotelId'>
}
/** What to show while the answer is on its way. */
export interface Progress {
  doing: string
  text: string
}
/** signedOut: nobody is signed in here any more, or somebody else. */
export type Heard = { reply: Reply } | { error: string; signedOut?: boolean }

const AWAY = 'The server cannot be reached. Nothing was changed.'
/** The server answers within two minutes, whatever happens. After this the line is dead, although nobody says so. */
const LONGEST = 135_000
/** For a file it takes up to four minutes. */
const WITH_FILE = 255_000
/** Ends early when signal does, and throws its reason then. */
export async function askClaude(q: Asked, on: (now: Progress) => void, signal: AbortSignal, io: typeof fetch = fetch): Promise<Heard> {
  const now: Progress = { doing: '', text: '' }
  const line = new AbortController()
  const end = () => line.abort(signal.reason)
  signal.addEventListener('abort', end)
  const late = setTimeout(end, q.file ? WITH_FILE : LONGEST)
  try {
    signal.throwIfAborted()
    const { text, file, context = {}, before = [], demo = false, me } = q
    const headers = { 'Content-Type': 'application/json', ...(me && madeFor(me)) }
    const r = await io(addressIn(demo, '/api/ask'), { method: 'POST', headers, body: JSON.stringify({ text, ...(file && { file }), context, before: before.slice(-12) }), signal: line.signal })
    if (!r.ok || !r.body) {
      const said = (await r.json().catch(() => null)) as { error?: string } | null
      return { error: said?.error ?? AWAY, ...((r.status === 401 || r.status === 409) && { signedOut: true }) }
    }
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
    for (let rest = ''; ; ) {
      const { done, value } = await reader.read()
      const lines = (rest + (value ?? '')).split('\n')
      rest = done ? '' : lines.pop()!
      for (const line of lines) {
        if (!line) continue
        const p = JSON.parse(line) as Piece | Heard
        if ('reply' in p || 'error' in p) return p
        if ('text' in p) now.text += p.text
        else if ('again' in p) now.text = ''
        else now.doing = p.doing
        on({ ...now })
      }
      // The answer never ends without a reply or a reason, so the line was cut.
      if (done) signal.throwIfAborted()
      if (done) return { error: AWAY }
    }
  } catch (e) {
    if (signal.aborted) throw e
    return { error: AWAY }
  } finally {
    clearTimeout(late)
    signal.removeEventListener('abort', end)
  }
}
