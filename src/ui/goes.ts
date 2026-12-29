/** Another page is on its way, by a page load that the website begins itself. <Coming> shows its outline when it takes longer than a moment. Links do not need this. */
export const GOES = 'guest-ai:goes'
export const goes = (to: string) => void dispatchEvent(new CustomEvent(GOES, { detail: to }))
/** Leaves for another page with nothing of this one left. back: whether the Back button leads here again. */
export function leaveFor(to: string, back = false) {
  goes(to)
  if (back) location.assign(to)
  else location.replace(to)
}
