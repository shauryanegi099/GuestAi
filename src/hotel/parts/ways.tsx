'use client'
// Something is in the way. It says what, and what works instead, the best way first. Every way was tried on a copy of the hotel before it stands here.
import { useMemo } from 'react'
import type { Step } from '@/core/jobs'
import { waysFor } from '@/core/ways'
import { Button } from '@/ui/button'
import { useDark, useLook, useMe } from '../app'
import { fully } from '../frame/said'
import { InFoot } from '../open/foot'
import { Act } from './act'

export function Ways({ error, wanted, leave = 'Leave it', onDone, onClose }: { error: string; wanted: Step; leave?: string; onDone(): void; onClose(): void }) {
  const look = useLook()
  const me = useMe()
  const go = useDark('open')
  const ways = useMemo(() => waysFor(look.h, wanted, { now: look.now, by: me, via: 'hand' }), [look, wanted, me])
  return (
    <InFoot
      says={
        <div role="status">
          <p className="strong">{error}</p>
          {ways[0] && <p className="soft">{fully(ways[0].says)}.</p>}
        </div>
      }
    >
      {ways.map((w, i) => (
        <Act key={w.text} kind={i === 0 ? go : 'quiet'} steps={w.steps} title={w.says.join('\n')} onDone={onDone}>
          {w.text}
        </Act>
      ))}
      <Button kind={ways.length ? 'bare' : 'quiet'} onClick={onClose}>
        {leave}
      </Button>
    </InFoot>
  )
}
