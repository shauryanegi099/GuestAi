// Extras from the list of the hotel, and its taxes.
import { expect, test } from 'vitest'
import { run } from '@/core/run'
import { demo, LENA, must, NOW } from '../core/kit'
import { ask, wrong } from './kit'

/** The demo hotel after some orders. */
const after = (...said: string[]) => said.reduce((h, text, i) => must(run(h, ask(text, { h }).steps ?? [], { now: NOW, by: LENA, seed: `cost${i}`, via: 'ai' })).state, demo())

test('extras go on a bill at the price of the list', () => {
  expect(wrong(`
    add breakfast for 2 to the bill of elena => asks: Add Breakfast, 2 × $14, $28.00, to the bill of Elena Ruiz
    add 3 breakfasts to elena's bill => asks: Add Breakfast, 3 × $14, $42.00, to the bill of Elena Ruiz
    charge elena for breakfast for 2 people for 3 nights => asks: Add Breakfast, 6 × $14, $84.00, to the bill of Elena Ruiz
    charge elena for a late checkout => asks: Add Late check-out, $25.00, to the bill of Elena Ruiz
    put a rollaway bed for the whole stay on elena's bill => asks: Add Rollaway bed, 2 × $15, $30.00, to the bill of Elena Ruiz
    elena had two breakfasts => asks: Add Breakfast, 2 × $14, $28.00, to the bill of Elena Ruiz
    sell elena one breakfast => asks: Add Breakfast, $14.00, to the bill of Elena Ruiz
    charge elena $20 for breakfast => asks: Add $20.00 for Breakfast to the bill of Elena Ruiz
    charge elena for the broken lamp => says: How much is the broken lamp?
  `)).toEqual([])
})

test('the list of extras', () => {
  expect(wrong(`
    add an extra Bike hire, $12 a night => asks: Add Bike hire to the extras, $12.00 a night
    add an extra Airport ride, $30 => asks: Add Airport ride to the extras, $30.00 / It is charged once, not for every night.
    add bike hire for $10 to the extras => asks: Add Bike hire to the extras, $10.00 / It is charged once, not for every night.
    add an extra Bike hire => says: What does bike hire cost? Say for example: add an extra Bike hire, $12 a night.
    add an extra breakfast for $10 => says: There is already an extra called Breakfast.
    set the price of breakfast to $16 => asks: Change Breakfast: the price to $16.00 a person and night
    change breakfast to $16 => asks: Change Breakfast: the price to $16.00 a person and night
    take rollaway bed off the extras => asks: Remove Rollaway bed from the extras
    stop selling breakfast => asks: Remove Breakfast from the extras
    remove the extra sauna => says: There is no "sauna" among the extras.
    how much is breakfast => says: Breakfast costs $14.00 a person and night.
    which extras do we have => says: This hotel sells 3 extras. Breakfast: $14.00 a person and night Late check-out: $25.00 Rollaway bed: $15.00 a night
  `)).toEqual([])
})

test('taxes', () => {
  expect(wrong(`
    add a 6% sales tax => asks: Add Sales tax 6% on top of the price of rooms, from tonight…
    add a sales tax of 6.25% on rooms and extras from 1 january => asks: Add Sales tax 6.25% on top of the price of rooms and extras, from Fri 1 Jan…
    add a city tax of $2 a person and night => asks: Add City tax, $2.00 a person and night, from tonight…
    add a resort fee of $15 per night => asks: Add Resort fee, $15.00 a night, from tonight…
    add a 10% VAT included in the prices => asks: Add VAT 10%, in the price of rooms already, from tonight
    add a city tax of $2 => chooses: Is the city tax for every night, for every person, or once? [A night] [A person and night] [Once for a stay]
    add a sales tax => says: How much is the sales tax? Say for example: add a 6% sales tax.
    stop the sales tax => says: There is no sales tax in the settings.
    which taxes do we charge => says: No taxes are set up here. You can say, for example: add a 6% sales tax.
    no taxes for elena => says: This hotel has no taxes in its settings, so nobody pays any.
    how much tax do we owe for last month => says: Taxes are not set up here. All amounts are before tax.
  `)).toEqual([])
  const h = after('add a 6% sales tax')
  expect(wrong(`
    set the sales tax to 7% from 1 january => asks: Change Sales tax 6% to Sales tax 7% on top of the price of rooms, from Fri 1 Jan…
    sales tax is 7% now => asks: Change Sales tax 6% to Sales tax 7% on top of the price of rooms, from tonight…
    stop the sales tax from 1 january => asks: Stop Sales tax 6% from Fri 1 Jan…
    remove the tax => asks: Remove Sales tax 6%…
    no taxes for elena, she is from a school => asks: Charge Elena Ruiz no taxes, takes off $12.66: She is from a school
    elena does not pay taxes because of a certificate => asks: Charge Elena Ruiz no taxes, takes off $12.66: A certificate
    no taxes for elena => chooses: Why does Elena pay no taxes? It is written on the bill. [A school] [A public office] [A charity]
    charge elena taxes again => says: Elena Ruiz pays taxes already.
    which taxes do we charge => says: Guests pay 1 tax or fee. Sales tax: 6% on top of the price of rooms
  `, { h })).toEqual([])
  expect(ask('how much tax do we owe this month', { h }).say).toMatch(/^\$[\d,.]+ of taxes from Tue 1 Dec/)
})

test('the payments of some days open on their page', () => {
  const r = ask('show me the payments of last week')
  expect(r).toMatchObject({ go: true, show: { screen: 'payments' } })
  expect(r.show!.to! - r.show!.from!).toBe(7)
  expect(ask('go to payments')).toMatchObject({ go: true, show: { screen: 'payments' } })
})
