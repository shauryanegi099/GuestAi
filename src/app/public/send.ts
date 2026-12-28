// How the pages outside the hotel talk to the server.
export type Sent<T> = ({ ok: true } & T) | { ok: false; error: string; field?: string }

const SLOW = 20_000
export async function send<T extends object = object>(path: `/api/${string}`, body: object): Promise<Sent<T>> {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(SLOW) })
    const said = (await r.json().catch(() => null)) as Sent<T> | null
    if (said && typeof said.ok === 'boolean') return said
    return { ok: false, error: 'Something went wrong on our side. Nothing was changed. Try again.' }
  } catch {
    return { ok: false, error: navigator.onLine ? 'The server does not answer right now. Try again in a moment.' : 'There is no connection to the internet right now.' }
  }
}
