#!/bin/zsh
# What happened to single rows on the way to a fault of the random test: scripts/one.sh <seed>/<turn> room:<number> bookings:<id> ...
cd "$(dirname "$0")/.."
cat > test/core/one.tmp.test.ts <<'TS'
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { Look } from '@/core/look'
import { inspect, lively } from './kit'
import { play } from './play'
it('one', () => {
  const [seed, turns] = process.env['SEED']!.split('/').map(Number) as [number, number]
  const rows = process.env['ROWS']!.split(' ').map(x => x.split(':'))
  const out: string[] = []
  let error = ''
  const row = (h: any, [t, id]: string[]) => (t === 'room' ? h.all('rooms').find((r: any) => r.number === id) : h.get(t, id)) ?? null
  try { play(lively(), seed, turns + 1, (h, now, was) => {
    const lines = rows.flatMap(r => {
      const [a, b] = [row(was, r), row(h, r)]
      const d = [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].filter(k => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k])).map(k => `${k}: ${JSON.stringify(a?.[k])} > ${JSON.stringify(b?.[k])}`)
      return d.length ? [`  ${r.join(':')} ${d.join(', ')}`] : []
    })
    const other = (h as any).all('bookings').filter((b: any) => (was as any).get('bookings', b.id)?.status !== b.status).map((b: any) => `${b.id} ${(was as any).get('bookings', b.id)?.status} > ${b.status}`)
    const l = Look.at(h, now)
    if (lines.length) out.push(`day ${l.today} ${(l.time / 60).toFixed(2)}h ${other.join(' ')}`, ...lines)
    return inspect(h, now, was)
  }) } catch (e) { error = String(e).slice(0, 900) }
  writeFileSync(process.env['OUT']!, `${out.join('\n')}\n${error}\n`)
})
TS
SEED=$1 ROWS="${@:2}" OUT=$PWD/.data/one.txt npx vitest run --project rules test/core/one.tmp.test.ts 2>&1 | grep -E "Error" 
cat .data/one.txt | cut -c1-500; rm test/core/one.tmp.test.ts
