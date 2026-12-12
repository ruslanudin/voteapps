import type { MetadataRoute } from 'next'

// Manifest agar SuaraKita bisa dipasang (PWA) di HP, tablet, dan laptop.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'SuaraKita — Pemilihan OSIS',
    short_name: 'SuaraKita',
    description: 'Portal pemilihan Ketua dan Wakil Ketua OSIS yang aman, transparan, dan mudah digunakan.',
    lang: 'id',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#5a2b2b',
    theme_color: '#5a2b2b',
    categories: ['education'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  }
}
