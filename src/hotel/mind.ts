// The part that understands sentences is large, so the page does not wait for it. It is here a moment after the page.
type Reader = typeof import('@/ai/reader')

let here: Reader | null = null
let coming: Promise<Reader> | null = null

export const readerNow = () => here
export function readerComes(): Promise<Reader> {
  coming ??= import('@/ai/reader').then(
    r => (here = r),
    (e: unknown) => {
      // The next one who needs it tries again.
      coming = null
      throw e
    },
  )
  return coming
}
