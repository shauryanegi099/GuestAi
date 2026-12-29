import type { NextConfig } from 'next'

// COPY=name gives a second site its own build folder, so that two of them can run at the same time (see .env.example).
const copy = process.env.COPY

// The content security policy is not here: it changes with every page view, so src/proxy.ts writes it.
const headers = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  // The microphone is for talking to Guest AI. Nothing else is needed.
  { key: 'Permissions-Policy', value: 'microphone=(self), camera=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), hid=(), midi=(), display-capture=()' },
]

const config: NextConfig = {
  poweredByHeader: false,
  // Links to pages that do not exist are type errors.
  typedRoutes: true,
  turbopack: { root: import.meta.dirname },
  headers: async () => [{ source: '/:path*', headers }],
  // On Vercel each page takes along only the files that it needs. The server reads these when it starts, see src/server/migrate.ts.
  outputFileTracingIncludes: { '/**': ['./db/*.sql'] },
  // While developing, Next answers only to pages it knows. The last ones are for a phone on the same network (NETWORK=1).
  allowedDevOrigins: ['127.0.0.1', ...(process.env.NETWORK ? ['*.local', '10.*.*.*', '172.*.*.*', '192.168.*.*'] : [])],
  ...(copy && { distDir: `.next-${copy}`, typescript: { tsconfigPath: 'tsconfig.copy.json', ignoreBuildErrors: true } }),
  // Next would otherwise write instructions for coding agents into this folder, and could stop a build to suggest an upgrade.
  agentRules: false,
  experimental: { agentUpgrade: false },
}

export default config
