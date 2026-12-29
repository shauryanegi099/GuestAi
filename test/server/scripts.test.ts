// scripts/db.mjs with a data folder and a port of its own, in a folder with a space in its name. Nothing here touches the database of the project.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net, { type AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, test as each } from 'vitest'
import { root } from '../../scripts/db.mjs'

// With MONGODB_URI the scripts start nothing, and MongoDB may not even be on this computer.
const test = each.skipIf(!!process.env.MONGODB_URI)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'guest ai '))
const data = path.join(home, '.data')
const env = { ...process.env }

beforeAll(async () => {
  fs.mkdirSync(path.join(home, 'scripts'))
  fs.copyFileSync(path.join(root, 'scripts/db.mjs'), path.join(home, 'scripts/db.mjs'))
  fs.mkdirSync(path.join(home, 'src/server'), { recursive: true })
  fs.copyFileSync(path.join(root, 'src/server/migrate.ts'), path.join(home, 'src/server/migrate.ts'))
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(home, 'node_modules'))
  // It needs the database until its input ends, and so it also ends together with this test.
  fs.writeFileSync(path.join(home, 'scripts/program.mjs'), "import { leave, start } from './db.mjs'\nawait start()\nconsole.log('has it')\nfor await (const _ of process.stdin);\nawait leave()\n")
  const probe = net.createServer().listen(0, '127.0.0.1')
  await new Promise(r => probe.once('listening', r))
  env.DB_PORT = String((probe.address() as AddressInfo).port)
  await new Promise(r => probe.close(r))
  delete env.COPY
  delete env.MONGOD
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
  for (const f of ['lock', 'mongo-used-by/1234']) {
    fs.writeFileSync(path.join(data, f), String(process.pid))
    fs.utimesSync(path.join(data, f), before, before)
  }
  expect(await (await program()).end()).toBe(0)
  expect(await db('status')).toBe('Stopped.')
})

test('a start that is cut off leaves nothing half made, and the next one works', async () => {
  /** MongoDB, but it is stopped by a signal right after its start. */
  const cutOff = path.join(home, 'mongod that is cut off')
  fs.writeFileSync(cutOff, '#!/bin/sh\n[ "$1" = "--version" ] && echo "db version v8.0.0" && exit 0\nkill -INT $$\n', { mode: 0o755 })
  await db('stop', '--yes')
  fs.rmSync(data, { recursive: true })

  const from = Date.now()
  const making = run('program.mjs', [], { MONGOD: cutOff })
  expect(await making.ended).toBe(1)
  expect(making.said).toMatch('The database did not start.')
  expect(fs.readdirSync(data).filter(f => /^(mongo|new-)/.test(f) && !/key|password/.test(f))).toEqual([])
  // Nobody waits half a minute for a server that has already given up.
  expect(Date.now() - from).toBeLessThan(25_000)

  expect(await (await program()).end()).toBe(0)
  const starting = run('program.mjs', [], { MONGOD: cutOff })
  expect(await starting.ended).toBe(1)
  expect(await (await program()).end()).toBe(0)
  expect(await db('status')).toBe('Stopped.')
})

test('it also runs at another port than before, and says when the port or the program is not there', async () => {
  const before = env.DB_PORT
  const taken = net.createServer(s => s.resume()).listen(0, '127.0.0.1')
  await new Promise(r => taken.once('listening', r))
  env.DB_PORT = String((taken.address() as AddressInfo).port)
  expect(await db('start')).toMatch(`Port ${env.DB_PORT} is used by another program`)
  await new Promise(r => taken.close(r))
  expect(await db('start')).toMatch('The database runs on port')
  expect(await db('migrate')).toMatch('Set up accounts')
  expect(await db('stop')).toBe('The database is stopped.')
  env.DB_PORT = before
  expect(await (await program()).end()).toBe(0)
  const none = run('db.mjs', ['start'], { MONGOD: '/nowhere/mongod' })
  expect(await none.ended).toBe(1)
  expect(none.said).toMatch('MONGOD is /nowhere/mongod, but MongoDB 7 or newer is not there.')
})
