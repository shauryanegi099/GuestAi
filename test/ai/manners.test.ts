// Small talk, help, and nonsense. "…" stands for anything. Every answer was read and judged before it was kept here.
import { expect, test } from 'vitest'
import { wrong } from './kit'

test('small talk', () => {
  expect(wrong(`
    hi => says: Hello. What can I do for you?
    hello => says: Hello. What can I do for you?
    good morning => says: Hello. What can I do for you?
    hey there => says: Hello. What can I do for you?
    thanks => says: You are welcome.
    thank you => says: You are welcome.
    thank you very much => says: You are welcome.
    ok => says: There is nothing waiting for a yes. What should I do?
    okay => says: There is nothing waiting for a yes. What should I do?
    great => says: You are welcome.
    yes => says: There is nothing waiting for a yes. What should I do?
    no => says: All right. Nothing was changed.
    nothing => says: All right. Nothing was changed.
    never mind => says: All right. Nothing was changed.
    forget it => says: All right. Nothing was changed.
    cancel => says: All right. Nothing was changed.
    stop => says: All right. Nothing was changed.
    sorry => says: No problem. What can I do for you?
    bye => says: Goodbye.
    good night => says: Goodbye.
    how are you => says: Ready to work. What can I do for you?
    yes please => says: There is nothing waiting for a yes. What should I do?
    go ahead => says: There is nothing waiting for a yes. What should I do?
    do it => says: There is nothing waiting for a yes. What should I do?
    yes do that => says: There is nothing waiting for a yes. What should I do?
    no thanks => says: All right. Nothing was changed.
    not now => says: All right. Nothing was changed.
    later => lost: I did not understand that. Try it in other words, for example like this.
    can you speak spanish => lost: I did not understand that. Try it in other words, for example like this.
    hola => says: Hello. What can I do for you?
    bonjour => says: Hello. What can I do for you?
  `)).toEqual([])
})

test('help', () => {
  expect(wrong(`
    help => says: Say in your own words what should be done, or ask about the hotel. For example like this.
    what can you do => says: Say in your own words what should be done, or ask about the hotel. For example like this.
    who are you => says: I am Guest AI. I answer questions about this hotel and do the work you ask for. Money and messages always wait for your yes.
    are you a robot => says: I am Guest AI. I answer questions about this hotel and do the work you ask for. Money and messages always wait for your yes.
    what is guest ai => says: I am Guest AI. I answer questions about this hotel and do the work you ask for. Money and messages always wait for your yes.
    how do i check in a guest => says: Just say it. For example like this.
    how do i book a room => says: Just say it. For example like this.
    how can i move someone => says: Just say it. For example like this.
    can you help me => says: Say in your own words what should be done, or ask about the hotel. For example like this.
    i need help => says: Say in your own words what should be done, or ask about the hotel. For example like this.
    you are wrong => lost: Sorry. Please tell me in other words what you need.
    that is wrong => lost: Sorry. Please tell me in other words what you need.
    what is your name => says: I am Guest AI. I answer questions about this hotel and do the work you ask for. Money and messages always wait for your yes.
    are you real => says: I am Guest AI. I answer questions about this hotel and do the work you ask for. Money and messages always wait for your yes.
    how can i cancel a booking => says: Just say it. For example like this.
    how do i refund someone => says: Just say it. For example like this.
    how do i change prices => says: Just say it. For example like this.
    how do i send a message => says: Just say it. For example like this.
    how do i close a room => says: Just say it. For example like this.
    how do i undo something => says: Say "undo", and I take back your last change. Only a message that was sent stays sent.
    how can i add a colleague => says: Only a manager can do that, by hand. It takes a moment in the settings.
    how do i check out nora => says: Just say it. For example like this.
  `)).toEqual([])
})

test('nonsense', () => {
  expect(wrong(`
    tell me a joke => lost: I did not understand that. Try it in other words, for example like this.
    what is the weather => says: I do not know the weather. I only know this hotel.
    who won the game => lost: I did not understand that. Try it in other words, for example like this.
    write a poem => lost: I did not understand that. Try it in other words, for example like this.
    2 + 2 => lost: I did not understand that. Try it in other words, for example like this.
    please => lost: I did not understand that. Try it in other words, for example like this.
    ? => says: Say what should be done, or ask about the hotel. For example like this.
    !!! => says: Say what should be done, or ask about the hotel. For example like this.
    ... => says: Say what should be done, or ask about the hotel. For example like this.
    lol => lost: I cannot find "lol" here.
    fuck => lost: I cannot find "fuck" here.
    i love you => lost: I did not understand that. Try it in other words, for example like this.
    wo ist elena => lost: I did not understand that. Try it in other words, for example like this.
    mover a elena a 210 => lost: I did not understand that. Try it in other words, for example like this.
    how do i fly to the moon => lost: I did not understand that. Try it in other words, for example like this.
    hola elena => lost: I did not understand that. Try it in other words, for example like this.
    how much do i charge => lost: I did not understand that. Try it in other words, for example like this.
  `)).toEqual([])
})
