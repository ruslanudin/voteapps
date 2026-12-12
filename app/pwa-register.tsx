'use client'

import { useEffect } from 'react'

// Mendaftarkan service worker (hanya di situs produksi) agar SuaraKita bisa
// dipasang sebagai aplikasi. Jika gagal, situs tetap berjalan seperti biasa.
export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {})
  }, [])
  return null
}
