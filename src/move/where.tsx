'use client'
// Where Cloudbeds keeps the key, for whoever has never made one.
import { useId, useState } from 'react'
import { Button } from '@/ui/button'
import { Fold } from '@/ui/fold'
import s from './move.module.css'

export function WhereIsTheKey() {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div>
      <Button kind="bare" size="low" className={s.edge} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        Where do I find it?
      </Button>
      <Fold id={id} open={open}>
        <ol className={s.way}>
          <li>In Cloudbeds, open Account, then Apps &amp; Marketplace, then API Credentials.</li>
          <li>Press New Credentials, give them any name, and save.</li>
          <li>They stand in the list now. In the column API Key, press Create and tick everything that begins with &quot;read&quot;.</li>
          <li>Copy the key and paste it here. It begins with cbat_. The client ID and the client secret are something else.</li>
        </ol>
        <p className="soft">If it says Submit API Access Form there, their plan does not include keys yet. A file works without one: Reservations, then Export.</p>
      </Fold>
    </div>
  )
}

/** How far it is. part: from 0 to 1. */
export function Way({ says, part }: { says: string; part: number }) {
  return (
    <div className={s.under}>
      <p role="status">{says}</p>
      <div className={s.bar} aria-hidden="true">
        <span style={{ transform: `scaleX(${part.toFixed(3)})` }} />
      </div>
    </div>
  )
}
