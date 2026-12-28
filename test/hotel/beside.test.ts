// An answer of Guest AI makes room for what somebody opens, comes back afterwards, and is still true then.
import { describe, expect, it, vi } from 'vitest'
import { step } from '@/core/jobs'
import { makesRoom } from '@/hotel/beside'
import { Places } from '@/hotel/place'
import { desk } from '../ai/desk'
import { smallBrowser } from './address'

smallBrowser()
function start() {
  const { talk, look, does } = desk()
  const places = new Places('/demo/today', true)
  places.listen()
  makesRoom(places, talk)
  const shown = () => talk.get(talk.state.getState().open)?.asked ?? null
  /** What the browser does takes a moment. */
  const then = (f: () => void) => (f(), vi.runAllTimers())
  return { talk, places, look, does, shown, then }
}

describe('an answer on the screen', () => {
  it('makes room for a guest, and is back when the guest is closed', () => {
    const { talk, places, shown, then } = start()
    talk.ask('who still has to pay')
    then(() => places.open({ b: 5267 }))
    expect(shown()).toBe(null)
    // From one guest to the next, and to a room.
    then(() => places.open({ b: 4260 }))
    then(() => places.open({ room: '109' }))
    expect(shown()).toBe(null)
    then(() => places.close())
    expect(shown()).toBe('who still has to pay')
    // The same with Back of the browser.
    then(() => places.open({ b: 5267 }))
    expect(shown()).toBe(null)
    then(() => history.back())
    expect(shown()).toBe('who still has to pay')
  })
  it('makes room for the form of a new booking and for another page, and waits where it was', () => {
    const { talk, places, shown, then } = start()
    talk.ask('who still has to pay')
    then(() => places.open({ new: true }))
    expect(shown()).toBe(null)
    then(() => places.close())
    expect(shown()).toBe('who still has to pay')
    then(() => places.go('record', { who: 'marco' }))
    expect(shown()).toBe(null)
    then(() => history.back())
    expect(shown()).toBe('who still has to pay')
  })
  it('is not expected any more after a third page', () => {
    const { talk, places, shown, then } = start()
    talk.ask('who still has to pay')
    then(() => places.go('calendar'))
    then(() => places.go('rooms'))
    then(() => places.go('today'))
    expect(shown()).toBe(null)
  })
  it('stays when only a tab changes, and when something is closed', () => {
    const { talk, places, shown, then } = start()
    then(() => places.open({ b: 5267 }))
    talk.ask('who still has to pay')
    then(() => places.set({ line: 'bill' }))
    expect(shown()).toBe('who still has to pay')
    then(() => places.close())
    expect(shown()).toBe('who still has to pay')
    then(() => places.set({ tab: 'leaving' }))
    expect(shown()).toBe('who still has to pay')
  })
  it('does not come back when somebody closed it, or asked something else', () => {
    const { talk, places, shown, then } = start()
    talk.ask('who still has to pay')
    talk.show(null)
    then(() => places.open({ b: 5267 }))
    then(() => places.close())
    expect(shown()).toBe(null)
    talk.ask('who still has to pay')
    then(() => places.open({ b: 5267 }))
    talk.ask('who arrives today')
    talk.show(null)
    then(() => places.close())
    expect(shown()).toBe(null)
  })
  it('a question that waits for a yes never gets lost', () => {
    const { talk, places, shown, then } = start()
    const asks = 'cancel the booking of callum reid'
    talk.ask(asks)
    const { id, state } = talk.get(talk.state.getState().open)!
    expect(state).toBe('plan')
    then(() => places.go('calendar'))
    then(() => places.go('rooms'))
    then(() => places.open({ room: '109' }))
    expect(shown()).toBe(null)
    // The line above the box shows it meanwhile, and a press on it brings it back.
    expect(talk.waiting?.id).toBe(id)
    talk.show(id)
    expect(shown()).toBe(asks)
    // Then it stays also when the room is closed.
    then(() => places.close())
    expect(shown()).toBe(asks)
  })
  it('what only opened something has nothing to come back to', () => {
    const { talk, places, shown, then } = start()
    talk.ask('open the calendar')
    expect(talk.get(talk.state.getState().open)?.reply?.go).toBe(true)
    then(() => places.go('calendar'))
    then(() => history.back())
    expect(shown()).toBe(null)
  })
})

describe('an answer that stays, or comes back', () => {
  const rows = (talk: ReturnType<typeof desk>['talk']) => talk.get(talk.state.getState().open)?.reply?.rows ?? []
  it('is true: whoever has paid is not in the list any more', async () => {
    const { talk, places, look, does, then } = start()
    talk.ask('who still has to pay')
    const was = rows(talk)
    const pays = (id: string) => does([step('pay', { booking: id, cents: look().bill(look().booking(id)!).due, how: 'cash' })])
    // While it is on the screen.
    await pays(was[0]!.booking!)
    expect(rows(talk)).toEqual(was.slice(1))
    // And while it makes room.
    then(() => places.open({ b: look().booking(was[1]!.booking!)!.ref }))
    await pays(was[1]!.booking!)
    then(() => places.close())
    expect(rows(talk)).toEqual(was.slice(2))
  })
  it('never does anything by itself: a guest who could not come in is not checked in when the room is ready', async () => {
    const { talk, look, does } = start()
    const b = look().arriving().find(x => look().name(x) === 'Priya Nair')!
    await does([step('seeId', { booking: b.id, seen: true })])
    talk.ask('check in priya nair')
    const x = talk.get(talk.state.getState().open)!
    expect(x.state).toBe('answer')
    for (const to of ['cleaning', 'clean', 'checked'] as const) await does([step('clean', { room: look().roomOf(b)!.id, to })])
    expect(look().booking(b.id)!.status).toBe('booked')
    expect(talk.get(x.id)!.state).toBe('answer')
  })
})
