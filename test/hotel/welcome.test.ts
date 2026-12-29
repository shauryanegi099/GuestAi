import { describe, expect, it } from 'vitest'
import { FACTS, factFor } from '@/guide/facts'
import { knownHotel } from '@/core/known'
import { metFrom, type Met } from '@/guide/met'
import { again, CHOICES, found, heard, hotelIn, MANY, nameIn, numberOf, opening, ORDER, saysOf, short, skipped, textOf, type Asks } from '@/guide/script'
import { answerIn, endsTour } from '@/guide/answers'

const next = (asks: Asks, said: string, met: Met = {}) => {
  const h = heard(asks, said, met)
  return 'turn' in h ? { met: h.met, asks: h.turn.asks, say: h.turn.say.join(' ') } : h
}

describe('the first conversation', () => {
  it('understands a name however somebody says it', () => {
    for (const said of ['Maya', 'maya', 'My name is Maya', "I'm Maya", 'im maya', "Hi, I'm Maya!", 'Hello, my name is maya.', "It's Maya", 'Maya here', 'You can call me Maya', 'hey hey, this is Maya', 'Yes, Maya'])
      expect(nameIn(said), said).toEqual({ name: 'Maya' })
    expect(nameIn('maya lind')).toEqual({ name: 'Maya Lind' })
    expect(nameIn("Conor O'Brien")).toEqual({ name: "Conor O'Brien" })
    expect(nameIn('jean-luc')).toEqual({ name: 'Jean-Luc' })
    expect(nameIn('Zoë')).toEqual({ name: 'Zoë' })
    expect(nameIn('Will')).toEqual({ name: 'Will' })
    expect(nameIn("I'm Maya and I run the Sea View Hotel")).toEqual({ name: 'Maya', hotel: 'The Sea View Hotel' })
    expect(nameIn('Maya from Sea View')).toEqual({ name: 'Maya', hotel: 'Sea View' })
    for (const said of ['', '...', '123', 'a@b.com', 'I really would like to know a lot more about all of this']) expect(nameIn(said), said).toBeNull()
  })
  it('addresses people by the name they would expect', () => {
    expect(short('Maya Lind')).toBe('Maya')
    expect(short('Dr. Lind')).toBe('Dr. Lind')
    expect(short('Mr Lind')).toBe('Mr Lind')
  })
  it('understands the name of a hotel, and knows the ones that are ready', () => {
    for (const said of ['Sea View', 'sea view', "it's called Sea View", 'My hotel is called Sea View', 'our hotel is Sea View.', 'We run Sea View']) expect(hotelIn(said), said).toBe('Sea View')
    for (const said of ['Presque Isle Hotel', 'the presque isle hotel', "presqu'ile hotel", 'Presque Ile', 'presk isle']) expect(knownHotel(said)?.id, said).toBe('presque-isle')
    for (const said of ['Sea View', '', 'Hampton Inn Presque Isle', 'Presque Isle Bakery Rooms', 'Presque Islet', 'Hotel California']) expect(knownHotel(said), said).toBeNull()
    // Also while somebody is still typing.
    for (const said of ['Presque Isle ', 'Presque Isle H', 'Presque Isle Inn & Conv', 'The Presque Isle Hotel, Maine']) expect(knownHotel(said)?.id, said).toBe('presque-isle')
    expect(next('hotel', 'the presque isle hotel')).toMatchObject({ asks: 'uses', say: expect.stringContaining('I know that one') })
    expect(next('hotel', 'I do not have one')).toMatchObject({ asks: 'uses', met: {} })
  })
  it('understands how people really say it', () => {
    for (const said of ['is Maya', 'Myself Maya', 'my good name is Maya', 'Hi, I am Maya, nice to meet you', "I'm Maya, how are you?", 'so my name is Maya']) expect(nameIn(said), said).toMatchObject({ name: 'Maya' })
    for (const said of ['Maya and I run Sea View Hotel', 'My name is Maya, I am the owner of Sea View Hotel', "I'm Maya and I'm the manager of the Sea View Hotel", 'Maya, I have a hotel called Sea View Hotel']) expect(nameIn(said), said).toMatchObject({ name: 'Maya', hotel: expect.stringMatching(/Sea View Hotel$/) })
    expect(nameIn('Maya and I have a small hotel')).toEqual({ name: 'Maya' })
    for (const said of ['my hotel name is Sea View', "my hotel's name is Sea View", 'the name of our hotel is Sea View', 'we have a hotel called Sea View', "I'm the owner of Sea View", 'we call it Sea View']) expect(hotelIn(said), said).toBe('Sea View')
    for (const said of ['a hotel', "it's a small hotel", 'we have two hotels', 'just a motel']) expect(hotelIn(said), said).toBeNull()
    expect(next('hotel', "it's a small hotel")).toMatchObject({ asks: 'hotel', say: expect.stringContaining('its name') })
  })
  it('lets somebody put a name right, whatever has been asked meanwhile', () => {
    const met = { name: 'Maria', hotel: 'CPU' }
    const put = (asks: Asks, said: string, m: Met = met) => {
      const h = heard(asks, said, m)
      return 'turn' in h ? { met: h.met, asks: h.turn.asks, say: h.turn.say.join(' ') } : h
    }
    for (const said of ['No, Maya', "no it's Maya", 'no my name is Maya', 'My name is Maya', 'sorry, call me Maya', 'Maya, not Maria', 'not Maria, Maya', 'not Maria Maya', "it's not Maria it's Maya", 'no I said Maya']) expect(put('hotel', said, { name: 'Maria' }), said).toEqual({ met: { name: 'Maya' }, asks: 'hotel', say: 'Sorry, Maya.' })
    for (const asks of ['uses', 'first', 'heard', 'end'] as const) expect(put(asks, 'my name is Maya'), asks).toEqual({ met: { ...met, name: 'Maya' }, asks, say: 'Sorry, Maya.' })
    for (const said of ["that's not my name", 'you got my name wrong', "no that's wrong", 'my name is not Maria']) expect(put('hotel', said, { name: 'Maria' }), said).toMatchObject({ asks: 'name', say: expect.stringContaining('spell it') })
    for (const said of ["no, it's called Sea View Hotel", 'I said Sea View Hotel', 'the hotel is called Sea View Hotel', 'Sea View Hotel, not CPU', 'not CPU, Sea View Hotel', 'no the hotel is Sea View Hotel']) expect(put('uses', said), said).toMatchObject({ met: { ...met, hotel: 'Sea View Hotel' }, asks: 'uses', say: expect.stringMatching(/^Sorry\. Sea View Hotel, good/) })
    expect(put('uses', "that's not my hotel")).toMatchObject({ asks: 'hotel' })
    // It goes on where they were, and does not explain everything again.
    expect(put('name', 'Maya', { ...met, uses: 'Cloudbeds' })).toEqual({ met: { ...met, name: 'Maya', uses: 'Cloudbeds' }, asks: 'first', say: 'Hey Maya.' })
    // None of these puts anything right.
    expect([put('hotel', 'no hotel yet'), put('hotel', 'not yet'), put('uses', 'no, Opera'), put('uses', "no it's all on paper"), put('uses', 'not really')]).toMatchObject([{ asks: 'uses' }, { asks: 'uses' }, { asks: 'first', met: { uses: 'Opera' } }, { asks: 'first', met: { uses: 'Paper or Excel' } }, { asks: 'first' }])
    expect(put('hotel', 'Sea View Hotel', { name: 'Maria' })).toMatchObject({ met: { name: 'Maria', hotel: 'Sea View Hotel' } })
  })
  it('joins a name that somebody spells', () => {
    for (const said of ['M A Y A', 'm a y a', 'M-A-Y-A', 'Maya, M A Y A', "it's M. A. Y. A.", 'my name is M A Y A', 'MAYA']) expect(nameIn(said), said).toEqual({ name: 'Maya' })
    expect(nameIn('M A Y A Lind')).toEqual({ name: 'Maya Lind' })
    expect(nameIn('J. K. Lind')).toEqual({ name: 'J. K. Lind' })
  })
  it('hears Cloudbeds, whatever the microphone makes of it', () => {
    for (const said of ['Yes', 'yes we do', 'Yeah', 'Yes, Cloudbeds', 'Cloudbeds', 'cloud beds', 'We use cloud bits', 'cloudbets', 'Cloud Beds, for two years', 'we use clouds', 'yes we use clouds', 'cloud']) expect(next('uses', said), said).toMatchObject({ met: { uses: 'Cloudbeds' }, asks: 'bring' })
    for (const said of ['no', "No, we don't", 'not really', "we don't use Cloudbeds", 'no we do not use clouds']) expect(next('uses', said), said).toMatchObject({ met: { uses: undefined }, asks: 'first' })
    expect(next('uses', 'no, we use opera')).toMatchObject({ met: { uses: 'Opera' }, asks: 'first' })
    expect(next('uses', 'a cloud based system')).toMatchObject({ met: { uses: 'A Cloud Based System' }, asks: 'first' })
    expect(next('uses', 'no, excel sheets')).toMatchObject({ met: { uses: 'Paper or Excel' } })
    expect(next('uses', 'nothing yet')).toMatchObject({ met: { uses: 'Nothing yet' } })
  })
  it('asks whether everything shall come along from Cloudbeds, and for the key', () => {
    for (const said of ['Yes, bring it over', 'yes', 'sure', 'yes please do it', 'okay']) expect(next('bring', said), said).toMatchObject({ asks: 'key' })
    for (const said of ['Later', 'no', 'not now', 'maybe later', 'yes but later', 'No thanks']) expect(next('bring', said), said).toMatchObject({ asks: 'first', say: expect.stringContaining('Settings') })
    expect(next('bring', 'What do you bring?')).toEqual({ asks: true })
    expect(next('bring', 'blue')).toMatchObject({ asks: 'bring' })
    for (const said of ['Where do I find it?', 'I have no key', 'how do I make one', "I don't have a key"]) expect(next('key', said), said).toMatchObject({ asks: 'key', say: expect.stringMatching(/Account.*API Credentials.*New Credentials/) })
    for (const said of ['Try a practice hotel', 'the practice one', 'can I try an example?']) expect(next('key', said), said).toEqual({ go: 'practice' })
    for (const said of ['Later', 'I will try it later', 'no', 'not now']) expect(next('key', said), said).toMatchObject({ asks: 'first' })
    expect(next('key', 'cbat 12')).toMatchObject({ asks: 'key', say: expect.stringContaining('does not look like a key') })
  })
  it('says what it has found there, and asks at the end whether to set it up', () => {
    const t = found({ name: 'Pine Lake Inn', rooms: Array.from({ length: 20 }), types: [1, 2, 3] })
    expect(t).toMatchObject({ asks: 'first', say: ['I found Pine Lake Inn: 20 rooms of 3 kinds.', expect.stringContaining('bookings')] })
    expect(found({ name: 'Pine Lake Inn', rooms: [], types: [], gap: 'This key may not read the rooms.' }).say[0]).toBe('I found Pine Lake Inn, but not its rooms. This key may not read the rooms.')
    const h = heard('heard', 'Google', { name: 'Maya' }, 'Pine Lake Inn')
    expect('turn' in h && textOf(h.turn)).toMatch(/^Thank you, Maya\..*Shall we set up Pine Lake Inn now/)
    expect(textOf(skipped({}, 'Pine Lake Inn'))).toContain('Shall we set up Pine Lake Inn now')
    expect(textOf(again('end', 'It is free.', 'Pine Lake Inn'))).toContain('Pine Lake Inn')
    // Now a yes means the set-up, and without a hotel from there it means a look around.
    expect([heard('end', 'yes', {}, 'Pine Lake Inn'), heard('end', 'I want to look around first', {}, 'Pine Lake Inn'), heard('end', 'yes', {})]).toEqual([{ go: 'new' }, { go: 'demo' }, { go: 'demo' }])
  })
  it('takes every button for an answer, and leads to the end in five steps', () => {
    let met: Met = {}
    let asks: Asks = opening().asks
    const way: Asks[] = [asks]
    const said: Partial<Record<Asks, string>> = { name: 'Maya Lind', hotel: 'Sea View', key: 'Later' }
    while (asks !== 'end') {
      const h = heard(asks, said[asks] ?? CHOICES[asks]![0]!, met)
      if (!('turn' in h)) throw new Error(asks)
      ;({ met } = h)
      way.push((asks = h.turn.asks))
    }
    expect(way).toEqual(ORDER)
    expect(way.map(numberOf)).toEqual([1, 2, 3, 3, 3, 4, 5, 0])
    expect(MANY).toBe(5)
    expect(met).toEqual({ name: 'Maya Lind', hotel: 'Sea View', uses: 'Cloudbeds', first: 'Messages from guests', heard: 'A friend' })
    for (const asks of ['first', 'heard'] as const) for (const c of CHOICES[asks]!) expect(next(asks, c), c).toMatchObject({ met: { [asks]: c } })
    for (const c of CHOICES.uses!.slice(1)) expect(next('uses', c), c).toMatchObject({ met: { uses: c }, asks: 'first' })
  })
  it('knows when an answer is complete, so that nobody has to wait for more', () => {
    const whole = (asks: Asks, said: string) => saysOf(again(asks, '')).whole(said)
    for (const [asks, said] of [['name', 'my name is Maya'], ['hotel', 'it is called Sea View Hotel'], ['uses', 'yes we do'], ['uses', 'we use clouds'], ['bring', 'yes bring it over'], ['bring', 'maybe later'], ['key', 'later'], ['first', 'cleaning'], ['heard', 'on google'], ['end', 'show me around'], ['name', 'skip']] as const) expect(whole(asks, said), said).toBe(true)
    for (const [asks, said] of [['name', 'hello'], ['hotel', 'Sea View'], ['uses', 'we use something else'], ['end', 'what can you do']] as const) expect(whole(asks, said), said).toBe(false)
    for (const asks of ORDER) expect(saysOf(again(asks, 'Hello.')).text.endsWith(saysOf(again(asks, '')).question)).toBe(true)
  })
  it('goes on when somebody does not want to answer', () => {
    const after: Partial<Record<Asks, Asks>> = { name: 'hotel', hotel: 'uses', uses: 'first', bring: 'first', key: 'first', first: 'heard', heard: 'end' }
    for (const [asks, then] of Object.entries(after)) for (const no of ['no', 'skip', "I don't want to say", 'Rather not say']) expect(next(asks as Asks, no), `${asks}: ${no}`).toMatchObject({ asks: then })
    expect(skipped({}).asks).toBe('end')
    expect(next('end', 'no')).toMatchObject({ asks: 'end' })
  })
  it('knows a question from an answer', () => {
    for (const asks of ORDER) for (const q of ['What can you do?', 'Can you bring my data from Cloudbeds?', '']) expect(next(asks, q), `${asks}: ${q}`).toEqual({ asks: true })
    for (const asks of ORDER.filter(a => a !== 'key')) expect(next(asks, 'how does it work')).toEqual({ asks: true })
    expect(next('name', 'Hello')).toMatchObject({ asks: 'name' })
  })
  it('understands at the end where somebody wants to go', () => {
    for (const said of ['show me around', 'Yes please', 'the demo', "let's look"]) expect(next('end', said), said).toEqual({ go: 'demo' })
    for (const said of ['Set up my hotel', 'set up', 'I want to register', "let's start"]) expect(next('end', said), said).toEqual({ go: 'new' })
  })
  it('has an answer to what people ask first, in at most two short sentences and a half', () => {
    expect(factFor('What does it cost?')).toMatch(/price/)
    expect(factFor('Is my data safe?')).toMatch(/separate/)
    expect(factFor('Can I undo something?')).toMatch(/undo/)
    expect(factFor('How do I use it?')).toMatch(/your own words/)
    expect(factFor('What can you do?')).toMatch(/run a hotel/)
    expect(factFor('Does it bring my bookings from cloud beds?')).toMatch(/Cloudbeds/)
    expect(factFor('How are you?')).toMatch(/well/)
    expect(factFor('Can you hear me?')).toMatch(/hear you/)
    expect(factFor('What does amber mean?')).toMatch(/amber is taken/)
    for (const f of FACTS) expect(f.say.length).toBeLessThan(190)
  })
  it('takes only what it knows from the browser', () => {
    expect(metFrom({ name: ' Maya ', x: 1, hotel: 5, uses: 'a'.repeat(200) })).toEqual({ name: 'Maya', uses: 'a'.repeat(80) })
    expect(metFrom(null)).toEqual({})
  })
})

describe('a question while somebody is shown around', () => {
  it('is answered from the hotel, or from what it knows about itself', () => {
    expect(answerIn('who leaves tomorrow', { say: 'Two guests leave tomorrow.', rows: [{ text: 'Elena Ruiz', sub: 'Room 214' }, { text: 'Ben Achter', sub: 'Room 218' }] })).toBe('Two guests leave tomorrow. Elena Ruiz, Room 214. Ben Achter, Room 218.')
    expect(answerIn('is my data safe', { say: 'I did not understand that.', lost: true })).toMatch(/separate/)
    expect(answerIn('is my data safe', null)).toMatch(/separate/)
    // Nothing is changed while somebody only looks.
    expect(answerIn('check in elena', { say: '', steps: [{ job: 'checkIn', args: {} }] as never })).toMatch(/^Yes, I can do that/)
    expect(answerIn('list everybody', { say: '40 guests.', rows: Array.from({ length: 40 }, (_, i) => ({ text: `A guest with quite a long name ${i}`, sub: 'who stays in one of the rooms for a very long time, and wants to stay even longer' })) })).toBe('40 guests.')
  })
  it('ends when they have seen enough', () => {
    for (const said of ['skip the tour', "that's enough", 'stop the tour please', 'let me try it myself']) expect(endsTour(said), said).toBe(true)
    for (const said of ['what is this', 'who leaves tomorrow', 'show me more']) expect(endsTour(said), said).toBe(false)
  })
})
