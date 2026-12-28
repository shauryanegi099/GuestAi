// Changes of mind, doubts and conditions: nothing is done. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { wrong } from './kit'

test('something else instead', () => {
  expect(wrong(`
    close 104, no 105 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    close 104 no 105 => lost: I understood "close 104", but I am not sure about "no 105". So I did nothing.
    close 104 - no 105 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    close 104 and no 105 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    open 122, no 214 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    open 122, or 214 => lost: I understood "open 122", but I am not sure about "or 214". So I did nothing.
    open 122, sorry 214 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    open 122, i mean 214 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    open 122, rather 214 => lost: I understood "open 122", but I am not sure about "rather 214". So I did nothing.
    open 122, make that 214 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    open 122, actually 214 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    open 122, wait 214 => lost: I understood "open 122", but not "wait 214". So I did nothing.
    open 122, no wait 214 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    open 122, not 214 => lost: I understood "open 122", but I am not sure about "not 214". So I did nothing.
    open 122, 214 i mean => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    open 122 instead of 214 => lost: I understood "open 122", but I am not sure about "instead of 214". So I did nothing.
    109, no 110 is dirty => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    mark 118, no 126 clean => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    no 109 is dirty => offers: Mark 109 as "needs cleaning"
    no, 109 is dirty => does: Mark 109 as "needs cleaning"
    move elena to 110, no 112 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    move elena to 110, no wait 112 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    move elena to 110, or 112 => lost: I understood "move elena to 110", but I am not sure about "or 112". So I did nothing.
    move elena to 110, actually no => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    move elena to 110, never mind => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    move elena to 110, forget it => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    move elena to 110, stop => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    move elena to 110, just kidding => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    move elena, no priya to 110 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    move elena, no, tomas to 110 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    move elena and not tomas to 110 => lost: I understood "tomas to 110", but I am not sure about "move elena and not". So I did nothing.
    check out nora, no yusuf => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    check out nora, not yusuf => lost: I understood "check out nora", but I am not sure about "not yusuf". So I did nothing.
    check out nora, sorry, yusuf => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    check out nora, i mean yusuf => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    check out nora, yusuf i mean => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    check out everyone but nora => lost: That is too much at once. Say who or which room you mean.
    give 205 to joel, no amira => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    give 205 to joel, not amira => lost: I understood "give 205 to joel", but I am not sure about "not amira". So I did nothing.
    give 205 to joel, i mean amira => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    give 205 to joel or amira => lost: I understood "give 205 to joel", but I am not sure about "or amira". So I did nothing.
    charge elena 24, no 25 for lunch => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    charge elena 24 for lunch, no 25 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    charge elena 24 for lunch, i mean 25 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    priya arrives at 6 pm, no 7 pm => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    priya arrives at 6 pm, or 7 pm => lost: I understood "priya arrives at 6 pm", but I am not sure about "or 7 pm". So I did nothing.
    priya arrives at 6 or 7 pm => lost: I understood "priya arrives at 6", but I am not sure about "or 7 pm". So I did nothing.
    priya arrives between 6 and 7 pm => lost: I understood "priya arrives", but not "between 6 and 7 pm". So I did nothing.
    set king to 120 tomorrow, no 125 => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    raise prices 10% in january, no 5% => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    raise prices 10% in january, or february => lost: I understood "raise prices 10% in january", but I am not sure about "or february". So I did nothing.
    cancel callum, no nadia => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    cancel callum, no wait => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    charge elena 24 for lunch, no tax => lost: I understood "charge elena 24", but I am not sure about "for lunch, no tax". So I did nothing.
  `)).toEqual([])
})

test('no, not, never', () => {
  expect(wrong(`
    don't cancel callum => says: All right. Nothing was changed.
    do not move elena to 110 => says: All right. Nothing was changed.
    never move elena to 110 => says: All right. Nothing was changed.
    don't check out nora => says: All right. Nothing was changed.
    elena must not be moved to 110 => lost: I did not understand that. Try it in other words, for example like this.
    nora has not left => chooses: Nora Pelletier leaves today. [One more night] [Check out]
    nora has not left yet => chooses: Nora Pelletier leaves today. [One more night] [Check out]
  `)).toEqual([])
})

test('later, or only if', () => {
  expect(wrong(`
    move elena to 110, not yet => lost: I understood "move elena to 110", but I am not sure about "not yet". So I did nothing.
    move elena to 110, but not now => lost: I understood "move elena to 110", but I am not sure about "but not now". So I did nothing.
    move elena to 110, but later => lost: I understood "move elena to 110", but I am not sure about "but later". So I did nothing.
    move elena to 110 later => lost: I do things right away and not later. Should I do it now? [Move Elena Ruiz from 109 to 110]
    move elena to 110 after lunch => lost: I do things right away and not later. Should I do it now? [Move Elena Ruiz from 109 to 110]
    move elena to 110 if she wants => lost: I do things right away and cannot wait for something to happen. Should I do it now? [Move Elena Ruiz from 109 to 110]
    move elena to 110 unless she likes 109 => lost: I do things right away and cannot wait for something to happen. Should I do it now? [Move Elena Ruiz from 109 to 110]
    move elena to 110 when she is back => lost: I do things right away and not later. Should I do it now? [Move Elena Ruiz from 109 to 110]
  `)).toEqual([])
})

test('perhaps', () => {
  expect(wrong(`
    118 is nearly clean => lost: That does not sound certain, so I did nothing. Should I do it? [Mark 118 as "clean"]
    118 is half clean => lost: I did not understand that. Try it in other words, for example like this.
    118 was clean => lost: I did not understand that. Try it in other words, for example like this.
    118 was clean yesterday => lost: I did not understand that. Try it in other words, for example like this.
    118 is clean, right? => lost: I understood "118 is clean", but not "right". Should I do the first part? [Mark 118 as "clean"]
    118 is clean i think => lost: That does not sound certain, so I did nothing. Should I do it? [Mark 118 as "clean"]
    i think 118 is clean => lost: That does not sound certain, so I did nothing. Should I do it? [Mark 118 as "clean"]
    maybe 118 is clean => lost: That does not sound certain, so I did nothing. Should I do it? [Mark 118 as "clean"]
    118 is probably clean => lost: That does not sound certain, so I did nothing. Should I do it? [Mark 118 as "clean"]
    118 looks clean => lost: I did not understand that. Try it in other words, for example like this.
    someone says 118 is clean => lost: That does not sound certain, so I did nothing. Should I do it? [Mark 118 as "clean"]
    amira says 118 is clean => lost: That does not sound certain, so I did nothing. Should I do it? [Mark 118 as "clean"]
    elena says 109 is dirty => offers: Mark 109 as "needs cleaning"
  `)).toEqual([])
})

test('an order without its end, and one more', () => {
  expect(wrong(`
    tell elena and move nora to 110 => chooses: Nothing was done yet. What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    tell elena and close 104 => chooses: Nothing was done yet. What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    write to elena and check out nora => chooses: Nothing was done yet. What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    message elena and nora => says: 2 guests get it. What should I write?
    tell elena and nora the taxi is here => asks: Send to Elena Ruiz: "Hello Elena. The taxi is here."; Send to Nora Pelletier: "Hello Nora. The taxi is here." / 2 guests get this message.
    tell elena the taxi is here and check out nora => offers: Send to Elena Ruiz: "Hello Elena. The taxi is here."; Check out Nora Pelletier from 116
    tell elena the taxi is here and nora is waiting => asks: Send to Elena Ruiz: "Hello Elena. The taxi is here and nora is waiting."
    tell elena to come down and pay the bill => asks: Send to Elena Ruiz: "Hello Elena. Please come down and pay the bill."
    tell elena that we will move her to 110 and clean 109 => offers: Send to Elena Ruiz: "Hello Elena. We will move you to 110."; Mark 109 as "needs cleaning" / 109 is marked clean now.
    note for elena: close the window at night => does: Add a note to Elena Ruiz: "Close the window at night"
    note for elena: move to 110 is ok => does: Add a note to Elena Ruiz: "Move to 110 is ok"
    note for elena: clean 110 first => does: Add a note to Elena Ruiz: "Clean 110 first"
    tell elena: move to 110 => asks: Send to Elena Ruiz: "Hello Elena. Move to 110."
    tell elena, move to 110 => asks: Send to Elena Ruiz: "Hello Elena. Move to 110."
    remind elena and check out nora => chooses: Nothing was done yet. What should Elena remember? [A reminder to pay] [When the door locks]
    charge elena and check out nora => says: Nothing was done yet. What should I add to the bill of Elena Ruiz, and how much is it?
    charge elena $20 for lunch and check out nora => offers: Add $20.00 for Lunch to the bill of Elena Ruiz; Check out Nora Pelletier from 116
    refund elena $20 for the ac and check out nora => offers: Refund $20.00 to Elena Ruiz: AC. The bill gets $20.00 smaller; Check out Nora Pelletier from 116
    close 104 for painting and move elena to 110 => offers: Close 104 until Fri 25 Dec: Painting; Move Elena Ruiz from 109 to 110 / No end was given, so this is until Fri 25 Dec.
    close 104 and move elena to 110 => offers: Close 104 until Fri 25 Dec: Repair; Move Elena Ruiz from 109 to 110 / No end was given, so this is until Fri 25 Dec.
    move elena and close 104 => chooses: To which room? These are free for Elena. Nothing was done yet. [Room 210: King, floor 2] [Room 110: King, floor 1] [Room 207: King, floor 2] [Room 204: Two queens, floor 2]
    move elena to 110 and => lost: I understood "move elena to 110", but not "and". So I did nothing.
    and move elena to 110 => offers: Move Elena Ruiz from 109 to 110
    message elena => chooses: What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    message elena and nora and mei => says: 3 guests get it. What should I write?
    tell elena and her husband that dinner is at 7 => lost: I understood "tell elena", but not "and her husband that dinner is at 7". So I did nothing.
    remind elena => chooses: What should Elena remember? [A reminder to pay] [When the door locks]
    remind elena and nora => says: 2 guests get it. What should I write?
    thank elena and nora => asks: Send to Elena Ruiz: "Hello Elena. Thank you."; Send to Nora Pelletier: "Hello Nora. Thank you." / 2 guests get this message.
    remember elena and nora are sisters => does: Add a note to Elena Ruiz: "Elena and nora are sisters"; Add a note to Nora Pelletier: "Elena and nora are sisters"
    tell elena or nora the taxi is here => lost: I understood "tell elena", but I am not sure about "or nora the taxi is here". So I did nothing.
    remember 109 and 212 want quiet => does: Add a note to Elena Ruiz: "109 and 212 want quiet"; Add a note to …: "109 and 212 want quiet"
    note that elena, nora and mei are friends => does: Add a note to Elena Ruiz: "Elena, nora and mei are friends"; Add a note to Nora Pelletier: "Elena, nora and mei are friends"; Add a note to Mei Tanaka: "Elena, nora and mei are friends"
    note down that 215 and 118 travel together => does: Add a note to Mei Tanaka: "215 and 118 travel together"; Add a note to Priya Nair: "215 and 118 travel together"
    remind mei => chooses: What should Mei remember? [The room is ready] [When the door locks]
    remind samuel => chooses: What should Samuel remember? [The room is ready] [When the door locks]
    undo and move elena to 210 => says: One thing after the other, please. I can take back one change at a time.
    undo that and check out nora => says: One thing after the other, please. I can take back one change at a time.
    undo it then clean 215 first => says: One thing after the other, please. I can take back one change at a time.
    check out nora and undo that => lost: One after the other, please. I can do only one of these at a time. [Check out Nora Pelletier from 116] [Undo that]
    undo elena and nora => says: One thing after the other, please. I can take back one change at a time.
    undo => says: There is nothing to take back.
  `)).toEqual([])
})

test('what somebody did already', () => {
  expect(wrong(`
    we refunded elena $20 => offers: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    we refunded elena $20 for the noise => offers: Refund $20.00 to Elena Ruiz: Noise. The bill gets $20.00 smaller
    we have refunded $20 to elena => offers: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    i gave elena $20 back => offers: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    i paid elena back $20 => offers: Refund $20.00 to Elena Ruiz: Goodwill. The bill gets $20.00 smaller / No reason was given, so the bill will say goodwill.
    we gave elena 10% off => offers: Take $40.70 off the bill of Elena Ruiz: Goodwill / 10% of $407.00. No reason was given, so the bill will say goodwill.
    we charged elena $20 for breakfast => offers: Add $20.00 for Breakfast to the bill of Elena Ruiz
    i charged elena $20 for the minibar => offers: Add $20.00 for Minibar to the bill of Elena Ruiz
    we cancelled priya => offers: Cancel Priya Nair's booking, Thu 24 Dec to Sun 27 Dec
    we cancelled priya tomorrow => lost: I did not understand that. Try it in other words, for example like this.
    i checked in mei => chooses: Room 215 is ready at 1:30 pm. [Give them 204] [They wait for 215]
    i have checked out nora => offers: Check out Nora Pelletier from 116
    i just checked out nora => offers: Check out Nora Pelletier from 116
    we moved elena to 110 => offers: Move Elena Ruiz from 109 to 110
    i moved elena => chooses: To which room? These are free for Elena. [Room 210: King, floor 2] [Room 110: King, floor 1] [Room 207: King, floor 2] [Room 204: Two queens, floor 2]
    i moved elena back => says: Elena Ruiz had no other room before.
    i closed 104 for painting => offers: Close 104 until Fri 25 Dec: Painting / No end was given, so this is until Fri 25 Dec. [Monday: Mon 28 Dec] [In a week: Thu 31 Dec]
    we booked a king for Ann Lee from 8 to 10 january, 2 people => offers: Book Ann Lee, King 110, Fri 8 Jan to Sun 10 Jan, 2 people, $226.00
    i cleaned 118 => does: Mark 118 as "clean"
    i already cleaned 118 => lost: I understood "cleaned 118", but not "i already". So I did nothing.
    i told elena that breakfast is until 11 => lost: I did not understand that. Try it in other words, for example like this.
    i wrote to samuel => offers: Mark the conversation with Samuel Osei as done
    i answered samuel => offers: Mark the conversation with Samuel Osei as done
    we almost refunded elena $20 => lost: I did not understand that. Try it in other words, for example like this.
    we should have refunded elena $20 => lost: I did not understand that. Try it in other words, for example like this.
    i moved elena to 110? => lost: I understood "elena to 110", but not "i moved". So I did nothing.
    did i move elena to 110 => says: I cannot find that among the last changes. The record shows everything.
    we never moved elena to 110 => lost: I understood "elena to 110", but I am not sure about "we never moved". So I did nothing.
    i moved elena to 110 yesterday => lost: I understood "elena to 110", but not "i moved … yesterday". So I did nothing.
    i moved elena to 110 and checked out nora => lost: I understood "elena to 110", but not "i moved … and checked out nora". Should I do the first part? [Move Elena Ruiz from 109 to 110]
    i took $20 off elena's bill => offers: Take $20.00 off the bill of Elena Ruiz: Goodwill / No reason was given, so the bill will say goodwill.
    i took 205 off amira's list => offers: Take 205 off the cleaning lists
    i put elena in 110 => offers: Move Elena Ruiz from 109 to 110
    i added a note for elena: vegan => offers: Add a note to Elena Ruiz: "Vegan"
    i gave 205 to joel => offers: Give 205 to Joel
    i did not move elena => lost: I understood "move elena", but I am not sure about "i did not". So I did nothing.
    we have moved => lost: I did not understand that. Try it in other words, for example like this.
    i have => lost: I did not understand that. Try it in other words, for example like this.
    give elena $20 => chooses: Should Elena get money back, or pay less? [Refund $20.00: The money goes back] [$20.00 off the bill: There is less to pay]
    pay $20 to elena => chooses: Should Elena get money back, or pay less? [Refund $20.00: The money goes back] [$20.00 off the bill: There is less to pay]
    pay elena $20 => chooses: Should Elena get money back, or pay less? [Refund $20.00: The money goes back] [$20.00 off the bill: There is less to pay]
    give priya $20 => chooses: Should Priya get money back, or pay less? [$20.00 off the bill: There is less to pay]
    send elena $20 => chooses: Should Elena get money back, or pay less? [Refund $20.00: The money goes back] [$20.00 off the bill: There is less to pay]
    send $20 to elena => chooses: Should Elena get money back, or pay less? [Refund $20.00: The money goes back] [$20.00 off the bill: There is less to pay]
    text elena $20 => chooses: What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    tell elena 110 => chooses: What should I write to Elena? [An answer to their message] [A reminder to pay] [When the door locks]
    i already answered samuel => offers: Mark the conversation with Samuel Osei as done
    i called samuel => offers: Mark the conversation with Samuel Osei as done
    samuel is answered => offers: Mark the conversation with Samuel Osei as done
    we spoke with dana => offers: Mark the conversation with Dana Wirth as done
    we should have moved elena to 110 => lost: I understood "elena to 110", but not "we should have moved". So I did nothing.
    i want to have moved elena => lost: I did not understand that. Try it in other words, for example like this.
  `)).toEqual([])
})

test('the last thing was wrong', () => {
  expect(wrong(`
    no the other one (looking at 118) => lost: Sorry. Please tell me in other words what you need.
    no, the other room (looking at 118) => lost: Sorry. Please tell me in other words what you need.
    no other room (looking at 118) => lost: Sorry. Please tell me in other words what you need.
    not that one (looking at 118) => lost: Sorry. Please tell me in other words what you need.
    not that one, the other one (looking at 118) => lost: Sorry. Please tell me in other words what you need.
    no I mean 119 (looking at 118) => lost: You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.
    no the first one (looking at 118) => lost: I did not understand that. Try it in other words, for example like this.
    no mistake (looking at 118) => lost: I did not understand that. Try it in other words, for example like this.
    no good (looking at 118) => lost: I did not understand that. Try it in other words, for example like this.
    no way (looking at 118) => says: All right. Nothing was changed.
    118 no wrong room => lost: I did not understand that. Try it in other words, for example like this.
    no, the other Elena (looking at Elena Ruiz) => lost: I did not understand that. Try it in other words, for example like this.
    no, the shower is broken (looking at 118) => offers: Move Priya Nair from 118 to 204; Close 118 until Fri 25 Dec: Shower is broken / No end was given, so 118 closes until Fri 25 Dec. [Close it for a week: Thu 31 Dec] [Only write it down]
    no towels (looking at 118) => offers: Tell the front desk about 118: No towels
    take it back (looking at 214) => does: Open 214 again and have it cleaned
    take it back (looking at 104) => says: There is nothing to take back.
    no, wait => says: All right. Nothing was changed.
    wait, wait => says: All right. Nothing was changed.
    no no no => says: All right. Nothing was changed.
    stop, wrong room => says: All right. Nothing was changed.
    stop, 103 => says: All right. Nothing was changed.
    stop stop => says: All right. Nothing was changed.
    do not undo that => says: All right. Nothing was changed.
  `)).toEqual([])
})
