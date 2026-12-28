// Orders about the hotel itself: what guests are told, times, room types, rooms, colleagues. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { AMIRA, MARCO } from '../core/kit'
import { wrong } from './kit'

test('what guests are told', () => {
  expect(wrong(`
    breakfast is until 11 now => asks: Change what guests are told / Guests will read: "Breakfast is from 7 to 11 am in the restaurant."
    breakfast is from 6:30 to 10 => asks: Change what guests are told / Guests will read: "Breakfast is from 6:30 to 10 am in the restaurant."
    breakfast starts at 8 => asks: Change what guests are told / Guests will read: "Breakfast starts at 8." Until now it was: "Breakfast is from 7 to 10 am in the restaurant."
    breakfast is included => asks: Change what guests are told / Guests will read: "Breakfast is included." Until now it was: "Breakfast is from 7 to 10 am in the restaurant." [Say both: Breakfast is from 7 to 10 am in the restaurant. Breakfast is included.]
    breakfast costs $15 => asks: Change what guests are told / Guests will read: "Breakfast costs $15." Until now it was: "Breakfast is from 7 to 10 am in the restaurant." [Say both: Breakfast is from 7 to 10 am in the restaurant. Breakfast costs $15.]
    the wifi password is guest2027 => asks: Change what guests are told / Guests will read: "The wifi password is guest2027." Until now it was: "The wifi name is PresqueIsle and the password is on the key card."
    wifi is called Presque => asks: Change what guests are told / Guests will read: "Wifi is called Presque." Until now it was: "The wifi name is PresqueIsle and the password is on the key card." [Say both: The wifi name is PresqueIsle and the password is on the key card. Wifi is called Presque.]
    the wifi is free => asks: Change what guests are told / Guests will read: "The wifi is free." Until now it was: "The wifi name is PresqueIsle and the password is on the key card." [Say both: The wifi name is PresqueIsle and the password is on the key card. The wifi is free.]
    parking is behind the hotel, $12 a night => asks: Change what guests are told / Guests will read: "Parking is behind the hotel, $12 a night." Until now it was: "Parking is free, in front of the hotel."
    parking is free => says: Guests are told that already: "Parking is free, in front of the hotel."
    pets are welcome => asks: Change what guests are told / Guests will read: "Pets are welcome."
    dogs are not allowed => asks: Change what guests are told / Guests will read: "Dogs are not allowed."
    we allow dogs => asks: Change what guests are told / Guests will read: "We allow dogs."
    we do not allow pets => asks: Change what guests are told / Guests will read: "We do not allow pets."
    no pets => asks: Change what guests are told / Guests will read: "No pets."
    the front door closes at 11 pm => asks: Change what guests are told / Guests will read: "The front door locks at 11 pm. After that, ring the bell and the night desk opens it."
    the door code is 4711 => asks: Change what guests are told / Guests will read: "The door code is 4711." Until now it was: "The front door locks at 10 pm. After that, ring the bell and the night desk opens it." [Say both: The front door locks at 10 pm. After that, ring the bell and the night desk opens it. The door code is 4711.]
    luggage can be left at the front desk => asks: Change what guests are told / Guests will read: "Luggage can be left at the front desk." Until now it was: "You can leave luggage at the front desk before check-in and after check-out."
    you can leave luggage at the desk until 6 pm => asks: Change what guests are told / Guests will read: "You can leave luggage at the desk until 6 pm." Until now it was: "You can leave luggage at the front desk before check-in and after check-out."
    change the breakfast info to From 7 to 11 in the garden => asks: Change what guests are told / Guests will read: "Breakfast is from 7 to 11 in the garden." Until now it was: "Breakfast is from 7 to 10 am in the restaurant."
    forget the answer about pets => says: Guests are told nothing about that so far.
    breakfast is from 8 to 11 in the garden => asks: Change what guests are told / Guests will read: "Breakfast is from 8 to 11 in the garden." Until now it was: "Breakfast is from 7 to 10 am in the restaurant."
    breakfast is from 8 to 11 in the restaurant => asks: Change what guests are told / Guests will read: "Breakfast is from 8 to 11 am in the restaurant."
    change breakfast times to 7 to 11 => asks: Change what guests are told / Guests will read: "Breakfast is from 7 to 11 am in the restaurant."
    forget the answer about parking => asks: Change what guests are told / Guests are told nothing about it any more: "Where can guests park, and what does it cost?"
    the dog is in 109 => lost: I did not understand that. Try it in other words, for example like this.
    the wifi is down => lost: Which room is it?
    breakfast is late => lost: I did not understand that. Try it in other words, for example like this.
    parking is full => lost: I did not understand that. Try it in other words, for example like this.
  `)).toEqual([])
})

test('times, name and money', () => {
  expect(wrong(`
    check-in is from 2 pm => asks: Change check-in to 2:00 pm
    check-in starts at 14:00 => asks: Change check-in to 2:00 pm
    check-out is until 11 => asks: Change check-out to 11:00 am
    checkout is at 11 am now => asks: Change check-out to 11:00 am
    set check-in to 4 pm => asks: Change check-in to 4:00 pm
    set the check out time to 10:30 => asks: Change check-out to 10:30 am
    rename the hotel to Lakeside Inn => asks: Change the name to Lakeside Inn
    the hotel is called Lakeside Inn => asks: Change the name to Lakeside Inn
    change the currency to euro => says: The currency cannot change once there are bookings.
    switch currency to yen => says: The currency cannot change once there are bookings.
    change the time zone to Rome => asks: Change the time zone to Rome
    set the timezone to Europe/Lisbon => asks: Change the time zone to Lisbon
    check-in is from 3 pm => says: That would change nothing.
  `)).toEqual([])
})

test('room types', () => {
  expect(wrong(`
    add a room type Sea view suite, one king bed, sleeps 2, $180 => asks: Add room type Sea view suite, sleeps 2, $180.00 a night / Beds: one king bed. Cleaning is set to 45 minutes. You can change that later.
    add room type Family room, two queens and a bunk bed, sleeps 6, $210, 80 minutes => asks: Add room type Family room, sleeps 6, $210.00 a night / Beds: two queens and a bunk bed.
    new room type Loft => says: Tell me which beds it has, how many people it sleeps and what a night costs too, for example: add room type Loft, one king bed, sleeps 2, $180.
    corner king sleeps 4 => asks: Change Corner king: sleeps 4
    set king to sleep 3 => asks: Change King: sleeps 3
    cleaning a king takes 45 minutes => asks: Change King: 45 minutes to clean
    king takes 40 minutes to clean => asks: Change King: 40 minutes to clean
    the normal price of king is $105 => asks: Change King: $105.00 a night / Nights with their own price keep it.
    set the base price of two queens to $115 => asks: Change Two queens: $115.00 a night / Nights with their own price keep it.
    rename king to Standard king => asks: Change King: name Standard king
    king has two beds => asks: Change King: beds "Two beds"
    change the beds in king to one queen bed => asks: Change King: beds "One queen bed"
    delete the room type corner king => says: 8 rooms still have this type. Give them another one first.
    add a type suite, one king bed, sleeps 2, $200 => asks: Add room type Suite, sleeps 2, $200.00 a night / Beds: one king bed. Cleaning is set to 45 minutes. You can change that later.
  `)).toEqual([])
})

test('rooms', () => {
  expect(wrong(`
    add room 130 as king => says: There is no free place for 130 in the building. A manager can make the building larger in the settings.
    add room 130 => chooses: Which room type is it? [King: Sleeps 2] [Two queens: Sleeps 4] [Corner king: Sleeps 3]
    add rooms 130 and 131 as king on floor 1 => says: There is no free place for 130 on floor 1 in the building. A manager can make the building larger in the settings.
    add room 230 on floor 2 as two queens => says: There is no free place for 230 on floor 2 in the building. A manager can make the building larger in the settings.
    rename room 109 to 109a => asks: Change room 109: number 109a
    room 109 is now 109b => asks: Change room 109: number 109b
    change room 109 to a corner king => asks: Change room 109: type Corner king
    109 is now two queens => asks: Change room 109: type Two queens
    make 105 a corner king => asks: Change room 105: type Corner king
    delete room 104 => says: 104 has 13 bookings ahead: … from Fri 25 Dec, … from Mon 28 Dec, … from Wed 30 Dec and 10 more. Move them first.
    remove room 122 => says: 122 has 6 bookings ahead: … from Mon 11 Jan, … from Thu 14 Jan, … from Sun 17 Jan and 3 more. Move them first.
    room 122 no longer exists => says: 122 has 6 bookings ahead: … from Mon 11 Jan, … from Thu 14 Jan, … from Sun 17 Jan and 3 more. Move them first.
    204 is a king now => asks: Change room 204: type King
    make 204 a king => asks: Change room 204: type King
    rename 109 to g3 => asks: Change room 109: number g3
    rename 109 to 309 => asks: Change room 109: number 309
    rename 109 to elena => lost: I did not understand that. Try it in other words, for example like this.
  `)).toEqual([])
})

test('only for people, or not at all', () => {
  expect(wrong(`
    add a colleague => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
    invite a new cleaner called Rosa Diaz => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
    hire Rosa Diaz => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
    fire joel => says: Only a person can change who may do what, so I leave that to you. You find the team in the settings.
    remove joel from the team => says: Only a person can change who may do what, so I leave that to you. You find the team in the settings.
    make amira a manager => says: Only a person can change who may do what, so I leave that to you. You find the team in the settings.
    change joel's email => says: Only a person can change who may do what, so I leave that to you. You find the team in the settings.
    give marco more rights => says: Only a person can change who may do what, so I leave that to you. You find the team in the settings.
    always ask me before you move a guest => says: Only a person can change my rules, so I leave that to you. The rule for "Give or change a room" is "Does it, with undo" now.
    never ask me => says: Only a person can change what Guest AI may do alone, so I leave that to you.
    you can refund without asking => says: "Refund a guest" always waits for a yes. Nobody can change that.
    do not ask me before moving guests => says: That is how it is already. The rule for "Give or change a room" is "Does it, with undo".
    change your rules => says: Only a person can change what Guest AI may do alone, so I leave that to you.
    add a floor => says: Only a person can change the building, so I leave that to you. You can draw it in the settings.
    change the building => says: Only a person can change the building, so I leave that to you. You can draw it in the settings.
    start a new day => says: A new hotel day starts by itself at 4:00 am. Nothing has to be done.
    run the night audit => says: A new hotel day starts by itself at 4:00 am. Nothing has to be done.
    end of day => says: A new hotel day starts by itself at 4:00 am. Nothing has to be done.
    delete the record => says: The record cannot be changed or deleted. Everybody can rely on it.
    clear the log => says: The record cannot be changed or deleted. Everybody can rely on it.
    invite Grace Kim as cleaner => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
    hire grace kim => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
  `)).toEqual([])
})

test('cleaning in general', () => {
  expect(wrong(`
    clean only every third day from now on => says: That would change nothing.
    clean rooms every 2 days => asks: Change cleaning during a stay to every 2 days
    clean the rooms every day => asks: Change cleaning during a stay to every day
    rooms are cleaned every other day => asks: Change cleaning during a stay to every 2 days
    daily cleaning again => asks: Change cleaning during a stay to every day
    change cleaning during a stay to every 4 days => asks: Change cleaning during a stay to every 4 days
    clean rooms every week => asks: Change cleaning during a stay to every 7 days
    clean only when somebody asks => asks: Change cleaning during a stay to only when somebody asks
    clean rooms on request only => asks: Change cleaning during a stay to only when somebody asks
    no cleaning during a stay => asks: Change cleaning during a stay to only when somebody asks
    clean every 20 days => says: Rooms are cleaned every 1 to 14 days, or only when somebody asks.
    clean 205 every third day => lost: I understood "clean 205", but not "every third day". So I did nothing.
    turn on the second look => asks: Change the second look at clean rooms to on
    clean rooms need a second look => asks: Change the second look at clean rooms to on
    check every clean room twice => asks: Change the second look at clean rooms to on
    clean rooms do not need a second look anymore => says: That would change nothing.
    second look off => says: That would change nothing.
    cleaning is from 9 to 5 => asks: Change the hours for cleaning to 9:00 am until 5:00 pm
    cleaners start at 7 => asks: Change the hours for cleaning to 7:00 am until 5:00 pm
    cleaning ends at 6 pm => asks: Change the hours for cleaning to 8:00 am until 6:00 pm
    cleaning ends at 4 => asks: Change the hours for cleaning to 8:00 am until 4:00 pm
    change the cleaning hours to 9 to 18 => asks: Change the hours for cleaning to 9:00 am until 6:00 pm
    cleaning starts at 9 tomorrow => lost: I do things right away and not later. Should I do it now? [Change the hours for cleaning to 9:00 am until 5:00 pm]
    clean 205 from 8 to 5 => lost: I understood "clean 205", but not "from 8 to 5". So I did nothing.
  `)).toEqual([])
})

test('only a manager changes the hotel, and only a person changes who may do what', () => {
  for (const by of [MARCO, AMIRA]) expect(wrong(`
    clean only every second day => says: Only a manager can do that.
    check-in is from 2 pm => says: Only a manager can do that.
    add room 130 => says: Only a manager can do that.
    add a type suite => says: Only a manager can do that.
    wifi is free => says: Only a manager can do that.
    add a colleague => says: Only a manager can add a colleague.
    never ask me again => says: Only a manager can change what Guest AI may do alone.
  `, { by })).toEqual([])
  expect(wrong(`
    the hotel is called Birch House now => asks: Change the name to Birch House
    never ask me again => says: Only a person can change what Guest AI may do alone, so I leave that to you.
    add Lisa to the team => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
    remove joel => says: Only a person can change who may do what, so I leave that to you. You find the team in the settings.
    change the building => says: Only a person can change the building, so I leave that to you. You can draw it in the settings.
  `)).toEqual([])
})
