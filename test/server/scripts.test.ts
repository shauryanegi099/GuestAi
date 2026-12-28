// scripts/db.mjs with a data folder and a port of its own, in a folder with a space in its name. Nothing here touches the database of the project.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net, { type AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, test as each } from 'vitest'
import { root } from '../../scripts/db.mjs'

// With DATABASE_URL the scripts start nothing, and PostgreSQL may not even be on this computer.
const test = each.skipIf(!!process.env.DATABASE_URL)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'guest ai '))
const data = path.join(home, '.data')
const env = { ...process.env }

beforeAll(async () => {
  fs.mkdirSync(path.join(home, 'scripts'))
  fs.copyFileSync(path.join(root, 'scripts/db.mjs'), path.join(home, 'scripts/db.mjs'))
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(home, 'node_modules'))
  // It needs the database until its input ends, and so it also ends together with this test.
  fs.writeFileSync(path.join(home, 'scripts/program.mjs'), "import { leave, start } from './db.mjs'\nawait start()\nconsole.log('has it')\nfor await (const _ of process.stdin);\nawait leave()\n")
  const probe = net.createServer().listen(0, '127.0.0.1')
  await new Promise(r => probe.once('listening', r))
  env.DB_PORT = String((probe.address() as AddressInfo).port)
  await new Promise(r => probe.close(r))
  delete env.COPY
  delete env.PG_BIN
})

afterAll(async () => {
  // After a test that failed, some can still be waiting.
  for (const p of all) p.kill()
  await Promise.all(all.map(p => p.ended))
  if (fs.existsSync(data)) await db('stop', '--yes')
  fs.rmSync(home, { recursive: true, force: true })
})

const all: { kill: () => boolean; ended: Promise<number | null> }[] = []
function run(file: string, args: string[] = [], more: Record<string, string> = {}) {
  const p = spawn(process.execPath, [path.join(home, 'scripts', file), ...args], { env: { ...env, ...more } })
  const its = { said: '', kill: () => p.kill('SIGKILL'), end: () => (p.stdin.end(), its.ended), ended: Promise.resolve<number | null>(null), ready: Promise.resolve() }
  its.ended = new Promise(r => p.on('close', r))
  its.ready = new Promise(r => {
    const hear = (d: Buffer) => {
      its.said += String(d)
      if (its.said.includes('has it')) r()
    }
    p.stdout.on('data', hear)
    p.stderr.on('data', hear)
    p.on('close', () => r())
  })
  all.push(its)
  return its
}
async function program() {
  const p = run('program.mjs')
  await p.ready
  expect(p.said).toBe('has it\n')
  return p
}
async function db(...args: string[]) {
  const p = run('db.mjs', args)
  await p.ended
  return p.said.trim()
}
const running = (programs: number) => `Running on port ${env.DB_PORT}. Programs that use it: ${programs}. Open connections: 0.`

test('two programs start it together for the first time, and the last one that leaves stops it', async () => {
  const [a, b] = await Promise.all([program(), program()])
  expect(await db('status')).toBe(running(2))
  expect(await db('stop')).toMatch('Another program still uses the database')
  expect(await a.end()).toBe(0)
  expect(await db('status')).toBe(running(1))
  expect(await b.end()).toBe(0)
  expect(await db('status')).toBe('Stopped.')
})

test('started by hand, it runs until somebody stops it', async () => {
  expect(await db('start')).toMatch('The database runs on port')
  await (await program()).end()
  expect(await db('status')).toBe(running(0))
  expect(await db('stop')).toBe('The database is stopped.')

  const p = await program()
  expect(await db('start')).toMatch('Now it stays')
  await p.end()
  expect(await db('status')).toBe(running(0))
  expect(await db('stop')).toBe('The database is stopped.')
})

test('programs that were cut off are not waited for', async () => {
  const cut = await program()
  cut.kill()
  await cut.ended
  expect(await db('status')).toBe(running(0))
  // As after a power cut: the numbers in these files belong to other programs by now. This one runs, for example.
  const before = Date.now() / 1000 - os.uptime() - 3600
  for (const f of ['lock', 'using/1234']) {
    fs.writeFileSync(path.join(data, f), String(process.pid))
    fs.utimesSync(path.join(data, f), before, before)
  }
  expect(await (await program()).end()).toBe(0)
  expect(await db('status')).toBe('Stopped.')
})

test('a program of PostgreSQL that is cut off is never taken for one that did its work', async () => {
  const real = path.dirname(fs.readFileSync(path.join(data, 'pg/postmaster.opts'), 'utf8').split(' "')[0] ?? '')
  /** PostgreSQL, but one of its programs is stopped by a signal when it gets this word first. */
  const cutOff = (name: string, word: string) => {
    const dir = path.join(home, `cut off at ${word}`)
    fs.mkdirSync(dir)
    for (const f of ['postgres', 'initdb', 'pg_ctl']) fs.writeFileSync(path.join(dir, f), `#!/bin/sh\n${f === name ? `[ "$1" = "${word}" ] && kill -INT $$\n` : ''}exec "${real}/${f}" "$@"\n`, { mode: 0o755 })
    return { PG_BIN: dir }
  }
  await db('stop', '--yes')
  fs.rmSync(data, { recursive: true })

  const making = run('program.mjs', [], cutOff('postgres', '--single'))
  expect(await making.ended).toBe(1)
  expect(making.said).toMatch('PostgreSQL could not be prepared.')
  expect(fs.readdirSync(data)).toEqual([])

  const from = Date.now()
  const starting = run('program.mjs', [], cutOff('pg_ctl', 'start'))
  expect(await starting.ended).toBe(1)
  expect(starting.said).toMatch('The database did not start.')
  // It once waited half a minute for a server that nobody had started.
  expect(Date.now() - from).toBeLessThan(25_000)

  expect(await (await program()).end()).toBe(0)
  expect(await db('status')).toBe('Stopped.')
})
