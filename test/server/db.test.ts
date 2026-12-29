import { setTimeout as wait } from 'node:timers/promises'
import pg from 'pg'
import { beforeAll, expect, test, vi } from 'vitest'
import { listen, query, snapshot, tx } from '@/server/db'
import { ownDatabase, until } from './database'

const db = ownDatabase({ empty: true })

const one = async (text: string, values?: unknown[]) => (await query(text, values)).rows[0]
/** Somebody else, over a connection of their own. */
async function other<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: db.url })
  await c.connect()
  try {
    return await fn(c)
  } finally {
    await c.end()
  }
}

beforeAll(async () => {
  await query('create table counters (id text primary key, n int not null)')
  await query('create table things (id int primary key, day date, big bigint, at timestamptz, data jsonb)')
})

test('dates stay text, moments and whole numbers become numbers', async () => {
  const at = Date.UTC(2026, 2, 29, 1, 30, 0, 123)
  await query('insert into things values (1, $1, $2, $3, $4)', ['2026-03-29', 9007199254740991, new Date(at), JSON.stringify([1, 'Zoë', null])])
  expect(await one('select * from things where id = 1')).toEqual({ id: 1, day: '2026-03-29', big: 9007199254740991, at, data: [1, 'Zoë', null] })
  expect(await one('select count(*) as n, max(at) as last from things')).toEqual({ n: 1, last: at })
  expect(await one('select null::date as d, null::bigint as b, null::timestamptz as t')).toEqual({ d: null, b: null, t: null })
})

test('moments are the same in every time zone, before 1970 and with parts of a millisecond', async () => {
  for (const zone of ['UTC', 'Asia/Kolkata', 'America/St_Johns']) {
    const row = await tx(async sql => {
      await sql.query(`set local time zone '${zone}'`)
      return (await sql.query(`select '1969-12-31T23:59:59.250Z'::timestamptz as a, '2026-07-01T12:00:00.999999Z'::timestamptz as b`)).rows[0]
    })
    expect(row).toEqual({ a: -750, b: Date.UTC(2026, 6, 1, 12, 0, 0, 999) })
  }
})

test('lists are read like single values', async () => {
  expect(
    await one(`select array['2026-01-01', null]::date[] as days, array[1, 2]::bigint[] as big, array['1970-01-01T00:00:01Z']::timestamptz[] as at, array[[1, 2], [3, 4]]::bigint[] as deep, '{}'::date[] as none`),
  ).toEqual({ days: ['2026-01-01', null], big: [1, 2], at: [1000], deep: [[1, 2], [3, 4]], none: [] })
})

test('a number that JavaScript cannot hold is an error, not a wrong number', async () => {
  await expect(query('select 9007199254740993::bigint as n')).rejects.toThrow('too large')
  expect(await one('select 1 as fine')).toEqual({ fine: 1 })
})

test('a transaction happens as a whole or not at all', async () => {
  await tx(async sql => {
    await sql.query(`insert into counters values ('whole', 1)`)
    await sql.query(`update counters set n = 2 where id = 'whole'`)
  })
  expect(await one(`select n from counters where id = 'whole'`)).toEqual({ n: 2 })

  const stopped = tx(async sql => {
    await sql.query(`update counters set n = 3 where id = 'whole'`)
    throw new Error('changed my mind')
  })
  await expect(stopped).rejects.toThrow('changed my mind')
  expect(await one(`select n from counters where id = 'whole'`)).toEqual({ n: 2 })
})

test('an error that was swallowed inside does not look like success', async () => {
  const swallowed = tx(async sql => {
    await sql.query(`insert into counters values ('swallowed', 1)`)
    await sql.query('select 1 / 0').catch(() => {})
  })
  await expect(swallowed).rejects.toThrow('swallowed')
  expect(await one(`select count(*) as n from counters where id = 'swallowed'`)).toEqual({ n: 0 })
})

test('a statement that comes after the end is refused', async () => {
  let late: Promise<unknown> | undefined
  await tx(async sql => {
    late = wait(50).then(() => sql.query(`insert into counters values ('late', 1)`))
    late.catch(() => {})
  })
  await expect(late).rejects.toThrow('already over')
  expect(await one(`select count(*) as n from counters where id = 'late'`)).toEqual({ n: 0 })
})

test('transactions that collide are run again until each has happened exactly once', async () => {
  await query(`insert into counters values ('race', 0)`)
  let runs = 0
  const add = () =>
    tx(
      async sql => {
        runs++
        const { rows } = await sql.query<{ n: number }>(`select n from counters where id = 'race'`)
        await wait(5)
        await sql.query(`update counters set n = $1 where id = 'race'`, [rows[0]!.n + 1])
      },
      { level: 'serializable', tries: 50 },
    )
  await Promise.all(Array.from({ length: 8 }, add))
  expect(await one(`select n from counters where id = 'race'`)).toEqual({ n: 8 })
  expect(runs).toBeGreaterThan(8)
})

test('two transactions that wait for each other both happen', async () => {
  await query(`insert into counters values ('a', 0), ('b', 0)`)
  let runs = 0
  const both = (first: string, second: string) =>
    tx(async sql => {
      runs++
      await sql.query('update counters set n = n + 1 where id = $1', [first])
      await wait(100)
      await sql.query('update counters set n = n + 1 where id = $1', [second])
    })
  await Promise.all([both('a', 'b'), both('b', 'a')])
  expect((await query(`select n from counters where id in ('a', 'b')`)).rows).toEqual([{ n: 2 }, { n: 2 }])
  expect(runs).toBe(3)
})

test('it gives up in the end, and other errors are not repeated', async () => {
  const always = vi.fn(async () => {
    throw Object.assign(new Error('not serializable'), { code: '40001' })
  })
  await expect(tx(always, { tries: 3 })).rejects.toThrow('not serializable')
  expect(always).toHaveBeenCalledTimes(3)

  const twice = vi.fn(async (sql: { query: typeof query }) => sql.query(`insert into counters values ('whole', 1)`))
  await expect(tx(twice)).rejects.toMatchObject({ code: '23505' })
  expect(twice).toHaveBeenCalledTimes(1)
})

test('a snapshot does not see what is saved while it reads', async () => {
  await query(`insert into counters values ('calm', 1)`)
  const read = `select n from counters where id = 'calm'`
  const seen = await snapshot(async sql => {
    const before = (await sql.query(read)).rows[0]
    await other(c => c.query(`update counters set n = 2 where id = 'calm'`))
    return [before, (await sql.query(read)).rows[0]]
  })
  expect(seen).toEqual([{ n: 1 }, { n: 1 }])
  expect(await one(read)).toEqual({ n: 2 })
  await expect(snapshot(sql => sql.query(`update counters set n = 3 where id = 'calm'`))).rejects.toMatchObject({ code: '25006' })
})

test('the time limits hold inside a transaction, and stay behind with nobody', async () => {
  const limits = async (sql: { query: typeof query }) =>
    Object.values((await sql.query<Record<string, string>>(`select current_setting('statement_timeout') as a, current_setting('lock_timeout') as b, current_setting('idle_in_transaction_session_timeout') as c`)).rows[0]!)
  expect(await tx(limits)).toEqual(['20s', '10s', '20s'])
  expect(await limits({ query })).toEqual(['0', '0', '0'])
})

test('a connection that breaks in the middle ends that transaction and nothing else', async () => {
  const broken = tx(async sql => {
    const { rows } = await sql.query<{ pid: number }>(`insert into counters values ('broken', 1) returning pg_backend_pid() as pid`)
    // Nothing is running on the connection when it breaks. This is the moment that would end the process.
    await other(c => c.query('select pg_terminate_backend($1)', [rows[0]!.pid]))
    await wait(100)
    await sql.query('select 1')
  })
  await expect(broken).rejects.toThrow()
  expect(await one(`select count(*) as n from counters where id = 'broken'`)).toEqual({ n: 0 })
})

test('connections that die while nobody uses them are replaced', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await Promise.all([1, 2, 3].map(() => query('select pg_sleep(0.05)')))
  const killed = await other(c => c.query<{ n: number }>(`select count(pg_terminate_backend(pid))::int as n from pg_stat_activity where application_name = 'guest-ai' and datname = $1`, [db.name]))
  expect(killed.rows[0]!.n).toBeGreaterThan(2)
  await until(() => warn.mock.calls.length === killed.rows[0]!.n)
  expect(await one('select 1 as x')).toEqual({ x: 1 })
  warn.mockRestore()
})

test('when all connections are taken, a question waits its turn', async () => {
  // Longer than the usual limit for reaching a server, which once counted here too.
  const busy = Array.from({ length: 10 }, () => query('select pg_sleep(5.5)'))
  expect(await one('select 1 as here')).toEqual({ here: 1 })
  await Promise.all(busy)
})

test('failures leave no connection behind', async () => {
  await Promise.all(Array.from({ length: 60 }, (_, i) => tx(sql => sql.query(i % 2 ? 'select 1 / 0' : 'nonsense')).catch(() => {})))
  const { rows } = await query<{ state: string }>(`select state from pg_stat_activity where application_name = 'guest-ai' and datname = $1 and pid <> pg_backend_pid()`, [db.name])
  expect(rows.length).toBeLessThan(10)
  expect(rows.every(r => r.state === 'idle')).toBe(true)
})

test('listening goes on after the connection was lost, and says so', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const heard: string[] = []
  const back: boolean[] = []
  const stop = listen('try "it"', text => heard.push(text), again => back.push(again))
  await until(() => back.length === 1)
  const say = (text: string) => query('select pg_notify($1, $2)', ['try "it"', text])
  await say('one')
  await until(() => heard.length === 1)

  await other(c => c.query(`select pg_terminate_backend(pid) from pg_stat_activity where application_name = 'guest-ai listen' and datname = $1`, [db.name]))
  await until(() => back.length === 2)
  await say('two')
  await until(() => heard.length === 2)
  expect(heard).toEqual(['one', 'two'])
  expect(back).toEqual([false, true])

  await stop()
  await until(async () => (await one(`select count(*) as n from pg_stat_activity where application_name = 'guest-ai listen' and datname = $1`, [db.name]))!.n === 0)
  await say('three')
  await wait(50)
  expect(heard).toEqual(['one', 'two'])
  warn.mockRestore()
})
