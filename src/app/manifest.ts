import type { MetadataRoute } from 'next'

/** For whoever puts Guest AI on the first screen of their phone. */
export default function manifest(): MetadataRoute.Manifest {
  const icon = (size: number, purpose: 'any' | 'maskable') => ({ src: `/public/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose })
  return { name: 'Guest AI', short_name: 'Guest AI', start_url: '/today', display: 'standalone', background_color: '#e3dee1', theme_color: '#e3dee1', icons: [icon(192, 'any'), icon(512, 'any'), icon(512, 'maskable')] }
}
