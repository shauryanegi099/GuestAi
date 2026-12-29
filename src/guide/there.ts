// The hotel that was found in Cloudbeds during the first conversation, with the key that opens it there. It goes along to the set-up in the memory of this page and nowhere else: a reload forgets it.
import type { Theirs } from '@/move/cloudbeds'

export interface There {
  key: string
  hotel: Theirs
}
let kept: There | null = null
export const keepThere = (there: There | null) => void (kept = there)
export const isThere = () => kept
