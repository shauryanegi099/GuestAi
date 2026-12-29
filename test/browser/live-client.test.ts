// Real tabs of a real browser share one connection. The server here is a small stand-in that does what src/server/live.ts does, and can also misbehave.
import { readFileSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { chromium, type Browser, type Page } from 'playwright-core'
import ts from 'typescript'
import { afterAll, beforeAll, expect, test, vi, type TestContext } from 'vitest'

interface Tab {
  version: number
  log: (number | string)[]
  status: string[]
  over: string
}
declare global {
  interface Window {
    tab: Tab
  }
}

const page = `<!doctype html><title>tab</title><link rel="icon" href="data:,"><script type="module">
import { connectLive } from '/live-client.js'
const tab = window.tab = { version: 0, log: [], status: [], over: '' }
connectLive({
  hotel: 'rose',
  who: new URL(location).searchParams.get('who'),
  asks: new URL(location).searchParams.has('asks'),
  version: () => tab.version,
  change(e) { tab.version = e.version; tab.log.push(e.version) },
  async refresh() { tab.version = await (await fetch('/version')).json(); tab.log.push('fresh ' + tab.version) },
  status(s) { tab.status.push(s) },
  signedOut() { tab.over = 'signed out' },
  changed() { tab.over = 'changed' },
})
</script>`
const source = readFileSync(path.join(import.meta.dirname, '../../src/hotel/live-client.ts'), 'utf8')
const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 } }).outputText

let chrome: Browser
beforeAll(async () => void (chrome = await chromium.launch({ channel: 'chrome' })))
afterAll(() => chrome?.close())

const until = (check: () => unknown) => vi.waitFor(check, { timeout: 30_000, interval: 25 })
const look = (tab: Page) => tab.evaluate(() => window.tab)
const everyone = (tabs: Page[], shows: Partial<Tab>) => until(async () => expect(await Promise.all(tabs.map(look))).toEqual(tabs.map(() => expect.objectContaining(shows))))

/** A server and a browser of its own for one test. every: how often the server gives a sign of life. A tab that hears nothing for 2.5 times as long calls again. */
async function begin({ onTestFinished }: TestContext, every = 4000) {
  const lines = new Map<http.ServerResponse, string>()
  const say = (name: string, data: unknown) => {
    for (const res of lines.keys()) res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`)
  }
  const at = () => say('at', { hotel: 'rose', who: server.who, version: server.version, every })
  const server = {
    version: 1,
    /** Who is signed in. */
    who: 'lena',
    /** open: works. shut: refuses every call. mute: takes the call and says nothing. */
    door: 'open' as 'open' | 'shut' | 'mute',
    calls: 0,
    /** Whoever asks is told these changes, as far as they are not lost. */
    kept: [] as number[],
    /** The names of the tabs that hold a connection. */
    holders: () => [...lines.values()],
    change({ lost = false } = {}) {
      server.version++
      if (!lost) server.kept.push(server.version)
      if (!lost) say('change', { hotel: 'rose', version: server.version, body: null })
    },
    say,
    hangUp() {
      for (const res of lines.keys()) res.destroy()
    },
  }
  const site = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const send = (type: string, body: string) => res.setHeader('Content-Type', type).end(body)
    if (url.pathname === '/live-client.js') return send('text/javascript', script)
    if (url.pathname === '/version') return send('application/json', String(server.version))
    if (url.pathname !== '/api/live') return send('text/html', page)
    server.calls++
    if (server.door === 'shut') return res.destroy()
    if (req.headers.accept === 'application/json') {
      if (server.door === 'mute') return
      const from = Number(url.searchParams.get('from'))
      const changes = from ? server.kept.filter(v => v > from).map(version => ({ hotel: 'rose', version, body: null })) : []
      return send('application/json', JSON.stringify(server.who ? { at: { hotel: 'rose', who: server.who, version: server.version, every, now: Date.now() }, changes } : { bye: 'signed-out' }))
    }
    lines.set(res, new URL(req.headers.referer ?? '').searchParams.get('tab') ?? '')
    res.on('close', () => lines.delete(res))
    res.setHeader('Content-Type', 'text/event-stream').flushHeaders()
    if (server.door === 'mute') return
    if (!server.who) return res.end('event: bye\ndata: {"why":"signed-out"}\n\n')
    at()
  })
  await new Promise<void>(done => site.listen(0, '127.0.0.1', done))
  const clock = setInterval(() => server.door === 'open' && at(), every)
  const context = await chrome.newContext()
  onTestFinished(async () => {
    clearInterval(clock)
    await context.close()
    site.closeAllConnections()
    site.close()
  })
  /** Opens tabs one after the other, so the first one gets the connection. */
  const open = async (...names: string[]) => {
    const asks = names[0] === 'asks'
    if (asks) names.shift()
    const tabs: Page[] = []
    for (const name of names) {
      const tab = await context.newPage()
      await tab.goto(`http://localhost:${(site.address() as AddressInfo).port}/?tab=${name}&who=${server.who}${asks ? '&asks' : ''}`)
      await everyone([tab], { status: ['live'], version: server.version })
      tabs.push(tab)
    }
    return tabs as [Page, Page, Page]
  }
  return { server, open }
}

test.concurrent('three tabs share one connection, and each of them gets every change once and in order', async t => {
  const { server, open } = await begin(t)
  const tabs = await open('a', 'b', 'c')
  for (let i = 0; i < 20; i++) server.change()
  await everyone(tabs, { version: 21, log: ['fresh 1', ...Array.from({ length: 20 }, (_, i) => i + 2)], status: ['live'] })
  expect(server.holders()).toEqual(['a'])
  expect(server.calls).toBe(1)
})

test.concurrent('when the tab with the connection closes, another one takes over and misses nothing', async t => {
  const { server, open } = await begin(t)
  const [a, b, c] = await open('a', 'b', 'c')
  await a.close()
  server.change()
  server.change({ lost: true })
  await everyone([b, c], { version: 3, status: ['live'] })
  expect(server.holders()).toEqual(['b'])
})

test.concurrent('a tab that is stuck with the connection is replaced by the one somebody looks at', async t => {
  const { server, open } = await begin(t, 400)
  const [a, b] = await open('a', 'b')
  // For the other tab, one that computes without end is the same as one that the browser has put to sleep.
  const stuck = a.evaluate(() => {
    for (const end = Date.now() + 9000; Date.now() < end; );
  })
  await until(() => expect(server.holders()).toContain('b'))
  server.change()
  await everyone([b], { version: 2, status: ['live'] })
  await stuck
  await until(() => expect(server.holders()).toEqual(['b']))
  server.change()
  await everyone([a, b], { version: 3, status: ['live'] })
})

test.concurrent('says that the connection is away only when that lasts, and catches up when it is back', async t => {
  const { server, open } = await begin(t)
  const tabs = await open('a', 'b')
  server.hangUp()
  await until(() => expect(server.calls).toBe(2))
  await everyone(tabs, { status: ['live'] })

  server.door = 'shut'
  server.hangUp()
  const from = Date.now()
  server.change()
  await everyone(tabs, { status: ['live', 'away'], version: 1 })
  expect(Date.now() - from).toBeGreaterThan(2900)
  server.door = 'open'
  await everyone(tabs, { status: ['live', 'away', 'live'], version: 2 })
  expect(server.holders()).toHaveLength(1)
})

test.concurrent('notices a connection that went silent', async t => {
  const { server, open } = await begin(t, 400)
  const tabs = await open('a')
  server.door = 'mute'
  await until(() => expect(server.calls).toBeGreaterThan(1))
  server.change()
  server.door = 'open'
  await everyone(tabs, { version: 2 })
  await until(() => expect(server.holders()).toHaveLength(1))
})

test.concurrent('when nobody is signed in any more, every tab hears it and nobody calls again', async t => {
  const { server, open } = await begin(t)
  const tabs = await open('a', 'b', 'c')
  server.who = ''
  server.say('bye', { why: 'signed-out' })
  await everyone(tabs, { over: 'signed out' })
  const { calls } = server
  await new Promise(r => setTimeout(r, 2000))
  expect(server.calls).toBe(calls)
  expect(server.holders()).toEqual([])
})

test.concurrent('a session that ended does not matter to somebody who is already signed in again', async t => {
  const { server, open } = await begin(t)
  const tabs = await open('a', 'b')
  // This is about the session that was there when the connection began. The browser has a new one, for example after choosing a new password.
  server.say('bye', { why: 'signed-out' })
  await until(() => expect(server.calls).toBe(2))
  server.change()
  await everyone(tabs, { version: 2, over: '', status: ['live'] })
})

test.concurrent('tabs of somebody who is not signed in any more load again, and never mix with those of the next person', async t => {
  const { server, open } = await begin(t)
  const before = await open('a', 'b')
  server.who = 'marco'
  const after = await open('c', 'd')
  // The older tabs hear it with the next sign of life.
  await everyone(before, { over: 'changed' })
  await until(() => expect(server.holders()).toEqual(['c']))
  server.change()
  await everyone(after, { version: 2, over: '', status: ['live'] })
})

test.concurrent('where nobody can call the tab, it asks: every few seconds, and only while somebody looks at it', async t => {
  const { server, open } = await begin(t)
  const [a] = await open('asks', 'a')
  server.change()
  server.change()
  await everyone([a], { version: 3, log: ['fresh 1', 2, 3], status: ['live'] })
  // One that was lost comes with a fresh copy.
  server.change({ lost: true })
  await everyone([a], { version: 4, log: ['fresh 1', 2, 3, 'fresh 4'] })
  expect(server.holders()).toEqual([])

  const hide = (hidden: boolean) =>
    a.evaluate(h => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  await hide(true)
  const { calls } = server
  server.change()
  await a.waitForTimeout(6000)
  expect(server.calls).toBe(calls)
  await hide(false)
  await everyone([a], { version: 5 })
})

test.concurrent('a tab that asks says when nobody answers, and hears that the person has signed out', async t => {
  const { server, open } = await begin(t)
  const [a] = await open('asks', 'a')
  server.door = 'shut'
  await everyone([a], { status: ['live', 'away'] })
  server.change()
  server.door = 'open'
  await everyone([a], { status: ['live', 'away', 'live'], version: 2 })
  server.who = ''
  await everyone([a], { over: 'signed out' })
  const { calls } = server
  await a.waitForTimeout(5000)
  expect(server.calls).toBe(calls)
})
