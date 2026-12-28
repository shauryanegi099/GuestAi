// Orders about prices and the shortest stay. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { wrong } from './kit'

test('up and down', () => {
  expect(wrong(`
    raise prices by 10% => asks: Price all room types every night from Thu 24 Dec to Fri 22 Jan: $108.00 to $169.00 / No dates were given, so this is for the next 30 nights.
    raise prices 10% in january => asks: Price all room types every night from Fri 1 Jan to Sun 31 Jan: $108.00 to $169.00
    raise weekend prices 10% in january, never above 140 => asks: Price King and Two queens every Fri and Sat from Fri 1 Jan to Sat 30 Jan: $124.00 to $140.00 / 10 prices already at or above $140 stay.
    raise weekend prices by 10 percent in january => asks: Price all room types every Fri and Sat from Fri 1 Jan to Sat 30 Jan: $124.00 to $169.00
    raise all prices by $10 next week => asks: Price all room types every night from Mon 28 Dec to Sun 3 Jan: $108.00 to $164.00
    raise king by 5% tomorrow => asks: Price King on Fri 25 Dec: $119.00
    raise the price of king to $120 tomorrow => asks: Price King on Fri 25 Dec: $120.00
    increase corner king by $15 on saturday => asks: Price Corner king on Sat 26 Dec: $169.00
    lower two queens by 10% in february => asks: Price Two queens every night from Mon 1 Feb to Sun 28 Feb: $101.00 to $116.00
    lower prices 20% on mondays => asks: Price all room types every Mon from Mon 28 Dec to Mon 18 Jan: $78.00 to $107.00 / No dates were given, so this is for the next 30 nights.
    cut prices 10% next week => asks: Price all room types every night from Mon 28 Dec to Sun 3 Jan: $88.00 to $139.00
    reduce king to $90 on 3 january => asks: Price King on Sun 3 Jan: $90.00
    raise prices from 30 december to 2 january => chooses: By how much? [5% more] [10% more] [15% more]
    raise prices 5% from monday to monday => asks: Price all room types every night from Mon 28 Dec to Mon 4 Jan: $103.00 to $162.00
  `)).toEqual([])
})

test('one price', () => {
  expect(wrong(`
    set king to $125 tomorrow => asks: Price King on Fri 25 Dec: $125.00
    set the king price to 125 on friday => asks: Price King on Fri 25 Dec: $125.00
    set corner king to $150 for new year's eve => asks: Price Corner king on Thu 31 Dec: $150.00
    set prices to $100 on 4 january => asks: Price all room types on Mon 4 Jan: $100.00
    make king $120 on 5 january => asks: Price King on Tue 5 Jan: $120.00
    king should be $120 on 5 january => asks: Price King on Tue 5 Jan: $120.00
    king costs $120 on 5 january => asks: Price King on Tue 5 Jan: $120.00
    king is $120 tomorrow => asks: Price King on Fri 25 Dec: $120.00
    change the price of two queens to $130 next weekend => offers: Price Two queens on Fri 1 Jan and Sat 2 Jan: $130.00
    new price for king tomorrow: $125 => asks: Price King on Fri 25 Dec: $125.00
    put king at $125 tomorrow => asks: Price King on Fri 25 Dec: $125.00
    price king at $110 from 4 to 8 january => asks: Price King every night from Mon 4 Jan to Fri 8 Jan: $110.00
    charge $130 for king on 2 january => asks: Price King on Sat 2 Jan: $130.00
    double the prices on 31 december => lost: I understood "the prices on 31 december", but not "double".
  `)).toEqual([])
})

test('by how much', () => {
  expect(wrong(`
    raise prices 300% => says: The most is 100%.
    raise prices => chooses: By how much? [5% more] [10% more] [15% more]
    lower prices => chooses: By how much? [5% less] [10% less] [15% less]
    raise prices a bit => chooses: By how much? [5% more] [10% more] [15% more]
    raise prices a bit in january => chooses: By how much? [5% more] [10% more] [15% more]
    raise king prices in january => chooses: By how much? [5% more] [10% more] [15% more]
    lower king next week => chooses: By how much? [5% less] [10% less] [15% less]
    change prices => chooses: By how much? [5% more] [10% more] [5% less] [10% less]
    drop king => chooses: By how much? [5% less] [10% less] [15% less]
    set tomorrow => lost: I did not understand that. Try it in other words, for example like this.
    prices are too low => chooses: By how much? [5% more] [10% more] [15% more]
    king is too expensive on saturday => chooses: By how much? [5% less] [10% less] [15% less]
  `)).toEqual([])
})

test('limits and exceptions', () => {
  expect(wrong(`
    raise prices 10% in january but not on mondays => asks: Price all room types every night but Mon from Fri 1 Jan to Sun 31 Jan: $108.00 to $169.00
    raise prices 10% in january except weekends => asks: Price all room types every night but Fri and Sat from Sun 3 Jan to Sun 31 Jan: $108.00 to $147.00
    raise prices 10% in january, at least $100 => asks: Price all room types every night from Fri 1 Jan to Sun 31 Jan: $108.00 to $169.00
    raise prices 10%, maximum $150 => asks: Price King and Two queens every night from Thu 24 Dec to Fri 22 Jan and Corner king every night but Fri and Sat from Thu 24 Dec to Thu 21 Jan: $108.00 to $147.00 / No dates were given, so this is for the next 30 nights. 9 prices already at or above $150 stay.
    prices up 10% in january => asks: Price all room types every night from Fri 1 Jan to Sun 31 Jan: $108.00 to $169.00
    weekend prices up 5% in march => asks: Price all room types every Fri and Sat from Fri 5 Mar to Sat 27 Mar: $119.00 to $162.00
    king up $10 tomorrow => asks: Price King on Fri 25 Dec: $123.00
    10% more for king tomorrow => asks: Price King on Fri 25 Dec: $124.00
    raise prices 10% in january, at least $120 => asks: Price all room types every night from Fri 1 Jan to Sun 31 Jan: $120.00 to $169.00 / 21 prices go to $120, because of your limit.
    raise prices 10% in january, never above $120 => asks: Price King every night from Fri 1 Jan to Sun 31 Jan and Two queens every night but Fri and Sat from Sun 3 Jan to Sun 31 Jan: $108.00 to $120.00 / 41 prices already at or above $120 stay.
    raise prices 10% in january, not more than $120 => asks: Price King every night from Fri 1 Jan to Sun 31 Jan and Two queens every night but Fri and Sat from Sun 3 Jan to Sun 31 Jan: $108.00 to $120.00 / 41 prices already at or above $120 stay.
    lower prices 10% in january, never below $100 => asks: Price King every Fri and Sat from Fri 1 Jan to Sat 30 Jan and Two queens and Corner king every night from Fri 1 Jan to Sun 31 Jan: $101.00 to $139.00 / 21 prices already at or below $100 stay.
    lower prices 10% in january, at most $100 => asks: Price all room types every night from Fri 1 Jan to Sun 31 Jan: $88.00 to $100.00 / 72 prices go to $100, because of your limit.
    lower prices by $10 next week, minimum $95 => asks: Price all room types every night from Mon 28 Dec to Sun 3 Jan: $95.00 to $144.00
    raise king by $10 in january up to $120 => asks: Price King every night from Fri 1 Jan to Sun 31 Jan: $108.00 to $120.00
  `)).toEqual([])
})

test('ideas', () => {
  expect(wrong(`
    use the price ideas => asks: Price Corner king on 7 nights between Thu 24 Dec and Sun 17 Jan, King on Tue 29 Dec, Wed 30 Dec and Thu 21 Jan and Two queens every Tue and Wed from Tue 29 Dec to Wed 6 Jan: $90.00 to $154.00 / 13 prices go up because few rooms are left and 1 price goes down because many rooms are empty.
    apply all price ideas => asks: Price Corner king on 7 nights between Thu 24 Dec and Sun 17 Jan, King on Tue 29 Dec, Wed 30 Dec and Thu 21 Jan and Two queens every Tue and Wed from Tue 29 Dec to Wed 6 Jan: $90.00 to $154.00 / 13 prices go up because few rooms are left and 1 price goes down because many rooms are empty.
    accept your suggestion for king => asks: Price King on Tue 29 Dec, Wed 30 Dec and Thu 21 Jan: $90.00 to $113.00 / 2 prices go up because few rooms are left and 1 price goes down because many rooms are empty.
    raise prices to the suggested price => asks: Price Corner king on 7 nights between Thu 24 Dec and Sun 17 Jan, King on Tue 29 Dec, Wed 30 Dec and Thu 21 Jan and Two queens every Tue and Wed from Tue 29 Dec to Wed 6 Jan: $90.00 to $154.00 / 13 prices go up because few rooms are left and 1 price goes down because many rooms are empty.
    use the suggested prices for next week => asks: Price Corner king on Mon 28 Dec and Thu 31 Dec and King and Two queens on Tue 29 Dec and Wed 30 Dec: $113.00 to $154.00 / 6 prices go up because few rooms are left.
    raise king in january to the suggested price => asks: Price King on Thu 21 Jan: $90.00 / 1 price goes down because many rooms are empty.
    use the price ideas for february => says: The prices look right. There is nothing I would change there.
  `)).toEqual([])
})

test('what cannot be', () => {
  expect(wrong(`
    set king to $0 tomorrow => says: Enter an amount above zero.
    set king to $125 yesterday => says: No nights match that. Past nights cannot change.
    set king to $125 in 2031 => lost: I understood "set king to $125", but not "in 2031". So I did nothing.
    set king to €125 tomorrow => says: This hotel works in US dollars.
    set king tomorrow => chooses: What is the new price? King costs $113.00 on Fri 25 Dec. [5% more] [10% more] [5% less] [10% less]
    set king to 90 in last january => says: No nights match that. Past nights cannot change.
    set king to 90 last week => says: No nights match that. Past nights cannot change.
    round prices to $5 => lost: I did not understand that. Try it in other words, for example like this.
    undo the last price change => lost: I cannot find that among the last changes. The record shows everything.
  `)).toEqual([])
})

test('the shortest stay', () => {
  expect(wrong(`
    two nights minimum on new year's eve => asks: Set the shortest stay for all room types on Thu 31 Dec to 2 nights
    minimum stay 2 nights on saturday => asks: Set the shortest stay for all room types on Sat 26 Dec to 2 nights
    set a minimum stay of 3 nights from 30 december to 2 january => asks: Set the shortest stay for all room types every night from Wed 30 Dec to Sat 2 Jan to 3 nights
    at least 2 nights for king next weekend => offers: Set the shortest stay for King on Fri 1 Jan and Sat 2 Jan to 2 nights
    no minimum stay on 31 december => says: There is no shortest stay on those nights.
    remove the minimum stay on 31 december => says: There is no shortest stay on those nights.
    one night stays are ok on 31 december => says: There is no shortest stay on those nights.
    only accept 2 nights or more on 31 december => asks: Set the shortest stay for all room types on Thu 31 Dec to 2 nights
    minimum 40 nights in january => says: The shortest stay must be 1 to 30 nights.
    minimum stay 3 nights for king in january => asks: Set the shortest stay for King every night from Fri 1 Jan to Sun 31 Jan to 3 nights
    minimum stay for king 3 nights in january => asks: Set the shortest stay for King every night from Fri 1 Jan to Sun 31 Jan to 3 nights
  `)).toEqual([])
})

test('back to the usual price', () => {
  expect(wrong(`
    reset prices => asks: Price all room types every Fri and Sat from Fri 25 Dec to Fri 22 Jan: the usual price, $98.00 to $134.00 / No dates were given, so this is for the next 30 nights.
    reset king prices in january => asks: Price King every Fri and Sat from Fri 1 Jan to Sat 30 Jan: the usual price, $98.00
    set the price of king on saturday back to normal => asks: Price King on Sat 26 Dec: the usual price, $98.00
    set king to the usual price on 2 january => asks: Price King on Sat 2 Jan: the usual price, $98.00
    remove the special prices for king in january => asks: Price King every Fri and Sat from Fri 1 Jan to Sat 30 Jan: the usual price, $98.00
    reset prices on monday => says: Those nights already have the usual price.
    reset the prices if it rains => lost: …
  `)).toEqual([])
})

test('to what price', () => {
  expect(wrong(`
    set the price of king for friday => chooses: What is the new price? King costs $113.00 on Fri 25 Dec. [5% more] [10% more] [5% less] [10% less]
    set the price of king for friday $150 => offers: Price King on Fri 25 Dec: $150.00
    set the price of king for friday 150 => offers: Price King on Fri 25 Dec: $150.00
    set the price of king for friday to 150 => asks: Price King on Fri 25 Dec: $150.00
    set the price of king for friday 10% more => offers: Price King on Fri 25 Dec: $124.00
    set the price of king for friday 10% => chooses: More or less? [10% more] [10% less]
    set the price of king for friday 5% less => offers: Price King on Fri 25 Dec: $107.00
    set the price of king for friday $10 more => offers: Price King on Fri 25 Dec: $123.00
    set the price of king for friday 10 more => chooses: 10% or $10? [10%: Percent] [$10: US dollars]
    set the price of king for friday to 10% more => offers: Price King on Fri 25 Dec: $124.00
    set the price of king => chooses: What is the new price? King costs $98.00 to $113.00 in the next 30 nights. [5% more] [10% more] [5% less] [10% less]
    set the price of king $150 => offers: Price King every night from Thu 24 Dec to Fri 22 Jan: $150.00 / No dates were given, so this is for the next 30 nights.
    set king on friday => chooses: What is the new price? King costs $113.00 on Fri 25 Dec. [5% more] [10% more] [5% less] [10% less]
    set king next week => chooses: What is the new price? King costs $98.00 to $113.00 on those nights. [5% more] [10% more] [5% less] [10% less]
    set the price of king next week 120 => offers: Price King every night from Mon 28 Dec to Sun 3 Jan: $120.00
    new price for king on friday => chooses: What is the new price? King costs $113.00 on Fri 25 Dec. [5% more] [10% more] [5% less] [10% less]
    new price for king on friday 150 => asks: Price King on Fri 25 Dec: $150.00
    adjust the price of king for friday => chooses: What is the new price? King costs $113.00 on Fri 25 Dec. [5% more] [10% more] [5% less] [10% less]
    change prices => chooses: By how much? [5% more] [10% more] [5% less] [10% less]
    change prices 10% => chooses: More or less? [10% more] [10% less]
    change prices 10% more => offers: Price all room types every night from Thu 24 Dec to Fri 22 Jan: $108.00 to $169.00 / No dates were given, so this is for the next 30 nights.
    change prices $10 => chooses: More or less? [$10 more] [$10 less]
    change the prices for friday 150 => chooses: More or less? [150 more] [150 less]
    change the price of king for friday by $10 => chooses: More or less? [$10 more] [$10 less]
    change king 150 friday to 200 => lost: I understood "change king 150 friday", but not "to 200". So I did nothing.
    set the price of king for friday maybe 150 => lost: That does not sound certain, so I did nothing. Should I do it? [Set the price of king for friday]
    set the price of king for friday not 150 => lost: I understood "set the price of king for friday", but I am not sure about "not 150". So I did nothing.
  `)).toEqual([])
})
