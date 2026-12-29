// Hands a file to the browser, which puts it with the downloads.
export function saveFile({ name, text }: { name: string; text: string }, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
