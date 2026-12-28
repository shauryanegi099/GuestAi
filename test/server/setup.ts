import pg from 'pg'
import { drop, leave, start, url } from '../../scripts/db.mjs'

/** Starts PostgreSQL if it is not running. The last program that needs it stops it again. */
export default async function setup() {
  await start()
  await sweep()
  return leave
}

/** Databases that were left behind an hour ago or more, by a test run that was cut off. */
async function sweep() {
  const c = new pg.Client({ connectionString: url('postgres') })
  await c.connect()
  const { rows } = await c.query<{ name: string }>(`select datname as name from pg_database where datname like 'test\\_%'`)
  await c.end()
  for (const { name } of rows) if (Date.now() - parseInt(name.split('_')[1] ?? '', 36) > 3_600_000) await drop(name)
}
