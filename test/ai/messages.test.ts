// Orders to write to guests. Every message waits for a yes. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { wrong } from './kit'

test('one guest', () => {
  expect(wrong(`
    tell elena that her taxi is here => asks: Send to Elena Ruiz: "Hello Elena. Your taxi is here."
    tell Elena her taxi is waiting outside => asks: Send to Elena Ruiz: "Hello Elena. Your taxi is waiting outside."
    tell elena breakfast is until 11 tomorrow => asks: Send to Elena Ruiz: "Hello Elena. Breakfast is until 11 tomorrow."
    tell elena to come to the front desk => asks: Send to Elena Ruiz: "Hello Elena. Please come to the front desk."
    tell elena we moved her to 110 => asks: Send to Elena Ruiz: "Hello Elena. We moved you to 110."
    write to priya that her room is ready => asks: Send to Priya Nair: "Hello Priya. Your room is ready." / 118 is not ready yet. It should be at 11:40 am.
    write to priya: your room is ready => asks: Send to Priya Nair: "Hello Priya. Your room is ready." / 118 is not ready yet. It should be at 11:40 am.
    message priya your room will be ready at 1 pm => asks: Send to Priya Nair: "Hello Priya. Your room will be ready at 1 pm."
    send priya a message => chooses: What should I write to Priya? [An answer to their message] [The room is ready] [When the door locks]
    send a message to priya => chooses: What should I write to Priya? [An answer to their message] [The room is ready] [When the door locks]
    send priya a message that her room is ready => asks: Send to Priya Nair: "Hello Priya. Your room is ready." / 118 is not ready yet. It should be at 11:40 am.
    let elena know the ac will be fixed at 3 => asks: Send to Elena Ruiz: "Hello Elena. The ac will be fixed at 3."
    let priya know that she can come at noon => asks: Send to Priya Nair: "Hello Priya. You can come at noon."
    ask elena if she needs anything => asks: Send to Elena Ruiz: "Hello Elena. Do you need anything?"
    ask elena when she wants to leave => asks: Send to Elena Ruiz: "Hello Elena. When do you want to leave?"
    ask hannah when she arrives => asks: Send to Hannah Boyd: "Hello Hannah. When do you arrive?"
    remind ben to pay => asks: Send to Ben Achter: "Hello Ben. There is still $112.00 to pay on your bill. Please pay at the front desk before you leave."
    remind amara about the bill => asks: Send to Amara Okafor: "Hello Amara. There is still $18.00 to pay on your bill. Please pay at the front desk before you leave."
    remind ben that he owes $112 => asks: Send to Ben Achter: "Hello Ben. You owe $112."
    text elena see you at 8 => asks: Send to Elena Ruiz: "Hello Elena. See you at 8."
    email callum that his room is confirmed => asks: Send to Callum Reid: "Hello Callum. Your room is confirmed."
    call elena => lost: I cannot do that myself, but I can keep it as a note for Elena Ruiz. [Write the note: Call elena]
    tell nobody => lost: I did not understand that. Try it in other words, for example like this.
    tell nils we look forward to seeing him => chooses: Which guest do you mean? With the last name it is quicker. […: 119, Tue 29 Dec to Thu 31 Dec] […: 218, Wed 30 Dec to Thu 31 Dec] […: 204, Thu 31 Dec to Mon 4 Jan] […: 207, Tue 5 Jan to Thu 7 Jan]
  `)).toEqual([])
})

test('what guests ask about most', () => {
  expect(wrong(`
    send mei the wifi code => asks: Send to Mei Tanaka: "Hello Mei. The wifi name is PresqueIsle and the password is on the key card."
    send elena the wifi password => asks: Send to Elena Ruiz: "Hello Elena. The wifi name is PresqueIsle and the password is on the key card."
    tell samuel the door code => asks: Send to Samuel Osei: "Hello Samuel. The front door locks at 10 pm. After that, ring the bell and the night desk opens it."
    send elena the breakfast times => asks: Send to Elena Ruiz: "Hello Elena. Breakfast is from 7 to 10 am in the restaurant."
  `)).toEqual([])
})

test('many guests', () => {
  expect(wrong(`
    write to everyone who leaves today => says: 5 guests get it. What should I write?
    tell all guests breakfast starts at 8 tomorrow => asks: Send to …: "Hello Tess. Breakfast starts at 8 tomorrow."; Send to Amara Okafor: "Hello Amara. Breakfast starts at 8 tomorrow."; Send to …: "Hello Yara. Breakfast starts at 8 tomorrow."; Send to …: "Hello Rosa.…
    write to everyone who leaves today that check-out is until 12 => asks: Send to Amara Okafor: "Hello Amara. Check-out is until 12."; Send to Nora Pelletier: "Hello Nora. Check-out is until 12."; Send to Yusuf Demir: "Hello Yusuf. Check-out is until 12."; Send to Clara Voss …
    tell everyone arriving tomorrow the wifi is new => asks: Send to …: "Hello Bruno. The wifi is new."; Send to Callum Reid: "Hello Callum. The wifi is new."; Send to …: "Hello Ivana. The wifi is new."; Send to …: "Hello Rosa. The wifi is new."; Send to …: "Hello Yara.…
    tell everyone the pool is closed => asks: Send to …: "Hello Tess. The pool is closed."; Send to Amara Okafor: "Hello Amara. The pool is closed."; Send to …: "Hello Yara. The pool is closed."; Send to …: "Hello Rosa. The pool is closed."; Send to Elena Ruiz: "Hello Elena.…
    tell all guests that breakfast is at 8 tomorrow => asks: Send to …: "Hello Tess. Breakfast is at 8 tomorrow."; Send to Amara Okafor: "Hello Amara. Breakfast is at 8 tomorrow."; Send to …: "Hello Yara. Breakfast is at 8 tomorrow."; Send to …: "Hello Rosa.…
    tell everyone who is here that the lift is broken => asks: Send to …: "Hello Tess. The lift is broken."; Send to Amara Okafor: "Hello Amara. The lift is broken."; Send to …: "Hello Yara. The lift is broken."; Send to …: "Hello Rosa. The lift is broken."; Send to Elena Ruiz: "Hello Elena.…
    message all guests who arrive tomorrow that check-in is from 4 pm => asks: Send to …: "Hello Bruno. Check-in is from 4 pm."; Send to Callum Reid: "Hello Callum. Check-in is from 4 pm."; Send to …: "Hello Ivana. Check-in is from 4 pm."; Send to …: "Hello Rosa.…
    remind everyone who owes money => asks: Send to Tess Thorne: "Hello Tess. There is still $402.00 to pay on your bill. Please pay at the front desk before you leave."; Send to Amara Okafor: "Hello Amara. There is still $18.00 to pay on your …
  `)).toEqual([])
})

test('answers', () => {
  expect(wrong(`
    answer priya => asks: Change Priya Nair's booking: arriving about 12:00 pm; Send to Priya Nair: "Hello Priya. Your room should be ready at 11:40 am, so 12:00 pm is fine."
    reply to priya => asks: Change Priya Nair's booking: arriving about 12:00 pm; Send to Priya Nair: "Hello Priya. Your room should be ready at 11:40 am, so 12:00 pm is fine."
    reply to samuel => asks: Send to Samuel Osei: "Hello Samuel. The front door locks at 10 pm. After that, ring the bell and the night desk opens it."
    answer samuel: the door code is 4711 => asks: Send to Samuel Osei: "Hello Samuel. The door code is 4711."
    reply to oscar => offers: Send to Oscar Doyle: "Hello Oscar. Thank you for your message. A colleague will answer you soon."; Mark the conversation with Oscar Doyle as waiting / This message tries to give orders to Guest AI. …
    reply to dana => asks: Send to Dana Wirth: "Hello Dana. For 4 people from Thursday 7 January to Saturday 9 January we have Two queens for $241.00 in total. Would you like us to book it? Until then, nothing is held for you."
    answer all messages => chooses: 5 people are waiting for an answer. Samuel Osei: WhatsApp Dana Wirth: Hotel website Oscar Doyle: Email Priya Nair: Booking.com Elena Ruiz: WhatsApp [Answer Samuel] [Answer Dana] [Answer Oscar] [Answer Priya]
    answer everyone => chooses: 5 people are waiting for an answer. Samuel Osei: WhatsApp Dana Wirth: Hotel website Oscar Doyle: Email Priya Nair: Booking.com Elena Ruiz: WhatsApp [Answer Samuel] [Answer Dana] [Answer Oscar] [Answer Priya]
  `)).toEqual([])
})

test('conversations that are done', () => {
  expect(wrong(`
    mark samuel as answered => does: Mark the conversation with Samuel Osei as done
    mark the conversation with dana as done => does: Mark the conversation with Dana Wirth as done
    close the conversation with oscar => does: Mark the conversation with Oscar Doyle as done
    samuel is done => lost: I cannot do that myself, but I can keep it as a note for Samuel Osei. [Write the note: Samuel is done]
    dana is done => lost: I did not understand that. Try it in other words, for example like this.
    reopen the conversation with oscar => says: That conversation is already open.
  `)).toEqual([])
})

test('to colleagues', () => {
  expect(wrong(`
    tell amira to clean 205 => says: Amira already has 205.
    tell joel to start with 220 => says: Joel already has 220.
    tell joel that 220 is urgent => says: I can only write to guests. Joel sees every room to clean on the housekeeping screen.
    tell amira hello => says: I can only write to guests. Amira sees every room to clean on the housekeeping screen.
  `)).toEqual([])
})

test('what should be told is only text', () => {
  expect(wrong(`
    tell elena no => asks: Send to Elena Ruiz: "Hello Elena. No."
    tell elena => chooses: What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    tell elena that she does not need to pay => asks: Send to Elena Ruiz: "Hello Elena. You do not need to pay."
    tell elena sorry about the noise and clean 205 next => offers: Send to Elena Ruiz: "Hello Elena. Sorry about the noise." / 205 is already next.
    tell elena sorry about the noise, and move her to 110 => offers: Send to Elena Ruiz: "Hello Elena. Sorry about the noise."; Move Elena Ruiz from 109 to 110
    tell elena "move to 110" => asks: Send to Elena Ruiz: "Hello Elena. Move to 110."
  `)).toEqual([])
})

test('kind words, bills and reminders', () => {
  expect(wrong(`
    apologise to elena for the noise => asks: Send to Elena Ruiz: "Hello Elena. We are sorry about the noise."
    thank elena for her patience => asks: Send to Elena Ruiz: "Hello Elena. Thank you for your patience."
    wish elena a merry christmas => asks: Send to Elena Ruiz: "Hello Elena. We wish you a merry christmas."
    invite elena to dinner => lost: I did not understand that. Try it in other words, for example like this.
    send tomas his bill => chooses: I cannot send a bill, but I can write what is still to pay. [Remind Tomas of $36.00]
    send amara a payment reminder => asks: Send to Amara Okafor: "Hello Amara. There is still $18.00 to pay on your bill. Please pay at the front desk before you leave."
  `)).toEqual([])
})

test('a text behind a colon is taken as it was typed', () => {
  expect(wrong(`
    message Tess: Tess, the room is ready => offers: Send to …: "Tess, the room is ready."
    message Elena: Elena, your car is here => asks: Send to Elena Ruiz: "Elena, your car is here."
    message Elena: Hi Elena, your car is here => asks: Send to Elena Ruiz: "Hi Elena, your car is here."
    message Elena: it leaks => asks: Send to Elena Ruiz: "Hello Elena. It leaks."
    message Elena: is leaking => asks: Send to Elena Ruiz: "Hello Elena. Is leaking."
    message Elena: the shower leaks and the lamp is broken => asks: Send to Elena Ruiz: "Hello Elena. The shower leaks and the lamp is broken."
    message Elena: when she arrives, give her the parcel => offers: Send to Elena Ruiz: "Hello Elena. When she arrives, give her the parcel."
    message Elena: show her the garden => asks: Send to Elena Ruiz: "Hello Elena. Show her the garden."
    message Elena: cancel Tomas, and close 104 => offers: Send to Elena Ruiz: "Hello Elena. Cancel Tomas, and close 104."
    message Elena:hello => asks: Send to Elena Ruiz: "Hello."
    message Elena: "hello there, how are you" => asks: Send to Elena Ruiz: "Hello there, how are you."
    message Elena: is this ok? => asks: Send to Elena Ruiz: "Hello Elena. Is this ok?"
    message Elena: 118 is clean => asks: Send to Elena Ruiz: "Hello Elena. 118 is clean."
    message Elena: who is in 107 => asks: Send to Elena Ruiz: "Hello Elena. Who is in 107."
    message Elena: => chooses: What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    message Elena: ??? => chooses: What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    message Elena and Tess: the pool is open => offers: Send to Elena Ruiz: "Hello Elena. The pool is open."; Send to …: "Hello Tess. The pool is open." / 2 guests get this message.
    message booking 4101 and booking 4260: hello => asks: Send to …: "Hello."; Send to Elena Ruiz: "Hello." / 2 guests get this message.
    message everybody: hello => asks: Send to …: "Hello."; Send to Amara Okafor: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to Elena Ruiz: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to Nora Pelletier: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to Yusuf Demir: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to Clara Voss: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to Tomas Lindqvist: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to Ben Achter: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello."; Send to …: "Hello." / 34 guests get this message.
    message all arrivals today: hello => asks: Send to Mei Tanaka: "Hello."; Send to Priya Nair: "Hello."; Send to Jonah Whitlock: "Hello."; Send to Hannah Boyd: "Hello."; Send to Lucas Ferreira: "Hello."; Send to Omar Haddad: "Hello."; Send to Greta Holm: "Hello."; Send to Samuel Osei: "Hello." / 8 guests get this message.
    let Elena know: the taxi waits => asks: Send to Elena Ruiz: "Hello Elena. The taxi waits."
    sms to Elena: the taxi waits => asks: Send to Elena Ruiz: "Hello Elena. The taxi waits."
    message to Elena: the taxi waits => asks: Send to Elena Ruiz: "Hello Elena. The taxi waits."
    can you message Elena: the taxi waits => asks: Send to Elena Ruiz: "Hello Elena. The taxi waits."
    should we message Elena: the taxi waits => offers: Send to Elena Ruiz: "Hello Elena. The taxi waits."
    close 104 and message Elena: the taxi waits, and thanks => offers: Close 104 until Fri 25 Dec: Repair; Send to Elena Ruiz: "Hello Elena. The taxi waits, and thanks." / No end was given, so this is until Fri 25 Dec.
    message Elena and close 104: hello => chooses: Nothing was done yet. What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    message Elena and message Tess: hello => chooses: Nothing was done yet. What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    remind Elena: the key => asks: Send to Elena Ruiz: "Hello Elena. Please remember: the key."
    remind Elena: breakfast is at 8 => asks: Send to Elena Ruiz: "Hello Elena. Please remember: breakfast is at 8."
    remind Elena: to bring the key back => asks: Send to Elena Ruiz: "Hello Elena. Please remember to bring the key back."
    message Yara: hello => chooses: Which guest do you mean? With the last name it is quicker. […: 113, until Tue 29 Dec] […: 206, Fri 25 Dec to Wed 30 Dec] […: 213, Fri 25 Dec to Mon 28 Dec] […: 208, until Mon 28 Dec]
    message Bob: hello => lost: I cannot find anybody called Bob.
    message Dana: we have a room for you => asks: Send to Dana Wirth: "Hello Dana. We have a room for you."
    reply to Dana: she can come => asks: Send to Dana Wirth: "Hello Dana. She can come."
    answer Dana Wirth: we are full, sorry => asks: Send to Dana Wirth: "Hello Dana. We are full, sorry."
    reply to Elena: her taxi waits => asks: Send to Elena Ruiz: "Hello Elena. Her taxi waits."
    tell Elena her room is ready => asks: Send to Elena Ruiz: "Hello Elena. Your room is ready."
    tell Elena the room is ready => asks: Send to Elena Ruiz: "Hello Elena. The room is ready."
    message Priya: your room is ready => asks: Send to Priya Nair: "Hello Priya. Your room is ready." / 118 is not ready yet. It should be at 11:40 am.
    note for Elena: vegan => does: Add a note to Elena Ruiz: "Vegan"
    note for Elena: her taxi comes at 5 => does: Add a note to Elena Ruiz: "Her taxi comes at 5"
    note for Elena: "vegan" => does: Add a note to Elena Ruiz: "Vegan"
    note for Elena: is allergic => does: Add a note to Elena Ruiz: "Is allergic"
    note for Elena: 118 is clean => does: Add a note to Elena Ruiz: "118 is clean"
    note for Elena: vegan, no wait => offers: Add a note to Elena Ruiz: "Vegan, no wait"
    note for Elena: vegan and move her to 110 => offers: Add a note to Elena Ruiz: "Vegan and move her to 110"
    note for Elena: vegan, for Tomas: early breakfast => offers: Add a note to Elena Ruiz: "Vegan, for Tomas: early breakfast"
    note for Elena and Tess: vegan => offers: Add a note to Elena Ruiz: "Vegan"; Add a note to …: "Vegan"
    note for Elena and Tess => says: What should the note for Elena and Tess say?
    add to Elena's notes: vegan => does: Add a note to Elena Ruiz: "Vegan"
    should I add a note for Elena: vegan => offers: Add a note to Elena Ruiz: "Vegan"
    report 118: is leaking => does: Tell the front desk about 118: 118 is leaking
    report 118: the lamp is broken => does: Tell the front desk about 118: The lamp is broken
    report 118: somebody is inside => does: Tell the front desk about 118: somebody is still inside
    report 118: it is empty => does: Tell the front desk about 118: it looks empty
    report 118: done => lost: I understood "118: done", but not "report". So I did nothing.
    report 118: nothing => says: All right. Nothing was changed.
    118 has a problem: the lamp is broken => does: Tell the front desk about 118: The lamp is broken
    report 118: smells, and close 104 => offers: Tell the front desk about 118: Smells, and close 104
    report 109: she is still sleeping => does: Tell the front desk about 109: She is still sleeping
    book king tonight for Ann Lee 2 people, note: vegan => asks: Book Ann Lee, King 221, Thu 24 Dec to Fri 25 Dec, 2 people, $98.00 / Note: "Vegan"
    clean 104: now => offers: Mark 104 as "needs cleaning" / 104 is marked clean now.
    charge Elena 40 for minibar and snacks => asks: Add $40.00 for Minibar and snacks to the bill of Elena Ruiz
    charge Elena 40 for breakfast and dinner => asks: Add $40.00 for Breakfast and dinner to the bill of Elena Ruiz
    charge Elena 40 for laundry and ironing => asks: Add $40.00 for Laundry and ironing to the bill of Elena Ruiz
    charge Elena 40 for 2 beers => asks: Add $40.00 for 2 beers to the bill of Elena Ruiz
    charge Elena 40 for breakfast for 2 => asks: Add $40.00 for Breakfast for 2 to the bill of Elena Ruiz
    charge Elena 40 for breakfast for 2 people => asks: Add $40.00 for Breakfast for 2 people to the bill of Elena Ruiz
    charge Elena 40 for breakfast for 2 people and parking => asks: Add $40.00 for Breakfast for 2 people and parking to the bill of Elena Ruiz
    charge Elena 40 for minibar, 2 waters => asks: Add $40.00 for Minibar, 2 waters to the bill of Elena Ruiz
    charge Elena 40 for minibar, 2 waters and 3 beers => asks: Add $40.00 for Minibar, 2 waters and 3 beers to the bill of Elena Ruiz
    charge booking 4260 $40.00 for 2 beers and a sandwich => asks: Add $40.00 for 2 beers and a sandwich to the bill of Elena Ruiz
    charge Elena 40 for minibar and 12 => offers: Add $40.00 for Minibar to the bill of Elena Ruiz; Add $12.00 for Minibar to the bill of Elena Ruiz
    charge Elena 40 for minibar and 12 for lunch => offers: Add $40.00 for Minibar to the bill of Elena Ruiz; Add $12.00 for Lunch to the bill of Elena Ruiz
    charge Elena 40 for minibar and 12 lunch => says: Nothing was done yet. How much are the 12 lunch together?
    charge Elena 40 for minibar and Tomas => offers: Add $40.00 for Minibar to the bill of Elena Ruiz; Add $40.00 for Minibar to the bill of Tomas Lindqvist
    charge Elena 40 for minibar and Tomas 12 => offers: Add $40.00 for Minibar to the bill of Elena Ruiz; Add $12.00 for Minibar to the bill of Tomas Lindqvist
    charge Elena 40 for minibar and her taxi => says: Nothing was done yet. How much is the taxi?
    charge Elena 40 for minibar and close 104 => offers: Add $40.00 for Minibar to the bill of Elena Ruiz; Close 104 until Fri 25 Dec: Repair / No end was given, so this is until Fri 25 Dec.
    charge Elena 40 for minibar and 104 => lost: I understood "charge Elena 40", but not "for minibar and 104". So I did nothing.
    charge Elena 40 for minibar and until sunday => lost: I do things right away and not later. Should I do it now? [Charge Elena 40]
    charge Elena 40 for minibar and thank her => offers: Add $40.00 for Minibar to the bill of Elena Ruiz; Send to Elena Ruiz: "Hello Elena. Thank you."
    charge Elena 40 for minibar and call her a taxi => lost: I understood "charge Elena 40", but not "for minibar and call her a taxi". So I did nothing.
    charge Elena 40 for minibar or parking => lost: I understood "charge Elena 40", but I am not sure about "for minibar or parking". So I did nothing.
    charge Elena 40 for 2 nights => asks: Add $40.00 for 2 nights to the bill of Elena Ruiz
    charge Elena 40 for 5 pm => lost: I understood "charge Elena 40", but not "for 5 pm". So I did nothing.
    charge Elena 40 for 109 => chooses: What are the $40.00 for? [Breakfast] [Minibar] [Parking]
    charge Elena 40 for minibar 12 => lost: I did not understand that. Try it in other words, for example like this.
    charge Elena 40 for minibar and not parking => lost: I understood "charge Elena 40", but I am not sure about "for minibar and not parking". So I did nothing.
    charge Elena 40 for minibar and maybe parking => lost: That does not sound certain, so I did nothing. Should I do it? [Charge Elena 40]
    charge Elena 40 for lunch and coffee and cake => asks: Add $40.00 for Lunch and coffee and cake to the bill of Elena Ruiz
    add 2 beers and a wine for $12 to Elena's bill => asks: Add $12.00 for 2 beers and a wine to the bill of Elena Ruiz
    add 40 for minibar and parking to Elena => asks: Add $40.00 for Minibar and parking to the bill of Elena Ruiz
    put $30 for dinner and drinks on 109 => asks: Add $30.00 for Dinner and drinks to the bill of Elena Ruiz
    charge Elena 40 for next week => asks: Add $40.00 for Next week to the bill of Elena Ruiz
    charge Elena 40 for 2 hours => asks: Add $40.00 for 2 hours to the bill of Elena Ruiz
    charge Elena 40 for an extra night => asks: Add $40.00 for Extra night to the bill of Elena Ruiz
    message to Dana that we have a room => asks: Send to Dana Wirth: "Hello Dana. We have a room."
    add a note for Elena and Tomas: sisters => does: Add a note to Elena Ruiz: "Sisters"; Add a note to Tomas Lindqvist: "Sisters"
    note for 109: extra pillows => does: Add a note to Elena Ruiz: "Extra pillows"
    note for 109:extra pillows => does: Add a note to Elena Ruiz: "Extra pillows"
    note for Elena: nothing => says: All right. Nothing was changed.
    message Elena: nothing => says: All right. Nothing was changed.
    note: vegan (looking at Elena Ruiz) => offers: Add a note to Elena Ruiz: "Vegan"
    note: is leaking (looking at Elena Ruiz) => offers: Add a note to Elena Ruiz: "Is leaking"
    message: the taxi waits (looking at Elena Ruiz) => offers: Send to Elena Ruiz: "Hello Elena. The taxi waits."
    reply: we are full (looking at Dana Wirth) => offers: Send to Dana Wirth: "Hello Dana. We are full."
    report: the shower leaks (looking at 118) => offers: Tell the front desk about 118: The shower leaks
    message Will: hello => lost: Who do you mean?
    message Nora: Amira comes to clean at 11 => asks: Send to Nora Pelletier: "Hello Nora. Amira comes to clean at 11."
  `)).toEqual([])
})

test('a text for whoever is open on the screen', () => {
  expect(wrong(`
    charge 40: minibar (looking at Elena Ruiz) => offers: Add $40.00 for Minibar to the bill of Elena Ruiz
    charge Elena 40: minibar, 2 waters => asks: Add $40.00 for Minibar, 2 waters to the bill of Elena Ruiz
    charge Elena 40: deposit => chooses: Has Elena paid it? Then I write it down as a payment. [Yes, by card] [Yes, in cash]
    charge Elena 40 for: laundry and ironing => asks: Add $40.00 for Laundry and ironing to the bill of Elena Ruiz
    reply (looking at Dana Wirth) => offers: Send to Dana Wirth: "Hello Dana. For 4 people from Thursday 7 January to Saturday 9 January we have Two queens for $241.00 in total. Would you like us to book it? Until then, nothing is held for you."
    report: is leaking (looking at 118) => offers: Tell the front desk about 118: 118 is leaking
    note: 118 is dirty (looking at Elena Ruiz) => offers: Add a note to Elena Ruiz: "118 is dirty"
    remind her: the key (looking at Elena Ruiz) => asks: Send to Elena Ruiz: "Hello Elena. Please remember: the key."
  `)).toEqual([])
})

test('a reminder, in the words in which it was typed', () => {
  expect(wrong(`
    remind elena: the taxi comes at 8 => asks: Send to Elena Ruiz: "Hello Elena. Please remember: the taxi comes at 8."
    remind elena: to bring the key => asks: Send to Elena Ruiz: "Hello Elena. Please remember to bring the key."
    remind elena: that the pool is closed => asks: Send to Elena Ruiz: "Hello Elena. Please remember that the pool is closed."
    remind elena: to pay => asks: Send to Elena Ruiz: "Hello Elena. There is still $214.00 to pay on your bill. Please pay at the front desk before you leave."
    remind elena: pay => asks: Send to Elena Ruiz: "Hello Elena. There is still $214.00 to pay on your bill. Please pay at the front desk before you leave."
    remind elena: the bill => asks: Send to Elena Ruiz: "Hello Elena. There is still $214.00 to pay on your bill. Please pay at the front desk before you leave."
    remind elena: pay her bill => asks: Send to Elena Ruiz: "Hello Elena. There is still $214.00 to pay on your bill. Please pay at the front desk before you leave."
    remind elena: about the taxi => asks: Send to Elena Ruiz: "Hello Elena. This is a reminder about the taxi."
    remind elena: of breakfast => asks: Send to Elena Ruiz: "Hello Elena. This is a reminder about breakfast."
    remind elena: check-out is at 12 => asks: Send to Elena Ruiz: "Hello Elena. Please remember: check-out is at 12."
    remind elena: To Pay. => asks: Send to Elena Ruiz: "Hello Elena. There is still $214.00 to pay on your bill. Please pay at the front desk before you leave."
    remind priya: to pay => asks: Send to Priya Nair: "Hello Priya. There is still $370.00 to pay on your bill. Please pay at the front desk before you leave."
    remind yara finch: to pay => asks: Send to …: "Hello Yara. There is still $241.00 to pay on your bill. Please pay at the front desk before you leave."
    remind elena and tomas: to pay => asks: Send to Elena Ruiz: "Hello Elena. There is still $214.00 to pay on your bill. Please pay at the front desk before you leave."; Send to Tomas Lindqvist: "Hello Tomas. There is still $36.00 to pay on your bill. Please pay at the front desk before you leave." / 2 guests get this message.
    remind elena: to pay, and close 104 => offers: Send to Elena Ruiz: "Hello Elena. Please remember to pay, and close 104."
    remind elena to pay => asks: Send to Elena Ruiz: "Hello Elena. There is still $214.00 to pay on your bill. Please pay at the front desk before you leave."
    remind everyone who owes to pay => asks: Send to …: "Hello Tess. There is still $402.00 to pay on your bill. Please pay at the front desk before you leave."; Send to Amara Okafor: "Hello Amara. There is still $18.00 to pay on your bill. Please pay at the front desk before you leave."; Send to …: "Hello Colin. There is still $12.00 to pay on your bill. Please pay at the front desk before you leave."; Send to …: "Hello Pablo. There is still $284.00 to pay on your bill. Please pay at the front desk before you leave."; Send to …: "Hello Leila. There is still $34.00 to pay on your bill. Please pay at the front desk before you leave."; Send to Ben Achter: "Hello Ben. There is still $112.00 to pay on your bill. Please pay at the front desk before you leave." / 6 guests get this message.
  `)).toEqual([])
})
