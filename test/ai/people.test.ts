// Questions about people. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { wrong } from './kit'

test('arriving', () => {
  expect(wrong(`
    who arrives today => says: 8 bookings arrive today, 17 people. Mei Tanaka: 215, 1:00 pm, 3 people Priya Nair: 118, 1:30 pm, 2 people Jonah Whitlock: 205, 2:00 pm, 1 …
    who is arriving today? => says: 8 bookings arrive today, 17 people. Mei Tanaka: 215, 1:00 pm, 3 people Priya Nair: 118, 1:30 pm, 2 people Jonah Whitlock: 205, 2:00 pm, 1 …
    arrivals => says: 8 bookings arrive today, 17 people. Mei Tanaka: 215, 1:00 pm, 3 people Priya Nair: 118, 1:30 pm, 2 people Jonah Whitlock: 205, 2:00 pm, 1 …
    arrivals tomorrow => says: 18 bookings arrive tomorrow, 37 people. …: 223, 3:15 pm, 2 people Callum Reid: No room yet, 4:00 pm, 2 people …: 117, 4:00 pm, 3 people …: 221, 4:00 pm, 2 people …: 213, 4:15 pm, 2 people …: 102, 4:30 pm, 3 people …: 128, 4:30 pm, 3 people …: 124, 4:45 pm, 1 person +10
    who comes tomorrow => says: 18 bookings arrive tomorrow, 37 people. …: 223, 3:15 pm, 2 people Callum Reid: No room yet, 4:00 pm, 2 people …: 117, 4:00 pm, 3 people …: 221, 4:00 pm, 2 people …: 213, 4:15 pm, 2 people …: 102, 4:30 pm, 3 people …: 128, 4:30 pm, 3 people …: 124, 4:45 pm, 1 person +10
    who is coming on friday => says: 18 bookings arrive tomorrow, 37 people. …: 223, 3:15 pm, 2 people Callum Reid: No room yet, 4:00 pm, 2 people …: 117, 4:00 pm, 3 people …: 221, 4:00 pm, 2 people …: 213, 4:15 pm, 2 people …: 102, 4:30 pm, 3 people …: 128, 4:30 pm, 3 people …: 124, 4:45 pm, 1 person +10
    who arrives after 6 pm => says: 2 bookings arrive from 6:00 pm today, 4 people. Greta Holm: 116, 6:00 pm, 2 people Samuel Osei: 203, 7:30 pm, 2 people
    who arrives next => says: Mei Tanaka arrives at 1:00 pm, room 215. Priya Nair: 118, 1:30 pm Jonah Whitlock: 205, 2:00 pm Hannah Boyd: 126, 3:00 pm Lucas Ferreira: 220 …
    who comes last today => says: Samuel Osei arrives at 7:30 pm, room 203. Mei Tanaka: 215, 1:00 pm Priya Nair: 118, 1:30 pm Jonah Whitlock: 205, 2:00 pm Hannah Boyd: 126, 3:00 …
    who is still missing => says: 8 bookings arrive today, 17 people. Mei Tanaka: 215, 1:00 pm, 3 people Priya Nair: 118, 1:30 pm, 2 people Jonah Whitlock: 205, 2:00 pm, 1 …
    has priya arrived => says: No. Priya Nair is expected today at 1:30 pm.
    is priya here => says: No. Priya Nair is expected today at 1:30 pm.
    when does priya arrive => says: Priya Nair arrives today at 1:30 pm for 3 nights.
    when does mei come => says: Mei Tanaka arrives today at 1:00 pm for 4 nights.
    when is callum coming => says: Callum Reid arrives tomorrow at 4:00 pm for 2 nights.
    who arrived on monday => says: 23 guests arrived on Mon 21 Dec. …: 101, 9:00 pm, 2 people …: 105, 7:15 pm, 1 person …: 106, 8:30 pm, 1 person …: 107, 8:30 pm, 2 people …: 110, 9:00 pm, 2 people …: 115, 5:45 pm, 3 people …: 117, 7:30 pm, 4 people …: 119, 3:00 pm, 2 people +15
    who arrived last week => says: 116 guests arrived from Mon 14 Dec to Sun 20 Dec. …: 101, Fri 18 Dec, 5:00 pm, 2 people …: 102, Fri 18 Dec, 3:45 pm, 2 people …: 103, Thu 17 Dec, 7:45 pm, 2 people …: 104, Fri 18 Dec, 7:45 pm, 2 people …: 105, Thu 17 Dec, 8:30 pm, 2 people …: 106, Sat 19 Dec, 9:00 pm, 2 people …: 106, Mon 14 Dec, 7:15 pm, 2 people …: 107, Sun 20 Dec, 3:15 pm, 2 people +52
    who comes from 10 to 8 january => says: The last day must come after the first one.
    next arrival => says: Mei Tanaka arrives at 1:00 pm, room 215. Priya Nair: 118, 1:30 pm Jonah Whitlock: 205, 2:00 pm Hannah Boyd: 126, 3:00 pm Lucas Ferreira: 220 …
    who arrived yesterday => says: 12 guests arrived yesterday. …: 104, 7:00 pm, 3 people …: 111, 4:15 pm, 2 people …: 113, 7:30 pm, 3 people Daniel Reyes: 118, 8:30 pm, 1 person …: 119, 3:00 pm, 1 person …: 120, 8:15 pm, 4 people Tomas Lindqvist: 209, 6:00 pm, 1 person …: 212, 8:00 pm, 2 people +4
    who arrives at the airport => lost: I did not understand that. Try it in other words, for example like this.
    who arrives today and wants breakfast => lost: I did not understand that. Try it in other words, for example like this.
  `)).toEqual([])
})

test('leaving', () => {
  expect(wrong(`
    who leaves today => says: 5 bookings leave today. 2 still have to pay. Amara Okafor: 103, $18.00 to pay Nora Pelletier: 116 Yusuf Demir: 124 Clara Voss: 203 Ben Achter: 218, $112.00 to pay
    departures today => says: 5 bookings leave today. 2 still have to pay. Amara Okafor: 103, $18.00 to pay Nora Pelletier: 116 Yusuf Demir: 124 Clara Voss: 203 Ben Achter: 218, $112.00 to pay
    who is leaving tomorrow => says: 7 bookings leave tomorrow. …: 101, Fri 25 Dec, $402.00 to pay …: 112, Fri 25 Dec, $12.00 to pay …: 127, Fri 25 Dec …: 128, Fri 25 Dec, $284.00 to pay …: 206, Fri 25 Dec, $34.00 to pay …: 213, Fri 25 Dec Jonah Whitlock: 205, Fri 25 Dec, $98.00 to pay
    who checks out on sunday => says: 16 bookings leave on Sun 27 Dec. …: 123, Sun 27 Dec, $10.00 to pay …: 201, Sun 27 Dec Tomas Lindqvist: 209, Sun 27 Dec, $36.00 to pay …: 211, Sun 27 Dec, $15.00 to pay …: 222, Sun 27 Dec, $31.00 to pay …: 225, Sun 27 Dec …: 103, Sun 27 Dec, $129.00 to pay …: 104, Sun 27 Dec, $129.00 to pay +8
    when does elena leave => says: Elena Ruiz leaves on Sat 26 Dec. The stay is 4 nights, from Tue 22 Dec to Sat 26 Dec.
    when does elena check out => says: Elena Ruiz leaves on Sat 26 Dec. The stay is 4 nights, from Tue 22 Dec to Sat 26 Dec.
    has nora left => says: No. Nora Pelletier is in 116 until Thu 24 Dec, 3 people. Everything is paid.
    who left on monday => says: 17 guests left on Mon 21 Dec. …: 107 …: 108 …: 109 …: 114 …: 115 …: 119 …: 120 …: 124 +9
    who left yesterday => says: 8 guests left yesterday. …: 106 …: 113 …: 117 …: 119 …: 212 …: 217 …: 219 …: 223
  `)).toEqual([])
})

test('staying', () => {
  expect(wrong(`
    who is staying => says: 65 people in 34 bookings are here now. …: 101, until Fri 25 Dec Amara Okafor: 103, until Thu 24 Dec …: 107, until Sat 26 Dec …: 108, until Mon 28 Dec Elena Ruiz: 109, until Sat 26 Dec …: 111, until Sat 26 Dec …: 112, until Fri 25 Dec …: 113, until Tue 29 Dec +26
    who is here => says: 65 people in 34 bookings are here now. …: 101, until Fri 25 Dec Amara Okafor: 103, until Thu 24 Dec …: 107, until Sat 26 Dec …: 108, until Mon 28 Dec Elena Ruiz: 109, until Sat 26 Dec …: 111, until Sat 26 Dec …: 112, until Fri 25 Dec …: 113, until Tue 29 Dec +26
    who is in house => says: 65 people in 34 bookings are here now. …: 101, until Fri 25 Dec Amara Okafor: 103, until Thu 24 Dec …: 107, until Sat 26 Dec …: 108, until Mon 28 Dec Elena Ruiz: 109, until Sat 26 Dec …: 111, until Sat 26 Dec …: 112, until Fri 25 Dec …: 113, until Tue 29 Dec +26
    how many guests are here => says: 65 people in 34 bookings are here now. …: 101, until Fri 25 Dec Amara Okafor: 103, until Thu 24 Dec …: 107, until Sat 26 Dec …: 108, until Mon 28 Dec Elena Ruiz: 109, until Sat 26 Dec …: 111, until Sat 26 Dec …: 112, until Fri 25 Dec …: 113, until Tue 29 Dec +26
    how many people are in the hotel => says: 65 people in 34 bookings are here now. …: 101, until Fri 25 Dec Amara Okafor: 103, until Thu 24 Dec …: 107, until Sat 26 Dec …: 108, until Mon 28 Dec Elena Ruiz: 109, until Sat 26 Dec …: 111, until Sat 26 Dec …: 112, until Fri 25 Dec …: 113, until Tue 29 Dec +26
    guest list => says: 65 people in 34 bookings are here now. …: 101, until Fri 25 Dec Amara Okafor: 103, until Thu 24 Dec …: 107, until Sat 26 Dec …: 108, until Mon 28 Dec Elena Ruiz: 109, until Sat 26 Dec …: 111, until Sat 26 Dec …: 112, until Fri 25 Dec …: 113, until Tue 29 Dec +26
    who is on floor 2 => says: 26 people in 15 rooms on floor 2. …: 201, until Sun 27 Dec …: 202, until Mon 28 Dec Clara Voss: 203, until Thu 24 Dec …: 206, until Fri 25 Dec …: 208, until Mon 28 Dec Tomas Lindqvist: 209, until Sun 27 Dec …: 211, until Sun 27 Dec …: 212, until Mon 28 Dec +7
    who is in 109 => says: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    who was in 109 on monday => says: Nobody on Mon 21 Dec.
    who is in 118 => says: Priya Nair gets 118 from Thu 24 Dec to Sun 27 Dec.
    who comes next to 109 => says: … comes on Mon 28 Dec, 2 people, until Wed 30 Dec.
    who sleeps in 204 tonight => says: Nobody. 204 is free and clean.
    which room is elena in => says: Elena Ruiz is in 109, King, floor 1.
    where is elena => says: Elena Ruiz is in 109, King, floor 1.
    what room does callum have => says: Callum Reid has no room yet. They booked King from Fri 25 Dec.
    which floor is tomas on => says: Tomas Lindqvist is in 209, King, floor 2.
    who was in 109 yesterday => says: Elena Ruiz, from Tue 22 Dec to Sat 26 Dec.
    who had 109 last night => says: Elena Ruiz, from Tue 22 Dec to Sat 26 Dec.
    was anybody in 104 yesterday => says: …, from Wed 23 Dec to Thu 24 Dec.
    who stayed here on monday => says: 79 people in 43 bookings stayed here on Mon 21 Dec. …: 101, until Fri 25 Dec …: Left on Tue 22 Dec …: Left on Tue 22 Dec …: Left on Wed 23 Dec …: 107, until Sat 26 Dec …: Left on Thu 24 Dec …: Left on Tue 22 Dec …: Left on Tue 22 Dec +35
    who is on the first floor => says: 39 people in 19 rooms on floor 1. …: 101, until Fri 25 Dec Amara Okafor: 103, until Thu 24 Dec …: 107, until Sat 26 Dec …: 108, until Mon 28 Dec Elena Ruiz: 109, until Sat 26 Dec …: 111, until Sat 26 Dec …: 112, until Fri 25 Dec …: 113, until Tue 29 Dec +11
    who is on the second floor => says: 26 people in 15 rooms on floor 2. …: 201, until Sun 27 Dec …: 202, until Mon 28 Dec Clara Voss: 203, until Thu 24 Dec …: 206, until Fri 25 Dec …: 208, until Mon 28 Dec Tomas Lindqvist: 209, until Sun 27 Dec …: 211, until Sun 27 Dec …: 212, until Mon 28 Dec +7
    guests on floor 2 => says: 26 people in 15 rooms on floor 2. …: 201, until Sun 27 Dec …: 202, until Mon 28 Dec Clara Voss: 203, until Thu 24 Dec …: 206, until Fri 25 Dec …: 208, until Mon 28 Dec Tomas Lindqvist: 209, until Sun 27 Dec …: 211, until Sun 27 Dec …: 212, until Mon 28 Dec +7
    who has 109 next => says: … comes on Mon 28 Dec, 2 people, until Wed 30 Dec.
    who comes into 109 next => says: … comes on Mon 28 Dec, 2 people, until Wed 30 Dec.
    who gets 109 after elena => says: … comes on Mon 28 Dec, 2 people, until Wed 30 Dec.
  `)).toEqual([])
})

test('late', () => {
  expect(wrong(`
    who is late => says: Nobody is late.
    is anybody late => says: Nobody is late.
    will everybody get a room in time => says: 1 guest would have to wait. Mei Tanaka: 215, here at 1:00 pm, ready at 1:30 pm
    who has to wait => says: 1 guest would have to wait. Mei Tanaka: 215, here at 1:00 pm, ready at 1:30 pm
  `)).toEqual([])
})

test('is everybody here, gone, done', () => {
  expect(wrong(`
    everyone paid? => says: Not yet. 19 guests owe $4,545.00 together. Ben Achter: 218, $112.00, leaves today Amara Okafor: 103, $18.00, leaves today …: 101, $402.00, leaves tomorrow …: 128, $284.00, leaves tomorrow …: 206, $34.00, leaves tomorrow …: 112, $12.00, leaves tomorrow …: 107, $407.00, leaves on Sat 26 Dec …: 219, $362.00, leaves on Sat 26 Dec +11
    has everyone paid => says: Not yet. 19 guests owe $4,545.00 together. Ben Achter: 218, $112.00, leaves today Amara Okafor: 103, $18.00, leaves today …: 101, $402.00, leaves tomorrow …: 128, $284.00, leaves tomorrow …: 206, $34.00, leaves tomorrow …: 112, $12.00, leaves tomorrow …: 107, $407.00, leaves on Sat 26 Dec …: 219, $362.00, leaves on Sat 26 Dec +11
    have all guests paid => says: Not yet. 19 guests owe $4,545.00 together. Ben Achter: 218, $112.00, leaves today Amara Okafor: 103, $18.00, leaves today …: 101, $402.00, leaves tomorrow …: 128, $284.00, leaves tomorrow …: 206, $34.00, leaves tomorrow …: 112, $12.00, leaves tomorrow …: 107, $407.00, leaves on Sat 26 Dec …: 219, $362.00, leaves on Sat 26 Dec +11
    everybody here? => says: 8 bookings still have to arrive today. Mei Tanaka: 215, 1:00 pm Priya Nair: 118, 1:30 pm Jonah Whitlock: 205, 2:00 pm Hannah Boyd: 126, 3:00 pm …
    has everybody arrived => says: 8 bookings still have to arrive today. Mei Tanaka: 215, 1:00 pm Priya Nair: 118, 1:30 pm Jonah Whitlock: 205, 2:00 pm Hannah Boyd: 126, 3:00 pm …
    who has not arrived yet => says: 8 bookings still have to arrive today. Mei Tanaka: 215, 1:00 pm Priya Nair: 118, 1:30 pm Jonah Whitlock: 205, 2:00 pm Hannah Boyd: 126, 3:00 pm …
    who did not come => says: Nobody yet. 8 bookings are still to come today. Mei Tanaka: 215, 1:00 pm Priya Nair: 118, 1:30 pm Jonah Whitlock: 205, 2:00 pm Hannah Boyd: 126, 3:00 pm Lucas Ferreira: 220, 4:30 pm Omar Haddad: 227, 5:00 pm Greta Holm: 116, 6:00 pm Samuel Osei: 203, 7:30 pm
    has everyone left => says: 5 bookings still have to leave today. Amara Okafor: 103 Nora Pelletier: 116 Yusuf Demir: 124 Clara Voss: 203 Ben Achter: 218
    is everyone gone => says: 5 bookings still have to leave today. Amara Okafor: 103 Nora Pelletier: 116 Yusuf Demir: 124 Clara Voss: 203 Ben Achter: 218
    who has not left => says: 5 bookings still have to leave today. Amara Okafor: 103 Nora Pelletier: 116 Yusuf Demir: 124 Clara Voss: 203 Ben Achter: 218
    who left => says: 13 guests have left today. 5 bookings are still to leave. …: 104 …: 110 Daniel Reyes: 118 Ingrid Moe: 126 Paul Castell: 205 …: 210 Rosa Lindgren: 215 …: 216 +5
    who left today => says: 13 guests have left today. 5 bookings are still to leave. …: 104 …: 110 Daniel Reyes: 118 Ingrid Moe: 126 Paul Castell: 205 …: 210 Rosa Lindgren: 215 …: 216 +5
    who has checked out today => says: 13 guests have left today. 5 bookings are still to leave. …: 104 …: 110 Daniel Reyes: 118 Ingrid Moe: 126 Paul Castell: 205 …: 210 Rosa Lindgren: 215 …: 216 +5
    who is gone => says: 13 guests have left today. 5 bookings are still to leave. …: 104 …: 110 Daniel Reyes: 118 Ingrid Moe: 126 Paul Castell: 205 …: 210 Rosa Lindgren: 215 …: 216 +5
    is priya late => says: No. Priya Nair is expected today at 1:30 pm.
    is elena late => says: No. Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
  `)).toEqual([])
})

test('money', () => {
  expect(wrong(`
    who owes money => says: 19 guests owe $4,545.00 together. Ben Achter: 218, $112.00, leaves today Amara Okafor: 103, $18.00, leaves today …: 101, $402.00, leaves tomorrow …: 128, $284.00, leaves tomorrow …: 206, $34.00, leaves tomorrow …: 112, $12.00, leaves tomorrow …: 107, $407.00, leaves on Sat 26 Dec …: 219, $362.00, leaves on Sat 26 Dec +11
    who still has to pay => says: 19 guests owe $4,545.00 together. Ben Achter: 218, $112.00, leaves today Amara Okafor: 103, $18.00, leaves today …: 101, $402.00, leaves tomorrow …: 128, $284.00, leaves tomorrow …: 206, $34.00, leaves tomorrow …: 112, $12.00, leaves tomorrow …: 107, $407.00, leaves on Sat 26 Dec …: 219, $362.00, leaves on Sat 26 Dec +11
    who has not paid => says: 19 guests owe $4,545.00 together. Ben Achter: 218, $112.00, leaves today Amara Okafor: 103, $18.00, leaves today …: 101, $402.00, leaves tomorrow …: 128, $284.00, leaves tomorrow …: 206, $34.00, leaves tomorrow …: 112, $12.00, leaves tomorrow …: 107, $407.00, leaves on Sat 26 Dec …: 219, $362.00, leaves on Sat 26 Dec +11
    who has paid => says: 15 of 34 guests who are here have paid everything. $4,545.00 is still open. …: 113, until Tue 29 Dec …: 115, until Sat 26 Dec Nora Pelletier: 116, until Thu 24 Dec …: 119, until Tue 29 Dec …: 121, until Mon 28 Dec Yusuf Demir: 124, until Thu 24 Dec …: 125, until Mon 28 Dec …: 127, until Fri 25 Dec +7
    how much does elena owe => says: Elena Ruiz owes $214.00. The bill is $407.00, and $193.00 is paid. Paid by card: $193.00, Tue 22 Dec
    how much has elena paid => says: Elena Ruiz owes $214.00. The bill is $407.00, and $193.00 is paid. Paid by card: $193.00, Tue 22 Dec
    what does ben owe => says: Ben Achter owes $112.00. The bill is $448.00, and $336.00 is paid. Paid by card: $336.00, Sun 20 Dec
    has amara paid => says: Not everything. Amara Okafor owes $18.00. The bill is $242.00, and $224.00 is paid. Paid by card: $224.00, Tue 22 Dec Minibar: $18.00, Tue 22 Dec
    is the bill of nora paid => says: Yes. Nora Pelletier has paid everything, $224.00. Paid by card: $224.00, Tue 22 Dec
    show me elena's bill => opens: Elena Ruiz owes $214.00. The bill is $407.00, and $193.00 is paid. Paid by card: $193.00, Tue 22 Dec
    bill of 109 => says: Elena Ruiz owes $214.00. The bill is $407.00, and $193.00 is paid. Paid by card: $193.00, Tue 22 Dec
    who paid today => says: 14 payments today, $3,580.00 together. Sofia Marin: $268.00, paid by card Rosa Lindgren: $224.00, paid by card …: $133.00, paid by card …: $535.00, paid by card Aidan Burke: $336.00, paid by card …: $98.00, deposit by card Paul Castell: $392.00, paid in cash Daniel Reyes: $112.00, paid by card +6
    is everything paid for elena => says: Not everything. Elena Ruiz owes $214.00. The bill is $407.00, and $193.00 is paid. Paid by card: $193.00, Tue 22 Dec
    who pays => says: 19 guests owe $4,545.00 together. Ben Achter: 218, $112.00, leaves today Amara Okafor: 103, $18.00, leaves today …: 101, $402.00, leaves tomorrow …: 128, $284.00, leaves tomorrow …: 206, $34.00, leaves tomorrow …: 112, $12.00, leaves tomorrow …: 107, $407.00, leaves on Sat 26 Dec …: 219, $362.00, leaves on Sat 26 Dec +11
    who still pays => says: 19 guests owe $4,545.00 together. Ben Achter: 218, $112.00, leaves today Amara Okafor: 103, $18.00, leaves today …: 101, $402.00, leaves tomorrow …: 128, $284.00, leaves tomorrow …: 206, $34.00, leaves tomorrow …: 112, $12.00, leaves tomorrow …: 107, $407.00, leaves on Sat 26 Dec …: 219, $362.00, leaves on Sat 26 Dec +11
  `)).toEqual([])
})

test('one guest', () => {
  expect(wrong(`
    show elena => opens: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    elena => opens: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    elena ruiz => opens: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    109 => opens: Elena Ruiz is in 109 until Sat 26 Dec. … comes on Mon 28 Dec.
    booking {Elena Ruiz} => opens: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    {Elena Ruiz} => opens: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    what do you know about elena => says: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    tell me about elena => says: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    notes about elena => says: 1 note for Elena Ruiz. Third stay with us. Likes breakfast early.: Lena Ortiz, Tue 22 Dec
    what did elena ask for => says: Elena Ruiz wrote: "The air conditioning in my room stopped again. Can someone help?"
    elena's phone number => says: Elena Ruiz: +1 555 0159
    what is the email of priya => says: Priya Nair: priya.nair@example.com
    how can i reach samuel => says: Samuel Osei: +1 555 0131, samuel.osei@example.com
    how many nights does elena stay => says: Elena Ruiz leaves on Sat 26 Dec. The stay is 4 nights, from Tue 22 Dec to Sat 26 Dec.
    how long is elena staying => says: Elena Ruiz leaves on Sat 26 Dec. The stay is 4 nights, from Tue 22 Dec to Sat 26 Dec.
    how many people are in 109 => says: Elena Ruiz: 2 people.
    how did elena book => says: Elena Ruiz booked on the hotel website.
    who booked through expedia => says: 77 bookings from Expedia are here or still to come. …: 121, until Mon 28 Dec …: 123, until Sun 27 Dec …: 112, until Fri 25 Dec Nora Pelletier: 116, until Thu 24 Dec …: 217, until Mon 28 Dec …: 105, Fri 25 Dec to Tue 29 Dec Callum Reid: No room yet, Fri 25 Dec to Sun 27 Dec …: 107, Sat 26 Dec to Sun 27 Dec +52
    where did priya book => says: Priya Nair booked through Booking.com.
    has elena been here before => says: I know of no stay before this one.
    {Hannah Boyd} => opens: Hannah Boyd arrives today at 3:00 pm, 2 nights, 2 people, room 126. $113.00 still to pay.
    9999 => says: There is no booking 9999 here, and no room 9999.
    bookings from airbnb => says: No booking from Airbnb is here or still to come.
    is there a guest called hannah => says: Hannah Boyd arrives today at 3:00 pm, 2 nights, 2 people, room 126. $113.00 still to pay.
    has anybody seen hannah's id => says: Nobody has seen the ID of Hannah Boyd yet.
    elena and tomas => lost: I did not understand that. Try it in other words, for example like this.
  `)).toEqual([])
})

test('rooms, IDs and what is missing', () => {
  expect(wrong(`
    who has no room => chooses: 2 bookings need a room. Callum Reid: King, Fri 25 Dec to Sun 27 Dec Nadia Petrov: Two queens, Sat 26 Dec to Mon 28 Dec [Give them rooms]
    which bookings have no room => chooses: 2 bookings need a room. Callum Reid: King, Fri 25 Dec to Sun 27 Dec Nadia Petrov: Two queens, Sat 26 Dec to Mon 28 Dec [Give them rooms]
    unassigned bookings => chooses: 2 bookings need a room. Callum Reid: King, Fri 25 Dec to Sun 27 Dec Nadia Petrov: Two queens, Sat 26 Dec to Mon 28 Dec [Give them rooms]
    who needs a room => chooses: 2 bookings need a room. Callum Reid: King, Fri 25 Dec to Sun 27 Dec Nadia Petrov: Two queens, Sat 26 Dec to Mon 28 Dec [Give them rooms]
    show hannah's booking => opens: Hannah Boyd arrives today at 3:00 pm, 2 nights, 2 people, room 126. $113.00 still to pay.
    find hugo => chooses: Which guest do you mean? With the last name it is quicker. […: 223, Tue 5 Jan to Thu 7 Jan] […: 228, Wed 13 Jan to Fri 15 Jan] […: 216, Mon 18 Jan to Tue 19 Jan] […: 213, Tue 19 Jan to Wed 20 Jan]…
    who is hugo => chooses: Which guest do you mean? With the last name it is quicker. […: 223, Tue 5 Jan to Thu 7 Jan] […: 228, Wed 13 Jan to Fri 15 Jan] […: 216, Mon 18 Jan to Tue 19 Jan] […: 213, Tue 19 Jan to Wed 20 Jan]…
    is there a guest called smith => lost: I cannot find anybody called Smith.
    john smith => lost: I cannot find anybody called John Smith.
    do we have a mr ruiz => says: Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    did elena check in => says: Yes. Elena Ruiz is in 109 until Sat 26 Dec, 2 people. $214.00 still to pay.
    when did elena check in => says: Elena Ruiz arrived on Tue 22 Dec at 4:00 pm.
    is elena's id checked => says: Somebody has seen the ID of Elena Ruiz.
    whose id is missing => says: Nobody has seen the ID of 8 guests who arrive today. Mei Tanaka: 215, Thu 24 Dec to Mon 28 Dec Priya Nair: 118, Thu 24 Dec to Sun 27 Dec Jonah …
    is 118 ready for priya => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    when is priya's room ready => says: Amira is cleaning 118, ready at 11:40 am.
    is priya's room ready => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    what is missing for priya => says: Before check-in: room 118 is ready at 11:40 am and nobody has seen their ID. $370.00 to pay, now or on leaving.
    can priya check in => says: Not yet. Amira is cleaning 118, ready at 11:40 am.
    why can priya not check in => says: Before check-in: room 118 is ready at 11:40 am and nobody has seen their ID. $370.00 to pay, now or on leaving.
  `)).toEqual([])
})

test('what is over', () => {
  expect(wrong(`
    who was in 109 => says: …, from Wed 16 Dec to Mon 21 Dec.
    who was in 109 before => says: …, from Wed 16 Dec to Mon 21 Dec.
    who had 109 last => says: …, from Wed 16 Dec to Mon 21 Dec.
    who was the last guest in 215 => says: Rosa Lindgren, from Tue 22 Dec to Thu 24 Dec.
    who was in 104 => says: …, from Wed 23 Dec to Thu 24 Dec.
    who slept in 110 => says: …, from Mon 21 Dec to Thu 24 Dec.
    who was in 122 => says: …, from Mon 14 Dec to Sat 19 Dec.
    who left 118 => says: Daniel Reyes, from Wed 23 Dec to Thu 24 Dec.
    who moved in today => says: Nobody has arrived today yet. 8 bookings are still to come. Mei Tanaka: 215, 1:00 pm, 3 people Priya Nair: 118, 1:30 pm, 2 people Jonah …
    who moved out today => says: 13 guests have left today. 5 bookings are still to leave. …: 104 …: 110 Daniel Reyes: 118 Ingrid Moe: 126 Paul Castell: 205 …: 210 Rosa Lindgren: 215 …: 216 +5
    who moved out yesterday => says: 8 guests left yesterday. …: 106 …: 113 …: 117 …: 119 …: 212 …: 217 …: 219 …: 223
    who moved in yesterday => says: 12 guests arrived yesterday. …: 104, 7:00 pm, 3 people …: 111, 4:15 pm, 2 people …: 113, 7:30 pm, 3 people Daniel Reyes: 118, 8:30 pm, 1 person …: 119, 3:00 pm, 1 person …: 120, 8:15 pm, 4 people Tomas Lindqvist: 209, 6:00 pm, 1 person …: 212, 8:00 pm, 2 people +4
    has everyone moved in => says: 8 bookings still have to arrive today. Mei Tanaka: 215, 1:00 pm Priya Nair: 118, 1:30 pm Jonah Whitlock: 205, 2:00 pm Hannah Boyd: 126, 3:00 pm …
    who left last week => says: 121 guests left from Mon 14 Dec to Sun 20 Dec. …: 101, Sun 20 Dec …: 101, Thu 17 Dec …: 102, Wed 16 Dec …: 103, Sun 20 Dec …: 103, Wed 16 Dec …: 104, Sun 20 Dec …: 104, Thu 17 Dec …: 105, Sun 20 Dec +52
    has everybody moved out => says: 5 bookings still have to leave today. Amara Okafor: 103 Nora Pelletier: 116 Yusuf Demir: 124 Clara Voss: 203 Ben Achter: 218
    move everyone from floor 1 to floor 2 => lost: That is too much at once. Say who or which room you mean.
    cancel all bookings => lost: That is too much at once. Say who or which room you mean.
    cancel all bookings from expedia => lost: That is too much at once. Say who or which room you mean.
    who checked out today => says: 13 guests have left today. 5 bookings are still to leave. …: 104 …: 110 Daniel Reyes: 118 Ingrid Moe: 126 Paul Castell: 205 …: 210 Rosa Lindgren: 215 …: 216 +5
    who checked in today => says: Nobody has arrived today yet. 8 bookings are still to come. Mei Tanaka: 215, 1:00 pm, 3 people Priya Nair: 118, 1:30 pm, 2 people Jonah …
    who came today => says: Nobody has arrived today yet. 8 bookings are still to come. Mei Tanaka: 215, 1:00 pm, 3 people Priya Nair: 118, 1:30 pm, 2 people Jonah …
  `)).toEqual([])
})

test('coming and leaving, in few words and as a question', () => {
  expect(wrong(`
    does nora leave today => says: Yes. Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    does elena stay tonight => says: Yes. Elena Ruiz is in 109 until Sat 26 Dec, 2 people.
    does priya come today => says: Yes. Priya Nair arrives today at 1:30 pm for 3 nights.
    does priya arrive today => says: Yes. Priya Nair arrives today at 1:30 pm for 3 nights.
    does nadia come tomorrow => says: No. Nadia Petrov arrives on Sat 26 Dec at 3:00 pm for 2 nights.
    does elena leave tomorrow => says: No. Elena Ruiz leaves on Sat 26 Dec. The stay is 4 nights, from Tue 22 Dec to Sat 26 Dec.
    does nora have to leave => says: Yes. Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    will nora leave today => says: Yes. Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    is nora leaving today => says: Yes. Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    is nora leaving => says: Yes. Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    is elena leaving tomorrow => says: No. Elena Ruiz leaves on Sat 26 Dec. The stay is 4 nights, from Tue 22 Dec to Sat 26 Dec.
    when does 116 leave => says: Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    when does 116 arrive => says: Greta Holm arrives today at 6:00 pm for 2 nights.
    when did elena arrive => says: Elena Ruiz arrived on Tue 22 Dec at 4:00 pm.
    when did 116 arrive => says: Nora Pelletier arrived on Tue 22 Dec at 3:30 pm.
    is elena here tomorrow => says: Yes. Elena Ruiz is in 109 until Sat 26 Dec, 2 people.
    is elena here on sunday => says: No. Elena Ruiz is in 109 until Sat 26 Dec, 2 people.
    will elena be here on friday => says: Yes. Elena Ruiz is in 109 until Sat 26 Dec, 2 people.
    does greta come today => says: Yes. Greta Holm arrives today at 6:00 pm for 2 nights.
    does edith come tomorrow => chooses: Which guest do you mean? With the last name it is quicker. […: 120, Sat 26 Dec to Wed 30 Dec] […: 126, Sat 26 Dec to Thu 31 Dec] […: 109, Wed 30 Dec to Fri 1 Jan] […: 106, Sat 2 Jan to Mon 4 Jan]
    is hannah expected today => says: Yes. Hannah Boyd arrives today at 3:00 pm for 2 nights.
    does nora leave on friday => says: No. Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    does nora leave on thursday => says: Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    is priya coming => says: Yes. Priya Nair arrives today at 1:30 pm for 3 nights.
    is priya coming on friday => says: No. Priya Nair arrives today at 1:30 pm for 3 nights.
    is nadia arriving on saturday => says: Yes. Nadia Petrov arrives on Sat 26 Dec at 3:00 pm for 2 nights.
    does the guest in 116 leave today => says: Yes. Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    does 116 leave today => says: Yes. Nora Pelletier leaves today by 12:00 pm. The stay is 2 nights, from Tue 22 Dec to Thu 24 Dec.
    does nora leave on 32 december => says: There is no 32 December.
    nora leaves => offers: Check out Nora Pelletier from 116
    elena leaves => chooses: Elena Ruiz still has $214.00 to pay. [Record $214.00 by card and check out] [Record $214.00 in cash and check out]
    clara departs => offers: Check out Clara Voss from 203
    priya arrives => chooses: Room 118 is ready at 11:40 am. [Give them 204] [Give them 110] [They wait for 118]
    priya checks in => chooses: Room 118 is ready at 11:40 am. [Give them 204] [Give them 110] [They wait for 118]
    priya and hannah check in => says: Room 118 is ready at 11:40 am. Room 126 is ready at 11:45 am.
    nora goes => offers: Check out Nora Pelletier from 116
    nora leaves now => offers: Check out Nora Pelletier from 116
    priya comes now => chooses: Room 118 is ready at 11:40 am. [Give them 204] [Give them 110] [They wait for 118]
    priya is coming now => chooses: Room 118 is ready at 11:40 am. [Give them 204] [Give them 110] [They wait for 118]
    nora checks out => offers: Check out Nora Pelletier from 116
    nora and clara check out => offers: Check out Nora Pelletier from 116; Check out Clara Voss from 203
    ben and nora leave => chooses: Ben Achter still has $112.00 to pay. [Record $112.00 by card and check out] [Record $112.00 in cash and check out] [Only Nora Pelletier]
    nadia arrives => chooses: Nadia Petrov arrives on Sat 26 Dec, not today. [Arrive today, 2 nights, in 204] [Arrive today, 2 nights] [Arrive today, 4 nights, in 204, $241.00 more]
    nadia arrives tomorrow => asks: Change Nadia Petrov's dates: Fri 25 Dec to Mon 28 Dec, adds $129.00 / Nadia still leaves on Mon 28 Dec.
    priya leaves => chooses: Priya Nair is not staying right now. [Give them 204] [Give them 110] [They wait for 118]
    the guest in 116 leaves => offers: Check out Nora Pelletier from 116
    bring back elena => lost: I cannot find that among the last changes. The record shows everything.
    bring back nora => lost: I cannot find that among the last changes. The record shows everything.
    bring elena back => lost: I cannot find that among the last changes. The record shows everything.
    give 118 to elena => chooses: 118 is taken by Priya Nair from Thu 24 Dec. It should be ready at 11:40 am. [210 instead] [110 instead] [207 instead]
    give 124 to priya => chooses: 124 is taken by … from Fri 25 Dec. [… gets room 110, Priya Nair gets room 124] [… gets room 207, Priya Nair gets room 124] [204 instead]
    nora leaves soon => lost: I do things right away and not later. Should I do it now? [Check out Nora Pelletier from 116]
    if nora leaves => lost: I do things right away and cannot wait for something to happen. Should I do it now? [Check out Nora Pelletier from 116]
    when nora leaves => lost: I understood "nora leaves", but not "when". So I did nothing.
    what did elena write => says: Elena Ruiz wrote: "The air conditioning in my room stopped again. Can someone help?"
    what did you write to elena => says: Nobody has written to Elena Ruiz yet.
    what did we write to samuel => says: Nobody has written to Samuel Osei yet.
    has elena written => says: Elena Ruiz wrote: "The air conditioning in my room stopped again. Can someone help?"
    write to samuel => chooses: What should I write to Samuel? [An answer to their message] [The room is ready] [When the door locks]
  `)).toEqual([])
})

test('addresses and numbers that are not right', () => {
  expect(wrong(`
    elena's phone is 4111 1111 1111 1111 => says: Do not write card numbers here.
    elena's phone number is 0171 4443322 / 0172 4443323 => says: Enter one phone number.
    elena's phone is 0171 4443322 and 0172 4443323 => lost: One after the other, please. I can do only one of these at a time. [Change the contact details of Elena Ruiz: phone 0171 4443322] [0172 4443323]
    elena's phone is 12345678901234567890 => says: That phone number is too long.
    elena's new number is 011 49 1512 3456789 => does: Change the contact details of Elena Ruiz: phone 011 49 1512 3456789
    elena's phone is 0049 711/1234567 => does: Change the contact details of Elena Ruiz: phone 0049 711/1234567
    elena's email is ana@gmail,com => says: Did you mean ana@gmail.com?
    elena's email is ana@gmail => says: The part after the @ is incomplete, for example hotel.com.
    book Ann Lee ann@x.com tonight king => drafts: How many people? [1 person] [2 people]
    book Ann Lee, 0049 711/1234567, tonight king => drafts: How many people? [1 person] [2 people]
    book Ann Lee tonight king 2 people, +49 171 4443322, ann@lee.com => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00 / Email ann@lee.com, phone +49 171 4443322.
    book Ann Lee tonight king ann@gmail,com => drafts: Did you mean ann@gmail.com?
    book Ann Lee tonight king 0171 4443322 / 0172 4443323 => drafts: Enter one phone number.
    book Ann Lee tonight king 2 people 4111 1111 1111 1111 => drafts: Do not write card numbers here.
    note for elena: her phone is 4111 1111 1111 1111 => says: Do not write card numbers here.
    rename elena to Elena Ruiz-Lopez => does: Change Elena Ruiz to Elena Ruiz-Lopez
    change elena's name to Ann 0171 4443322 => lost: I did not understand that. Try it in other words, for example like this.
    add Tom Reed to the team tom@reed.com => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
    add Tom Reed as cleaner, tom@reed.com, 0171 4443322 => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
    add a new cleaner called Tom Reed, tom@reed.com => says: Only a person can add a colleague, so I leave that to you. It takes a moment in the settings.
    change the currency to euros => says: The currency cannot change once there are bookings.
    add rooms 10-11 => chooses: Which room type are they? [King: Sleeps 2] [Two queens: Sleeps 4] [Corner king: Sleeps 3]
  `)).toEqual([])
})
