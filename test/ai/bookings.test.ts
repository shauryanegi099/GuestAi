// New bookings from one sentence. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { wrong } from './kit'

test('a new booking', () => {
  expect(wrong(`
    Two queens for José Álvarez, 8 to 10 January, 4 people, jose@example.com => offers: Book José Álvarez, Two queens 114, Fri 8 Jan to Sun 10 Jan, 4 people, $258.00 / Email jose@example.com.
    book a king for Ann Lee tomorrow for two nights => drafts: How many people? [1 person] [2 people]
    book a king for Ann Lee from 8 to 10 january => drafts: How many people? [1 person] [2 people]
    new booking Ann Lee, king, 8 to 10 january, 2 people, +1 555 0100 => asks: Book Ann Lee, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00 / Phone +1 555 0100.
    walk-in, Ann Lee, two nights, king => drafts: How many people? [1 person] [2 people]
    walk in Ann Lee tonight => drafts: Which room type? [King: $98 in total, 9 free] [Two queens: $112 in total, 6 free] [Corner king: $134 in total, 1 free]
    Mia Lane is here, one night => drafts: Which room type? [King: $98 in total, 9 free] [Two queens: $112 in total, 6 free] [Corner king: $134 in total, 1 free]
    a walk-in named Tom Baker for tonight, 2 people => drafts: Which room type? [King: $98 in total, 9 free] [Two queens: $112 in total, 6 free] [Corner king: $134 in total, 1 free]
    book room 105 for Ann Lee from 5 to 7 january => drafts: How many people? [1 person] [2 people]
    book 210 for Ann Lee tonight => drafts: How many people? [1 person] [2 people]
    book a room => drafts: For which nights? [Tonight: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec] [Two nights from today: Thu 24 Dec to Sat 26 Dec]
    new booking => drafts: Who is coming, when, and for how many people?
    new booking for tomorrow => drafts: How many nights from Fri 25 Dec? [1 night: Until Sat 26 Dec] [2 nights: Until Sun 27 Dec] [3 nights: Until Mon 28 Dec] [7 nights: Until Fri 1 Jan]
    book a room for 2 people next weekend => drafts: Which room type? [Two queens: $258 in total, 3 free]
    book a king => drafts: For which nights? [Tonight: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec] [Two nights from today: Thu 24 Dec to Sat 26 Dec]
    reserve a corner king for the Millers from 3 to 5 february => drafts: How many people? [1 person] [2 people] [3 people]
    Ann Lee wants a king from 8 to 10 january => drafts: How many people? [1 person] [2 people]
    make a reservation for Ann Lee => drafts: For which nights? [Tonight: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec] [Two nights from today: Thu 24 Dec to Sat 26 Dec]
    i need a room for Ann Lee tonight => drafts: Which room type? [King: $98 in total, 9 free] [Two queens: $112 in total, 6 free] [Corner king: $134 in total, 1 free]
    Ann Lee, 8-10 Jan, king => drafts: How many people? [1 person] [2 people]
    Ann Lee king 2 nights from 8 january 3 people => drafts: King sleeps 2. [Two queens: Sleeps 4, $258 in total] [Corner king: Sleeps 3, $308 in total]
    book two rooms for Ann Lee tomorrow => lost: One booking is for one room. Say it once for each room.
    book a king for Ann Lee tomorrow for two nights, she has a dog => drafts: How many people? [1 person] [2 people]
    book a king for Ann Lee from 8 to 10 january via airbnb => drafts: How many people? [1 person] [2 people]
  `)).toEqual([])
})

test('somebody who was here before', () => {
  expect(wrong(`
    book a king for elena from 8 to 10 january => drafts: How many people? [1 person] [2 people]
    book elena again from 8 to 10 january => drafts: Which room type? [King: $226 in total, 8 free] [Two queens: $258 in total, 2 free] [Corner king: $308 in total, 1 free]
    book elena again from 8 to 10 january, king, 2 people => asks: Book Elena Ruiz, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00 / Elena Ruiz is here until Sat 26 Dec.
    book a king for elena from 8 to 10 january, 2 people => asks: Book Elena, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00 / [It is Elena Ruiz: elena.ruiz@example.com]
    book a king for Elena Ruiz from 8 to 10 january, 2 people => asks: Book Elena Ruiz, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00 / Elena Ruiz is here until Sat 26 Dec.
    book a king for ann lee from 8 to 10 january, 2 people => asks: Book Ann Lee, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00
    book a king for ruiz from 8 to 10 january, 2 people => asks: Book Ruiz, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00 / [It is Elena Ruiz: elena.ruiz@example.com]
    book a king for hugo from 8 to 10 january, 2 people => asks: Book Hugo, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00 / [It is …: hugo.kaya@example.com] [It is …: hugo.kelly@example.com] [It is …: hugo.suzuki@example.com]
  `)).toEqual([])
})

test('what cannot be', () => {
  expect(wrong(`
    book a presidential suite for Ann Lee tomorrow => lost: I am not sure about "presidential suite". Please check the details.
    book a king for 5 people tomorrow => drafts: No room here sleeps 5. The largest sleeps 4. Make one booking for each room.
    book a king for Ann Lee yesterday => drafts: Wed 23 Dec is over. Choose a day from today on.
    book a king for Ann Lee from 10 to 8 january => drafts: The last day must come after the first one.
    book a king for Ann Lee from 30 february => drafts: There is no 30 February.
    book a king for Ann Lee in 2031 => lost: I am not sure about "2031". Please check the details.
    book a king for Ann Lee for 0 nights => lost: I am not sure about "0". Please check the details.
  `)).toEqual([])
})

test('other ways to say it', () => {
  expect(wrong(`
    book a king for tomorrow for Ann Lee, arriving at 9 pm => drafts: How many nights from Fri 25 Dec? [1 night: Until Sat 26 Dec] [2 nights: Until Sun 27 Dec] [3 nights: Until Mon 28 Dec] [7 nights: Until Fri 1 Jan]
    hold a room for Ann Lee => drafts: For which nights? [Tonight: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec] [Two nights from today: Thu 24 Dec to Sat 26 Dec]
    book for Dana Wirth => offers: Book Dana Wirth, Two queens 118, Thu 7 Jan to Sat 9 Jan, 4 people, $241.00 / The dates and the number of people are from their message.
    book the room for dana => offers: Book Dana Wirth, Two queens 118, Thu 7 Jan to Sat 9 Jan, 4 people, $241.00 / The dates and the number of people are from their message.
    repeat the booking of elena => lost: I understood "the booking of elena", but not "repeat".
    copy booking {Elena Ruiz} => lost: I understood "booking {Elena Ruiz}", but not "copy".
    can you book a king for Ann Lee tomorrow? => drafts: How many nights from Fri 25 Dec? [1 night: Until Sat 26 Dec] [2 nights: Until Sun 27 Dec] [3 nights: Until Mon 28 Dec] [7 nights: Until Fri 1 Jan]
    could Ann Lee get a king tomorrow? => lost: I did not understand that. Try it in other words, for example like this.
    book a king for Ann Lee tomorrow for two nights, she has a dog, 1 person => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00 / Note: "She has a dog"
    book a king for Ann Lee tomorrow for two nights, 1 person, she has a dog => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00 / Note: "She has a dog"
    we need a king for Ann Lee from 8 to 10 january => drafts: How many people? [1 person] [2 people]
    hold a king for Ann Lee tonight => drafts: How many people? [1 person] [2 people]
  `)).toEqual([])
})

test('a note in it, and one more order after it', () => {
  expect(wrong(`
    Book King for Ann Lee, Sat 26 Dec to Mon 28 Dec, 1 person, note: She has a dog => asks: Book Ann Lee, King 109, Sat 26 Dec to Mon 28 Dec, 1 person, $211.00 / Note: "She has a dog"
    Book Two queens for Ann Lee, Fri 25 Dec to Sun 27 Dec, 1 person, note: She has a dog => asks: Book Ann Lee, Two queens 204, Fri 25 Dec to Sun 27 Dec, 1 person, $258.00 / Note: "She has a dog"
    book a corner king for Ann Lee tomorrow for two nights, 1 person and note that she has a dog => drafts: Corner king is full on Sat 26 Dec. [Two queens, $258] [King, $226] [Only until Sat 26 Dec]
    book a corner king for Ann Lee tomorrow for two nights, 1 person, and move elena to 110 => drafts: Corner king is full on Sat 26 Dec. Nothing was done yet. [Two queens, $258] [King, $226] [Only until Sat 26 Dec]
    book a corner king for Ann Lee tomorrow for two nights, 1 person and note for elena: allergic to nuts => drafts: Corner king is full on Sat 26 Dec. Nothing was done yet. [Two queens, $258] [King, $226] [Only until Sat 26 Dec]
    book a corner king for Ann Lee tomorrow for two nights, 1 person, and move her to 110 => drafts: Corner king is full on Sat 26 Dec. Nothing was done yet. [Two queens, $258] [King, $226] [Only until Sat 26 Dec]
    tell elena the room is ready and move her to 110 => offers: Send to Elena Ruiz: "Hello Elena. The room is ready."; Move Elena Ruiz from 109 to 110
    tell elena her taxi is here => asks: Send to Elena Ruiz: "Hello Elena. Your taxi is here."
    tell elena her taxi is here and give her a refund of $20 => offers: Send to Elena Ruiz: "Hello Elena. Your taxi is here."; Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    tell nora thanks and check her out => chooses: Nothing was done yet. What should I write to Nora? [When the door locks]
    book a king for Ann Lee tomorrow for two nights, she has a dog, a cat and a bird, 1 person => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00 / Note: "She has a dog, a cat and a bird"
    book a king for Ann Lee tomorrow for two nights, 1 person, she has a dog, a cat and a bird => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00 / Note: "She has a dog, a cat and a bird"
    book a king for Ann Lee tomorrow for two nights, 1 person, she has 2 dogs => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00 / Note: "She has 2 dogs"
    book a king for Ann Lee tomorrow, she is staying 2 nights, 1 person => asks: Book Ann Lee, King 110, Fri 25 Dec to Sun 27 Dec, 1 person, $226.00
    book two queens for Ann Lee tomorrow for one night, 2 people, note: likes tea, and a quiet room => asks: Book Ann Lee, Two queens 204, Fri 25 Dec to Sat 26 Dec, 2 people, $129.00 / Note: "Likes tea, and a quiet room"
  `)).toEqual([])
})

test('which nights, in a few words', () => {
  expect(wrong(`
    extend Elena sunday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    extend Elena monday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    extend Elena the 28th => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    extend Elena december 28 => asks: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    extend Elena tomorrow => chooses: Elena Ruiz already stays until Sat 26 Dec. [Leave on Fri 25 Dec instead]
    extend Elena until friday => chooses: Elena Ruiz already stays until Sat 26 Dec. [Leave on Fri 25 Dec instead]
    extend Elena until today => chooses: Elena Ruiz already stays until Sat 26 Dec. [Leave on Thu 24 Dec instead]
    extend Elena's stay sunday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    extend her sunday (looking at Elena Ruiz) => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    extend sunday (looking at Elena Ruiz) => offers: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    extend sunday => lost: Who do you mean?
    extend Elena 2 => offers: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    extend Elena by 2 => offers: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    extend 109 2 => offers: Change Elena Ruiz's dates: Tue 22 Dec to Mon 28 Dec, adds $211.00
    extend Elena 28 => lost: I did not understand that. Try it in other words, for example like this.
    extend Elena next week => lost: I do things right away and not later. Should I do it now? [Extend Elena]
    shorten Elena friday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Fri 25 Dec, takes off $113.00
    extend Elena sunday and tell her => chooses: Nothing was done yet. What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    extend Elena and Dana sunday => lost: I understood "extend Elena", but not "and Dana sunday". Should I do the first part? [Extend Elena]
    extend booking 4260 sunday => asks: Change Elena Ruiz's dates: Tue 22 Dec to Sun 27 Dec, adds $113.00
    book Bo Ek => drafts: For which nights? [Tonight: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec] [Two nights from today: Thu 24 Dec to Sat 26 Dec]
    book Bo Ek 25 to 28 => drafts: Which room type? [King: $324 in total, 1 free] [Two queens: $370 in total, 1 free]
    book Bo Ek 25-28 => drafts: Which room type? [King: $324 in total, 1 free] [Two queens: $370 in total, 1 free]
    book Bo Ek from 25 to 28 => drafts: Which room type? [King: $324 in total, 1 free] [Two queens: $370 in total, 1 free]
    book Bo Ek 25 to 28 for 2 => drafts: Which room type? [King: $324 in total, 1 free] [Two queens: $370 in total, 1 free]
    book Bo Ek 25 to 28 king => drafts: How many people? [1 person] [2 people]
    book a king 25 to 28 for Bo Ek and 2 people => asks: Book Bo Ek, King 110, Fri 25 Dec to Mon 28 Dec, 2 people, $324.00
    book Bo Ek 25 to 2 => drafts: No room for 1 person is free for all those nights.
    book Bo Ek 28 to 25 => drafts: The last day must come after the first one.
    book Bo Ek 25 to 40 => lost: I am not sure about "25 to 40". Please check the details.
    book Bo Ek friday to monday => drafts: Which room type? [King: $324 in total, 1 free] [Two queens: $370 in total, 1 free]
    book Bo Ek for 2 to 3 people => lost: I am not sure about "2". Please check the details.
    book 2 to 3 kings for Bo Ek => lost: I am not sure about "2 to 3". Please check the details.
    book Bo Ek arriving 10 to 12 => lost: I am not sure about "12". Please check the details.
    book Bo Ek tomorrow 10 to 12 => lost: I am not sure about "10 to 12". Please check the details.
    book Bo Ek one night => drafts: 1 night from which day? [Today: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec]
    book Bo Ek just one night => drafts: 1 night from which day? [Today: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec]
    book Bo Ek only one night => drafts: 1 night from which day? [Today: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec]
    book Bo Ek a night => drafts: 1 night from which day? [Today: Thu 24 Dec to Fri 25 Dec] [Tomorrow: Fri 25 Dec to Sat 26 Dec]
    book Bo Ek today => drafts: How many nights from Thu 24 Dec? [1 night: Until Fri 25 Dec] [2 nights: Until Sat 26 Dec] [3 nights: Until Sun 27 Dec] [7 nights: Until Thu 31 Dec]
    book Bo Ek from today => drafts: How many nights from Thu 24 Dec? [1 night: Until Fri 25 Dec] [2 nights: Until Sat 26 Dec] [3 nights: Until Sun 27 Dec] [7 nights: Until Thu 31 Dec]
    book Bo Ek today for one night => drafts: Which room type? [King: $98 in total, 9 free] [Two queens: $112 in total, 6 free] [Corner king: $134 in total, 1 free]
    book Bo Ek only tonight => drafts: Which room type? [King: $98 in total, 9 free] [Two queens: $112 in total, 6 free] [Corner king: $134 in total, 1 free]
    book Bo Ek 28 => lost: I am not sure about "28". Please check the details.
    book Ann Lee for 2 kids tonight => drafts: Which room type? [King: $98 in total, 9 free] [Two queens: $112 in total, 6 free] [Corner king: $134 in total, 1 free]
    book Ann Lee for 2 kids tonight, king => drafts: How many people, with the children? [3 people] [4 people]
  `)).toEqual([])
})
