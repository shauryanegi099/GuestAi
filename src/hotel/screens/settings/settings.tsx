'use client'
// The hotel itself: its times, its rooms, its people, what Guest AI knows, and the account of whoever is here.
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { Tabs } from '@/ui/tabs'
import { useApp, useMe, usePlace, useTalk } from '../../app'
import { Work } from '../../parts/work'
import { isOpen } from '../../place'
import { WhatItKnows } from './ai'
import { TheBuilding } from './building'
import { TheHotel } from './hotel'
import { goOnAt } from './half'
import { People } from './people'
import { TheRooms } from './rooms'
import { PART, PARTS, shownIn, type Part, type Shown } from './view'
import { You } from './you'
import s from './settings.module.css'

const TABS = PARTS.map(key => ({ key, text: PART[key] }))
const VIEW: Record<Shown, () => React.ReactNode> = { hotel: TheHotel, rooms: TheRooms, building: TheBuilding, people: People, ai: WhatItKnows, you: You }

export function Settings() {
  const { places, talk } = useApp()
  const { params } = usePlace()
  const me = useMe()
  const asked = useTalk(t => t.open !== null)
  const wanted = shownIn(params)
  // The questions about the building are only for whoever can answer them.
  const shown = wanted === 'building' && me.role !== 'manager' ? 'rooms' : wanted
  const part: Part = shown === 'building' ? 'rooms' : shown
  const View = VIEW[shown]

  useEffect(() => talk.see({ screen: 'settings' }), [talk])
  // Whoever goes to the building or comes back goes on at the button that leads the other way.
  const was = useRef(shown)
  useLayoutEffect(() => {
    if (was.current === shown) return
    if (shown === 'building') goOnAt('settings-back')
    else if (was.current === 'building') goOnAt('settings-building')
    was.current = shown
  }, [shown])
  const back = () => places.out({ part: 'rooms' })
  const key = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || shown !== 'building' || asked || isOpen(places.get())) return
    if (e.target instanceof Element && e.target.closest('input:not([type=radio], [type=checkbox]), textarea, [role=menu], [role=dialog], [role=listbox]')) return
    back()
  })
  useEffect(() => {
    const down = (e: KeyboardEvent) => key(e)
    addEventListener('keydown', down)
    return () => removeEventListener('keydown', down)
  }, [])
  return (
    <Work
      own
      className={cx(s.settings, part === 'rooms' && s.high)}
      data-part={shown}
      title={shown === 'building' ? 'The building' : 'Settings'}
      controls={
        shown === 'building' ? (
          <Button id="settings-back" kind="bare" onClick={back}>
            <Icon name="back" /> Rooms
          </Button>
        ) : (
          <Tabs id="settings" label="What to set up" tabs={TABS} value={part} onChange={p => places.set({ part: p === 'hotel' ? null : p, at: null })} />
        )
      }
    >
      <View key={shown} />
    </Work>
  )
}
