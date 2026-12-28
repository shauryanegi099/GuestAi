// Taking somebody out of texts, and leaving everybody else and every other word where it is.
import { describe, expect, it } from 'vitest'
import { eraser, traceOf, type Person } from '@/core/erase'

const who = (name: string, phone = '', email = ''): Person => ({ name, phone, email })
/** The others who are known here, and what the hotel calls its rooms. */
const HERE = { others: [] as Person[], words: ['King', 'Two Queens', 'Corner Suite', 'One king bed', '101', '102', '103', '104'] }
const without = (people: Person | Person[], here: Partial<typeof HERE> = {}) => eraser(traceOf([people].flat(), here.others ?? HERE.others, here.words ?? HERE.words), '…')

describe('what was typed about somebody', () => {
  const ann = without(who('Ann Lee', '+49 171 5558899', 'ann.lee@example.com'))
  it('loses them however they were written', () => {
    for (const [text, now] of [
      ['Taxi for Ann Lee', 'Taxi for …'], ['ANN LEE paid', '… paid'], ['ann lee paid', '… paid'], ['Ann was patient', '… was patient'], ['Mr Lee too, and Lee’s bag', 'Mr … too, and …’s bag'],
      ['Call 0171 555-88-99 or ann.lee@example.com', 'Call … or …'], ['+49 (171) 555 88 99!', '…!'], ['"Ann" wrote', '"…" wrote'], ['Lee, Ann: late', '…: late'], ['Taxi Ann, then dinner', 'Taxi …, then dinner'],
    ] as const) expect(ann.own(text)).toBe(now)
    expect(without(who('Quentin Zebra-Holt')).own('Quentin Zebra, laundry')).toBe('…, laundry')
    expect(without(who('Sun Li')).own('Taxi for Li')).toBe('Taxi for …')
    expect(without(who('Ed')).own('Taxi for Ed')).toBe('Taxi for …')
  })
  it('keeps everybody else, and all other words', () => {
    for (const text of ['Ann Leeman paid', 'Swapped with Tom Lee', 'Ann-Marie called', 'annual fee', 'Room 5558899123', 'fleet, sleeve', 'Added $7.00 for tea']) expect(ann.own(text)).toBe(text)
    expect(ann.other('Ann asked for tea')).toBe('Ann asked for tea')
    expect(without(who('May Price')).own('The price was wrong')).toBe('The price was wrong')
    for (const [name, text] of [['Grace Paid', 'Paid by cash'], ['Jan Novak', 'Two nights in Jan'], ['Tom King', 'King bed moved'], ['Theresa May', 'Until May']] as const) expect(without(who(name)).own(text)).toBe(text)
  })
})

describe('what was typed about anything else', () => {
  it('loses the whole name, the address and the number in all their spellings', () => {
    for (const [name, phone, text, now] of [
      ['José Zorrowúñez', '', 'Jose Zorrowunez lost a coat', '… lost a coat'],
      ['Quilian Zorrow', '', 'Zorrow, Quilian lost a coat', '… lost a coat'],
      ['Quilian Zorrow', '', 'Mr Zorrow lost a coat', 'Mr … lost a coat'],
      ['Quilian Zorrow', '', 'Coat of Q. Zorrow', 'Coat of …'],
      ['Quilian Zorrow', '', "Quilian Zorrow's coat", "…'s coat"],
      ['Quilian Zorrow', '', 'quilian zorrow lost a coat, QUILIAN ZORROW said', '… lost a coat, … said'],
      ['Quilian "Zed" Zorrow', '', 'Quilian "Zed" Zorrow lost a coat', '… lost a coat'],
      ['Zorrowine', '', 'Zorrowine lost a coat', '… lost a coat'],
      ['Jürgen Müller', '', 'Juergen Mueller lost a coat', '… lost a coat'],
      ['Anna-Lena Groß', '', 'Annalena Gross and Anna Lena Groß', '… and …'],
      ['Jan van der Berg', '', 'Coat of Jan Vanderberg', 'Coat of …'],
      ['Νίκος Ζορρος', '', 'Νίκος Ζορρος lost a coat', '… lost a coat'],
      ['王小明', '', '王小明的行李', '…的行李'],
      ['Quilian Zorrow', '+49 171 4443322', 'Call +49 (0)171 4443322 about the coat', 'Call … about the coat'],
      ['Quilian Zorrow', '+49 171 4443322 ext. 5', 'Call 0171 4443322 about the coat', 'Call … about the coat'],
      ['Quilian Zorrow', '+49 171 4443322', 'Call 0171.444.33.22, room 101', 'Call …, room 101'],
      ['Quilian Zorrow', '+49 171 4443322', 'Room 101 0049/171/4443322 x7', 'Room 101 …'],
      ['Quilian Zorrow', '0171 4443322', 'Call (+49) 171 4443322', 'Call …'],
      ['Quilian Zorrow', '+49 171 4443322', 'Call ٠١٧١ ٤٤٤٣٣٢٢', 'Call …'],
      ['Quilian Zorrow', '(906) 555-7788', 'Call 555-7788 at 8', 'Call … at 8'],
    ] as const) expect(without(who(name, phone)).other(text), text).toBe(now)
    const q = without(who('Quilian Zorrow', '', 'quilian@example.com'))
    for (const text of ['Write to QUILIAN@example.com', 'Write to quilian(at)example.com', 'Write to quilian at example dot com', 'Write to quilian+trip@example.com', 'Write to zorrow.q@work.example']) expect(q.other(text)).toBe('Write to …')
  })
  it('loses the name also with a letter, a partner or a title around it', () => {
    for (const [name, all] of Object.entries({
      'Quilian Zorrow': {
        'Quilian J. Zorrow lost a ring': '… lost a ring', 'Quilian James Zorrow lost a ring': '… lost a ring', 'Q. J. Zorrow': '…', 'Q.J. Zorrow': '…', 'QJ Zorrow': '…', 'Zorrow Q. lost a ring': '… lost a ring',
        'Quilian and Petra Zorrow': '… and Petra', 'Quilian & Petra Zorrow, 2 nights': '… & Petra, 2 nights', 'Petra and Quilian Zorrow': 'Petra and …', 'Mr & Mrs Q. Zorrow': 'Mr & Mrs …',
        'Hr. Zorrow, Dhr. Zorrow': 'Hr. …, Dhr. …', 'Mevr. Zorrow': 'Mevr. …', 'Sig. Zorrow': 'Sig. …', 'Mister Zorrow': 'Mister …', 'M. Zorrow': 'M. …', 'mr zorrow': 'mr …', 'Taxi for the Zorrows': 'Taxi for the …', 'Zorrow family': '… family',
        'Swap Mr Zorrow, Q. Miller and T. Baker': 'Swap Mr …, Q. Miller and T. Baker',
      },
      'Jan van der Berg': { 'Jan v.d. Berg lost a ring': '… lost a ring', 'Jan v/d Berg': '…', 'J. vd Berg': '…', 'Mr v.d. Berg': 'Mr …', 'Taxi for van der Berg, Jan': 'Taxi for …' },
      'Pablo Quast': { 'V.I.P. for P. Quast, V.I.P. at 5': 'V.I.P. for …, V.I.P. at 5', 'V.I.P. Quast': 'V.I.P. Quast' },
      'Anna King': { 'Taxi for A. King': 'Taxi for …', 'A King bed': 'A King bed', 'B. King': 'B. King', 'Mrs King, mrs king': 'Mrs …, mrs …' },
      'Una Stone': { 'Una and UNA STONE': '… and …' },
      '小明 王': { '王, 小明 lost a ring': '… lost a ring' },
    })) for (const [text, now] of Object.entries(all)) expect(without(who(name)).other(text), text).toBe(now)
    // One word is enough where their number, their address or the whole name stands too.
    const q = without(who('Quilian Zorrow', '+49 171 4443322', 'blue.sky77@example.com'))
    for (const [text, now] of [
      ['ZORROW, 0171 4443322', '…, …'], ['Quilian (blue.sky77@example.com) and Una Miller', '… (…) and Una Miller'], ['Mr Zorrow lost a ring. Zorrow will call', 'Mr … lost a ring. … will call'],
      ['Quilian Zorrow, and Quilian Miller too', '…, and Quilian Miller too'], ['Zorrow, 0171 5553322', 'Zorrow, 0171 5553322'],
    ] as const) expect(q.other(text), text).toBe(now)
    // A number behind the name is theirs, also when nobody has written it down anywhere else, but not when somebody else was named since, or something else begins.
    for (const [text, now] of [
      ['Quilian Zorrow lost a ring. Please call 0160 1234567', '… lost a ring. Please call …'], ['Quilian Zorrow (new.one@example.com, +49 160 1234567) lost a ring', '… (…, …) lost a ring'], ['Quilian Zorrow, 104 0160 1234567', '…, 104 …'], ["Mr Zorrow's mobile is 0160 1234567.", "Mr …'s mobile is …."],
      ['Quilian Zorrow 0160 1234567, Ines 0160 7654321', '… …, Ines 0160 7654321'], ['Quilian Zorrow and Grace Hall, 0160 1234567', '… and Grace Hall, 0160 1234567'], ['Quilian Zorrow left. Lamp broken. Call 030 1234567', '… left. Lamp broken. Call 030 1234567'], ['Window broken by Quilian Zorrow, glazier 030 1234567', 'Window broken by …, glazier 030 1234567'],
      ['Quilian Zorrow, 24.12.2026 - 27.12.2026', '…, 24.12.2026 - 27.12.2026'], ['Group of Quilian Zorrow: 101 102 103 104', 'Group of …: 101 102 103 104'], ['Voucher of Quilian Zorrow: 4711081522', 'Voucher of …: 4711081522'],
    ] as const) expect(q.other(text), text).toBe(now)
    // Two letters in front of the @ are enough for an address.
    for (const text of ['jl@example.net', 'jl(at)example(dot)net', 'jl [at] example.net', 'JL at example dot net', 'jl @ example.net']) expect(without(who('Jean Zarquon', '', 'jl@example.net')).other(`Write to ${text} today`), text).toBe('Write to … today')
  })
  it('keeps words, days and months when somebody is called like them', () => {
    for (const [name, text] of [
      ['Plumber', 'Call the plumber before 9. Plumber comes at 3'], ['Dawn', 'Leaves at dawn. Dawn is at 6'], ['April May', 'Closed in April, May and June'], ['April May', 'Comes back in May, April is too cold'], ['June May', 'Closed May June July'], ['Rose Garden', 'Table in the Rose Garden'],
      ['Will Pay', 'Guest will pay on Friday'], ['Will Hall', 'Frau will wait in the hall'], ['Bo Garden', 'Garden party at 5'], ['Tom King', 'King family room'], ['Early Bird', 'Early bird breakfast at 6'], ['Amber', 'The amber light is on'], ['Grace Hall', 'Hall, 5 m. hall light'],
    ] as const) expect(without(who(name)).other(text), text).toBe(text)
    // Written as a name it is one.
    for (const [name, text, now] of [
      ['Dawn', 'Taxi for Dawn', 'Taxi for …'], ['April May', 'Ring of April May found', 'Ring of … found'], ['Rose Garden', 'Rose Garden lost a ring', '… lost a ring'], ['Will Pay', 'Taxi for Will Pay', 'Taxi for …'], ['Tom King', 'Taxi for the King family', 'Taxi for the … family'],
    ] as const) expect(without(who(name)).other(text), text).toBe(now)
  })
  it('keeps ordinary words that are also a name', () => {
    for (const [name, text] of [
      ['Walk In', 'Wants a walk in shower. You can walk in from 3 pm'], ['Room 3', 'Door between this room and Room 3 is loose'], ['Room 3', 'Not room 3, it is loud'], ['Room Service', 'Room Service at 11'], ['No Name', 'No Name on the bill'], ['Late Arrival', 'Late Arrival'],
      ['No Show', 'No show last year'], ['Early Bird', 'Asked for the early bird price'], ['Do Not', 'Do not disturb'], ['Art Work', 'The art work in 12 fell down'],
      ['Will Call', 'Her son will call about the cot. Peanut allergy.'], ['Rose Garden', 'Wants the room over the rose garden'], ['Grace Hall', 'Dinner in the hall'], ['Mark Twin', 'Please mark twin beds'], ['Bill Due', 'The bill due is $50'], ['May Day', 'Arrives after May day'],
      ['Zorrow', 'Meets Una Zorrow here'], ['Ed', 'Ed Miller left his coat'], ['Ann Price', 'For ann, price on request'],
    ] as const) expect(without(who(name)).other(text)).toBe(text)
    expect(without(who('Grace Hall')).other('Coat of Grace Hall')).toBe('Coat of …')
  })
  it('keeps what can mean somebody else who is here', () => {
    const others = [who('Una Zorrow', '+49 30 1234567'), who('Ann Lee'), who('Agency', '020 7946 0958', 'trips@agency.example')]
    expect(without(who('Quilian Zorrow'), { others }).other('Mr Zorrow and Quilian Zorrow lost a coat')).toBe('Mr Zorrow and … lost a coat')
    // The letter says that it is not Una, and it can be Quentin.
    expect(without(who('Quilian Zorrow'), { others }).other('Q. Zorrow lost a coat')).toBe('… lost a coat')
    expect(without(who('Quilian Zorrow'), { others: [who('Quentin Zorrow')] }).other('Q. Zorrow lost a coat')).toBe('Q. Zorrow lost a coat')
    expect(without(who('Quilian Zorrow'), { others }).other('Quilian and Petra Zorrow')).toBe('… and Petra Zorrow')
    expect(without(who('Ann Lee'), { others }).other('Ann Lee lost a coat')).toBe('Ann Lee lost a coat')
    expect(without(who('Ann Lee'), { others }).own('Taxi for Ann Lee')).toBe('Taxi for …')
    expect(without(who('Bo Ek', '+44 20 7946 0958', 'trips@agency.example'), { others }).other('Agency: 020 7946 0958, trips@agency.example')).toBe('Agency: 020 7946 0958, trips@agency.example')
  })
  it('keeps numbers that only look a little like theirs', () => {
    for (const [phone, text] of [['123456', 'Booking 9123456 from the agency'], ['+44 7700 900123', 'Call 07700 900124'], ['+1 555 010 1234', 'amount 1,555,010,1234'], ['+1 906 555 7788', 'Call 0171 555 7788'], ['+49 171 4443322', 'Paid $4,443,322.00 for rooms 171 to 174']] as const) expect(without(who('Zz Qq', phone)).other(text)).toBe(text)
    expect(without(who('Zz Qq', '', 'an@b.co')).other('Ivan@b.co, m.an@b.co, an@b.com')).toBe('Ivan@b.co, m.an@b.co, an@b.com')
  })
})

describe('a sentence of the record', () => {
  const say = (name: string, text: string, pieces: [string, string][] = [], here: Partial<typeof HERE> = {}) => without(who(name), here).line(text, pieces, true)
  it('loses only the name, and keeps days, room types and everything the program says', () => {
    for (const [name, text, now] of [
      ['Dec Hall', 'Booked Dec Hall, King, Fri 25 Dec to Sun 27 Dec, 1 person, $100.00', 'Booked …, King, Fri 25 Dec to Sun 27 Dec, 1 person, $100.00'],
      ['Tom King', 'Booked Tom King, King, Fri 25 Dec to Sun 27 Dec', 'Booked …, King, Fri 25 Dec to Sun 27 Dec'],
      ['Sun Li', "Changed Sun Li's dates: Fri 25 Dec to Sun 27 Dec, same price", "Changed …'s dates: Fri 25 Dec to Sun 27 Dec, same price"],
      ['May', 'Booked May, King, Fri 1 May to Sun 3 May', 'Booked …, King, Fri 1 May to Sun 3 May'],
      ['Ann Lee', 'Swapped Ann Lee to 3 and Ann Leeman to 4', 'Swapped … to 3 and Ann Leeman to 4'],
      ['Ann Lee', 'Checked in Ann Lee (booking 4104) to 3', 'Checked in … (booking 4104) to 3'],
      ['Ann Lee', 'Marked the conversation with Lee, Ann as done', 'Marked the conversation with … as done'],
    ] as const) expect(say(name, text)).toBe(now)
    expect(say('Ann Lee', 'Swapped Ann Lee to 3 and Mary Ann Lee to 4', [], { others: [who('Mary Ann Lee')] })).toBe('Swapped … to 3 and Mary Ann Lee to 4')
  })
  it('loses what people typed in it by the rules for typed text', () => {
    expect(say('Ann Lee', 'Took $5.00 off the bill of Ann Lee: Ann was patient', [['Ann was patient', '… was patient']])).toBe('Took $5.00 off the bill of …: … was patient')
    expect(say('Ann Lee', 'Added $5.00 for Lee to the bill of Ann Lee', [['Lee', '…']])).toBe('Added $5.00 for … to the bill of …')
    // A sentence about somebody else, who can have the same name.
    expect(without(who('Ann Lee')).line('Added $5.00 for a gift for Ann Lee to the bill of Ann Lee', [['a gift for Ann Lee', 'a gift for …']], false)).toBe('Added $5.00 for a gift for … to the bill of Ann Lee')
  })
})

it('a long text with nothing of theirs costs next to nothing', () => {
  const e = without(who('Quilian Zorrow', '+49 171 4443322', 'quilian@example.com'))
  const texts = ['0 1 '.repeat(20_000), 'Ann Lee, '.repeat(9000), "'’".repeat(40_000), 'zorro '.repeat(13_000), `${'zorrow '.repeat(500)}`, '4443322 '.repeat(500)]
  for (const text of texts) {
    const from = performance.now()
    e.other(text)
    e.own(text)
    expect(performance.now() - from).toBeLessThan(400)
  }
})
