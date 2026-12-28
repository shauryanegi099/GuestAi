import { pageNamed } from '@/hotel/place'

/** Where somebody goes after signing in. Only pages of the hotel itself count: a link from outside could name any other place. */
export function wayTo(to: unknown): string {
  if (typeof to !== 'string' || !/^\/(?![/\\])/.test(to) || !URL.canParse(to, 'http://x')) return '/today'
  const { origin, pathname, search } = new URL(to, 'http://x')
  return origin === 'http://x' && pageNamed(pathname.slice(1)) ? pathname + search : '/today'
}
