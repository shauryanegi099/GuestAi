import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, vi } from 'vitest'
import { addressIn } from '@/hotel/store'
import { whoHas as ask } from '@/server/accounts'
import { closeDb, snapshot, type Sql } from '@/server/db'
import { migrate } from '@/server/migrate'
import { create, drop, root } from '../../scripts/db.mjs'

/**
 * Gives this test file a database of its own, with everything in db/ applied, and deletes it at the end. `query`, `tx` and the rest of src/server/db.ts use it.
 */
export function ownDatabase({ empty = false } = {}) {
  // The time in the name lets a later run delete it, if this one is cut off.
  const it = { name: `test_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`, url: '' }
  const before = process.env.DATABASE_URL
  beforeAll(async () => {
    it.url = await create(it.name)
    if (!empty) await migrate(it.url, path.join(root, 'db'))
    process.env.DATABASE_URL = it.url
  })
  afterAll(async () => {
    await closeDb()
    if (before === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = before
    // PostgreSQL can be cleaning up in it right now, and nobody may interrupt that. Then a later run deletes it.
    await drop(it.name).catch((e: { code?: string }) => {
      if (e.code !== '42501') throw e
    })
  })
  return it
}

/** What a browser keeps from an answer: "guest=…" for a real hotel, "demo=…" for a demo hotel. */
export const cookieOf = (r: Response) => /(?:^|, )((?:guest|demo)=[\w-]*);/.exec(r.headers.get('set-cookie') ?? '')?.[1] ?? ''
/** The address as the browser of this visitor writes it. */
export const addressAs = (as: string | undefined, path: string) => (as?.startsWith('demo=') ? addressIn(true, path) : path)
/** Who is signed in with this token or cookie, in a real hotel or in a demo hotel. */
export async function whoHas(as: string | undefined) {
  const token = as?.split('=').at(-1)
  return (await ask(token, true)) ?? ask(token, false)
}

interface Plan { 'Actual Loops': number; 'Actual Rows': number; 'Rows Removed by Filter'?: number; 'Rows Removed by Join Filter'?: number; Plans?: Plan[] }
const readBy = (p: Plan): number => (p.Plans ?? []).reduce((n, x) => n + readBy(x), p['Actual Loops'] * (p['Actual Rows'] + (p['Rows Removed by Filter'] ?? 0) + (p['Rows Removed by Join Filter'] ?? 0)))
/** How many rows PostgreSQL goes through for this. It says more than the time, because the computer can be busy with something else. */
export async function rowsRead(job: (sql: Sql) => Promise<unknown>): Promise<number> {
  let rows = 0
  await snapshot(sql => job({
    async query(text, values) {
      rows += readBy((await sql.query<{ 'QUERY PLAN': [{ Plan: Plan }] }>(`explain (analyze, format json) ${text}`, values)).rows[0]!['QUERY PLAN'][0].Plan)
      return sql.query(text, values)
    },
  }))
  return rows
}

/** Waits until it is true. That takes a moment only, but the computer can be busy with something else. */
export const until = (check: () => unknown) => vi.waitUntil(check, { timeout: 30_000 })
