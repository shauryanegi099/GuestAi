'use client'
// The building is the form: every answer is seen in the large hotel at once, and the real hotel only changes with the button.
import { useMemo } from 'react'
import { step } from '@/core/jobs'
import type { Id } from '@/core/types'
import { Choice } from '@/ui/choice'
import { Pick } from '@/ui/pick'
import { Acts } from '@/ui/say'
import { Button } from '@/ui/button'
import { useApp, useDark, useKept, useLook } from '../../app'
import { answersOf, type Answers } from '../../building/plan'
import { Numbers, Parts, Roofs, Shapes, Size } from '../../building/questions'
import { Act } from '../../parts/act'
import { Half, Voice } from './half'
import { plannedOf, planOf, planSays, shownAs } from './view'
import s from './settings.module.css'

export function TheBuilding() {
  const { kept, store, places } = useApp()
  const look = useLook()
  const dark = useDark('page')
  const { building } = look.hotel
  const now = useMemo(() => answersOf(building, plannedOf(look)), [building, look])
  const [draft, setDraft] = useKept<Answers | null>('settings building', null)
  const [chosen, setChosen] = useKept<Id | null>('settings building type', null)
  const answers = draft ?? now
  const type = look.types.find(t => t.id === chosen)?.id ?? mostly(look.rooms.map(r => r.typeId)) ?? look.types[0]?.id ?? ''
  const plan = useMemo(() => planOf(look, answers, type), [look, answers, type])
  const steps = [step('setBuilding', { building: plan.building, rooms: plan.rooms })]
  const tried = useMemo(() => (plan.same ? null : store.preview([step('setBuilding', { building: plan.building, rooms: plan.rooms })])), [store, plan])
  const instead = useMemo(() => (plan.same ? null : shownAs(look, plan)), [look, plan])
  const ask = { answers, onChange: (next: Answers) => setDraft(next) }
  const leave = () => {
    setDraft(null)
    setChosen(null)
  }
  return (
    <Half
      part="building"
      hotel={{ scene: { shot: { kind: 'building' }, instead }, bind: { turn: true, zoom: true } }}
      says={
        !tried ? (
          <Voice idle>Choose another shape or another number of floors, and see it right away. The hotel itself changes only when you say so.</Voice>
        ) : (
          <Voice
            acts={
              <Acts>
                {tried.ok && (
                  <Act
                    kind={dark}
                    steps={steps}
                    onDone={() => {
                      leave()
                      // The new rooms are seen, and not the ones that were chosen before.
                      kept.set('settings rooms', '')
                      places.out({ part: 'rooms' })
                    }}
                  >
                    Change the building
                  </Act>
                )}
                <Button onClick={leave}>Leave it as it is</Button>
              </Acts>
            }
          >
            {planSays(plan)} {tried.ok ? tried.done.map(d => d.unusual).join(' ') : tried.error}
          </Voice>
        )
      }
    >
      <div className={s.questions}>
        <Shapes {...ask} label="Which one looks most like your hotel?" own={now.form === 'own' ? building : null} />
        <Size {...ask} />
        {plan.added.length > 0 && look.types.length > 1 && <NewOnes value={type} onChange={setChosen} />}
        <Roofs {...ask} />
        {answers.form !== 'own' && <Parts {...ask} label="What else is in it?" />}
        <Numbers {...ask} label="How are the rooms numbered?" own={now.numbers ? null : { text: 'As they are now', numbers: look.rooms.slice(0, 6).map(r => r.number) }} building={plan.building} />
      </div>
    </Half>
  )
}

function NewOnes({ value, onChange }: { value: Id; onChange(type: Id): void }) {
  const options = useLook().types.map(t => ({ key: t.id, text: t.name }))
  const label = 'What type are the new rooms?'
  return options.length > 5 ? <Pick label={label} options={options} value={value} onChange={onChange} /> : <Choice kind="pills" label={label} options={options} value={value} onChange={onChange} />
}
function mostly(ids: readonly Id[]): Id | null {
  const n = new Map<Id, number>()
  for (const id of ids) n.set(id, (n.get(id) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}
