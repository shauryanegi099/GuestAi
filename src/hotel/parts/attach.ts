// A file that somebody drops on the box, or a list that they paste into it. It is read here, in the browser. Only a picture or a PDF, and a list with wishes that this program does not understand, go on to Claude.
import { PAGE, type Attached } from '@/ai/list'
import { MOST_TEXT } from '@/ai/list/plan'
import { count } from '@/core/words'
import { readDocument } from '@/move/sheet'

/** What the window for choosing a file offers. */
export const KINDS = '.xlsx,.csv,.tsv,.txt,.docx,.pdf,.jpg,.jpeg,.png,.webp'
type Got = { ok: true; file: Attached } | { ok: false; error: string }
/** With the words around it this just fits through the door of the server. */
const LARGEST = 3_000_000
/** Longer edges say nothing more to whoever reads the picture. */
const EDGE = 2200

const NO_CLAUDE = 'A PDF or a picture can only be read when Claude is connected. Save the list as Excel, CSV or Word, or copy it and paste it here.'
const NOT_OPENED = 'This file cannot be opened. Choose it again.'

async function inLetters(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let out = ''
  for (let i = 0; i < bytes.length; i += 32_768) out += String.fromCharCode(...bytes.subarray(i, i + 32_768))
  return btoa(out)
}
/** Photos of a phone are far larger than anybody needs to read them. */
async function smaller(file: File): Promise<Blob | null> {
  const image = await createImageBitmap(file).catch(() => null)
  if (!image) return null
  const by = Math.min(1, EDGE / Math.max(image.width, image.height))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * by)), Math.max(1, Math.round(image.height * by)))
  const on = canvas.getContext('2d')
  if (!on) return null
  // What is see-through in the picture would become black.
  on.fillStyle = '#fff'
  on.fillRect(0, 0, canvas.width, canvas.height)
  on.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 })
}

export function attachText(name: string, text: string): Got {
  if (!text.trim()) return { ok: false, error: 'There is nothing written in this file.' }
  if (text.length > MOST_TEXT) return { ok: false, error: `This list is too long to read at once: ${count(text.length, 'letter')}. Send it in parts of up to ${count(MOST_TEXT, 'letter')}.` }
  return { ok: true, file: { name, text } }
}
/** claude: whether somebody is there who can look at a picture. */
export async function attach(file: File, claude: boolean): Promise<Got> {
  const name = file.name.slice(-120) || 'File'
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(name)
  if (isPdf || file.type.startsWith('image/')) {
    if (!claude) return { ok: false, error: NO_CLAUDE }
    const blob = isPdf ? file : await smaller(file)
    if (!blob) return { ok: false, error: 'This picture cannot be opened. Save it as JPEG or PNG.' }
    if (!blob.size) return { ok: false, error: 'This file is empty.' }
    if (blob.size > LARGEST) return { ok: false, error: 'This file is larger than 3 MB. Send fewer pages at a time.' }
    const data = await inLetters(blob).catch(() => null)
    return data ? { ok: true, file: { name, type: isPdf ? 'application/pdf' : 'image/jpeg', data } } : { ok: false, error: NOT_OPENED }
  }
  const bytes = await file.arrayBuffer().catch(() => null)
  if (!bytes) return { ok: false, error: NOT_OPENED }
  const r = await readDocument(new Uint8Array(bytes))
  if (!r.ok) return r
  const cell = (c: string) => c.replace(/\s+/g, ' ').trim()
  const pages = r.sheets.map(rows => rows.filter(row => row.some(c => c.trim())).map(row => row.map(cell).join('\t').trimEnd()).join('\n')).filter(p => p)
  return attachText(name, pages.join(PAGE))
}
