// The answer of Guest AI stands above the box. When something opens, that is what somebody wants to see now, with its buttons, so the answer makes room. When it is closed again, the answer is back.
import type { Conversation } from './conversation'
import { isOpen, type Place, type Places } from './place'

/** Which page, and what is open on it. A tab or a filter is not another place. */
const spotOf = ({ page, params: { b, room, new: made } }: Place) => [page, b, room, made].join(' ')

/** Call the result to stop. */
export function makesRoom(places: Places, talk: Conversation): () => void {
  let was = places.get()
  /** What has made room, and where it stood. What waits for a yes can also be seen in the line above the box. */
  let behind: { id: number; at: Place } | null = null
  const ends = [
    // Somebody has asked something else, or has brought it back.
    talk.state.subscribe(({ open }) => {
      if (open !== null) behind = null
    }),
    places.subscribe(() => {
      const from = was
      const now = (was = places.get())
      if (spotOf(now) === spotOf(from)) return
      // In the chat every answer stays where it is.
      if (now.page === 'chat' && from.page === 'chat') return
      const other = now.page !== from.page
      const x = talk.get(talk.state.getState().open)
      if (x) {
        // Something was closed, so there is more room than before.
        if (!other && !isOpen(now)) return
        talk.show(null)
        // "Open the calendar" has no answer to come back to.
        behind = x.reply?.go ? null : { id: x.id, at: from }
      } else if (behind) {
        const { id, at } = behind
        if (now.page === at.page && (!isOpen(now) || spotOf(now) === spotOf(at))) talk.show(id)
        // On a third page nobody expects it any more.
        else if (other) behind = null
      }
    }),
  ]
  return () => ends.forEach(end => end())
}
