// Dates and times without surprises. A Day is a whole number, so no time zone or clock change can move a booking.
/** Whole days since 1 January 1970, in the hotel's own calendar. */
export type Day = number
/** Minutes after midnight, hotel time. After midnight but before the hotel day ends it goes on past 1440. */
export type Minutes = number

const MS = 86_400_000
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** null when the date does not exist, such as 31 February. */
export function dayOf(year: number, month: number, date: number): Day | null {
  const t = new Date(0)
  t.setUTCFullYear(year, month - 1, date)
  return t.getUTCFullYear() === year && t.getUTCMonth() === month - 1 && t.getUTCDate() === date ? Math.round(t.getTime() / MS) : null
}

export function partsOf(day: Day) {
  const t = new Date(day * MS)
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, date: t.getUTCDate(), weekday: t.getUTCDay() }
}

export function iso(day: Day): string {
  const { year, month, date } = partsOf(day)
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`
}

export function fromIso(text: string): Day | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  return m ? dayOf(Number(m[1]), Number(m[2]), Number(m[3])) : null
}

/** 0 is Sunday. */
export const weekday = (day: Day) => partsOf(day).weekday
/** Friday and Saturday nights. */
export const isWeekend = (day: Day) => weekday(day) === 5 || weekday(day) === 6
export const monthName = (day: Day, short = false) => MONTH[partsOf(day).month - 1]!.slice(0, short ? 3 : undefined)
export const weekdayName = (day: Day, short = false) => WEEK[weekday(day)]!.slice(0, short ? 3 : undefined)

// The names are our own tables, not the browser's, so the server and every browser write exactly the same text.
const far = (day: Day, today?: Day) => today !== undefined && Math.abs(day - today) > 300
/** "24 Dec", with the year when it is far from today. */
export const shortDate = (day: Day, today?: Day) => `${partsOf(day).date} ${monthName(day, true)}${far(day, today) ? ' ' + partsOf(day).year : ''}`
/** "Thu 24 Dec" */
export const shortDay = (day: Day, today?: Day) => `${weekdayName(day, true)} ${shortDate(day, today)}`
/** "Thursday 24 December" */
export const longDay = (day: Day, today?: Day) => `${weekdayName(day)} ${partsOf(day).date} ${monthName(day)}${far(day, today) ? ' ' + partsOf(day).year : ''}`
/** "Thursday 24 December 2026" */
export const fullDay = (day: Day) => `${weekdayName(day)} ${partsOf(day).date} ${monthName(day)} ${partsOf(day).year}`

/** "1:30 pm" */
export function sayTime(minutes: Minutes): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440
  const hour = Math.floor(m / 60)
  return `${((hour + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`
}

const clocks = new Map<string, Intl.DateTimeFormat>()
function clockOf(timezone: string): Intl.DateTimeFormat {
  const make = (timeZone: string) => new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
  try {
    return make(timezone)
  } catch {
    // An older browser may know the place only by its other name.
    return make(zoneName(timezone) === timezone ? (Object.keys(RENAMED).find(k => RENAMED[k] === timezone) ?? timezone) : zoneName(timezone))
  }
}
/** The calendar day and the minutes after midnight in a time zone. */
export function clockIn(timezone: string, epoch: number): { day: Day; minutes: Minutes } {
  let f = clocks.get(timezone)
  if (!f) {
    // One clock takes a lot of memory, and there are hundreds of zones.
    if (clocks.size > 60) clocks.delete(clocks.keys().next().value!)
    f = clockOf(timezone)
    clocks.set(timezone, f)
  }
  const p: Record<string, number> = {}
  for (const { type, value } of f.formatToParts(epoch)) p[type] = Number(value)
  return { day: dayOf(p.year!, p.month!, p.day!)!, minutes: (p.hour! % 24) * 60 + p.minute! }
}

/** The moment when a wall clock in that time zone shows this. If the clocks jump over it, the moment of the jump. If they show it twice, the first time. */
export function epochAt(timezone: string, day: Day, minutes: Minutes): number {
  const wall = day * MS + minutes * 60_000
  /** How far the wall clock is ahead of UTC at a moment. */
  const ahead = (t: number) => {
    const c = clockIn(timezone, t)
    return c.day * MS + c.minutes * 60_000 - Math.floor(t / 60_000) * 60_000
  }
  const [before, after] = [ahead(wall - MS), ahead(wall + MS)]
  for (const off of [before, after]) if (ahead(wall - off) === off) return wall - off
  // No clock ever shows it. Somewhere between these two moments the clocks jump.
  let [early, late] = [wall - after, wall - before]
  while (late - early > 60_000) {
    const middle = Math.floor((early + late) / 120_000) * 60_000
    if (ahead(middle) === before) early = middle
    else late = middle
  }
  return late
}

// Some places have an old and a new name, and browsers do not agree on which one they use. Both are right.
const RENAMED: Readonly<Record<string, string>> = {
  'Africa/Asmera': 'Africa/Asmara', 'America/Buenos_Aires': 'America/Argentina/Buenos_Aires', 'America/Catamarca': 'America/Argentina/Catamarca', 'America/Coral_Harbour': 'America/Atikokan',
  'America/Cordoba': 'America/Argentina/Cordoba', 'America/Godthab': 'America/Nuuk', 'America/Indianapolis': 'America/Indiana/Indianapolis', 'America/Jujuy': 'America/Argentina/Jujuy',
  'America/Louisville': 'America/Kentucky/Louisville', 'America/Mendoza': 'America/Argentina/Mendoza', 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Atlantic/Faeroe': 'Atlantic/Faroe', 'Europe/Kiev': 'Europe/Kyiv', 'Pacific/Enderbury': 'Pacific/Kanton', 'Pacific/Ponape': 'Pacific/Pohnpei', 'Pacific/Truk': 'Pacific/Chuuk',
}
/** The name of today for a time zone. Only that one is kept, or a hotel in Mumbai would not find its own in the list. */
export const zoneName = (zone: string) => (Object.hasOwn(RENAMED, zone) ? RENAMED[zone]! : zone)
let every: readonly string[] | undefined
/** Every time zone in the world, by its name of today. */
export const zones = (): readonly string[] => (every ??= [...new Set([...Intl.supportedValuesOf('timeZone').map(zoneName), 'UTC'])].sort())
/** Only names from the list, written exactly like that. */
export const isTimezone = (text: string) => zones().includes(zoneName(text))
