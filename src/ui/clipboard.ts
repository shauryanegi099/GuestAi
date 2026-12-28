/** Puts words where they can be pasted, after a press. false: this browser does not allow it at all. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return copyByHand(text)
  }
}

/** Browsers give their clipboard only to https and to localhost. A phone in the hotel's own network has neither, but it can still mark something and copy it. */
function copyByHand(text: string): boolean {
  const from = document.activeElement
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  field.tabIndex = -1
  field.setAttribute('aria-hidden', 'true')
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0'
  // Beside what was pressed, because an open window takes the cursor back from everything outside of it.
  const beside = from && from !== document.body ? from.parentElement : null
  ;(beside ?? document.body).append(field)
  field.focus({ preventScroll: true })
  field.setSelectionRange(0, text.length)
  const done = document.execCommand('copy')
  field.remove()
  if (from instanceof HTMLElement) from.focus({ preventScroll: true })
  return done
}
