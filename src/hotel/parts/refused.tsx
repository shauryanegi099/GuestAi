'use client'
// A guest was let go where they cannot stay: why, and what works instead. Every way was tried before it stands here.
import { useMemo } from 'react'
import type { Look } from '@/core/look'
import { run, sentences } from '@/core/run'
import { waysFor } from '@/core/ways'
import { Button } from '@/ui/button'
import { Acts, Say } from '@/ui/say'
import { useDark, useMe } from '../app'
import { fully } from '../frame/said'
import { Act } from './act'
import { swapWith, type Wanted } from './moving'

export function Refused({ look, no, onEnd }: { look: Look; no: Wanted; onEnd(): void }) {
  const me = useMe()
  const go = useDark('page')
  const ways = useMemo(() => {
    const [b, room] = [look.booking(no.guest?.b), look.room(no.guest?.room)]
    const by = { now: look.now, by: me, via: 'hand' as const }
    const swap = b && room && swapWith(look, b, room, me)
    const o = swap && run(look.h, [swap], { ...by, seed: 'try' })
    return [...(swap && o?.ok ? [{ steps: [swap], text: 'Swap the two rooms', says: sentences(o.done) }] : []), ...waysFor(look.h, no.step, by)].slice(0, 3)
  }, [look, no, me])
  return (
    <>
      <Say live>
        {no.error}
        {ways[0] && <span className="soft"> {fully(ways[0].says)}.</span>}
      </Say>
      <Acts>
        {ways.map((w, i) => (
          <Act key={w.text} kind={i ? 'quiet' : go} steps={w.steps} title={w.says.join('\n')} onDone={onEnd}>
            {w.text}
          </Act>
        ))}
        <Button kind={ways.length ? 'bare' : 'quiet'} onClick={onEnd}>
          Leave it
        </Button>
      </Acts>
    </>
  )
}
