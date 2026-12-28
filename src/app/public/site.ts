// The address of this website as the visitor wrote it. Links that are shared need a complete one, and nobody has to set it up anywhere.
export function siteOf(h: Headers): URL {
  const host = h.get('x-forwarded-host')?.split(',')[0]?.trim() || h.get('host') || ''
  const safe = h.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https'
  try {
    return new URL(`${safe ? 'https' : 'http'}://${host}`)
  } catch {
    return new URL('http://localhost')
  }
}
