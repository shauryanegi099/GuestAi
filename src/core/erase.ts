// Takes somebody out of texts: out of what people typed, and out of the sentences of the record.
// Names are also words. "Grace", "Hall", "May" and "King" stand in many texts that mean nobody. So a name counts by how much of it is there, how it is written, and whom the text is about.
import { addresses, AT, contacts, contactsIn, DOT } from './contacts'
import { typed } from './read'
import { searchKey } from './words'

export interface Person {
  name: string
  email: string
  phone: string
}
/** Everything that can mean somebody who has to go. It can be written down and used again later. */
export interface Trace {
  /** Every name, address and number they ever had here. */
  people: Person[]
  /** What others here have too: words of a name together, with the letters they begin with, an address, the end of a number. In a text about something else it can mean them. */
  shared: string[][]
  /** Words of the name that this hotel uses for something else, such as a room type. */
  plain: string[]
  /** The numbers of the rooms. One after the other they look like a telephone number. */
  rooms?: string[]
}
export interface Eraser {
  /** Something typed about their own stay. */
  own(text: string): string
  /** Something typed about anything else. */
  other(text: string): string
  /** A sentence of the record. pieces: what people typed in it, and what becomes of that. theirs: it is about them, so the program named them too. */
  line(text: string, pieces: readonly Piece[], theirs: boolean): string
  /** Whether their own address or number stands in a text. */
  reaches(text: string): boolean
  /** Whether they can be in a long text at all. Quick, and only sure when it says no. */
  maybe(text: string): boolean
}
export type Piece = readonly [was: string, now: string]

// ---- words that are also names

const set = (words: string) => new Set(words.trim().split(/\s+/))
const DATES = set(`
  jan january januar feb february februar mar march mars marz marzo apr april avril abril may mai mayo jun june juin juni junio jul july juli julio aug august sep sept september oct october oktober nov november dec december dezember
  mon monday montag tue tues tuesday dienstag wed wednesday mittwoch thu thur thurs thursday donnerstag fri friday freitag sat saturday samstag sun sunday sonntag domingo`)
/** Words of ordinary life, the months, the days, and what hotels and this program write. One of them alone is no name. */
const ORDINARY = new Set([...DATES, ...set(`
  tel telephone telefon mobile cell cellphone handy whatsapp fax passport today tomorrow tonight yesterday morning noon afternoon evening eve night nights midnight day days week weeks weekend month months year years spring summer autumn fall winter easter christmas holiday holidays time times hour hours minute minutes early earlier late later soon now then before after until since during again always never once twice
  one two three four five six seven eight nine ten first second third last next half double single triple twin twins
  a an the and or but of for from to in on at by with without as if so than there here this that these those who what when where why how all any both each every some many more most much less few other own same very too also not no yes ok okay please thank thanks only just still about over under near off left right up down out into through between back away
  i he she it they we you me him her them us my his its our your their sir madam is are was were be been am do does did done has have had can could will would shall should may might must
  ask asks asked bring brings brought call calls called calling cancel cancelled canceled change changes changed charge charged check checks checked chance chase choose clean cleaned cleaning cleaner close closed come comes came coming cook cost costs cut deal drink drive drop eat enter fell find found forget forgot get gets got give gives gave given go goes gone going hand handle hang hear heard help helps hold hope hopes hunt keep keeps kept know knows leave leaves leaving let like likes liked look looks lose lost love loves made make makes mark marks marked mean means meet meets met miss missed mix move moves moved need needs needed note notes noted notice open opens opened order orders ordered owe owes park pay pays paid paying pick play plays pray press pull push put reach read ready record recorded refund refunded rent repair replace report reports reported rest ride ring rings rang rise rush save saw say says said see seen sell send sends sent serve share show shows sign sing sit skip sleep sleeps slept smoke smokes sold speak speaks stand start stay stays stayed staying stop stops swap swapped swim take takes taken taking talk talks tell tells told took touch transfer travel travels tried try turn turned use used visit wait waits waited waiting wake walk walks walkin wash want wants wanted watch wear win wish wishes work works worked write writes wrote
  account address adult adults agency agent airline airport alarm allergic allergy amount angel animal anniversary apartment area arm arrival arrive arrived arrives arriving art baby bacon bag bags baker ball balcony band bank bar basil bath bathroom bay beach bean beans bear bed beds bedroom beer bell belt bench berry bike bill bills bird birds birthday bishop black blanket blind block blocked bloom blue board boat body bond book booked booking bookings books bottle bottom bow bowl box boy branch bread break breakfast bridge broken brother brown brunch building bull bus bush business butler butter cab cabin cable cake camp candle candy car card cards care case cash cat cats ceiling cellar chair chamber cheap cheese cherry child children chip church city clerk cliff clock coat code coffee coin cold colour company condition conference contact conversation corner cot count country couple course court cousin cover cream crew crib cross crystal cup curtain customer dad dance dancing dates daughter dear deep deer deposit desk detail details dinner dirty discount dish disturb doctor dog dogs dollar dollars door doors dress driver duck due dust earl earth east edge egg eggs elevator email empty end english entrance euro event extra eye face fair faith family fan farm farmer fast father fee fees feet field fields file film fine finger fire fish flag flat flight flood floor floors flower flowers fly fog food foot force ford forest fork fox frame frank free french fresh friend friends front frost fruit full game garage garden gardens gas gate gay gentle german gift ginger girl glass gluten gold golden good grace grand grass gray great green grey ground group guard guest guests guide gun guy gym hair hall ham hammer happy harbor harbour hard hart head heart heat heater hedge high hill hills hole holy home honest honey honeymoon horn horse hose host hot hotel house houses hunter husband ice idea inn inside iron island issue jacket jasmine jeans job joy judge juice junior kettle key keys kid kids kind king kings kitchen kiss kite knee knife knight lad ladder lady lake lamb lamp land lane large laundry lavender law lead leaf leg lemon letter level lid life lift light lights lily lime line linen lines link lion list little living lobby lock locked loft long lord loud low lucky lunch machine magic maid mail main major man manager map market master mat match max maximum medium member merry message messages mice middle mild miles milk mill min mini minibar minimum mint mirror mission model mom money moon mother mountain mouse mouth museum music nail name names neck nephew new news nice niece noble nobody noise noisy normal north nose nothing number numbers nurse nut nuts oak ocean office oil old olive orange outside page pages paint pan paper parcel parking part party pass past pat patience peace peach pear pearl pen penny people pepper perfect person pet pets phone photo piano picture pie pillow pillows pin pine pink pipe place plain plan plane plant plate plum pocket point pole police pond pool poor pope port porter post pot pound pounds power present price prices prince princess private problem property public purple quarter queen queens question quick quiet rabbit rail rain rainbow reason reception red reed regular remote request reservation reserved restaurant rice rich river rivers road robe rock roll roof room rooms root rope rose rosemary roses rough round row ruby rug rule rusty safe sage sail saint sale salmon salt sand sands sandy school sea seat security service set shade shadow shampoo sharp sheet sheets shell shepherd ship shirt shoe shoes shop shore short shot shower showers shuttle sick side silver sink sister size skin sky slow small smart smell smile smooth snack snow soap sofa soft somebody someone something son song sorry sound soup source south spa space spare special speed spice spoon spot square stain stair stairs star stars station steam steel steep step stern sticky stone storage storm story stove straight strange stream street strong studio stuff sugar suit suitcase suite suites sunny sunset supper surprise swan sweet table tall tap taxi tea team tears teeth television temple terrace test thick thin thing things ticket tide tie tiger tile tip tired toast toilet tonic top tour towel towels tower town toy train tray treasure tree trees trip trouble truck true tub tube tv twig type ugly umbrella uncle unit unknown urgent valley van vegan vegetarian view village vine violet vip visitor voice voucher wall wallet warm water waters wave way weather wedding welcome well wells west wet wheel wheelchair white wife wifi wild willow wind window windows wine wing wise wolf woman women wonder wood woods word words world wrong yard yellow young
  ac am pm id usd eur gbp ref nr expedia online website reservations maintenance`)])
/** These are a name when they are written like one: "Taxi for Dawn", and not "Taxi at dawn". */
const EITHER = set('dawn dusk amber coral jade opal hazel heather holly iris ivy daisy poppy robin painter carpenter gardener barber singer dancer coach chef curry brandy sherry crown charity')
/** With one of these in front it is a thing: "in the Rose Garden". */
const THE = set('the our your this that every no')
/** Whom a hotel calls, without saying a name. */
const ROLES = set('plumber electrician technician contractor builder builders decorator tiler roofer glazier welder photographer journalist inspector auditor surveyor architect engineer mechanic locksmith handyman caretaker janitor courier supplier florist landlord neighbour neighbor pilot pilots bride groom musician musicians trainer translator consultant lawyer student students intern teacher teachers tourist tourists taxi cab limo shuttle driver garage doctor dentist vet police ambulance hospital pharmacy insurance embassy consulate airline agency company shop restaurant bank laundry')
/** A name made only of these is nobody's name: a receptionist wrote down what was going on. */
const NOBODY = new Set([...ROLES, ...set('walk in walkin out of the and or for no not do a an room rooms service guest guests name names unknown somebody someone nobody person people group crew staff team test vip booking reservation block blocked hold house use day night audit maintenance order company party wedding conference corporate airline tour agency early late arrival departure show reserved owner manager front desk reception hotel phone email website online number new old extra bed tba tbd tbc na xx xxx')])
/** Some of them are ordinary words too: in "guest will pay" and "the family king" nobody is called so. */
const TITLES = set('mr mrs ms miss mx mister dr doctor prof professor sir madam herr herrn hr hrn frau fam family familie monsieur madame mme mlle senor senora senorita sr sra srta signor signora signorina dott dottore dhr mevr mevrouw mw fru')
/** Titles too, but only in front of a name, because somebody can also be called that. The second ones need their dot: "M. Zorrow". */
const [FRONT, DOTTED] = [set('guest heer don ra ssa'), set('m sig fr')]
/** And behind a name. In the second one the name can be an ordinary word, but there is also a King family room. */
const [FAMILY, FAMILY_ONLY] = [/^\s+(?:famil(?:y|ie|ia|le)|party)(?!\p{L})/iu, /^\s+famil\p{L}+(?!\p{L}|\s+(?:room|suite))/iu]
/** What stands inside a name and says nothing alone, as in "van der Berg" or "v.d. Berg". */
const SMALL = set('van von der den dem de del della di da do dos das du la las le les los el al bin bint ibn ben ter ten te zu zum zur af av v d vd')
const AND = set('and und y e i et')
/** "Quilian and Petra Zorrow": what can stand between a first name and the last name of both. */
const BOTH = /^(?:\s*(?:[&+/,]|(?:and|und|y|e|i|et|en|og|och)(?=\s))\s*\p{Lu}[\p{L}\p{M}’'-]*)+\s*$/u

// ---- texts as words

const MARKS = "'‘’ʻʼ`´"
/** Letters with dots between them are one word: V.I.P., v.d. */
const WORD = new RegExp(`\\p{L}(?:\\.\\p{L})+(?![\\p{L}\\p{M}\\p{N}${MARKS}])|[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N}${MARKS}\\u200c\\u200d]*`, 'gu')
const OWNER = new RegExp(`[${MARKS}]s?$`, 'iu')
/** What may stand between two words of one name: "Lee, Ann", "Ann-Marie", 'Ann "Annie" Lee'. */
const GLUE = /^[\s.,_/\\()"“”„'‘’\-\u2010-\u2015]{1,3}$/u
/** Written as a name, with a capital in front. Not "will", and not "WILL". */
const CAPITAL = /^\p{Lu}(?!\p{Lu})/u
const DIGITS = /^\p{N}+$/u
/** Scripts that leave no space between a name and the next word. */
const CLOSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u

// Who has no ü on the keyboard writes ue.
const WIDE: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', å: 'aa', ø: 'oe' }
const wide = (text: string) => text.normalize('NFC').toLowerCase().replace(/[äöüåø]/g, c => WIDE[c]!)

interface Word {
  raw: string
  /** How it is compared: without capitals and accents, and the same with ue for ü. */
  keys: readonly [key: string, wide: string]
  from: number
  to: number
}
/** "Lee’s" is Lee, and the rest is no part of the word. "LEE/ANNMRS" is how airlines write Mrs Ann Lee. */
const wordsOf = (text: string): Word[] =>
  [...text.matchAll(WORD)].map(m => {
    const whole = m[0].replace(OWNER, '')
    const raw = text[m.index - 1] === '/' ? whole.replace(/(?<=^\p{Lu}{2,})(?:MRS?|MS|MISS)$/u, '') : whole
    return { raw, keys: [searchKey(raw), searchKey(wide(raw))], from: m.index, to: m.index + whole.length }
  })
/** Several words written as one: "Annalena" for Anna-Lena. */
const joined = (words: readonly Word[]) => [0, 1].map(k => words.map(w => w.keys[k]!).join(''))
/** The words of a name, without titles. */
function partsOf(name: string): Word[] {
  const all = wordsOf(name)
  const own = all.filter(w => !TITLES.has(w.keys[0]))
  return own.length ? own : all
}
/** The words that say who it is. */
const strongOf = (parts: readonly Word[]) => parts.filter((w, i) => !(i > 0 && i < parts.length - 1 && (SMALL.has(w.keys[0]) || AND.has(w.keys[0]))))
/** How "Q. Zorrow" is compared: "q." can be everybody whose other name begins like that. */
const letterOf = (key: string) => `${[...key][0]}.`
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Where something stands in a text as a whole: "Ann Lee" is no part of "Ann Leeman", and none of "Ann Lee-Smith". longer: somebody else is called that and more, as "Mary Ann Lee". */
function indexOfWhole(text: string, what: string, longer: boolean): number {
  const word = [/^[\p{L}\p{N}]/u, /[\p{L}\p{N}]$/u].map(end => end.test(what))
  for (let at = text.indexOf(what); at >= 0; at = text.indexOf(what, at + 1)) {
    const [before, behind] = [text.slice(0, at), text.slice(at + what.length)]
    if (word[0] && /(?:[\p{L}\p{N}]|\p{L}-)$/u.test(before.slice(-3))) continue
    if (word[1] && /^(?:[\p{L}\p{N}]|-\p{L})/u.test(behind.slice(0, 3))) continue
    if (longer && (/[\p{Ll}\p{N},]\s\p{Lu}[\p{L}\p{M}’'-]*\s$/u.test(before.slice(-40)) || /^\s\p{Lu}\p{Ll}/u.test(behind.slice(0, 5)))) continue
    return at
  }
  return -1
}

// ---- telephone numbers and addresses

/** All digits, without the zeros in front and what stands behind "ext.". */
const numberOf = (phone: string) => typed(phone).replace(/\s*(?:ext|x|#).*$/i, '').replace(/\D/g, '').replace(/^0+/, '')
/** The part that is the same however a number is written: with the code of the country, or with a zero instead. */
const endOf = (number: string) => number.slice(-9)
/** Digits in groups, and what may stand behind a telephone number. */
const NUMBER = /\p{Nd}+(?:[\s().\-/·_\u2010-\u2015]{1,3}\p{Nd}+)*/gu
const EXTENSION = /^,?\s*(?:ext(?:ension)?[.:]*|x|#)\s*\p{Nd}{1,6}(?!\p{Nd})/iu

/** Whether these digits are the number. abroad: a plus stands in front, so the code of a country can be there. alone: they are not the end of a longer number. */
function sameNumber(said: string, number: string, abroad: boolean, alone: boolean): boolean {
  const d = said.replace(/^0+/, '')
  if (d.length < 6) return false
  if (d.length < 9) return d === number || (alone && number.endsWith(d))
  if (number.length < 9) return d.endsWith(number) && (abroad || said.startsWith('0'))
  // "+49 (0)171", "0049 171", "0171" and "171" are the same in front of the last nine digits.
  const [a, b] = [d, number].map(x => x.slice(0, -9).replace(/0/g, '')) as [string, string]
  return endOf(d) === endOf(number) && (b.endsWith(a) || ((abroad || said.startsWith('00')) && a.endsWith(b)))
}
function withoutNumbers(text: string, numbers: readonly string[], by: string): string {
  let [out, at] = ['', 0]
  for (const run of text.matchAll(NUMBER)) {
    const groups = [...run[0].matchAll(/\p{Nd}+/gu)].map(g => ({ d: typed(g[0]), from: run.index + g.index, to: run.index + g.index + g[0].length }))
    const long = /[+(]/.test(text[run.index - 1] ?? '') || groups[0]!.d.startsWith('0')
    for (let i = 0; i < groups.length; i++) {
      for (let j = Math.min(groups.length, i + 15); j > i; j--) {
        let [from, to] = [groups[i]!.from, groups[j - 1]!.to]
        const said = groups.slice(i, j).map(g => g.d).join('')
        const abroad = text[from - 1] === '+'
        if (!numbers.some(n => sameNumber(said, n, abroad, !i || !long))) continue
        to += EXTENSION.exec(text.slice(to, to + 30))?.[0].length ?? 0
        if (abroad) from--
        // Both brackets go, or none.
        if (text[from - 1] === '(' && text.slice(from, to).includes(')')) from--
        out += text.slice(at, from) + by
        at = to
        i = j - 1
        break
      }
    }
  }
  return out + text.slice(at)
}

/** One address in all its spellings: "john@example.com", "john (at) example.com", "john at example dot com". */
const spelled = (email: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}]|[\\p{L}\\p{N}][._%+-])${[...email].map(c => (c === '@' ? AT : c === '.' ? `\\s?${DOT}\\s?` : literal(c))).join('')}(?![\\p{L}\\p{N}])`, 'giu')

/** What says whose address it is: the part in front of the @, or all of it when that is only a letter or two. */
const mailbox = (address: string) => {
  const box = address.split(new RegExp(AT, 'i'))[0]!
  return box.length > 2 ? box : address
}

// ---- one person

/** people: everything somebody was ever called here. others: everybody else. words: what this hotel calls its rooms and types. */
export function traceOf(people: readonly Person[], others: Iterable<Person>, words: readonly string[]): Trace {
  const own = new Set(people.flatMap(p => partsOf(p.name).map(w => w.keys[0])))
  const letters = new Set([...own].map(letterOf))
  const mails = new Set(people.map(p => p.email.toLowerCase()).filter(Boolean))
  const ends = new Set(people.map(p => endOf(numberOf(p.phone))).filter(Boolean))
  const shared = new Map<string, string[]>()
  const both = (what: string[]) => what.length && shared.set(what.join(' '), what)
  for (const o of others) {
    const key = searchKey(o.name)
    // Most people have nothing in common with them, so this is asked first.
    if ([...own].some(w => key.includes(w))) {
      const theirs = [...new Set(partsOf(o.name).map(w => w.keys[0]))]
      if (theirs.some(w => own.has(w))) both([...theirs.filter(w => own.has(w)), ...new Set(theirs.map(letterOf).filter(l => letters.has(l)))])
    }
    if (mails.has(o.email.toLowerCase())) both([o.email.toLowerCase()])
    const end = o.phone && endOf(numberOf(o.phone))
    if (end && ends.has(end)) both([end])
  }
  const hotel = new Set(words.flatMap(w => wordsOf(w).flatMap(x => x.keys)))
  const all = new Map(people.map(({ name, email, phone }) => [JSON.stringify([name, email, phone]), { name, email, phone }]))
  return { people: [...all.values()], shared: [...shared.values()], plain: [...own].filter(w => hotel.has(w)), rooms: words.filter(w => DIGITS.test(w)) }
}

/** by: what stands there instead. */
export function eraser({ people, shared, plain, rooms = [] }: Trace, by: string): Eraser {
  const isShared = (what: readonly string[]) => shared.some(s => what.every(w => s.includes(w)))
  const ordinary = (w: string) => ORDINARY.has(w) || plain.includes(w) || DIGITS.test(w)
  // "Mr Day" is somebody. "Day Use" is not.
  const names = people.map(p => ({ all: wordsOf(p.name), parts: partsOf(p.name) })).filter(({ all, parts }) => parts.length && (parts.length < all.length || !parts.every(w => NOBODY.has(w.keys[0]) || DIGITS.test(w.keys[0])))).map(n => n.parts)
  const own = new Set(names.flatMap(n => strongOf(n).map(w => w.keys[0])))
  /** Every way to write one of the words, or up to three of them as one, and the words it stands for. */
  const known = new Map<string, string[]>()
  for (let n = 3; n; n--) for (const name of names) for (let i = 0; i + n <= name.length; i++) for (const key of joined(name.slice(i, i + n))) if (n === 1 || !ORDINARY.has(key)) known.set(key, name.slice(i, i + n).map(w => w.keys[0]))
  const [begins, ends] = [0, -1].map(i => new Set(names.map(n => n.at(i)!.keys[0]))) as [Set<string>, Set<string>]
  const often = (w: string) => Math.max(...names.map(n => n.filter(x => x.keys[0] === w).length))
  /** The last names with a "van der" in front of them. */
  const van = new Set(names.flatMap(n => n.flatMap((w, i) => (i && SMALL.has(n[i - 1]!.keys[0]) ? [w.keys[0]] : []))))
  const mails = [...new Set(people.map(p => p.email.toLowerCase()).filter(Boolean))].map(email => ({ email, like: spelled(email) }))
  const numbers = [...new Set(people.map(p => numberOf(p.phone)).filter(n => n.length > 5))]
  const close = people.map(p => p.name).filter(n => CLOSE.test(n) && n.length > 1).flatMap(n => [n, n.replace(/\s/g, '')])

  // Most texts have nothing of theirs, and there can be many thousands. This finds out quickly.
  const longest = (email: string) => searchKey(mailbox(email).split(/[^\p{L}\p{N}]+/u).sort((a, b) => b.length - a.length)[0]!)
  const needles = [...new Set([...names.flatMap(n => strongOf(n).flatMap(w => w.keys)), ...mails.map(m => longest(m.email))])]
  const tails = numbers.map(n => n.slice(-6))
  const maybe = (text: string) => {
    const has = (key: string) => needles.some(n => key.includes(n))
    if (has((/^[\w ,:;!?$%&"/()]*$/.test(text) ? text.toLowerCase() : searchKey(text)).replace(/ /g, ''))) return true
    if (/[äöüåø]/i.test(text) && has(searchKey(wide(text)).replace(/ /g, ''))) return true
    const digits = tails.length ? (/[^\P{Nd}0-9]/u.test(text) ? typed(text) : text).replace(/\D+/g, '') : ''
    return tails.some(t => digits.includes(t))
  }

  /** Without their addresses and numbers. */
  function reach(text: string, mine: boolean): string {
    for (const { email, like } of mails) if (mine || !isShared([email])) text = text.replace(like, () => by)
    return withoutNumbers(text, mine ? numbers : numbers.filter(n => !isShared([endOf(n)])), by)
  }
  /** Without any other address that has their name in it. */
  const mailed = (text: string, mine: boolean) =>
    addresses(text, address => {
      const name = searchKey(mailbox(address)).replace(/[^\p{L}\p{N}]/gu, '')
      const has = [...own].filter(w => w.length > 2 && name.includes(w))
      return (has.length > 1 || has.some(w => w.length > 4 && !ordinary(w))) && (mine || !isShared(has)) ? by : address
    })

  /** Goes through a text word by word. Words that stand together and belong to one name are looked at together. sure: it is about them, so one word of the name can be enough. */
  function named(text: string, mine: boolean, sure: boolean): string {
    const words = wordsOf(text)
    const [raw, key] = [(i: number) => words[i]?.raw ?? '', (i: number) => words[i]?.keys[0] ?? '']
    const capital = (i: number) => CAPITAL.test(raw(i))
    /** A word that is written as a name and means nothing else. */
    const nameAt = (i: number) => raw(i).length > 1 && capital(i) && !ordinary(key(i)) && !TITLES.has(key(i))
    /** What stands between a word and the next one. */
    const gap = (i: number) => (words[i] && words[i + 1] ? text.slice(words[i]!.to, words[i + 1]!.from) : '')
    /** The words of the name that begin here, and how many words of the text they are. */
    const partAt = (i: number) => {
      for (let n = Math.min(3, words.length - i); n > 0; n--) {
        const near = Array.from({ length: n - 1 }, (_, k) => gap(i + k)).every(g => /^[\s.\-\u2010-\u2015]$/u.test(g))
        const keys = near && joined(words.slice(i, i + n)).map(k => known.get(k)).find(Boolean)
        if (keys) return { n, keys }
      }
      const keys = several(i) && (known.get(key(i).slice(0, -1)) ?? known.get(key(i).slice(0, -2)))
      return keys ? { n: 1, keys } : null
    }
    /** "The Zorrows" */
    const several = (i: number) => key(i - 1) === 'the' && key(i).endsWith('s') && !known.has(key(i))
    /** Letters that can stand for a name: "Q.", "Q.J.", "QJ". Without a dot, "I" and "A" are words. */
    const dotted = (i: number) => /^\p{L}(?:\.\p{L})*$/u.test(raw(i)) && text[words[i]!.to] === '.'
    const short = (i: number) => (dotted(i) && raw(i).length < 2) || (/^(?:\p{Lu}{1,3}|\p{L}(?:\.\p{L}){1,2})$/u.test(raw(i)) && ![ORDINARY, TITLES, AND, SMALL].some(all => all.has(key(i))))
    /** Whether these letters stand for a word of the name that was not said. */
    const standsFor = (i: number, said: readonly string[]) => [...own].some(w => !said.includes(w) && letterOf(w) === letterOf(key(i)))
    /** Whether the next word can belong to the same name. "Lee, Ann" is one name, and "for ann, price on request" is not. */
    const goesOn = (i: number) => GLUE.test(gap(i)) && (!gap(i).includes(',') || [i, i + 1].every(k => !/^\p{Ll}/u.test(raw(k))))
    /** All that belongs to one name from this word on, also when something stands in it that is not theirs: "Quilian J. Zorrow", "Quilian James Zorrow", "Jan v.d. Berg". */
    const run = (i: number) => {
      // letters: where they stand. In "Mr Zorrow, Q. Miller" it is a letter of Miller. last: the last word that says who it is. strange: how many others may stand in it.
      const [all, letters]: [string[], number[]] = [[], []]
      let [k, last, big, strange] = [i, -1, true, 4]
      const isMore = () => /^\s$/.test(gap(k - 1)) && /^[\s-]$/.test(gap(k)) && (capital(k) || !(capital(k - 1) || ordinary(key(k)))) && !TITLES.has(key(k)) && !!partAt(k + 1)?.keys.some(w => ends.has(w) && !all.includes(w))
      do {
        const p = partAt(k)
        // "Li Li" is one name, and "Ann Ann" is said twice.
        if (p?.keys.every(w => all.filter(x => x === w).length >= often(w))) break
        if (p) {
          all.push(...p.keys)
          if (p.keys.some(w => own.has(w))) last = k + p.n - 1
          big &&= words.slice(k, k + p.n).every(w => SMALL.has(w.keys[0]) || AND.has(w.keys[0]) || CAPITAL.test(w.raw))
          k += p.n
        } else if (short(k) && standsFor(k, all) && (k === i || ([last, letters.at(-1)].includes(k - 1) && !(nameAt(k + 1) && /^\.?\s+$/.test(gap(k)))))) letters.push(k++)
        else if (strange-- && (SMALL.has(key(k)) || ((all.length || letters.length) && (short(k) || isMore())))) k++
        else break
      } while (goesOn(k - 1) && (all.length || !gap(k - 1).includes(',')))
      const said = [...new Set(all.filter(w => own.has(w)))]
      const spoken = said.every(ordinary)
      // In "A King" the letter is a word itself, and in "A. King" it is not.
      const stands = letters.filter(k => (!spoken || dotted(k)) && standsFor(k, said))
      if (!said.length || (!partAt(i) && !(stands[0] === i || (SMALL.has(key(i)) && van.has(said[0]!))))) return null
      last = Math.max(last, ...stands)
      const full = stands.length > 0 || (last > i ? said.length > 1 || names.some(n => n.length > 1 && all.length >= n.length && n.every(w => all.includes(w.keys[0])))
        // "QuilianZorrow", "@quilianzorrow". "Annalena" is only the first name of Anna-Lena Lee.
        : said.length > 1 && names.some(n => strongOf(n).every(w => said.includes(w.keys[0]))) && (/\p{Ll}\p{Lu}/u.test(raw(i)) || text[words[i]!.from - 1] === '@'))
      return { last, said, full, spoken, big, isShared: isShared([...said, ...stands.map(k => letterOf(key(k)))]) }
    }
    /** A word beside theirs that makes it the name of somebody else: "Leeman" in "Ann Leeman", "Tom" in "with Tom Lee". */
    const another = (i: number, space: string) => /^(?:\s+|[-\u2010-\u2015])$/u.test(space) && nameAt(i) && !own.has(key(i))
    /** The other half of a double name: "Smith" in "Zorrow-Smith". */
    const half = (i: number, space: string) => /^[-\u2010-\u2015]$/u.test(space) && /^\p{Lu}/u.test(raw(i)) && !ordinary(key(i))
    /** The first word of a sentence has a capital, whatever it is. */
    const inside = (i: number) => /[\p{L}\p{N},;)]\s+$/u.test(text.slice(Math.max(0, words[i]!.from - 9), words[i]!.from))

    // at: the text is done up to here. done: and so is this word.
    let [out, at, done] = ['', 0, -1]
    const replace = (from: number, to: number) => {
      const what = text.slice(from, to)
      // Both brackets go, or none.
      if (what.includes('(') && !what.includes(')') && text[to] === ')') to++
      if (what.includes(')') && !what.includes('(') && text[from - 1] === '(') from--
      // The dot of a letter too, unless the sentence ends there.
      if (/\P{L}\p{L}$/u.test(what) && /^\.\s\p{Ll}/u.test(text.slice(to, to + 3))) to++
      if (text[from - 1] === '@') from--
      out += text.slice(at, from) + by
      at = to
    }
    for (let i = 0; i < words.length; i++) {
      const r = run(i)
      if (!r) continue
      const { said, full, spoken, big } = r
      let [first, last] = [i, r.last]
      const [before, space, behind] = [key(i - 1), gap(i - 1), text.slice(words[last]!.to, words[last]!.to + 40)]
      const titled = /^(?:\.\s*|\s+)$/.test(space) && (TITLES.has(before) || FRONT.has(before) || (space.startsWith('.') && DOTTED.has(before)))
      const double = half(last + 1, gap(last)) || (i - 1 > done && half(i - 1, space))

      const theirs = () => {
        if (!mine && (r.isShared || (double && !full))) return false
        // "Mrs Hall" and "mrs hall" are somebody. "Miss" and "guest" are words too, and so is what follows in "Frau will wait".
        if (titled && TITLES.has(before) && !ORDINARY.has(before) && (/^\p{Lu}/u.test(raw(i)) || !capital(i - 1))) return true
        if (full) {
          // "Grace Hall" is somebody. "The Rose Garden", and "April, May and June", are nobody.
          const thing = /^\s+$/.test(space) && THE.has(before)
          const days = said.every(w => DATES.has(w)) && (text.slice(words[i]!.to, words[last]!.from).includes(',') || [i - 1, last + 1].some(k => DATES.has(key(k)) || /^\p{N}/u.test(raw(k))))
          return mine || !said.every(w => ordinary(w) || EITHER.has(w)) || (big && !thing && !days)
        }
        if (spoken ? big && (titled || FAMILY_ONLY.test(behind)) : titled || several(last) || FAMILY.test(behind)) return true
        // One word of the name. It is enough where it is the whole name, and in what was typed about them.
        const [word] = said as [string]
        const alone = names.some(n => n.length === 1 && n[0]!.keys[0] === word)
        if (spoken ? !(sure && alone && big) : !sure && !alone) return false
        if (EITHER.has(word) && !(big && (sure || inside(i)))) return false
        if (word.length < 2 || (word.length < (sure ? 3 : 4) && !(sure && big))) return false
        // A first name stands before the rest of somebody's name, and a last name behind it.
        return !((!ends.has(word) || begins.has(word)) && another(last + 1, gap(last))) && !((!begins.has(word) || ends.has(word)) && another(i - 1, space) && (!/\s/.test(space) || inside(i - 1)))
      }
      /** "Quilian and Petra Zorrow": the last name belongs to both. */
      const both = () => {
        if (full || said.length > 1 || !begins.has(said[0]!)) return null
        for (let k = last + 2; k < Math.min(words.length, last + 9) && !partAt(k - 1); k++) {
          const z = BOTH.test(text.slice(words[last]!.to, words[k]!.from)) && run(k)
          if (!z || z.full || z.said.length > 1 || !ends.has(z.said[0]!) || z.said[0] === said[0]) continue
          return mine || (!isShared([...said, ...z.said]) && (!spoken || !z.spoken || (big && z.big))) ? { ...z, from: k } : null
        }
        return null
      }
      const z = both()
      if (z) {
        replace(words[i]!.from, words[last]!.to)
        if (mine || !z.isShared) {
          out += text.slice(at, words[z.from]!.from).trimEnd()
          at = words[z.last]!.to
          last = z.last
        }
        done = last
      } else if (theirs()) {
        while (half(last + 1, gap(last))) last++
        while (first - 1 > done && half(first - 1, gap(first - 1))) first--
        replace(words[first]!.from, words[last]!.to)
        done = last
      }
      i = Math.max(i, done)
    }
    return out + text.slice(at)
  }

  /** A number or an address belongs to whoever was named last in front of it, also when nobody has written it down anywhere else: "Quilian Zorrow lost a ring, call 0171 9998877". In "Taxi for Quilian Zorrow, garage 030 1234567" that is the garage. */
  function reached(text: string, mine: boolean): string {
    let found = false
    const theirs = (before: string) => {
      const at = before.lastIndexOf(by)
      const since = before.slice(at + by.length)
      // More than one sentence later it can be about anything. Two words with a capital are a name, whatever they mean.
      return at >= 0 && !/[.!?\n]\s.*[.!?\n]\s/su.test(since) && !/\p{Lu}[\p{L}\p{M}.’'-]*\s\p{Lu}/u.test(since) && !wordsOf(since).some(w => ROLES.has(w.keys[0]) || (/^\p{Lu}./u.test(w.raw) && !ordinary(w.keys[0])))
    }
    const others = (x: string) => !mine && contactsIn(x).some(c => isShared([c.email || endOf(numberOf(c.phone))]))
    // A number in one piece can be a voucher or a booking.
    const now = contacts(text, (x, kind, before) => ((kind !== 'phone' || /^[+0]|\D/.test(x)) && theirs(before) && !others(x) ? ((found = true), by) : x), n => rooms.includes(n))
    return found ? now : text
  }

  function take(text: string, mine: boolean, sure = mine): string {
    if (!text || !maybe(text)) return text
    let t = mailed(reach(text, mine), mine)
    for (const n of close) if (mine || !isShared(partsOf(n).map(w => w.keys[0]))) t = t.replaceAll(n, by)
    t = named(t, mine, sure)
    if (by && t !== text) t = reached(t, mine)
    // Where their number, address or whole name stands, it is about them after all: "ZORROW, 0171 4443322", "Quilian Zorrow lost a ring. Zorrow will call".
    return sure || t === text ? t : take(t, mine, true)
  }

  const writes = people.filter(p => p.name).flatMap(({ name }): Piece[] => {
    const words = name.split(' ')
    return [[name, by], ...(words.length > 1 ? [[`${words.at(-1)}, ${words.slice(0, -1).join(' ')}`, by] as const] : [])]
  })
  /** The program writes a name as it is, so nothing else goes. pieces: the longest first, because a short text can be a part of a long one, or of a name. */
  function said(text: string, pieces: readonly Piece[], theirs: boolean, once = new Set<string>()): string {
    for (const [was, now] of pieces) {
      const isName = now === by && writes.some(([w]) => w === was)
      const at = once.has(was) ? -1 : indexOfWhole(text, was, isName && isShared(partsOf(was).map(w => w.keys[0])))
      if (at < 0) continue
      // "Booked May, King, Fri 1 May": the name comes first.
      if (isName && !/\s/.test(was) && ordinary(searchKey(was))) once.add(was)
      return said(text.slice(0, at), pieces, theirs, once) + now + said(text.slice(at + was.length), pieces, theirs, once)
    }
    return theirs ? reach(text, true) : text
  }

  return {
    own: text => take(text, true),
    other: text => take(text, false),
    line: (text, pieces, theirs) => said(text, [...pieces.filter(([was]) => was), ...(theirs ? writes : [])].sort((a, b) => b[0].length - a[0].length), theirs),
    reaches: text => reach(text, false) !== text,
    maybe,
  }
}
