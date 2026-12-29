// Papers by the sentence, without Claude and with it.
import { expect, it } from 'vitest'
import { offers, understand } from '@/ai/reader'
import { Look } from '@/core/look'
import { call, deskOf, talkWith } from '../claude/kit'
import { AMIRA, demo, NOW } from '../core/kit'
import { ask, lookAt } from './kit'

const l = Look.at(demo(), NOW)
const papers = (text: string) => ask(text).papers?.map(p => ('booking' in p ? `${p.kind} ${l.name(l.booking(p.booking)!)}` : p.kind))
it('one guest', () => {
  expect(papers('print the guest folio for elena')).toEqual(['folio Elena Ruiz'])
  expect(papers('make an invoice for elena ruiz')).toEqual(['invoice Elena Ruiz'])
  expect(papers('registration card for elena')).toEqual(['card Elena Ruiz'])
  expect(papers('show me the confirmation for elena')).toEqual(['confirmation Elena Ruiz'])
})
it('everybody, and the lists', () => {
  expect(papers('registration cards for everybody arriving today')).toHaveLength(l.arriving().length)
  expect(papers('print the cleaning list')).toEqual(['cleaning'])
  expect(papers("print today's arrivals")).toEqual(['arrivals'])
  expect(papers('print the daily report')).toEqual(['day'])
})
it('housekeeping gets no papers of guests', () => {
  expect(ask('print the guest folio for elena', { by: AMIRA }).papers).toBeUndefined()
  expect(ask('print the cleaning list', { by: AMIRA }).papers).toHaveLength(1)
})
it('every sentence that the chat offers works', () => {
  const look = lookAt(demo())
  for (const g of offers(look)) for (const text of g.asks) expect(understand(text, { look, by: { id: 'lena', name: 'Lena Ortiz', role: 'manager' }, context: { screen: 'chat' }, entries: [] }).lost, text).toBeFalsy()
})
it('Claude makes them, and is told what is missing', async () => {
  const b = l.staying()[0]!
  const good = await talkWith(deskOf(demo()), [[call('make_papers', { papers: [{ kind: 'folio', booking: `#${b.ref}` }, { kind: 'arrivals' }, { kind: 'own', title: 'Pool closed', text: ['Until Friday.'] }] })]])
  expect(good.reply.papers).toEqual([{ kind: 'folio', booking: b.id }, { kind: 'arrivals' }, { kind: 'own', title: 'Pool closed', text: ['Until Friday.'] }])
  const bad = await talkWith(deskOf(demo()), [[call('make_papers', { papers: [{ kind: 'invoice' }] })], [call('make_papers', { papers: [{ kind: 'day' }] })]])
  expect(JSON.stringify(bad.asked[1]!.messages.at(-1))).toContain('invoice needs a booking')
  expect(bad.reply.papers).toEqual([{ kind: 'day' }])
})
