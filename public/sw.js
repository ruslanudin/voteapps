// Service worker SuaraKita: hanya supaya aplikasi bisa dipasang (PWA) dan
// menampilkan pesan sederhana saat tidak ada internet.
//
// Aman untuk pemilihan:
// - Halaman SELALU diambil dari internet. Tidak pernah ada halaman lama yang
//   disimpan, jadi data paslon, status, dan hasil tidak pernah basi.
// - API (/api/...), admin, login, suara, realcount, dan Supabase tidak pernah
//   disentuh: permintaan itu langsung ke internet tanpa lewat service worker.
// - Yang disimpan hanya file statis yang namanya tidak pernah berubah isinya
//   (/_next/static/...) dan ikon aplikasi.
const VERSION = 'suarakita-v1'
const STATIC_CACHE = `${VERSION}-static`
const OFFLINE_URL = '/offline.html'
const PRECACHE = [OFFLINE_URL, '/icon.svg', '/icons/icon-192.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

function isStaticAsset(url) {
  return url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || url.pathname === '/icon.svg'
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // Selain situs ini (mis. Supabase) dibiarkan langsung ke internet.
  if (url.origin !== self.location.origin) return
  // API, admin, dan hasil tidak pernah lewat service worker.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin') || url.pathname.startsWith('/hasil')) return

  // Halaman: selalu dari internet; jika tidak ada internet, tampilkan pesan.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)))
    return
  }

  // File statis yang isinya tidak berubah: pakai simpanan jika ada.
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone()
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy))
            }
            return response
          }),
      ),
    )
  }
})
