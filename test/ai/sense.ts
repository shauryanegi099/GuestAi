// A second opinion on every order that is done at once: does each word of the sentence have to do with what is done? This list knows nothing about the shapes of the reader.
import type { JobName, Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run, sentences } from '@/core/run'
import type { Reply } from '@/ai/types'
import { demo, LENA, NOW } from '../core/kit'
import type { Told } from './kit'

const words = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const list = (text: string) => new Set(words(text))

/** Politeness, and small words that say nothing by themselves. */
const EMPTY = list('please kindly just the a an now so ok okay also too quickly asap immediately thanks thank you mr mrs ms miss dr sir madam hi hello hey oh well right away straight at once for me us guest ai good morning evening afternoon and is are am has have been be can could would will does i we want wants lets')
/** What may be said around a room, a guest or a colleague. */
const LABELS = list('stay room rooms number no nr guest guests person people family booking bookings reservation cleaner housekeeper colleague all both of in on to for this that my our')
/** What may be said in an order for this job. */
const MEANS: Partial<Record<JobName, ReadonlySet<string>>> = {
  seeId: list('id ids passport passports identity card is was checked check seen saw showed shown shows confirm confirmed verified verify his her their mark as'),
  forget: list('forget delete remove erase wipe personal data details everything about all his her their'),
  moveGuest: list('price same at move put give place get find assign change switch transfer send bring gets takes goes moves into over back from instead another different other new bigger larger ready clean available empty free without unassigned unplaced everyone everybody their her his them upgrade downgrade top floor higher lower upstairs downstairs'),
  swapRooms: list('swap switch exchange trade with places around between'),
  checkIn: list('check in arrived here checked mark as come came'),
  checkOut: list('check checkout checking out left gone departed checked mark as moved without paying paid owes company firm his her their pays pay bill leaves today unused nights'),
  waits: list('wait waits waiting here arrived marked longer any more anymore went walk away again later back comes stopped not no'),
  notHere: list('never not here there came arrived come mistake accident check in checked take back undo had got key by wrongly early after all his her their'),
  bringBack: list('bring back reactivate restore undo cancellation comes coming come after all here arrived again no show check out today begin his her their'),
  note: list('note notes add write make leave take put remember down that saying about'),
  editBooking: list('until till can stay arrives arrive arriving comes coming come arrival expect here time set change make at about around by after via through over from with early earlier late later running today tonight midnight noon because since only alone there her his she he they their'),
  editGuest: list('change set update correct rename call name first last surname phone mobile telephone email mail address new contact details from as add save spelled written called'),
  clean: list('clean cleaned cleaning ready done dirty finished finish complete completed started start starting begin being mark set put change as already not unclean filthy still again needs need checked inspected approved made up spotless today yet progress with doing did was were got'),
  cleaner: list('give assign reassign pass hand move transfer take takes over do cleans gets clean let ask tell make send go goes from off remove unassign list lists cleaning plan every put set should done started start starting with nobody work remaining rest others other unassigned dirty today'),
  cleanFirst: list('clean do first next prioritise prioritize rush hurry up with before put move top list cleaning start begin priority urgent make'),
  openOn: list('open opens reopen again already on from by until keep close closed stay stays longer earlier instead of week day days more later'),
  notice: list('report tell front desk reception that about'),
  noticeDone: list('report reports about done dealt with repaired fixed closed solved mark as works again'),
  shift: list('ill sick not coming today here back home off day free holiday work works well called did come'),
  dnd: list('do not disturb dnd turn switch set put remove take off from sign quiet disturbed again anymore more stop end cancel clear longer'),
  block: list('close block shut down off because until tonight today since as reason repair out order halloween christmas xmas eve new year'),
  unblock: list('it is already ready clean open reopen unblock unlock up again back service use sold sale fixed repaired works closing closure cancel end'),
  cancel: list('keep fee charge cancel scrap delete remove cancels cancelled canceled cancelling her his their'),
  noShow: list('did not come came never arrive arrived show shows shown up turned appear mark as no still missing'),
  changeDates: list('early pays pay for it anyway without all unused stays stay staying until till to leaves leave leaving extend shorten one two three four more another extra night nights longer less change dates date from instead departure arrival arrives comes checks check out later earlier add by day days week and her his their only'),
  newBooking: list('pm am book reserve make create add new take from until to nights night one two three four stay staying arrives arriving with via by phone walk in adult adults child children note named called who whos'),
  agree: list('yesterday change set price rate nightly night nights per charge only pays pay agreed to at for of from lower raise first last free his her their'),
  charge: list('charge add put onto bill for cost costs plus had took used her his their'),
  sell: list('charge add put onto bill had took sell his her their'),
  exempt: list('no tax taxes charge pays pay does not take off from bill he she they'),
  setTax: list('add new tax fee set change to from starting'),
  endTax: list('stop end remove delete tax fee from'),
  setExtra: list('add new extra extras to sell set change price'),
  dropExtra: list('take off remove delete extra extras from list'),
  pay: list('paid pays pay payment by with in cash card bank transfer took take received got gave record rest everything full amount bill her his their half'),
  refund: list('refund give back pay return money because due her his their reason'),
  discount: list('discount give take off percent less reduce bill because due her his their reason lower'),
  voidLine: list('last payment take remove delete void off from bill line charge cancel wrong her his their'),
  setPrice: list('only again set change put raise increase lower reduce drop up down by to price prices rate rates cost costs percent per night nights every each days weekend weekday weekdays next coming from until between tonight tomorrow today cheaper more expensive less should new all types normal usual back use reset'),
  minStay: list('only week minimum min stay least shortest at night nights one two three four five six seven for over during set make required rule from until next coming weekend no lift remove delete'),
  setHotel: list('only every second third day cleaning rooms clean breakfast is served until till from between and check checkin checkout in out time times by starts ends set change hotel name called currency timezone time zone wifi password parking pets dogs allowed door front locks luggage way note tell guests that now new latest earliest noon midnight'),
  addType: list('add new type create make called named sleeps with price costs cost beds bed minutes clean cleaning takes per night people'),
  setType: list('rename call change set type to price normal usual sleeps beds bed cleaning takes minutes name now from'),
  dropType: list('delete remove drop type'),
  setBuilding: list('add new create make as room rooms floor type'),
  addRooms: list('add new create make as floor type'),
  setRoom: list('rename call renumber change make turn into to as number type now called becomes'),
  dropRoom: list('delete remove drop'),
  message: list('she he they her him his their tell write text message email mail send let know that say answer reply ask remind inform inform about when what where how please'),
  thread: list('mark conversation chat thread messages with as done answered closed finished solved read open reopen waiting unanswered unread close finish'),
}

/** Everything that can be said about the guests, rooms and colleagues that the steps touch, and what is written into the hotel. */
function things(l: Look, steps: readonly Step[]): string {
  return steps.flatMap(s => Object.values(s.args).flatMap(v => {
    if (typeof v !== 'string') return []
    const b = l.booking(v)
    const r = l.room(v) ?? (b ? l.roomOf(b) : null)
    const inside = r && l.guestIn(r.id)
    return [v, b ? `${l.name(b)} ${b.ref}` : '', r ? `${r.number} ${r.floor} ${l.type(r.typeId).name} ${l.cleanerOf(r)?.name ?? ''}` : '', inside ? l.name(inside) : '', l.h.get('staff', v)?.name ?? '']
  })).join(' ')
}
/** The words of a sentence that have nothing to do with what was done. Empty for a good order. Why something is done is no part of it: "because of the noise". */
export function strange(sentence: string, r: Reply, { h = demo(), now = NOW, by = LENA }: Told = {}): string[] {
  const o = run(h, r.steps ?? [], { now, by, seed: 'sense', via: 'ai' })
  const said = sentence.replace(/ (because|since) .*$/i, '')
  if (!o.ok) return [o.error]
  const l = Look.at(h, now)
  const visible = list(`${sentences(o.done).join(' ')} ${r.say} ${things(l, r.steps ?? [])}`)
  const jobs = o.done.map(d => MEANS[d.job])
  // Whoever cleaned a room may be named, whoever that is.
  const crew = o.done.some(d => d.job === 'clean' || d.job === 'cleaner') ? list(l.cleaners.map(s => s.name).join(' ')) : null
  const known = (w: string) => EMPTY.has(w) || LABELS.has(w) || visible.has(w) || !!crew?.has(w) || jobs.some(j => j?.has(w))
  // Days and months are written short in what is done: "Sun 27 Dec".
  const short = (w: string) => /^(mon|tues|wednes|thurs|fri|satur|sun)day$|^(jan|febr)uary$|^march$|^april$|^june$|^july$|^august$|^sept$|^(sept|nov|dec)ember$|^october$/.test(w) && visible.has(w.slice(0, 3))
  // What prices go up by is not in what is done, only the new prices are.
  const share = o.done.some(d => d.job === 'setPrice') ? /\d+(?= ?%)/.exec(said)?.[0] : undefined
  const at = share ? said.indexOf(share) : -1
  return words(at < 0 ? said : said.slice(0, at) + said.slice(at + share!.length)).filter(w => !known(w) && !known(w.replace(/s$/, '')) && !short(w))
}
