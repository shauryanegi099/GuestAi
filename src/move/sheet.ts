// The rows of an Excel file or of a list with commas. An .xlsx is a zip with a few pages of XML in it, and a browser can unpack that by itself.
import { iso } from '@/core/days'
import type { Rows } from './table'

type Read = { ok: true; sheets: Rows[] } | { ok: false; error: string }
const MOST = 30_000_000
/** Unpacked, a page of a hundred thousand lines. */
const LARGEST = 200_000_000
const UNREADABLE = 'This file cannot be read. Open it in Excel, Numbers or Google Sheets and save it as .xlsx or .csv.'

export async function readSheet(file: Uint8Array<ArrayBuffer>): Promise<Read> {
  if (file.byteLength > MOST) return { ok: false, error: 'This file is larger than 30 MB. Export a shorter time, one after the other.' }
  if (!file.byteLength) return { ok: false, error: 'This file is empty.' }
  try {
    // "PK": a zip. An Excel file from before 2007 begins with other signs.
    if (file[0] === 0x50 && file[1] === 0x4b) return { ok: true, sheets: await pagesIn(await unzip(file)) }
    if (file[0] === 0xd0 && file[1] === 0xcf) return { ok: false, error: 'This is an Excel file of the old kind. Open it and save it as .xlsx or .csv.' }
    if (file[0] === 0x25 && file[1] === 0x50) return { ok: false, error: 'A PDF cannot be read here. Export the list as Excel or CSV.' }
    return { ok: true, sheets: [readLines(textOf(file))] }
  } catch {
    return { ok: false, error: UNREADABLE }
  }
}

/** The same for whatever somebody attaches to a sentence: a letter from Word too. Every line of it is a row, and a table keeps its cells. */
export async function readDocument(file: Uint8Array<ArrayBuffer>): Promise<Read> {
  if (file[0] !== 0x50 || file[1] !== 0x4b || file.byteLength > MOST) {
    const text = file.byteLength && file.byteLength <= MOST && file[0] !== 0xd0 && file[0] !== 0x25 ? textOf(file) : ''
    if (/[\0-\x08]/.test(text.slice(0, 2000))) return { ok: false, error: UNREADABLE }
    return readSheet(file)
  }
  try {
    const files = await unzip(file)
    const letter = await files.get('word/document.xml')?.()
    return { ok: true, sheets: letter === undefined ? await pagesIn(files) : [linesIn(letter)] }
  } catch {
    return { ok: false, error: UNREADABLE }
  }
}

// ---- lists with commas
function textOf(file: Uint8Array): string {
  if (file[0] === 0xff && file[1] === 0xfe) return new TextDecoder('utf-16le').decode(file)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(file)
  } catch {
    // Excel on Windows
    return new TextDecoder('windows-1252').decode(file)
  }
}
export function readLines(text: string): string[][] {
  const head = text.slice(0, 5000).split(/\r?\n/).slice(0, 5).join('\n').replace(/"[^"]*"/g, '')
  const mark = [',', ';', '\t', '|'].map(m => ({ m, n: head.split(m).length })).sort((a, b) => b.n - a.n)[0]!.m
  const rows: string[][] = [[]]
  let [cell, inside] = ['', false]
  const next = () => (rows.at(-1)!.push(cell), (cell = ''))
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i]!
    if (inside) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') {
        cell += '"'
        i++
      } else inside = false
    } else if (c === '"' && !cell.trim()) [cell, inside] = ['', true]
    else if (c === mark) next()
    else if (c === '\n') {
      next()
      rows.push([])
    } else if (c !== '\r') cell += c
  }
  next()
  return rows
}

// ---- a zip
type Files = Map<string, () => Promise<string>>
async function unzip(file: Uint8Array<ArrayBuffer>): Promise<Files> {
  const at = new DataView(file.buffer, file.byteOffset, file.byteLength)
  let end = file.byteLength - 22
  while (end >= 0 && at.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('No zip')
  const files: Files = new Map()
  let place = at.getUint32(end + 16, true)
  for (let n = at.getUint16(end + 10, true); n > 0; n--) {
    if (at.getUint32(place, true) !== 0x02014b50) break
    const [how, packed, size] = [at.getUint16(place + 10, true), at.getUint32(place + 20, true), at.getUint32(place + 24, true)]
    const [name, more, note, from] = [at.getUint16(place + 28, true), at.getUint16(place + 30, true), at.getUint16(place + 32, true), at.getUint32(place + 42, true)]
    const called = new TextDecoder().decode(file.subarray(place + 46, place + 46 + name))
    files.set(called.replace(/^\//, ''), async () => {
      if (size > LARGEST) throw new Error('Too large')
      const begin = from + 30 + at.getUint16(from + 26, true) + at.getUint16(from + 28, true)
      const bytes = file.slice(begin, begin + packed)
      if (how === 0) return new TextDecoder().decode(bytes)
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
    })
    place += 46 + name + more + note
  }
  return files
}

// ---- the pages of an Excel file
const SIGNS: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }
const plain = (xml: string) => xml.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, x: string) => (x[0] === '#' ? String.fromCodePoint(Number(x[1] === 'x' || x[1] === 'X' ? `0${x.slice(1)}` : x.slice(1)) || 32) : (SIGNS[x] ?? all))).replace(/_x([\dA-F]{4})_/g, (_, x: string) => String.fromCharCode(parseInt(x, 16)))
/** Everything between the tags with this name. Some programs write a prefix in front of every name. */
const inside = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${tag}>)`, 'g'))].map(m => ({ says: m[1] ?? '', in: m[2] ?? '' }))
const said = (tag: string, name: string) => new RegExp(`(?:^|\\s)(?:\\w+:)?${name}="([^"]*)"`).exec(tag)?.[1]
const wordsIn = (xml: string) => plain(inside(xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't').map(t => t.in).join(''))
/** 0 for "A", 27 for "AB" */
const columnOf = (ref: string) => [...ref.replace(/[^A-Z]/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
const DATES = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58])

/** The paragraphs and tables of a letter, one below the other. */
function linesIn(letter: string): Rows {
  const xml = letter.replace(/<(?:\w+:)?tab\s*\/>/g, '<w:t>\t</w:t>').replace(/<(?:\w+:)?br(?:\s[^>]*)?\/>/g, '<w:t>\n</w:t>')
  const paragraphs = (part: string) => inside(part, 'p').map(p => wordsIn(p.in))
  const rows: string[][] = []
  let from = 0
  for (const m of xml.matchAll(/<(?:\w+:)?tr(?:\s[^>]*)?>[\s\S]*?<\/(?:\w+:)?tr>/g)) {
    rows.push(...paragraphs(xml.slice(from, m.index)).flatMap(p => p.split('\n')).map(p => p.split('\t')))
    rows.push(inside(m[0], 'tc').map(c => paragraphs(c.in).join(' ')))
    from = m.index + m[0].length
  }
  return [...rows, ...paragraphs(xml.slice(from)).flatMap(p => p.split('\n')).map(p => p.split('\t'))]
}

async function pagesIn(files: Files): Promise<Rows[]> {
  const page = async (name: string) => (await files.get(name)?.()) ?? ''
  const strings = inside(await page('xl/sharedStrings.xml'), 'si').map(x => wordsIn(x.in))
  const styles = await page('xl/styles.xml')
  const formats = new Map(inside(styles, 'numFmt').map(f => [Number(said(f.says, 'numFmtId')), plain(said(f.says, 'formatCode') ?? '')]))
  const isDate = (inside(styles, 'cellXfs')[0]?.in ?? '').split(/<(?:\w+:)?xf\b/).slice(1).map(x => {
    const id = Number(said(` ${x}`, 'numFmtId'))
    return DATES.has(id) || /[dy]/i.test((formats.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''))
  })
  // Excel on old Macs counted from 1904.
  const zero = /date1904="(1|true)"/.test(await page('xl/workbook.xml')) ? -24_107 : -25_569
  const sheets = [...files.keys()].filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  if (!sheets.length) throw new Error('No page')
  const out: Rows[] = []
  for (const name of sheets) {
    const rows: string[][] = []
    for (const row of inside(await page(name), 'row')) {
      const cells: string[] = []
      for (const c of inside(row.in, 'c')) {
        const [ref, type, style] = [said(c.says, 'r'), said(c.says, 't'), Number(said(c.says, 's') ?? 0)]
        const value = plain(inside(c.in, 'v')[0]?.in ?? '')
        const n = Number(value)
        cells[ref ? columnOf(ref) : cells.length] =
          type === 's' ? (strings[n] ?? '')
          : type === 'inlineStr' ? wordsIn(c.in)
          : type === 'd' ? value
          : (!type || type === 'n') && value && isDate[style] && n >= 1 ? `${iso(Math.floor(n) + zero)}${n % 1 ? ` ${clock(n % 1)}` : ''}`
          : (!type || type === 'n') && value && isDate[style] ? clock(n)
          : value
      }
      rows.push(Array.from(cells, c => c ?? ''))
    }
    out.push(rows)
  }
  return out
}
const clock = (share: number) => (m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)(Math.round(share * 1440))
