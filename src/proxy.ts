// Runs before every page and writes its content security policy: only scripts that carry the number of this one visit may run, so text that a guest wrote can never become code.
import { NextResponse, type NextRequest } from 'next/server'
import { hasDatabase, UNREADY } from './server/unready'

const dev = process.env.NODE_ENV === 'development'

export function proxy(request: NextRequest) {
  if (!hasDatabase()) return new NextResponse(UNREADY, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" } })
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64')
  const secure = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https'
  const policy = [
    "default-src 'self'",
    // strict-dynamic: a script that may run may load others. The development server also needs eval.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // React, Motion and React Aria write styles into the page. Styles can neither run code nor load anything from elsewhere.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    // blob: and data: are things that the page made itself. The loaders of three.js read them this way.
    "connect-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // On a plain http address, such as http://localhost, these would send the browser to an https address that does not exist.
    ...(secure ? ['upgrade-insecure-requests'] : []),
  ].join('; ')

  // Next reads the number from the request and puts it on its own scripts. A script of our own finds it with (await headers()).get('x-nonce').
  const headers = new Headers(request.headers)
  headers.set('Content-Security-Policy', policy)
  headers.set('x-nonce', nonce)
  // A layout cannot see the address by itself, but it has to know what was open.
  headers.set('x-path', request.nextUrl.pathname + request.nextUrl.search)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', policy)
  if (secure) response.headers.set('Strict-Transport-Security', 'max-age=31536000')
  return response
}

export const config = {
  matcher: [{ source: '/((?!api/|_next/static/|_next/image|favicon.ico).*)', missing: [{ type: 'header', key: 'next-router-prefetch' }] }],
}
