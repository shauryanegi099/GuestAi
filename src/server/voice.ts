// Google's voices, for a server that has a key for them (GOOGLE_TTS_KEY, from Google Cloud, Text-to-Speech). Without it nothing here is ever asked, and the browser reads aloud by itself.
import 'server-only'
import { query } from './db'
import { inPace } from './pace'

const WHERE = 'https://texttospeech.googleapis.com/v1/text:synthesize'
const VOICE = 'en-US-Chirp3-HD-Aoede'
export const LONGEST_SENTENCE = 400
/** Sentences that nobody has asked for before, for the whole website and one day. Anybody can open the welcome page, and every sentence costs a little. */
const PER_DAY = 3000
const PER_MINUTE = 40
const SLOW = 5000

export const voiceIsOn = () => !!process.env.GOOGLE_TTS_KEY
const kept = globalThis as typeof globalThis & { guestAiVoice?: Map<string, Uint8Array<ArrayBuffer>> }
/** Most sentences of the welcome are the same for everybody. */
const known = (kept.guestAiVoice ??= new Map())
const MOST = 200

async function mayAsk(now: number): Promise<boolean> {
  return (await query(`insert into questions (who, day, asked) values ('voice', $1, 1) on conflict (who, day) do update set asked = questions.asked + 1 where questions.asked < $2 returning asked`, [Math.floor(now / 86_400_000), PER_DAY])).rows.length > 0
}
/** The sentence as an MP3, or null: then the browser reads it. */
export async function spoken(text: string, from: string, now = Date.now()): Promise<Uint8Array<ArrayBuffer> | null> {
  const key = process.env.GOOGLE_TTS_KEY
  if (!key) return null
  const has = known.get(text)
  if (has) return has
  if (!inPace(`voice ${from}`, PER_MINUTE, { now }) || !(await mayAsk(now))) return null
  const name = process.env.GOOGLE_TTS_VOICE || VOICE
  try {
    const r = await fetch(WHERE, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ input: { text }, voice: { languageCode: name.split('-').slice(0, 2).join('-'), name }, audioConfig: { audioEncoding: 'MP3' } }),
      signal: AbortSignal.timeout(SLOW),
    })
    const said = (await r.json()) as { audioContent?: unknown; error?: { message?: string } }
    if (!r.ok || typeof said.audioContent !== 'string') throw new Error(said.error?.message ?? `Google answered with ${r.status}`)
    const sound = new Uint8Array(Buffer.from(said.audioContent, 'base64'))
    if (known.size >= MOST) known.delete(known.keys().next().value!)
    known.set(text, sound)
    return sound
  } catch (e) {
    // The welcome goes on with the voice of the browser. Whoever runs the server reads here why.
    console.error('Google did not speak:', e instanceof Error ? e.message : e)
    return null
  }
}
