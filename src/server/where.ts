// Where this server runs. On Vercel there can be many of it, and each one sleeps as soon as nobody waits for an answer.
import 'server-only'
import { after } from 'next/server'

/** Then it cannot call a browser by itself, so the browsers ask. LIVE=asks or LIVE=calls decides it by hand. */
export const sleeps = () => (process.env.LIVE ? process.env.LIVE === 'asks' : !!(process.env.VERCEL || process.env.LAMBDA_TASK_ROOT))

/** Does something once the answer is on its way. A server that sleeps stays awake until it is done. */
export function later(work: () => Promise<unknown>) {
  const safely = () => work().catch((e: unknown) => console.warn('Something that could wait was not done:', e))
  try {
    after(safely)
  } catch {
    // Nobody has asked for anything right now, for example while the server starts.
    void safely()
  }
}
