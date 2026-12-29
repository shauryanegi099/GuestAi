// Hotels with other money, other room numbers and other room types. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { dune, HARUKA, SALMA, seaside } from './hotels'
import { wrong } from './kit'

test('Umi House, yen without cents: rooms and guests', () => {
  expect(wrong(`
    who is here => says: 4 people in 2 bookings are here now. Hana Mori: 12a, until Sat 26 Dec Tom Baker: Villa 3, until Mon 28 Dec
    who arrives today => says: 1 booking arrives today, 1 person. Aiko Ito: 1204, 3:00 pm, 1 person
    who leaves tomorrow => says: 1 booking leaves tomorrow. Aiko Ito: 1204, Fri 25 Dec, ¥9,000 to pay
    move hana to villa 12 => does: Move Hana Mori from 12a to Villa 12 (Sea view suite, same price as booked)
    move hana to 12b => chooses: 12b is taken by Lucy Baker from Fri 25 Dec. [Lucy Baker gets room Villa 12, Hana Mori gets room 12b] [Villa 12 instead]
    move hana mori to 1204 => chooses: 1204 sleeps 1. Hana Mori booked for 2 people. [Villa 12 instead]
    swap hana and tom => asks: Swap Hana Mori to Villa 3 and Tom Baker to 12a. Both rooms need cleaning before the other guest goes in.
    close villa 12 until friday, roof => does: Close Villa 12 until Fri 25 Dec: Roof
    close villa 3 until friday, roof => offers: Move Tom Baker from Villa 3 to Villa 12; Close Villa 3 until Fri 25 Dec: Roof
    open villa 12 => opens: Villa 12 is free and clean.
    12b is clean => says: 12b is already marked "clean".
    12b is dirty => does: Mark 12b as "needs cleaning"
    villa 12 is dirty and 1204 is clean => does: Mark Villa 12 as "needs cleaning" / 1204 is already marked "clean".
    room s-1 is dirty => does: Mark S-1 as "needs cleaning"
    room s1 is dirty => does: Mark S-1 as "needs cleaning"
    S 1 is dirty => does: Mark S-1 as "needs cleaning"
    put villa 12 on kenji's list => does: Give Villa 12 to Kenji
    give 12b to yumi => does: Give 12b to Yumi
    clean 1204 first => says: 1204 is clean already.
    12a do not disturb => does: Turn on do not disturb for 12a
    who is in villa 3 => says: Tom Baker is in Villa 3 until Mon 28 Dec, 2 people. ¥128,000 still to pay.
    who is in 12a => says: Hana Mori is in 12a until Sat 26 Dec, 2 people. ¥36,000 still to pay.
    show villa 12 => opens: Villa 12 is free and clean.
    who has villa 12 next => says: Nobody has booked Villa 12 yet.
    what does hana owe => says: Hana Mori owes ¥36,000. The bill is ¥36,000, and nothing is paid yet.
    bill of hana => says: Hana Mori owes ¥36,000. The bill is ¥36,000, and nothing is paid yet.
    tom baker one more night => asks: Change Tom Baker's dates: Thu 24 Dec to Tue 29 Dec, adds ¥32,000
    baker one more night => chooses: Which guest do you mean? [Tom Baker: Villa 3, until Mon 28 Dec] [Lucy Baker: 12b, Fri 25 Dec to Sun 27 Dec]
    baker leaves tomorrow => chooses: Which guest do you mean? [Tom Baker: Villa 3, until Mon 28 Dec] [Lucy Baker: 12b, Fri 25 Dec to Sun 27 Dec]
    hana leaves tomorrow => asks: Change Hana Mori's dates: Thu 24 Dec to Fri 25 Dec, takes off ¥18,000
    check out hana => chooses: Hana Mori still has ¥36,000 to pay. [Record ¥36,000 by card and check out] [Record ¥36,000 in cash and check out]
    aiko is here => says: Nobody has seen their ID. Look at it, confirm it in the booking, and then check them in.
    check in aiko => says: Nobody has seen their ID. Look at it, confirm it in the booking, and then check them in.
    aiko comes at 8 pm => does: Change Aiko Ito's booking: arriving about 8:00 pm
    cancel aiko => asks: Cancel Aiko Ito's booking, Thu 24 Dec to Fri 25 Dec
    aiko did not come => asks: Mark Aiko Ito as did not come. Aiko Ito could still arrive tonight.
    rename villa 3 to villa 4 => asks: Change room Villa 3: number Villa 4
    room s-1 is now s-2 => asks: Change room S-1: number S-2
    villa 12 is a garden now => asks: Change room Villa 12: type Garden
    rename the garden type to garden view => asks: Change Garden: name Garden view
    what is dirty => says: No room is dirty or being cleaned.
    who cleans 12b => says: Nobody. 12b is free and clean.
    what does kenji have to do => says: Kenji has no rooms left to clean.
    tell hana that dinner is at 7 => asks: Send to Hana Mori: "Hello Hana. Dinner is at 7."
    tom has 3 people => offers: Change Tom Baker's booking: 3 people
    note for tom: vegan => does: Add a note to Tom Baker: "Vegan"
    which rooms are on floor 2 => says: 3 rooms are on floor 2. Occupied: 1 room: Villa 3 Available: 2 rooms: S-1 and Villa 12
    who is on the first floor => says: 2 people in 1 room on floor 1. Hana Mori: 12a, until Sat 26 Dec
    undo => says: There is nothing to take back.
    12 is dirty => says: There is no room 12 here.
    villa is dirty => lost: I did not understand that. Try it in other words, for example like this.
    suite is dirty => lost: I did not understand that. Try it in other words, for example like this.
  `, { h: seaside(), by: HARUKA })).toEqual([])
})

test('Umi House: money, prices and bookings', () => {
  expect(wrong(`
    charge hana 1500 for lunch => asks: Add ¥1,500 for Lunch to the bill of Hana Mori
    charge hana ¥1500 for lunch => asks: Add ¥1,500 for Lunch to the bill of Hana Mori
    charge hana 1500 yen for lunch => asks: Add ¥1,500 for Lunch to the bill of Hana Mori
    charge hana $15 for lunch => says: This hotel works in Japanese yen.
    charge hana 15.50 for lunch => says: Japanese yen has no smaller unit. Write the amount like 1,200.
    hana paid 20,000 in cash => asks: Record ¥20,000 from Hana Mori, in cash
    hana paid in cash => asks: Record ¥36,000 from Hana Mori, in cash
    refund tom 5000, broken shower => chooses: Tom Baker has not paid anything yet, so there is nothing to refund. [Take money off the bill]
    discount tom 10%, noise => asks: Take ¥12,800 off the bill of Tom Baker: Noise / 10% of ¥128,000.
    set garden to 20000 tomorrow => asks: Price Garden on Fri 25 Dec: ¥20,000
    raise sea view suite 10% next week => asks: Price Sea view suite every night from Mon 28 Dec to Sun 3 Jan: ¥35,200
    raise all prices by 1000 yen in january => asks: Price all room types every night from Fri 1 Jan to Sun 31 Jan: ¥10,000 to ¥33,000
    price of the suite tomorrow => says: Sea view suite costs ¥32,000 tomorrow.
    what does a garden cost tomorrow => says: Garden costs ¥18,000 tomorrow.
    is a sea view free tomorrow => says: Yes. 1 room is free tomorrow. Sea view suite: 1 free, ¥32,000 a night
    is a suite free on friday => says: Yes. 1 room is free tomorrow. Sea view suite: 1 free, ¥32,000 a night
    is a single free tonight => says: Yes. 1 room is free tonight. Single: 1 free, ¥9,000 a night
    what is free tomorrow for 3 people => says: 1 room for 3 people is free tomorrow. Sea view suite: 1 free, ¥32,000 a night
    book a suite for john lee tomorrow 2 nights 3 people => asks: Book John Lee, Sea view suite Villa 12, Fri 25 Dec to Sun 27 Dec, 3 people, ¥64,000. It is still the night of Thu 24 Dec here. This booking begins on Fri 25 Dec, so a bed now is one more night.
    walk-in, mia lane, one night, single, 1 person => asks: Book Mia Lane, Single S-1, Thu 24 Dec to Fri 25 Dec, 1 person, ¥9,000 / Walk-in.
    book villa 12 for john lee tomorrow 2 nights 2 people => asks: Book John Lee, Sea view suite Villa 12, Fri 25 Dec to Sun 27 Dec, 2 people, ¥64,000. It is still the night of Thu 24 Dec here. This booking begins on Fri 25 Dec, so a bed now is one more night.
    breakfast is until 10 now => asks: Change what guests are told / Guests will read: "Breakfast is from 7 to 10 am in the garden house."
    is there parking => says: Nothing is written down about parking yet. You can say, for example: parking is ...
    what is the wifi password => says: The wifi is called Umi. The password is on the desk in your room.
    how full are we tomorrow => says: 50% full tomorrow. 3 of 6 rooms are taken, 3 are free.
    revenue this week => says: ¥209,000 for rooms from Mon 21 Dec to Sun 27 Dec so far. Sold nights: 9 of 24, 38% Average for a sold night: ¥23,222
    minimum 2 nights for suites next week => asks: Set the shortest stay for Sea view suite every night from Mon 28 Dec to Sun 3 Jan to 2 nights
    add a cleaner called sora => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
  `, { h: seaside(), by: HARUKA })).toEqual([])
})

test('Dune Inn, dinars with three digits: rooms and guests', () => {
  expect(wrong(`
    who is here => says: 3 people in 2 bookings are here now. Omar Said: G1, until Sun 27 Dec Layla Haddad: 7, until Fri 25 Dec
    move omar to g2 => does: Move Omar Said from G1 to G2
    move omar to 7 => chooses: 7 is taken by Layla Haddad from Thu 24 Dec. [G2 instead] [8 instead] [PH 2 instead]
    move layla to 8 => does: Move Layla Haddad from 7 to 8
    move omar to ph 2 => does: Move Omar Said from G1 to PH 2 (Family, same price as booked)
    swap omar and layla => asks: Swap Omar Said to 7 and Layla Haddad to G1. Both rooms need cleaning before the other guest goes in.
    close ph 2 until friday, roof => does: Close PH 2 until Fri 25 Dec: Roof
    ph is dirty => does: Mark PH as "needs cleaning"
    ph 2 is dirty => does: Mark PH 2 as "needs cleaning"
    g1 is dirty => does: Mark G1 as "needs cleaning"
    clean ph 2 first => says: PH 2 is clean already.
    put g2 and 8 on rami's list => does: Give G2 to Rami; Give 8 to Rami
    how do i get there => says: Take exit 7 and follow the sign to the beach.
    breakfast is from 7 to 10 => asks: Change what guests are told / Guests will read: "Breakfast is from 7 to 10."
    is breakfast included => says: Nothing is written down about breakfast yet. You can say, for example: breakfast is from 7 to 10 am
    omar leaves tomorrow => asks: Change Omar Said's dates: Thu 24 Dec to Fri 25 Dec, takes off KWD 49.000
    layla one more night => asks: Change Layla Haddad's dates: Thu 24 Dec to Sat 26 Dec, adds KWD 26.750
    noor did not come => asks: Mark Noor Aziz as did not come. Noor Aziz could still arrive tonight.
    noor comes at 9 pm => does: Change Noor Aziz's booking: arriving about 9:00 pm
    cancel noor => asks: Cancel Noor Aziz's booking, Thu 24 Dec to Sat 26 Dec
    noor's email is noor@example.com => does: Change the contact details of Noor Aziz: email noor@example.com
    what does omar owe => says: Omar Said owes KWD 73.500. The bill is KWD 73.500, and nothing is paid yet.
    what does rami have to do => says: Rami has no rooms left to clean.
    rename g1 to g3 => asks: Change room G1: number G3
    add room 9 on floor 1, deluxe twin => says: There is no free place for 9 on floor 1 in the building. A manager can make the building larger in the settings.
    delete room g2 => asks: Remove room G2 / If G2 only needs a repair, close it instead.
    close g2 for two days => does: Close G2 until Sat 26 Dec: Repair
    g2 has a leak => offers: Close G2 until Fri 25 Dec: Leak / No end was given, so G2 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    tell omar the pool opens at 10 => asks: Send to Omar Said: "Hello Omar. The pool opens at 10."
    the pool opens at 10 => lost: I did not understand that. Try it in other words, for example like this.
    parking is free => asks: Change what guests are told / Guests will read: "Parking is free."
  `, { h: dune(), by: SALMA })).toEqual([])
})

test('Dune Inn: money, prices and bookings', () => {
  expect(wrong(`
    charge omar 4.500 for lunch => asks: Add KWD 4.500 for Lunch to the bill of Omar Said
    charge omar 4.5 for lunch => asks: Add KWD 4.500 for Lunch to the bill of Omar Said
    charge omar 4,5 for lunch => asks: Add KWD 4.500 for Lunch to the bill of Omar Said
    charge omar 4 dinars for lunch => asks: Add KWD 4.000 for Lunch to the bill of Omar Said
    charge omar kwd 4 for lunch => asks: Add KWD 4.000 for Lunch to the bill of Omar Said
    charge omar 0.250 for water => asks: Add KWD 0.250 for Water to the bill of Omar Said
    charge omar 4.5005 for lunch => says: Use at most 3 digits after the point.
    charge omar 1.500 for coffee => asks: Add KWD 1.500 for Coffee to the bill of Omar Said
    omar paid 20.500 in cash => asks: Record KWD 20.500 from Omar Said, in cash
    omar paid 20 dinars by card => asks: Record KWD 20.000 from Omar Said, by card
    refund omar 5, noise => chooses: Omar Said has not paid anything yet, so there is nothing to refund. [Take money off the bill]
    discount omar 10%, noise => asks: Take KWD 7.350 off the bill of Omar Said: Noise / 10% of KWD 73.500.
    set deluxe to 30 tomorrow => asks: Price Deluxe on Fri 25 Dec: KWD 30.000
    set deluxe twin to 30.500 tomorrow => asks: Price Deluxe twin on Fri 25 Dec: KWD 30.500
    raise family 10% next week => asks: Price Family every night from Mon 28 Dec to Sun 3 Jan: KWD 45.100
    raise all prices by 2.5 in january => chooses: 2.5% or KWD 2.500? [2.5%: Percent] [KWD 2.500: Kuwaiti dinars]
    raise all prices by 5% next week, never above 40 dinars => asks: Price Deluxe and Deluxe twin every night from Mon 28 Dec to Sun 3 Jan: KWD 25.700 to KWD 28.100 / 7 prices already at or above KWD 40 stay.
    price of the deluxe tomorrow => says: Deluxe costs KWD 24.500 tomorrow.
    price of a deluxe twin tomorrow => says: Deluxe twin costs KWD 26.750 tomorrow.
    is a family room free tomorrow => says: Yes. 1 room is free tomorrow. Family: 1 free, KWD 41 a night
    is a twin free tomorrow => says: Yes. 2 rooms are free tomorrow. Deluxe twin: 2 free, KWD 26.750 a night
    what is free tomorrow for 4 people => says: 1 room for 4 people is free tomorrow. Family: 1 free, KWD 41 a night
    book a deluxe for john lee tomorrow 2 nights 2 people => asks: Book John Lee, Deluxe G2, Fri 25 Dec to Sun 27 Dec, 2 people, KWD 49.000
    book a deluxe twin for john lee tomorrow 2 nights 2 people => asks: Book John Lee, Deluxe twin 7, Fri 25 Dec to Sun 27 Dec, 2 people, KWD 53.500
    book a family room for john lee tomorrow 2 nights 4 people => asks: Book John Lee, Family PH 2, Fri 25 Dec to Sun 27 Dec, 4 people, KWD 82.000
    revenue today => says: KWD 92.250 for rooms today so far. Sold nights: 3 of 6, 50% Average for a sold night: KWD 30.750
    occupancy tomorrow => says: 33% full tomorrow. 2 of 6 rooms are taken, 4 are free.
    who has to pay => says: 2 guests owe KWD 100.250 together. Layla Haddad: 7, KWD 26.750, leaves tomorrow Omar Said: G1, KWD 73.500, leaves on Sun 27 Dec
    minimum stay 3 nights for family in january => asks: Set the shortest stay for Family every night from Fri 1 Jan to Sun 31 Jan to 3 nights
  `, { h: dune(), by: SALMA })).toEqual([])
})

test('Umi House: a working day', () => {
  expect(wrong(`
    kenji is ill today => asks: Mark Kenji as not here today
    kenji is back => says: Kenji is already marked as here today.
    hana wants to stay one more night => offers: Change Hana Mori's dates: Thu 24 Dec to Sun 27 Dec, adds ¥18,000
    hana leaves at 2 pm on saturday, that is fine => does: Change Hana Mori's booking: leaving by 2:00 pm
    the lamp in 12a is broken => offers: Tell the front desk about 12a: The lamp is broken / [Close 12a until Fri 25 Dec]
    the shower in villa 3 does not work => offers: Move Tom Baker from Villa 3 to Villa 12; Close Villa 3 until Fri 25 Dec: Shower does not work / No end was given, so Villa 3 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    swap 12a and villa 3 => asks: Swap Hana Mori to Villa 3 and Tom Baker to 12a. Both rooms need cleaning before the other guest goes in.
    12b is clean but the lamp is broken => offers: Tell the front desk about 12b: The lamp is broken
    change the price of hana's booking to 15000 a night => asks: Change Hana Mori's price to ¥15,000 a night, takes off ¥6,000
    lucy is already here and waits => chooses: It is still the night of Thu 24 Dec here. Lucy Baker's booking begins on Fri 25 Dec, so a bed now is one more night. [Add the night of Thu 24 Dec, in 12b, ¥18,000 more] [Add the night of Thu 24 Dec, in Villa 12, ¥18,000 more] [Arrive now, 2 nights until Sat 26 Dec, in 12b]
    aiko is already here and waits => does: Let Aiko Ito wait for 1204
    refund tom 5000 because of noise => chooses: Tom Baker has not paid anything yet, so there is nothing to refund. [Take money off the bill]
    give tom 10% off => asks: Take ¥12,800 off the bill of Tom Baker: Goodwill / 10% of ¥128,000. No reason was given, so the bill will say goodwill.
    take 2000 off hana's bill for the noise => asks: Take ¥2,000 off the bill of Hana Mori: Noise
    hana paid 10000 in cash => asks: Record ¥10,000 from Hana Mori, in cash
    charge villa 3 1500 for a towel => asks: Add ¥1,500 for Towel to the bill of Tom Baker
    book a garden for Ken Abe from friday to sunday, 2 people, ken@example.com => drafts: Garden is full on Fri 25 Dec. [Sea view suite, ¥64,000] [From Sat 26 Dec]
    how much is a garden from 2 to 5 january => says: Garden costs ¥18,000 a night, ¥54,000 together from Sat 2 Jan to Tue 5 Jan.
    who cleans 1204 => says: Nobody. 1204 is free and clean.
    do 1204 first => says: 1204 is clean already.
    how long until 1204 is ready => says: 1204 is free and clean.
    is villa 12 free on saturday => says: Yes, Villa 12 is free on Sat 26 Dec.
    move hana to s-1 => chooses: S-1 sleeps 1. Hana Mori booked for 2 people. [Villa 12 instead]
    close villa 12 until monday because of painting => does: Close Villa 12 until Mon 28 Dec: Painting
    clean only every second day from now on => asks: Change cleaning during a stay to every 2 days
    cancel lucy but keep 5000 => asks: Cancel Lucy Baker's booking, Fri 25 Dec to Sun 27 Dec. They still owe ¥5,000
    tom was checked in by mistake => asks: Take back the check-in of Tom Baker to Villa 3. The room has to be cleaned
    aiko was never here => says: Aiko Ito is not staying right now.
    minimum stay 2 nights for garden next weekend => offers: Set the shortest stay for Garden on Fri 1 Jan and Sat 2 Jan to 2 nights
    the usual price for single tomorrow => says: Single costs ¥9,000 tomorrow.
    raise the price of sea view suite by 10% on saturday => asks: Price Sea view suite on Sat 26 Dec: ¥35,200
    single costs 9500 on new years eve => asks: Price Single on Thu 31 Dec: ¥9,500
    hana wants to leave a day early and not pay for it => offers: Change Hana Mori's dates: Thu 24 Dec to Fri 25 Dec, takes off ¥18,000
    who has to pay => says: 2 guests owe ¥164,000 together. Hana Mori: 12a, ¥36,000, leaves on Sat 26 Dec Tom Baker: Villa 3, ¥128,000, leaves on Mon 28 Dec
    what does tom owe => says: Tom Baker owes ¥128,000. The bill is ¥128,000, and nothing is paid yet.
    who arrives tomorrow => says: 1 booking arrives tomorrow, 2 people. Lucy Baker: 12b, 3:00 pm, 2 people
    how full are we on friday => says: 50% full tomorrow. 3 of 6 rooms are taken, 3 are free.
    tell hana that breakfast is at 7 => asks: Send to Hana Mori: "Hello Hana. Breakfast is at 7."
    rename s-1 to s-2 => asks: Change room S-1: number S-2
    the wifi password is umi2027 => asks: Change what guests are told / Guests will read: "The wifi password is umi2027." Until now it was: "The wifi is called Umi. The password is on the desk in your room."
    where can guests park => says: Nothing is written down about parking yet. You can say, for example: parking is ...
  `, { h: seaside(), by: HARUKA })).toEqual([])
})

test('Dune Inn: a working day', () => {
  expect(wrong(`
    salma is ill => says: That person does not clean rooms.
    rami is ill today => asks: Mark Rami as not here today
    omar wants to leave a day early and not pay for it => offers: Change Omar Said's dates: Thu 24 Dec to Sat 26 Dec, takes off KWD 24.500
    swap g1 and 7 => asks: Swap Omar Said to 7 and Layla Haddad to G1. Both rooms need cleaning before the other guest goes in.
    the lamp in ph is broken => offers: Tell the front desk about PH: The lamp is broken / [Close PH until Fri 25 Dec]
    the lamp in g1 is broken => offers: Tell the front desk about G1: The lamp is broken / [Close G1 until Fri 25 Dec]
    change the price of omar's booking to 20.500 a night => asks: Change Omar Said's price to KWD 20.500 a night, takes off KWD 12.000
    take 5.250 off layla's bill because of noise => asks: Take KWD 5.250 off the bill of Layla Haddad: Noise / [5.25% instead]
    noor is here and waits => does: Let Noor Aziz wait for PH
    who cleans ph => says: Nobody. PH is free and clean.
    how long until ph is ready => says: PH is free and clean.
    deluxe twin costs 30 tomorrow => asks: Price Deluxe twin on Fri 25 Dec: KWD 30.000
    deluxe costs 27.500 from friday to sunday => asks: Price Deluxe on Fri 25 Dec, Sat 26 Dec and Sun 27 Dec: KWD 27.500
    layla paid 26.750 by card => asks: Record KWD 26.750 from Layla Haddad, by card
    charge 7 1.500 for water => asks: Add KWD 1.500 for Water to the bill of Layla Haddad
    check out layla => chooses: Layla Haddad still has KWD 26.750 to pay. [Record KWD 26.750 by card and check out] [Record KWD 26.750 in cash and check out]
    check in noor => says: Nobody has seen their ID. Look at it, confirm it in the booking, and then check them in.
    book deluxe twin for Ali Khan from 3 to 5 january => drafts: How many people? [1 person] [2 people]
    how much is family next weekend => says: Family costs KWD 41.000 a night, KWD 82.000 together from Fri 1 Jan to Sun 3 Jan.
    raise deluxe by 1.250 on friday => chooses: 1.250% or KWD 1.250? [1.250%: Percent] [KWD 1.250: Kuwaiti dinars]
    is deluxe free tomorrow => says: Yes. 1 room is free tomorrow. Deluxe: 1 free, KWD 24.500 a night
    is deluxe twin free tomorrow => says: Yes. 2 rooms are free tomorrow. Deluxe twin: 2 free, KWD 26.750 a night
    minimum stay 2 nights for deluxe => asks: Set the shortest stay for Deluxe every night from Thu 24 Dec to Fri 22 Jan to 2 nights / No dates were given, so this is for the next 30 nights.
    rename family to penthouse => asks: Change Family: name Penthouse
    layla is leaving => chooses: Layla Haddad still has KWD 26.750 to pay. [Record KWD 26.750 by card and check out] [Record KWD 26.750 in cash and check out]
    the usual price for deluxe again => says: The next 30 nights already have the usual price.
    omar needs a taxi at 9 => lost: I cannot do that myself, but I can keep it as a note for Omar Said. [Write the note: Omar needs a taxi at 9]
    g2 is clean but the tap drips => offers: Tell the front desk about G2: The tap drips
    cancel noor but keep 10 => asks: Cancel Noor Aziz's booking, Thu 24 Dec to Sat 26 Dec. They still owe KWD 10.000
    noor cancelled, no fee => asks: Cancel Noor Aziz's booking, Thu 24 Dec to Sat 26 Dec
    omar was checked in by mistake => asks: Take back the check-in of Omar Said to G1. The room has to be cleaned
    clean only when guests ask => asks: Change cleaning during a stay to only when somebody asks
    who should have left => says: Nobody yet.
    which rooms are free tonight => says: 3 rooms are free tonight. Deluxe: 1 free, KWD 24.500 a night Deluxe twin: 1 free, KWD 26.750 a night Family: 1 free, KWD 41 a night
    open 8 again => says: 8 is not closed.
    close g2 until sunday, new carpet => does: Close G2 until Sun 27 Dec: New carpet
  `, { h: dune(), by: SALMA })).toEqual([])
})

test('Dune Inn: everyday questions', () => {
  expect(wrong(`
    who arrives today => says: 1 booking arrives today, 4 people. Noor Aziz: PH, 3:00 pm, 4 people
    who cancelled => says: No booking was cancelled in the last two months.
    which bookings are new => says: 3 bookings came in today. Omar Said: Deluxe, Thu 24 Dec to Sun 27 Dec Layla Haddad: Deluxe twin, Thu 24 Dec to Fri 25 Dec Noor Aziz: Family, Thu 24 Dec to Sat 26 Dec
    who paid today => says: Nobody has paid anything today.
    how many people sleep here tonight => says: 7 people sleep here tonight, in 3 bookings. 4 of them are still to come. Omar Said: G1, until Sun 27 Dec Layla Haddad: 7, until Fri 25 Dec Noor Aziz: PH, Thu 24 Dec to Sat 26 Dec
    how many breakfasts tomorrow => says: Up to 7 people for breakfast tomorrow: everybody who sleeps here the night before.
    which night is the busiest => says: In the next 30 nights, the hotel is 3% full so far. The fullest night is Thu 24 Dec, with 3 of 6 rooms. The quietest is Fri 22 Jan, with 0. Thu 24 Dec: 3 of 6 rooms, 50% Fri 25 Dec: 2 of 6 rooms, 33% Sat 26 Dec: 1 of 6 rooms, 17% Sun 27 Dec: 0 of 6 rooms, 0% Mon 28 Dec: 0 of 6 rooms, 0%
    what is the cheapest room => says: Deluxe: sleeps 2, KWD 24.500 tonight, 1 room free. Deluxe: sleeps 2, KWD 24.500 tonight, 1 room free Deluxe twin: sleeps 2, KWD 26.750 tonight, 1 room free Family: sleeps 5, KWD 41 tonight, 1 room free
    which room is the biggest => says: Family: sleeps 5, KWD 41 tonight, 1 room free. Family: sleeps 5, KWD 41 tonight, 1 room free Deluxe: sleeps 2, KWD 24.500 tonight, 1 room free Deluxe twin: sleeps 2, KWD 26.750 tonight, 1 room free
    which rooms sleep three => says: Family: sleeps 5, KWD 41 tonight, 1 room free.
    how many floors do we have => says: 2 floors with rooms. Floor 1: 3 rooms Floor 2: 3 rooms
    what types of rooms do we have => says: 6 rooms of 3 types. Deluxe: 2 rooms, sleeps 2, normally KWD 24.500 Deluxe twin: 2 rooms, sleeps 2, normally KWD 26.750 Family: 2 rooms, sleeps 5, normally KWD 41
    what currency do we use => says: Prices and bills are in Kuwaiti dinars.
    what is our time zone => says: Asia/Kuwait. It is 7:20 pm there now.
    what is planned for tomorrow => says: Tomorrow 1 booking leaves. 2 of 6 rooms are taken.
    how does tomorrow look => says: Tomorrow 1 booking leaves. 2 of 6 rooms are taken.
    who stays the longest => says: The longest stay is 3 nights, Omar Said. Omar Said: G1, 3 nights, until Sun 27 Dec Layla Haddad: 7, 1 night, until Fri 25 Dec
    how much did we take today => says: KWD 92.250 for rooms today so far. Sold nights: 3 of 6, 50% Average for a sold night: KWD 30.750
    revenue this month => says: KWD 182.250 for rooms from Tue 1 Dec to Thu 31 Dec so far. Sold nights: 6 of 48, 13% Average for a sold night: KWD 30.375
    where do our guests come from => says: No nights were sold in the last 30 nights.
    is there a night when we are full => says: The hotel is not sold out on any night in the next 60 nights.
    which room is most urgent => says: No room is needed today before it is clean.
    who works here => says: Rami and Salma Nasser. Rami: Housekeeping Salma Nasser: Manager
    who is the manager => says: Salma Nasser.
    what is the name of the hotel => says: Dune Inn.
    is there a minimum stay => says: One night is enough tonight.
    what do i do next => says: You have no rooms to clean.
    what needs a yes => says: I do 18 kinds of work at once. 29 wait for a yes, and 8 only a person can do. Take back a check-in: After your yes Make a booking: After your yes Change dates: After your yes Cancel a booking: After your yes Mark as did not come: After your yes Bring a booking back: After your yes Add to a bill: After your yes Record a payment: After your yes +21
  `, { h: dune(), by: SALMA })).toEqual([])
})

test('Umi House: a number with a blank in it', () => {
  expect(wrong(`
    12 a => opens: Hana Mori is in 12a until Sat 26 Dec.
    is 12 a clean => says: Yes. Hana Mori is in 12a until Sat 26 Dec, and the next cleaning is tomorrow.
    clean 12 a => offers: Mark 12a as "needs cleaning" / 12a is marked clean now.
    who is in 12 a => says: Hana Mori is in 12a until Sat 26 Dec, 2 people. ¥36,000 still to pay.
    hana in 12 a => opens: Hana Mori is in 12a until Sat 26 Dec, 2 people. ¥36,000 still to pay.
    is villa3 clean => says: Yes. Tom Baker is in Villa 3 until Mon 28 Dec, and the next cleaning is tomorrow.
    12 => says: There is no booking 12 here, and no room 12.
  `, { h: seaside(), by: HARUKA })).toEqual([])
})
