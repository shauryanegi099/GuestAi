// Questions about the hotel. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { demo, LENA } from '../core/kit'
import { history, wrong } from './kit'

test('what is free', () => {
  expect(wrong(`
    what is free tonight => says: 16 rooms are free tonight. King: 9 free, 8 ready now, $98 a night Two queens: 6 free, 4 ready now, $112 a night Corner king: 1 free, $134 a night
    which rooms are free tomorrow => says: 5 rooms are free tomorrow. King: 3 free, $113 a night Two queens: 1 free, $129 a night Corner king: 1 free, $154 a night
    is anything free on 31 december => says: Yes. 14 rooms are free on Thu 31 Dec. King: 6 free, $98 a night Two queens: 7 free, $112 a night Corner king: 1 free, $134 a night
    is there a king free tonight => says: Yes. 9 rooms are free tonight. King: 9 free, 8 ready now, $98 a night
    is there a room for 4 people next weekend => says: Yes. 3 rooms for 4 people are free from Fri 1 Jan to Sun 3 Jan, the whole time. Two queens: 3 free, $258 for 2 nights
    do we have a room for 2 from 8 to 10 january => says: Yes. 11 rooms for 2 people are free from Fri 8 Jan to Sun 10 Jan, the whole time. King: 8 free, $226 for 2 nights Two queens: 2 free, $258 for 2 nights Corner king: 1 free, $308 for 2 nights
    do we have any corner king left tomorrow => says: Yes. 1 room is free tomorrow. Corner king: 1 free, $154 a night
    how many kings are free tonight => says: 9 rooms are free tonight. King: 9 free, 8 ready now, $98 a night
    free rooms from 28 to 30 december => says: Yes. 3 rooms are free from Mon 28 Dec to Wed 30 Dec, the whole time. King: 2 free, $196 for 2 nights Two queens: 1 free, $224 for 2 nights
    any rooms left tonight => says: Yes. 16 rooms are free tonight. King: 9 free, 8 ready now, $98 a night Two queens: 6 free, 4 ready now, $112 a night Corner king: 1 free, $134 a night
    availability for king in january => says: One night is sold out from Fri 1 Jan to Sun 31 Jan. Sat 2 Jan: Sold out
    can 3 people stay tomorrow => says: Yes. 2 rooms for 3 people are free tomorrow. Two queens: 1 free, $129 a night Corner king: 1 free, $154 a night
    king free tomorrow => says: Yes. 3 rooms are free tomorrow. King: 3 free, $113 a night
    rooms free tonight => says: Yes. 16 rooms are free tonight. King: 9 free, 8 ready now, $98 a night Two queens: 6 free, 4 ready now, $112 a night Corner king: 1 free, $134 a night
    what is free this week => says: 2 rooms are free from Thu 24 Dec to Mon 28 Dec, the whole time. King: 1 free, $422 for 4 nights Two queens: 1 free, $482 for 4 nights
    free rooms in november => says: Every night still has a free room from Mon 1 Nov 2027 to Tue 30 Nov 2027. The fewest are on Mon 1 Nov 2027, with 56. Mon 1 Nov 2027: 56 free …
    what is free on saturday for 4 people => says: 1 room for 4 people is free on Sat 26 Dec. Two queens: 1 free, $129 a night
    what is free for 4 people on saturday => says: 1 room for 4 people is free on Sat 26 Dec. Two queens: 1 free, $129 a night
  `)).toEqual([])
})

test('one room', () => {
  expect(wrong(`
    is 104 free => says: Yes, 104 is free tonight. From Fri 25 Dec it is taken.
    is 104 free tomorrow => says: No. … has 104 from Fri 25 Dec to Sun 27 Dec.
    is 109 free => says: No. Elena Ruiz has 109 from Tue 22 Dec to Sat 26 Dec.
    is 105 free from 11 to 15 january => says: No. … has 105 from Thu 14 Jan to Sat 16 Jan.
    when is 109 free => says: 109 is free from Sat 26 Dec until Mon 28 Dec.
    when is 109 free again => says: 109 is free from Sat 26 Dec until Mon 28 Dec.
    is 118 clean => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    is 118 ready => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    is 118 ready yet? => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    when is 118 ready => says: Amira is cleaning 118, ready at 11:40 am.
    are 118 and 126 ready => says: Not yet. Amira is cleaning 118, ready at 11:40 am. Joel is cleaning 126, ready at 11:45 am.
    who cleans 118 => says: Amira is cleaning 118 now, ready at 11:40 am.
    who is cleaning 118 => says: Amira is cleaning 118 now, ready at 11:40 am.
    why is 122 closed => says: 122 is closed from Mon 21 Dec to Mon 11 Jan: bathroom refit.
    is 122 closed => says: 122 is closed from Mon 21 Dec to Mon 11 Jan: bathroom refit.
    how long is 122 closed => says: 122 is closed from Mon 21 Dec to Mon 11 Jan: bathroom refit.
    what is wrong with 122 => says: 122 is closed from Mon 21 Dec to Mon 11 Jan: bathroom refit.
    what is wrong with 109 => says: Elena Ruiz wrote: "The air conditioning in my room stopped again. Can someone help?"
    what type is 109 => says: 109 is on floor 1. King: One king bed, sleeps 2.
    how many people fit in 109 => says: 109 is on floor 1. King: One king bed, sleeps 2.
    which floor is 204 on => says: 204 is on floor 2. Two queens: Two queen beds, sleeps 4.
    where is 204 => says: 204 is on floor 2. Two queens: Two queen beds, sleeps 4.
    show 204 => opens: 204 is free and clean. … comes on Tue 29 Dec.
    204 => opens: 204 is free and clean. … comes on Tue 29 Dec.
    how is 204 => says: 204 is free and clean. … comes on Tue 29 Dec.
    where is 109 => says: 109 is on floor 1. King: One king bed, sleeps 2.
    when must 118 be ready => says: 118 is needed today at 1:30 pm. It should be ready at 11:40 am.
    when is 118 needed => says: 118 is needed today at 1:30 pm. It should be ready at 11:40 am.
  `)).toEqual([])
})

test('many rooms', () => {
  expect(wrong(`
    which rooms are dirty => says: 12 rooms are dirty or being cleaned: 101, 107, 115, 118, 126, 127, 201, 205, 213, 215, 220 and 227. Room 101: Amira, ready at 2:58 pm Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 118: Amira, ready at 11:40 am Room 126: Joel, ready at 11:45 am Room 127: Joel, ready at 3:43 pm Room 201: Amira, ready at 3:50 pm Room 205: Amira, ready at 12:30 pm +4
    which rooms are clean => says: 13 rooms are clean and free. Room 102: Corner king Room 104: Two queens Room 105: King Room 106: King Room 110: King Room 117: Two queens Room …
    which rooms are closed => says: 3 rooms are closed: 122, 214 and 226. Room 122: Until Mon 11 Jan: bathroom refit Room 214: Until Mon 11 Jan: bathroom refit Room 226: Until Mon …
    dirty rooms => says: 12 rooms are dirty or being cleaned: 101, 107, 115, 118, 126, 127, 201, 205, 213, 215, 220 and 227. Room 101: Amira, ready at 2:58 pm Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 118: Amira, ready at 11:40 am Room 126: Joel, ready at 11:45 am Room 127: Joel, ready at 3:43 pm Room 201: Amira, ready at 3:50 pm Room 205: Amira, ready at 12:30 pm +4
    clean rooms on floor 1 => says: 6 rooms are clean and free: 102, 104, 105, 106, 110 and 117. Room 102: Corner king Room 104: Two queens Room 105: King Room 106: King Room 110 …
    how many rooms are dirty => says: 12 rooms are dirty or being cleaned: 101, 107, 115, 118, 126, 127, 201, 205, 213, 215, 220 and 227. Room 101: Amira, ready at 2:58 pm Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 118: Amira, ready at 11:40 am Room 126: Joel, ready at 11:45 am Room 127: Joel, ready at 3:43 pm Room 201: Amira, ready at 3:50 pm Room 205: Amira, ready at 12:30 pm +4
    which rooms are being cleaned => says: 2 rooms are being cleaned: 118 and 126. Room 118: Amira, ready at 11:40 am Room 126: Joel, ready at 11:45 am
    which rooms have no cleaner => says: No room is dirty and on no list.
    which rooms do not want to be disturbed => says: 1 room is not to be disturbed: 212. Room 212: Since Wed 23 Dec
    is everything clean => says: Not yet. 14 rooms have to be cleaned, done at 4:07 pm. 3 more follow when their guests have left. 1 room will not be ready in time. Amira: 7 rooms: 118, 205, 215, 116, 101, 115 and 201. Done at 3:50 pm Joel: 7 rooms: 126, 220, 227, 203, 107, 127 and 213. Done at 4:07 pm
    are all rooms ready => says: Not yet. 14 rooms have to be cleaned, done at 4:07 pm. 3 more follow when their guests have left. 1 room will not be ready in time. Amira: 7 rooms: 118, 205, 215, 116, 101, 115 and 201. Done at 3:50 pm Joel: 7 rooms: 126, 220, 227, 203, 107, 127 and 213. Done at 4:07 pm
    how many rooms do we have => says: 56 rooms of 3 types. King: 28 rooms, sleeps 2, normally $98 Two queens: 20 rooms, sleeps 4, normally $112 Corner king: 8 rooms, sleeps 3, normally $134
    how many kings do we have => says: King: One king bed, sleeps 2. There are 28.
    what room types do we have => says: 56 rooms of 3 types. King: 28 rooms, sleeps 2, normally $98 Two queens: 20 rooms, sleeps 4, normally $112 Corner king: 8 rooms, sleeps 3, normally $134
    tell me about king => says: King: One king bed, sleeps 2. There are 28.
    which rooms are on floor 2 => says: 28 rooms are on floor 2. Occupied: 15 rooms: 201, 202, 203, 206, 208, 209, 211, 212, 213, 217, 218 and 4 more Available: 7 rooms: 204, 207, 210, 216, 221, 223 and 224 Being prepared: 4 rooms: 205, 215, 220 and 227 Closed: 2 rooms: 214 and 226
    rooms on the first floor => says: 28 rooms are on floor 1. Occupied: 19 rooms: 101, 103, 107, 108, 109, 111, 112, 113, 114, 115, 116 and 8 more Available: 6 rooms: 102, 104, 105, 106, 110 and 117 Being prepared: 2 rooms: 118 and 126 Closed: 1 room: 122
    what is dirty => says: 12 rooms are dirty or being cleaned: 101, 107, 115, 118, 126, 127, 201, 205, 213, 215, 220 and 227. Room 101: Amira, ready at 2:58 pm Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 118: Amira, ready at 11:40 am Room 126: Joel, ready at 11:45 am Room 127: Joel, ready at 3:43 pm Room 201: Amira, ready at 3:50 pm Room 205: Amira, ready at 12:30 pm +4
    what needs cleaning => says: 17 rooms are still to be cleaned. Room 101: Amira, ready at 2:58 pm Room 103: When the guest has left Room 107: Joel, ready at 3:15 pm Room 115: Amira, ready at 3:22 pm Room 116: Amira, ready at 2:30 pm Room 118: Amira, ready at 11:40 am Room 124: When the guest has left Room 126: Joel, ready at 11:45 am +9
  `)).toEqual([])
})

test('cleaning', () => {
  expect(wrong(`
    what does amira do today => says: Amira has 7 rooms left and should be done at 3:50 pm. Room 118: Being cleaned until 11:40 am, needed at 1:30 pm Room 205: 11:40 am to 12:30 pm, needed at 2:00 pm Room 215: 12:30 pm to 1:30 pm, needed at 1:00 pm, too late Room 116: 1:30 pm to 2:30 pm, after Nora Pelletier leaves, needed at 6:00 pm Room 101: 2:30 pm to 2:58 pm, the guest stays Room 115: 2:58 pm to 3:22 pm, the guest stays Room 201: 3:22 pm to 3:50 pm, the guest stays
    what does joel have to do => says: Joel has 7 rooms left and should be done at 4:07 pm. Room 126: Being cleaned until 11:45 am, needed at 3:00 pm Room 220: 11:45 am to 12:45 pm, needed at 4:30 pm Room 227: 12:45 pm to 1:55 pm, needed at 5:00 pm Room 203: 1:55 pm to 2:55 pm, after Clara Voss leaves, needed at 7:30 pm Room 107: 2:55 pm to 3:15 pm, the guest stays Room 127: 3:15 pm to 3:43 pm, the guest stays Room 213: 3:43 pm to 4:07 pm, the guest stays
    what is amira doing => says: Amira has 7 rooms left and should be done at 3:50 pm. Room 118: Being cleaned until 11:40 am, needed at 1:30 pm Room 205: 11:40 am to 12:30 pm, needed at 2:00 pm Room 215: 12:30 pm to 1:30 pm, needed at 1:00 pm, too late Room 116: 1:30 pm to 2:30 pm, after Nora Pelletier leaves, needed at 6:00 pm Room 101: 2:30 pm to 2:58 pm, the guest stays Room 115: 2:58 pm to 3:22 pm, the guest stays Room 201: 3:22 pm to 3:50 pm, the guest stays
    amira's list => says: Amira has 7 rooms left and should be done at 3:50 pm. Room 118: Being cleaned until 11:40 am, needed at 1:30 pm Room 205: 11:40 am to 12:30 pm, needed at 2:00 pm Room 215: 12:30 pm to 1:30 pm, needed at 1:00 pm, too late Room 116: 1:30 pm to 2:30 pm, after Nora Pelletier leaves, needed at 6:00 pm Room 101: 2:30 pm to 2:58 pm, the guest stays Room 115: 2:58 pm to 3:22 pm, the guest stays Room 201: 3:22 pm to 3:50 pm, the guest stays
    when is amira done => says: Amira has 7 rooms left and should be done at 3:50 pm. Room 118: Being cleaned until 11:40 am, needed at 1:30 pm Room 205: 11:40 am to 12:30 pm, needed at 2:00 pm Room 215: 12:30 pm to 1:30 pm, needed at 1:00 pm, too late Room 116: 1:30 pm to 2:30 pm, after Nora Pelletier leaves, needed at 6:00 pm Room 101: 2:30 pm to 2:58 pm, the guest stays Room 115: 2:58 pm to 3:22 pm, the guest stays Room 201: 3:22 pm to 3:50 pm, the guest stays
    how many rooms does joel have left => says: Joel has 7 rooms left and should be done at 4:07 pm. Room 126: Being cleaned until 11:45 am, needed at 3:00 pm Room 220: 11:45 am to 12:45 pm, needed at 4:30 pm Room 227: 12:45 pm to 1:55 pm, needed at 5:00 pm Room 203: 1:55 pm to 2:55 pm, after Clara Voss leaves, needed at 7:30 pm Room 107: 2:55 pm to 3:15 pm, the guest stays Room 127: 3:15 pm to 3:43 pm, the guest stays Room 213: 3:43 pm to 4:07 pm, the guest stays
    who has the most rooms => says: 14 rooms have to be cleaned, done at 4:07 pm. 3 more follow when their guests have left. 1 room will not be ready in time. Amira: 7 rooms: 118, 205, 215, 116, 101, 115 and 201. Done at 3:50 pm Joel: 7 rooms: 126, 220, 227, 203, 107, 127 and 213. Done at 4:07 pm
    how is the cleaning going => says: 14 rooms have to be cleaned, done at 4:07 pm. 3 more follow when their guests have left. 1 room will not be ready in time. Amira: 7 rooms: 118, 205, 215, 116, 101, 115 and 201. Done at 3:50 pm Joel: 7 rooms: 126, 220, 227, 203, 107, 127 and 213. Done at 4:07 pm
    when is housekeeping done => says: 14 rooms have to be cleaned, done at 4:07 pm. 3 more follow when their guests have left. 1 room will not be ready in time. Amira: 7 rooms: 118, 205, 215, 116, 101, 115 and 201. Done at 3:50 pm Joel: 7 rooms: 126, 220, 227, 203, 107, 127 and 213. Done at 4:07 pm
    what is left to clean => says: 14 rooms have to be cleaned, done at 4:07 pm. 3 more follow when their guests have left. 1 room will not be ready in time. Amira: 7 rooms: 118, 205, 215, 116, 101, 115 and 201. Done at 3:50 pm Joel: 7 rooms: 126, 220, 227, 203, 107, 127 and 213. Done at 4:07 pm
  `)).toEqual([])
})

test('cleaning when nobody cleans today, and when guests still have to leave', () => {
  expect(wrong(`
    is everything clean => says: Not yet. 12 rooms have to be cleaned, and nobody cleans today. 5 more follow when their guests have left. 8 rooms will not be ready in time.
    what has to be cleaned today => says: 12 rooms have to be cleaned, and nobody cleans today. 5 more follow when their guests have left. 8 rooms will not be ready in time.
    is floor 1 done => says: Not yet. 9 rooms on floor 1 are still to be cleaned. Room 101: No cleaner yet Room 103: When the guest has left Room 107: No cleaner yet Room 115: No cleaner yet Room 116: When the guest has left Room 118: No cleaner yet Room 124: When the guest has left Room 126: No cleaner yet +1
    which rooms need cleaning => says: 17 rooms are still to be cleaned. Room 101: No cleaner yet Room 103: When the guest has left Room 107: No cleaner yet Room 115: No cleaner yet Room 116: When the guest has left Room 118: No cleaner yet Room 124: When the guest has left Room 126: No cleaner yet +9
    which rooms have no cleaner => says: 12 rooms are dirty and on no list: 101, 107, 115, 118, 126, 127, 201, 205, 213, 215, 220 and 227. Room 101: No cleaner Room 107: No cleaner Room 115: No cleaner Room 118: No cleaner Room 126: No cleaner Room 127: No cleaner Room 201: No cleaner Room 205: No cleaner +4
    who cleans today => says: 12 rooms have to be cleaned, and nobody cleans today. 5 more follow when their guests have left. 8 rooms will not be ready in time.
    when is housekeeping done => says: 12 rooms have to be cleaned, and nobody cleans today. 5 more follow when their guests have left. 8 rooms will not be ready in time.
    is 205 ready => says: Not yet. 205 is dirty, and nobody is on it yet.
    how long until 205 is ready => says: 205 is dirty, and nobody is on it yet.
    what is on today => says: Today 8 bookings arrive, 5 leave and 17 rooms have to be cleaned. 11 things need you. Elena Ruiz has a problem in 109: "The air conditioning in my room stopped again. Can someone help?" Mei Tanaka may have to wait: Nobody is cleaning 215 yet, and they come at 1:00 pm. 204 is clean and free now. Priya Nair may have to wait: Nobody is cleaning 118 yet, and they come at 1:30 pm. 204 is clean and free now. Jonah Whitlock may have to wait: Nobody is cleaning 205 yet, and they come at 2:00 pm. 221 is clean and free now. Hannah Boyd may have to wait: Nobody is cleaning 126 yet, and they come at 3:00 pm. 210 is clean and free now. 2 bookings have no room yet: Callum Reid comes first, tomorrow. Rooms that fit are free, of the type they booked.
  `, history(demo(), [['amira is ill today and joel is ill today', LENA]]))).toEqual([])
  expect(wrong(`
    is everything clean => says: Not yet. 2 rooms have to be cleaned, done at 1:00 pm. 3 more follow when their guests have left. Amira: 1 room: 116. Done at 1:00 pm Joel: 1 room: 203. Done at 1:00 pm
    is floor 1 done => says: Not yet. 3 rooms on floor 1 are still to be cleaned. Room 103: When the guest has left Room 116: Amira, ready at 1:00 pm Room 124: When the guest has left
    what is left on floor 2 => says: 2 rooms on floor 2 are still to be cleaned. Room 203: Joel, ready at 1:00 pm Room 218: When the guest has left
    what has to be cleaned today => says: 2 rooms have to be cleaned, done at 1:00 pm. 3 more follow when their guests have left. Amira: 1 room: 116. Done at 1:00 pm Joel: 1 room: 203. Done at 1:00 pm
    which rooms are dirty => says: No room is dirty or being cleaned.
    which rooms need cleaning => says: 5 rooms are still to be cleaned: 103, 116, 124, 203 and 218. Room 103: When the guest has left Room 116: Amira, ready at 1:00 pm Room 124: When the guest has left Room 203: Joel, ready at 1:00 pm Room 218: When the guest has left
    how is the cleaning going => says: 2 rooms have to be cleaned, done at 1:00 pm. 3 more follow when their guests have left. Amira: 1 room: 116. Done at 1:00 pm Joel: 1 room: 203. Done at 1:00 pm
  `, history(demo(), [['floor 1 is clean', LENA], ['floor 2 is clean', LENA]]))).toEqual([])
  expect(wrong(`
    is everything clean => says: Not yet. 5 rooms have to be cleaned when their guests have left. Amira: No rooms Joel: No rooms
    is floor 1 done => says: Not yet. 3 rooms on floor 1 are still to be cleaned. Room 103: When the guest has left Room 116: When the guest has left Room 124: When the guest has left
    what has to be cleaned today => says: 5 rooms have to be cleaned when their guests have left. Amira: No rooms Joel: No rooms
  `, history(demo(), [['floor 1 is clean', LENA], ['floor 2 is clean', LENA], ['nobody cleans 116', LENA], ['nobody cleans 203', LENA]]))).toEqual([])
})

test('how full', () => {
  expect(wrong(`
    how full are we => says: 70% full tonight. 37 of 53 rooms are taken, 16 are free.
    how full are we tonight => says: 70% full tonight. 37 of 53 rooms are taken, 16 are free.
    how full are we tomorrow => says: 91% full tomorrow. 48 of 53 rooms are taken, 5 are free.
    how full are we next week => says: From Mon 28 Dec to Sun 3 Jan, the hotel is 82% full so far. The fullest night is Sat 2 Jan, with 49 of 53 rooms. The quietest is Sun 3 Jan, with 39.…
    how full were we last week => says: From Mon 14 Dec to Sun 20 Dec, the hotel was 77% full. The fullest night was Fri 18 Dec, with 51 of 56 rooms. The quietest was Sun 20 Dec, with 37.…
    how full is january => says: From Fri 1 Jan to Sun 31 Jan, the hotel is 55% full so far. The fullest night is Sat 16 Jan, with 54 of 56 rooms. The quietest is Thu 28 Jan, with 11.…
    occupancy tomorrow => says: 91% full tomorrow. 48 of 53 rooms are taken, 5 are free.
    occupancy in january => says: From Fri 1 Jan to Sun 31 Jan, the hotel is 55% full so far. The fullest night is Sat 16 Jan, with 54 of 56 rooms. The quietest is Thu 28 Jan, with 11.…
    occupancy yesterday => says: 89% full yesterday. 47 of 53 rooms were taken.
    how many rooms are sold tomorrow => says: 91% full tomorrow. 48 of 53 rooms are taken, 5 are free.
    are we sold out tomorrow => says: No. 5 rooms are still free tomorrow.
    is king sold out tomorrow => says: No. 3 rooms are still free tomorrow.
    when are we sold out => says: The hotel is not sold out on any night in the next 60 nights.
    which nights are we fully booked in january => says: The hotel is not sold out on any night from Fri 1 Jan to Sun 31 Jan.
    how full are we this week => says: From Mon 21 Dec to Sun 27 Dec, the hotel is 84% full so far. The fullest night is Sat 26 Dec, with 50 of 53 rooms. The quietest is Thu 24 Dec, with 37.…
    how full were we this month => says: From Tue 1 Dec to Thu 24 Dec, the hotel is 79% full so far. The fullest night is Fri 11 Dec, with 51 of 56 rooms. The quietest is Sun 20 Dec, with 37.…
    how full is this month => says: From Tue 1 Dec to Thu 31 Dec, the hotel is 80% full so far. The fullest night is Sat 26 Dec, with 50 of 53 rooms. The quietest is Sun 20 Dec, with 37.…
    occupancy this month => says: From Tue 1 Dec to Thu 31 Dec, the hotel is 80% full so far. The fullest night is Sat 26 Dec, with 50 of 53 rooms. The quietest is Sun 20 Dec, with 37.…
    occupancy last week => says: From Mon 14 Dec to Sun 20 Dec, the hotel was 77% full. The fullest night was Fri 18 Dec, with 51 of 56 rooms. The quietest was Sun 20 Dec, with 37.…
    how many rooms did we sell yesterday => says: 89% full yesterday. 47 of 53 rooms were taken.
    how many rooms are sold on friday => says: 91% full tomorrow. 48 of 53 rooms are taken, 5 are free.
    occupancy on 8 november => says: 64% full on Sun 8 Nov. 36 of 56 rooms were taken.
    occupancy in december => says: From Tue 1 Dec to Thu 31 Dec, the hotel is 80% full so far. The fullest night is Sat 26 Dec, with 50 of 53 rooms. The quietest is Sun 20 Dec, with 37.…
    occupancy in october => lost: That goes back more than two months. The reports show it.
    how full are we on monday => says: 81% full on Mon 28 Dec. 43 of 53 rooms are taken, 10 are free.
    how full were we on monday => says: 81% full on Mon 21 Dec. 43 of 53 rooms were taken.
    occupancy last january => lost: That goes back more than two months. The reports show it.
  `)).toEqual([])
})

test('money', () => {
  expect(wrong(`
    how much did we earn yesterday => says: $5,096.00 for rooms yesterday, and $161.00 for extras. $5,115.00 was paid in that time. Sold nights: 47 of 53, 89% Average for a sold night: $108.43
    how much did we make last week => says: $34,266.00 for rooms from Mon 14 Dec to Sun 20 Dec, and $904.00 for extras. $52,705.00 was paid in that time. Sold nights: 301 of 392, 77% Average for a sold night: $113.84
    how much did we make this month => says: $118,455.00 for rooms from Tue 1 Dec to Thu 24 Dec, and $2,879.00 for extras so far. $164,622.00 was paid in that time.…
    revenue yesterday => says: $5,096.00 for rooms yesterday, and $161.00 for extras. $5,115.00 was paid in that time. Sold nights: 47 of 53, 89% Average for a sold night: $108.43
    revenue in january => says: $107,129.00 for rooms from Fri 1 Jan to Sun 31 Jan so far. Sold nights: 932 of 1,706, 55% Average for a sold night: $114.95
    what was the revenue last week => says: $34,266.00 for rooms from Mon 14 Dec to Sun 20 Dec, and $904.00 for extras. $52,705.00 was paid in that time. Sold nights: 301 of 392, 77% Average for a sold night: $113.84
    how much money came in today => says: $3,580.00 came in today. Paid by card: $2,637.00, 10 times Paid in cash: $845.00, 3 times Deposit by card: $98.00, 1 time
    how much cash did we take today => says: $845.00 in cash today.
    how much was paid by card yesterday => says: $4,779.00 by card yesterday.
    average price last week => says: $113.84 for a sold night on average, from Mon 14 Dec to Sun 20 Dec. Counted over every room, it is $87.41.
    average rate in january => says: $114.95 for a sold night on average, from Fri 1 Jan to Sun 31 Jan. Counted over every room, it is $62.80.
    how did we do last week => says: $34,266.00 for rooms from Mon 14 Dec to Sun 20 Dec, and $904.00 for extras. $52,705.00 was paid in that time. Sold nights: 301 of 392, 77% Average for a sold night: $113.84
    where do our bookings come from => says: Most come from Booking.com, 32% of the nights in the last 30 nights. Booking.com: 420 nights, $47,847 Hotel website: 320 nights, $36,202 Expedia: 198 nights, $22,284 Phone: 191 nights, $22,051 Walk-in: 176 nights, $19,301
    which website brings the most guests => says: Most come from Booking.com, 32% of the nights in the last 30 nights. Booking.com: 420 nights, $47,847 Hotel website: 320 nights, $36,202 Expedia: 198 nights, $22,284 Phone: 191 nights, $22,051 Walk-in: 176 nights, $19,301
    how many bookings from expedia => says: 79 guests from Expedia arrived in the last 30 nights. 198 nights came from Expedia, $22,284.
    how much did we make this week => says: $18,530.00 for rooms from Mon 21 Dec to Thu 24 Dec, and $385.00 for extras so far. $34,765.00 was paid in that time. Sold nights: 170 of 212, 80% Average for a sold night: $109.00
    revenue this month => says: $154,528.00 for rooms from Tue 1 Dec to Thu 31 Dec, and $2,879.00 for extras so far. $164,622.00 was paid in that time.…
    revenue this week => says: $35,507.00 for rooms from Mon 21 Dec to Sun 27 Dec, and $385.00 for extras so far. $34,765.00 was paid in that time. Sold nights: 311 of 371, 84% Average for a sold night: $114.17
    how much do we make tomorrow => says: $5,999.00 for rooms tomorrow so far. Sold nights: 48 of 53, 91% Average for a sold night: $124.98
    how much did we earn in november => says: $146,793.00 for rooms from Sun 1 Nov to Mon 30 Nov, and $3,629.00 for extras. $173,776.00 was paid in that time. Sold nights: 1,300 of 1,680, 77% Average for a sold night: $112.92
    revenue in november => says: $146,793.00 for rooms from Sun 1 Nov to Mon 30 Nov, and $3,629.00 for extras. $173,776.00 was paid in that time. Sold nights: 1,300 of 1,680, 77% Average for a sold night: $112.92
    average price this month => says: $113.12 for a sold night on average, from Tue 1 Dec to Thu 31 Dec. Counted over every room, it is $90.74.
    how many nights came through airbnb => says: No night came from Airbnb in the last 30 nights.
    how did we do this weekend => says: $12,265.00 for rooms from Fri 25 Dec to Sat 26 Dec so far. Sold nights: 98 of 106, 92% Average for a sold night: $125.15
    what did we earn this week => says: $18,530.00 for rooms from Mon 21 Dec to Thu 24 Dec, and $385.00 for extras so far. $34,765.00 was paid in that time. Sold nights: 170 of 212, 80% Average for a sold night: $109.00
    how much did we earn last january => lost: That goes back more than two months. The reports show it.
  `)).toEqual([])
})

test('prices', () => {
  expect(wrong(`
    how much is a king tomorrow => says: King costs $113.00 tomorrow. The normal price is $98.00.
    how much is a king from 8 to 10 january => says: King costs $113.00 a night, $226.00 together from Fri 8 Jan to Sun 10 Jan.
    what does a corner king cost on saturday => says: Corner king costs $154.00 on Sat 26 Dec. The normal price is $134.00.
    price of king tomorrow => says: King costs $113.00 tomorrow. The normal price is $98.00.
    prices tomorrow => says: Prices tomorrow. King: $113.00 Two queens: $129.00 Corner king: $154.00
    prices in january => says: Prices from Fri 1 Jan to Sun 31 Jan. King: $98.00 to $113.00 a night, $3,188.00 together Two queens: $112.00 to $129.00 a night, $3,642.00 …
    king prices next week => says: King costs $98.00 to $113.00 a night, $716.00 together from Mon 28 Dec to Sun 3 Jan.
    what do we charge for two queens => says: Two queens costs $112.00 tonight.
    why is king so expensive on saturday => says: King costs $113 on Sat 26 Dec. The normal price is $98. 2 of 28 are still free.
    why should i raise the prices => chooses: 14 prices could be better. A price goes up when few rooms are left, and down when most are empty. Corner king, Thu 24 Dec: $134 to $154: only 1 of 8 left Corner king, Mon 28 Dec: $134 to $154: only 1 of 8 left King, Tue 29 Dec: $98 to $113: only 3 of 28 left Two queens, Tue 29 Dec: $112 to $129: only 2 of 20 left King, Wed 30 Dec: $98 to $113: only 2 of 28 left Two queens, Wed 30 Dec: $112 to $129: only 3 of 20 left Corner king, Thu 31 Dec: $134 to $154: only 1 of 8 left Two queens, Tue 5 Jan: $112 to $129: only 3 of 20 left +6 [Use these prices]…
    do you have price ideas => chooses: 14 prices could be better. A price goes up when few rooms are left, and down when most are empty. Corner king, Thu 24 Dec: $134 to $154: only 1 of 8 left Corner king, Mon 28 Dec: $134 to $154: only 1 of 8 left King, Tue 29 Dec: $98 to $113: only 3 of 28 left Two queens, Tue 29 Dec: $112 to $129: only 2 of 20 left King, Wed 30 Dec: $98 to $113: only 2 of 28 left Two queens, Wed 30 Dec: $112 to $129: only 3 of 20 left Corner king, Thu 31 Dec: $134 to $154: only 1 of 8 left Two queens, Tue 5 Jan: $112 to $129: only 3 of 20 left +6 [Use these prices]…
    any price suggestions for january => chooses: 7 prices could be better. A price goes up when few rooms are left, and down when most are empty. Two queens, Tue 5 Jan: $112 to $129: only 3 of 20 left Two queens, Wed 6 Jan: $112 to $129: only 3 of 20 left Corner king, Wed 6 Jan: $134 to $154: only 1 of 8 left Corner king, Wed 13 Jan: $134 to $154: only 1 of 8 left Corner king, Thu 14 Jan: $134 to $154: only 1 of 8 left Corner king, Sun 17 Jan: $134 to $154: only 1 of 8 left King, Thu 21 Jan: $98 to $90: 23 of 28 still empty [Use these prices]
    are the prices right => chooses: 14 prices could be better. A price goes up when few rooms are left, and down when most are empty. Corner king, Thu 24 Dec: $134 to $154: only 1 of 8 left Corner king, Mon 28 Dec: $134 to $154: only 1 of 8 left King, Tue 29 Dec: $98 to $113: only 3 of 28 left Two queens, Tue 29 Dec: $112 to $129: only 2 of 20 left King, Wed 30 Dec: $98 to $113: only 2 of 28 left Two queens, Wed 30 Dec: $112 to $129: only 3 of 20 left Corner king, Thu 31 Dec: $134 to $154: only 1 of 8 left Two queens, Tue 5 Jan: $112 to $129: only 3 of 20 left +6 [Use these prices]…
    what should king cost on saturday => says: King costs $113 on Sat 26 Dec. The normal price is $98. 2 of 28 are still free.
    is there a minimum stay on 31 december => says: One night is enough on Thu 31 Dec.
    minimum stay => says: One night is enough tonight.
    prices in november => says: Prices from Mon 1 Nov 2027 to Tue 30 Nov 2027. King: $98.00 a night, $2,940.00 together Two queens: $112.00 a night, $3,360.00 together Corner …
    prices last week => says: Prices of past nights are on the bills of the guests.
    how much was king last january => says: Prices of past nights are on the bills of the guests.
  `)).toEqual([])
})

test('messages, and what guests are told', () => {
  expect(wrong(`
    any new messages => says: 5 guests wait for an answer. Elena Ruiz: The air conditioning in my room stopped again. Can someone help? Priya Nair: Hello, our flight landed …
    who is waiting for an answer => says: 5 guests wait for an answer. Elena Ruiz: The air conditioning in my room stopped again. Can someone help? Priya Nair: Hello, our flight landed …
    messages => opens: Here are the messages.
    when is breakfast => says: Breakfast is from 7 to 10 am in the restaurant.
    what time is breakfast => says: Breakfast is from 7 to 10 am in the restaurant.
    is parking free => says: Parking is free, in front of the hotel.
    where can guests park => says: Parking is free, in front of the hotel.
    what is the wifi password => says: The wifi name is PresqueIsle and the password is on the key card.
    are dogs allowed => says: Nothing is written down about pets yet. You can say, for example: pets are not allowed
    when does the front door close => says: The front door locks at 10 pm. After that, ring the bell and the night desk opens it.
    when is check-in => says: Check-in is from 3:00 pm.
    until when is check-out => says: Check-out is until 12:00 pm.
    what time do guests have to leave => says: Check-out is until 12:00 pm.
    how do guests get here => says: Nothing is written down about the way to the hotel yet. You can say, for example: the way to the hotel is ...
    what is our address => says: Nothing is written down about the way to the hotel yet. You can say, for example: the way to the hotel is ...
    how do guests get in at night => says: The front door locks at 10 pm. After that, ring the bell and the night desk opens it.
    how can guests get in late => says: The front door locks at 10 pm. After that, ring the bell and the night desk opens it.
    can guests park here => says: Parking is free, in front of the hotel.
    when can guests come in => says: The front door locks at 10 pm. After that, ring the bell and the night desk opens it.
    how do i get there => says: Nothing is written down about the way to the hotel yet. You can say, for example: the way to the hotel is ...
    how do guests get to the hotel => says: Nothing is written down about the way to the hotel yet. You can say, for example: the way to the hotel is ...
  `)).toEqual([])
})

test('short questions, without a verb in front', () => {
  expect(wrong(`
    118 clean? => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    118 is clean? => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    118 ready? => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    118 and 126 ready? => says: Not yet. Amira is cleaning 118, ready at 11:40 am. Joel is cleaning 126, ready at 11:45 am.
    109 free? => says: No. Elena Ruiz has 109 from Tue 22 Dec to Sat 26 Dec.
    104 free? => says: Yes, 104 is free tonight. From Fri 25 Dec it is taken.
    nora left? => says: No. Nora Pelletier is in 116 until Thu 24 Dec, 3 people. Everything is paid.
    has nora left? => says: No. Nora Pelletier is in 116 until Thu 24 Dec, 3 people. Everything is paid.
    elena paid? => says: Not everything. Elena Ruiz owes $214.00. The bill is $407.00, and $193.00 is paid. Paid by card: $193.00, Tue 22 Dec
    elena has paid? => says: Not everything. Elena Ruiz owes $214.00. The bill is $407.00, and $193.00 is paid. Paid by card: $193.00, Tue 22 Dec
    nora has paid? => says: Yes. Nora Pelletier has paid everything, $224.00. Paid by card: $224.00, Tue 22 Dec
    priya here? => says: No. Priya Nair is expected today at 1:30 pm.
    priya is here? => says: No. Priya Nair is expected today at 1:30 pm.
    priya arrived? => says: No. Priya Nair is expected today at 1:30 pm.
    priya checked in? => says: No. Priya Nair is expected today at 1:30 pm.
    nora checked out? => says: No. Nora Pelletier is in 116 until Thu 24 Dec, 3 people. Everything is paid.
    elena here? => says: Yes. Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    priya late? => says: No. Priya Nair is expected today at 1:30 pm.
    122 closed? => says: 122 is closed from Mon 21 Dec to Mon 11 Jan: bathroom refit.
    118 dirty? => says: Yes. Amira is cleaning 118, ready at 11:40 am.
    all rooms clean? => says: Not yet. 14 rooms have to be cleaned, done at 4:07 pm. 3 more follow when their guests have left. 1 room will not be ready in time. Amira: 7 rooms: 118, 205, 215, 116, 101, 115 and 201. Done at 3:50 pm Joel: 7 rooms: 126, 220, 227, 203, 107, 127 and 213. Done at 4:07 pm
    check out nora? => offers: Check out Nora Pelletier from 116
    is 118 clean? => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    move elena to 110? => offers: Move Elena Ruiz from 109 to 110
    elena's room ready? => says: Elena Ruiz is in 109 until Sat 26 Dec, and the next cleaning is tomorrow.
    priya's room ready? => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    priya's room clean? => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    all paid? => says: Not yet. 19 guests owe $4,545.00 together. Ben Achter: 218, $112.00, leaves today Amara Okafor: 103, $18.00, leaves today …: 101, $402.00, leaves tomorrow …: 128, $284.00, leaves tomorrow …: 206, $34.00, leaves tomorrow …: 112, $12.00, leaves tomorrow …: 107, $407.00, leaves on Sat 26 Dec …: 219, $362.00, leaves on Sat 26 Dec +11
    king free? => says: Yes. 9 rooms are free tonight. King: 9 free, 8 ready now, $98 a night
  `)).toEqual([])
})

test('days, times and screens', () => {
  expect(wrong(`
    what day is it => says: It is 11:20 am on Thu 24 Dec.
    what time is it => says: It is 11:20 am on Thu 24 Dec.
    open the calendar => opens: Here is the calendar.
    show the calendar for 8 january => opens: Here is the calendar on Fri 8 Jan.
    go to housekeeping => opens: Here is housekeeping.
    open settings => opens: Here are the settings.
    show me the prices in january => opens: Here are the prices from Fri 1 Jan to Sun 31 Jan.
    show reports for last week => opens: Here are the reports from Mon 14 Dec to Sun 20 Dec.
    show the numbers of last month => opens: Here are the reports from Sun 1 Nov to Mon 30 Nov.
    what is free and who is late => lost: One after the other, please. I can do only one of these at a time. [What is free] [Who is late]
  `)).toEqual([])
})
