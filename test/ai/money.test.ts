// Orders about bills. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { demo, LENA } from '../core/kit'
import { history, wrong } from './kit'

test('money back', () => {
  expect(wrong(`
    refund elena 24 broken ac => asks: Refund $24.00 to Elena Ruiz: Broken AC. The bill gets $24.00 smaller
    refund elena $24 => asks: Refund $24.00 to Elena Ruiz: Goodwill. The bill gets $24.00 smaller / No reason was given, so the bill will say goodwill.
    refund elena everything => asks: Refund $193.00 to Elena Ruiz: Goodwill. The bill gets $193.00 smaller / No reason was given, so the bill will say goodwill.
    refund elena all of it because of the noise => asks: Refund $193.00 to Elena Ruiz: Noise. The bill gets $193.00 smaller
    refund elena 50% for the broken shower => asks: Refund $96.50 to Elena Ruiz: Broken shower. The bill gets $96.50 smaller
    refund $30 to tomas for the late breakfast => asks: Refund $30.00 to Tomas Lindqvist: Late breakfast. The bill gets $30.00 smaller
    give elena her money back => chooses: How much? Elena has paid $193.00. [All of it: $193.00] [Half: $96.50]
    give elena $20 back => asks: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    give elena $20 back for the noise => asks: Refund $20.00 to Elena Ruiz: Noise. The bill gets $20.00 smaller
    return the deposit to callum => chooses: How much? Callum has paid $226.00. [All of it: $226.00] [Half: $113.00]
    refund elena $500 => says: Elena Ruiz has only paid $193.00.
    refund elena $24.555 => says: Write the amount like 1,200.50.
    refund elena €24 => says: This hotel works in US dollars.
    refund nora => chooses: How much? Nora has paid $224.00. [All of it: $224.00] [Half: $112.00]
    refund omar $10 => asks: Refund $10.00 to Omar Haddad: Goodwill. The bill gets $10.00 smaller / No reason was given, so the bill will say goodwill.
    pay elena back $20 => asks: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    elena wants a refund => chooses: How much? Elena has paid $193.00. [All of it: $193.00] [Half: $96.50]
    elena wants $20 back => offers: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    we owe elena $15 => offers: Refund $15.00 to Elena Ruiz: Goodwill. The bill gets $15.00 smaller / No reason was given, so the bill will say goodwill.
    reimburse tomas $12 for the taxi => asks: Refund $12.00 to Tomas Lindqvist: Taxi. The bill gets $12.00 smaller
    refund elena 10, noise => asks: Refund $10.00 to Elena Ruiz: Noise. The bill gets $10.00 smaller
    refund elena 24 in cash => asks: Refund $24.00 to Elena Ruiz: Goodwill. The bill gets $24.00 smaller / No reason was given, so the bill will say goodwill. How it is paid back is not on the bill.
    refund elena 24 by card => asks: Refund $24.00 to Elena Ruiz: Goodwill. The bill gets $24.00 smaller / No reason was given, so the bill will say goodwill. How it is paid back is not on the bill.
    refund elena 24 on card => asks: Refund $24.00 to Elena Ruiz: Goodwill. The bill gets $24.00 smaller / No reason was given, so the bill will say goodwill. How it is paid back is not on the bill.
    refund elena 24 in cash for the noise => asks: Refund $24.00 to Elena Ruiz: Noise. The bill gets $24.00 smaller / How it is paid back is not on the bill.
    refund elena 24 off => lost: I understood "refund elena 24", but not "off". So I did nothing.
  `)).toEqual([])
})

test('money off', () => {
  expect(wrong(`
    take $15 off elena's bill => asks: Take $15.00 off the bill of Elena Ruiz: Goodwill / No reason was given, so the bill will say goodwill.
    take 10% off 109 => asks: Take $40.70 off the bill of Elena Ruiz: Goodwill / 10% of $407.00. No reason was given, so the bill will say goodwill.
    give 109 a discount of $15 for the noise => asks: Take $15.00 off the bill of Elena Ruiz: Noise
    give elena a 10 percent discount for the broken ac => asks: Take $40.70 off the bill of Elena Ruiz: Broken AC / 10% of $407.00.
    reduce elena's bill by $20 => asks: Take $20.00 off the bill of Elena Ruiz: Goodwill / No reason was given, so the bill will say goodwill.
    discount elena $20 because the ac is broken => asks: Take $20.00 off the bill of Elena Ruiz: AC is broken
    15% off for elena => asks: Take $61.05 off the bill of Elena Ruiz: Goodwill / 15% of $407.00. No reason was given, so the bill will say goodwill.
    elena should get 10% off => offers: Take $40.70 off the bill of Elena Ruiz: Goodwill / 10% of $407.00. No reason was given, so the bill will say goodwill.
    discount elena 10%, noise => asks: Take $40.70 off the bill of Elena Ruiz: Noise / 10% of $407.00.
    discount elena 10% noise => lost: I understood "discount elena 10%", but not "noise". So I did nothing.
    discount elena 10% off => asks: Take $40.70 off the bill of Elena Ruiz: Goodwill / 10% of $407.00. No reason was given, so the bill will say goodwill.
    discount elena 10% off for noise => asks: Take $40.70 off the bill of Elena Ruiz: Noise / 10% of $407.00.
    give elena 10% off, noisy room => asks: Take $40.70 off the bill of Elena Ruiz: Noisy room / 10% of $407.00.
    give elena 10% off breakfast => lost: I understood "give elena 10% off", but not "breakfast". So I did nothing.
    give elena 10% off noisy room => lost: I understood "give elena 10% off", but not "noisy room". So I did nothing.
  `)).toEqual([])
})

test('payments', () => {
  expect(wrong(`
    elena paid => offers: Record $214.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    elena has paid everything => asks: Record $214.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    elena paid the rest in cash => asks: Record $214.00 from Elena Ruiz, in cash
    elena paid $100 by card => asks: Record $100.00 from Elena Ruiz, by card
    elena paid 100 => asks: Record $100.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    elena gave me $50 => asks: Record $50.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    got $50 from elena => asks: Record $50.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    record a cash payment of $50 from elena => asks: Record $50.00 from Elena Ruiz, in cash
    add a payment of $50 from elena => asks: Record $50.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    $50 cash from elena => asks: Record $50.00 from Elena Ruiz, in cash
    amara paid => offers: Record $18.00 from Amara Okafor, by card / [Paid in cash] [Paid by bank transfer]
    amara paid $18 in cash => asks: Record $18.00 from Amara Okafor, in cash
    amara paid $20 => chooses: Amara Okafor only owes $18.00. Put what is missing on the bill first. [Record $18.00]
    amara paid her bill => asks: Record $18.00 from Amara Okafor, by card / [Paid in cash] [Paid by bank transfer]
    settle amara's bill => asks: Record $18.00 from Amara Okafor, by card / [Paid in cash] [Paid by bank transfer]
    mark amara's bill as paid by bank transfer => asks: Record $18.00 from Amara Okafor, by bank transfer
    nora paid $20 => says: Nora Pelletier has nothing to pay.
    ben paid cash => asks: Record $112.00 from Ben Achter, in cash
    ben settled his bill by card => asks: Record $112.00 from Ben Achter, by card
  `)).toEqual([])
})

test('charges', () => {
  expect(wrong(`
    charge elena $24 for the minibar => asks: Add $24.00 for Minibar to the bill of Elena Ruiz
    charge 109 $12.50 for laundry => asks: Add $12.50 for Laundry to the bill of Elena Ruiz
    charge Elena for lunch => says: How much is the lunch?
    charge Elena for breakfast => asks: Add Breakfast, 4 × $14, $56.00, to the bill of Elena Ruiz / That is for 2 people and 2 nights. [Only one: $14.00] [Only 2, for one night: $28.00]
    charge elena $20 => chooses: What are the $20.00 for? [Breakfast] [Minibar] [Parking]
    charge elena twenty dollars for parking => asks: Add $20.00 for Parking to the bill of Elena Ruiz
    add breakfast for $15 to elena's bill => asks: Add $15.00 for Breakfast to the bill of Elena Ruiz
    add a bottle of wine for $30 to 109 => asks: Add $30.00 for Bottle of wine to the bill of Elena Ruiz
    put 3 beers at $4 each on 109 => asks: Add $12.00 for 3 beers to the bill of Elena Ruiz
    elena had 2 coffees at $3 each => asks: Add $6.00 for 2 coffees to the bill of Elena Ruiz
    elena took the minibar for $18 => asks: Add $18.00 for Minibar to the bill of Elena Ruiz
    bill elena $40 for the broken lamp => asks: Add $40.00 for Broken lamp to the bill of Elena Ruiz
    charge elena $0 for water => says: Enter an amount above zero.
    charge elena $12 for lunch and $8 for coffee => offers: Add $12.00 for Lunch to the bill of Elena Ruiz; Add $8.00 for Coffee to the bill of Elena Ruiz
    put the $12 dinner on room 109 => asks: Add $12.00 for Dinner to the bill of Elena Ruiz
    add $18 parking to elena and tomas => offers: Add $18.00 for Parking to the bill of Elena Ruiz; Add $18.00 for Parking to the bill of Tomas Lindqvist
    charge nora $5 for a postcard => asks: Add $5.00 for Postcard to the bill of Nora Pelletier
    charge elena 10, noise => asks: Add $10.00 for Noise to the bill of Elena Ruiz
    charge elena 10, lunch => asks: Add $10.00 for Lunch to the bill of Elena Ruiz
    charge everyone $10 for the party => lost: That is too much at once. Say who or which room you mean.
  `)).toEqual([])
})

test('refunds, credits and deposits', () => {
  expect(wrong(`
    put refund $20 to elena because of the noise => asks: Refund $20.00 to Elena Ruiz: Noise. The bill gets $20.00 smaller
    put a $20 refund on elena's bill => asks: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    put a refund of $20 on elena's bill => asks: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    add a refund of $20 to elena's bill => asks: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    add a $20 credit to elena's bill => asks: Take $20.00 off the bill of Elena Ruiz: Goodwill / No reason was given, so the bill will say goodwill.
    put $20 credit on elena's bill => asks: Take $20.00 off the bill of Elena Ruiz: Goodwill / No reason was given, so the bill will say goodwill.
    credit elena $20 => asks: Take $20.00 off the bill of Elena Ruiz: Goodwill / No reason was given, so the bill will say goodwill.
    credit elena's bill with $20 for the noise => asks: Take $20.00 off the bill of Elena Ruiz: Noise
    give elena a $20 credit => asks: Take $20.00 off the bill of Elena Ruiz: Goodwill / No reason was given, so the bill will say goodwill.
    add a payment of $20 to elena's bill => asks: Record $20.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    put a $20 payment on elena's bill => asks: Record $20.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    charge elena $20 refund => lost: I understood "charge elena $20", but not "refund". So I did nothing.
    charge elena $20 for a refund => lost: I understood "charge elena $20", but not "for a refund". So I did nothing.
    charge elena a $20 deposit => chooses: Has Elena paid it? Then I write it down as a payment. [Yes, by card] [Yes, in cash]
    elena paid a $50 deposit => asks: Record $50.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    elena left a deposit of $50 in cash => asks: Record $50.00 from Elena Ruiz, in cash
    take a deposit of $50 from elena => asks: Record $50.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    elena paid $50 because in cash => lost: I understood "elena paid $50", but not "because in cash". So I did nothing.
    elena paid $50 => asks: Record $50.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    elena paid $50 since she had it => asks: Record $50.00 from Elena Ruiz, by card / [Paid in cash] [Paid by bank transfer]
    elena paid $50 by card => asks: Record $50.00 from Elena Ruiz, by card
    give elena 10% off because by of the noise => lost: I understood "give elena 10% off", but not "because by of the noise". So I did nothing.
    give elena 10% off because it was loud => asks: Take $40.70 off the bill of Elena Ruiz: It was loud / 10% of $407.00.
    give elena 10% off since room 110 was loud => asks: Take $40.70 off the bill of Elena Ruiz: Room 110 was loud / 10% of $407.00.
    refund $20 to elena because 3 of the noise => asks: Refund $20.00 to Elena Ruiz: 3 of the noise. The bill gets $20.00 smaller
    refund $20 to elena because of 3 noisy nights => asks: Refund $20.00 to Elena Ruiz: 3 noisy nights. The bill gets $20.00 smaller
    refund $20 to elena because room 110 was loud => asks: Refund $20.00 to Elena Ruiz: Room 110 was loud. The bill gets $20.00 smaller
    refund $20 to elena, 3 noisy nights => lost: I understood "refund $20 to elena", but not "3 noisy nights". So I did nothing.
    refund elena $20 for 2 nights => lost: I understood "refund elena", but not "$20 for 2 nights". So I did nothing.
    charge elena $20 for the voucher => lost: I understood "charge elena $20", but not "for the voucher". So I did nothing.
    rename hotel king to Standard king => lost: I did not understand that. Try it in other words, for example like this.
    rename the hotel Presque Harbor Inn to Lakeside Inn => lost: I did not understand that. Try it in other words, for example like this.
    change the hotel name from Presque Harbor Inn to Lakeside Inn => lost: I did not understand that. Try it in other words, for example like this.
  `)).toEqual([])
})

test('taking a line off the bill', () => {
  expect(wrong(`
    remove the last charge from elena => says: There is nothing like that on the bill of Elena Ruiz.
    take back the minibar of amara => asks: Take back "Minibar", $18.00, on the bill of Amara Okafor
    remove the minibar from amara's bill => asks: Take back "Minibar", $18.00, on the bill of Amara Okafor
    delete the $18 minibar from 103 => asks: Take back "Minibar", $18.00, on the bill of Amara Okafor
    void the last payment of elena => asks: Take back "Paid by card", $193.00, on the bill of Elena Ruiz
    undo the minibar on elena's bill => says: There is no "minibar" on the bill of Elena Ruiz.
    take the minibar off amara's bill => asks: Take back "Minibar", $18.00, on the bill of Amara Okafor
    remove the pizza from elena's bill => says: There is no "pizza" on the bill of Elena Ruiz.
  `)).toEqual([])
})

test('what one guest pays for a night', () => {
  expect(wrong(`
    change the price of booking {Elena Ruiz} to 90 a night => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    change the price of this booking to 90 a night (looking at Elena Ruiz) => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    she pays 90 a night (looking at Elena Ruiz) => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    change the price to 90 a night (looking at Elena Ruiz) => chooses: For this guest, or for all rooms? [Elena Ruiz: 109, until Sat 26 Dec] [All rooms: The next 30 nights]
    Elena pays 90 a night => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    give elena the room for 90 a night => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    charge elena 90 per night => asks: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    we agreed 85 a night with tomas => asks: Change Tomas Lindqvist's price to $85.00 a night, takes off $82.00
    set nadia's price to 100 => asks: Change Nadia Petrov's price to $100.00 a night, takes off $41.00
    change the price of 109 to 90 => offers: Change Elena Ruiz's price to $90.00 a night, takes off $47.00
    elena pays 90 per night from now on => asks: Change Elena Ruiz's price to $90.00 on Thu 24 Dec and Fri 25 Dec, takes off $31.00
    elena pays 80 for friday => asks: Change Elena Ruiz's price to $80.00 on Fri 25 Dec, takes off $33.00
    priya pays 80 for christmas eve => asks: Change Priya Nair's price to $80.00 on Thu 24 Dec, takes off $32.00
    elena pays 80 for sunday => says: Elena Ruiz's booking is for Tue 22 Dec to Sat 26 Dec.
    elena pays 80 for the first night => asks: Change Elena Ruiz's price to $80.00 on Tue 22 Dec, takes off $18.00
    lower elena's price by 10 a night => asks: Change Elena Ruiz's price to $88.00 on Tue 22 Dec, Wed 23 Dec and Thu 24 Dec, takes off $30.00; Change Elena Ruiz's price to $103.00 on Fri 25 Dec, takes off $10.00
    give elena 10% off every night => asks: Change Elena Ruiz's price to $88.20 on Tue 22 Dec, Wed 23 Dec and Thu 24 Dec, takes off $29.40; Change Elena Ruiz's price to $101.70 on Fri 25 Dec, takes off $11.30
    Elena pays 300 for the whole stay => asks: Change Elena Ruiz's price to $75.00 a night, takes off $107.00 / $300.00 for 4 nights.
    elena pays the usual price => says: That is already the agreed price.
    set the price of kings to 90 => asks: Price King every night from Thu 24 Dec to Fri 22 Jan: $90.00 / No dates were given, so this is for the next 30 nights.
    elena pays -90 a night => lost: …
    elena pays 90 a night maybe => lost: …
    elena pays 90 a night if she stays => lost: …
    do not change elena's price to 90 => says: All right.…
  `)).toEqual([])
})

test('nights that cost nothing', () => {
  expect(wrong(`
    the last night is free for elena => asks: Change Elena Ruiz's price to $0.00 on Fri 25 Dec, takes off $113.00. $0 is far from the usual $98 for King.
    last night was free for elena => chooses: Which night? [Wed 23 Dec] [Fri 25 Dec]
    elena pays 80 for last night => chooses: Which night? [Wed 23 Dec] [Fri 25 Dec]
    tonight is free for elena => asks: Change Elena Ruiz's price to $0.00 on Thu 24 Dec, takes off $98.00. $0 is far from the usual $98 for King.
    the night of Wed 23 Dec is free for elena => asks: Change Elena Ruiz's price to $0.00 on Wed 23 Dec, takes off $98.00. $0 is far from the usual $98 for King.
    the nights of thursday and friday are free for elena => asks: Change Elena Ruiz's price to $0.00 on Thu 24 Dec and Fri 25 Dec, takes off $211.00. $0 is far from the usual $98 for King.
    elena does not pay for tonight => asks: Change Elena Ruiz's price to $0.00 on Thu 24 Dec, takes off $98.00. $0 is far from the usual $98 for King.
    give elena a free night => chooses: Which night is free for Elena? [Thu 24 Dec: Instead of $98.00] [Fri 25 Dec: Instead of $113.00]
    elena stays for free => offers: Change Elena Ruiz's price to $0.00 a night, takes off $407.00. $0 is far from the usual $98 for King.
    give elena 20 off => asks: Take $20.00 off the bill of Elena Ruiz: Goodwill / No reason was given, so the bill will say goodwill. [20% instead]
  `)).toEqual([])
})

test('from Monday to Sunday, and bills that stay as they are', () => {
  expect(wrong(`
    how much did we earn from monday to sunday => says: $34,266.00 for rooms from Mon 14 Dec to Sun 20 Dec, and $904.00 for extras. $52,705.00 was paid in that time. Sold nights: 301 of 392, 77% Average for a sold night: $113.84
    how much did we earn between friday and sunday => says: $16,278.00 for rooms from Fri 18 Dec to Sun 20 Dec, and $438.00 for extras. $27,996.00 was paid in that time. Sold nights: 135 of 168, 80% Average for a sold night: $120.58
    how full were we from friday to monday => says: From Fri 18 Dec to Mon 21 Dec, the hotel was 81% full. The fullest night was Fri 18 Dec, with 51 of 56 rooms. The quietest was Sun 20 Dec, with 37. Fri 18 Dec: 51 of 56 rooms, 91% Sat 19 Dec: 47 of 56 rooms, 84% Mon 21 Dec: 43 of 53 rooms, 81% Sun 20 Dec: 37 of 56 rooms, 66%
    how much did we earn from the 20th to the 10th => says: The last day must come after the first one.
    check out tomas lindqvist and keep the bill as it is => chooses: Tomas Lindqvist still has $36.00 to pay. [Record $36.00 by card and check out] [Record $36.00 in cash and check out]
    tomas is leaving today, keep the bill => chooses: Tomas Lindqvist still has $36.00 to pay. [Record $36.00 by card and check out] [Record $36.00 in cash and check out]
    elena leaves friday, keep the bill as it is => asks: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, the bill stays the same
    elena leaves friday, leave the bill as it is => asks: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, the bill stays the same
    check out louis, do not keep the bill => lost: I understood "check out louis", but I am not sure about "do not keep the bill". So I did nothing.
  `)).toEqual([])
})

const unused = history(demo(), [['tomas paid 36 in cash', LENA], ['check out tomas and keep the bill as it is', LENA]])

test('nights that were paid and that nobody used', () => {
  expect(wrong(`
    how much did we earn today => says: $4,060.00 for rooms today so far. $3,616.00 was paid in that time. Sold nights: 36 of 53, 68% Average for a sold night: $110.06 Paid for nights that nobody used: $98.00
    how much did we earn yesterday => says: $5,096.00 for rooms yesterday, and $161.00 for extras. $5,115.00 was paid in that time. Sold nights: 47 of 53, 89% Average for a sold night: $108.43
  `, unused)).toEqual([])
})
