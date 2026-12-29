import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { query } from '@/server/db'
import { migrate } from '@/server/migrate'
import { root } from '../../scripts/db.mjs'
import { ownDatabase } from './database'

const db = ownDatabase({ empty: true })
let dir: string

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'guest ai '))
})
afterEach(async () => {
  await rm(dir, { recursive: true })
  await query('drop schema public cascade')
  await query('create schema public')
})

const put = (name: string, sql: string) => writeFile(path.join(dir, name), sql)
const tables = async () => (await query<{ t: string }>(`select tablename as t from pg_tables where schemaname = 'public' and tablename <> 'migrations' order by 1`)).rows.map(r => r.t)

test('runs every file once, in order', async () => {
  await put('0002_second.sql', 'alter table first add column b int')
  await put('0001_first.sql', 'create table first (a int);\r\ncreate table other (a int);')
  await put('notes.txt', 'not a migration')
  expect(await migrate(db.url, dir)).toEqual(['0001_first.sql', '0002_second.sql'])
  expect(await migrate(db.url, dir)).toEqual([])
  await put('0003_third.sql', 'drop table other')
  // Line endings are not a change.
  await put('0001_first.sql', 'create table first (a int);\ncreate table other (a int);')
  expect(await migrate(db.url, dir)).toEqual(['0003_third.sql'])
  expect(await tables()).toEqual(['first'])
})

test('processes that start together run each file once', async () => {
  await put('0001_slow.sql', 'create table slow (a int); select pg_sleep(0.3); insert into slow values (1)')
  await put('0002_more.sql', 'insert into slow values (2)')
  const code = `const { migrate } = await import(${JSON.stringify(path.join(root, 'src/server/migrate.ts'))}); console.log((await migrate(process.argv[1], process.argv[2])).length)`
  const runs = await Promise.all(Array.from({ length: 4 }, () => promisify(execFile)(process.execPath, ['--input-type=module', '-e', code, db.url, dir])))
  expect(runs.map(r => r.stdout.trim()).sort()).toEqual(['0', '0', '0', '2'])
  expect((await query('select a from slow order by a')).rows).toEqual([{ a: 1 }, { a: 2 }])
})

test('a file that fails says where, keeps nothing, and can be corrected', async () => {
  await put('0001_good.sql', 'create table good (a int)')
  await put('0002_bad.sql', 'create table bad (a int);\n\ncreate tabel worse (a int);\n')
  await expect(migrate(db.url, dir)).rejects.toThrow('db/0002_bad.sql, line 3: syntax error at or near "tabel". Nothing of this file was kept.')
  expect(await tables()).toEqual(['good'])
  await put('0002_bad.sql', 'create table bad (a int)')
  expect(await migrate(db.url, dir)).toEqual(['0002_bad.sql'])
})

test('refuses a history that does not fit', async () => {
  await put('0001_one.sql', 'create table one (a int)')
  await put('0003_three.sql', 'create table three (a int)')
  await migrate(db.url, dir)

  await put('0001_one.sql', 'create table one (a bigint)')
  await expect(migrate(db.url, dir)).rejects.toThrow('db/0001_one.sql was changed after the database had taken it')
  await put('0001_one.sql', 'create table one (a int)')

  await put('0002_two.sql', 'create table two (a int)')
  await expect(migrate(db.url, dir)).rejects.toThrow('db/0002_two.sql is new, but it comes before db/0003_three.sql')
  await rm(path.join(dir, '0002_two.sql'))

  await rm(path.join(dir, '0003_three.sql'))
  await expect(migrate(db.url, dir)).rejects.toThrow('already has db/0003_three.sql, but the file is not there')
  expect(await tables()).toEqual(['one', 'three'])
})

test('refuses files that it could not run safely', async () => {
  await put('0001_open.sql', 'create table a (a int);\nCOMMIT ;\ncreate table b (a int);')
  await expect(migrate(db.url, dir)).rejects.toThrow('must not begin or end a transaction')
  await rm(path.join(dir, '0001_open.sql'))

  await put('1_short.sql', '')
  await expect(migrate(db.url, dir)).rejects.toThrow('name it like')
  await rm(path.join(dir, '1_short.sql'))

  await put('0001_a.sql', '')
  await put('0001_b.sql', '')
  await expect(migrate(db.url, dir)).rejects.toThrow('have the same number')
  expect(await tables()).toEqual([])
})

test('a function body may say begin and end', async () => {
  await put('0001_function.sql', 'create function f() returns int language plpgsql as $$\nbegin\n  return 1;\nend;\n$$;')
  expect(await migrate(db.url, dir)).toEqual(['0001_function.sql'])
})

test('every page takes the files along, and says what is missing where there is no database', async () => {
  // On Vercel only what a page names is there.
  expect((await import('../../next.config')).default.outputFileTracingIncludes).toEqual({ '/**': ['./db/*.sql'] })
  const { hasDatabase, UNREADY } = await import('@/server/unready')
  vi.stubEnv('DATABASE_URL', '')
  expect(hasDatabase()).toBe(false)
  const { proxy } = await import('@/proxy')
  const { NextRequest } = await import('next/server')
  const answer = proxy(new NextRequest('https://hotel.test/'))
  expect(answer.status).toBe(503)
  expect(await answer.text()).toBe(UNREADY)
  vi.unstubAllEnvs()
  expect(proxy(new NextRequest('https://hotel.test/')).status).toBe(200)
})

test('the files of the project itself run on an empty database', async () => {
  const done = await migrate(db.url, path.join(root, 'db'))
  expect(done.length).toBeGreaterThan(0)
  expect(await migrate(db.url, path.join(root, 'db'))).toEqual([])
})
