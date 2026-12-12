'use client'

import { useEffect, useState } from 'react'
import { Download, Share, X } from 'lucide-react'

// Tombol kecil "Pasang aplikasi" di bagian bawah layar HP.
// - Android/Chrome: ketuk Pasang untuk membuka jendela pasang bawaan.
// - iPhone/iPad: tidak ada jendela pasang otomatis, jadi tampil petunjuk singkat.
// Tidak tampil di laptop/desktop, jika aplikasi sudah terpasang, atau selama
// 7 hari setelah ditutup. Selama siswa sedang memilih (hidden), tombol disembunyikan
// agar tidak menutupi tombol pilih; dialog konfirmasi juga selalu berada di atasnya.

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

const DISMISS_KEY = 'suarakita-install-dismissed-until'
const DISMISS_DAYS = 7

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function isPhoneScreen() {
  return window.matchMedia('(max-width: 768px)').matches
}

function isIos() {
  const ua = navigator.userAgent
  return /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

function recentlyDismissed() {
  try {
    return Number(localStorage.getItem(DISMISS_KEY) || 0) > Date.now()
  } catch {
    return false
  }
}

export default function InstallPrompt({ hidden = false }: { hidden?: boolean }) {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null)
  const [ios, setIos] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [closed, setClosed] = useState(true)

  useEffect(() => {
    if (isStandalone() || !isPhoneScreen() || recentlyDismissed()) return
    if (isIos()) {
      setIos(true)
      setClosed(false)
      return
    }
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as InstallEvent)
      setClosed(false)
    }
    const onInstalled = () => {
      setInstallEvent(null)
      setClosed(true)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (closed || hidden || (!ios && !installEvent)) return null

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_DAYS * 24 * 60 * 60 * 1000))
    } catch {}
    setClosed(true)
  }

  const install = async () => {
    if (ios) {
      setShowHint((value) => !value)
      return
    }
    if (!installEvent) return
    await installEvent.prompt()
    const choice = await installEvent.userChoice.catch(() => null)
    setInstallEvent(null)
    if (choice?.outcome !== 'accepted') dismiss()
    else setClosed(true)
  }

  return (
    <>
      <div className="install-spacer" aria-hidden="true" />
      <div className="install-bar" role="region" aria-label="Pasang aplikasi SuaraKita">
        <div className="install-row">
          <img src="/icon.svg" alt="" width={40} height={40} className="install-icon" />
          <div className="install-text">
            <strong>Pasang SuaraKita di HP</strong>
            <span>Buka lebih cepat langsung dari layar utama.</span>
          </div>
          <button type="button" className="install-button" onClick={install}>
            <Download size={16} /> Pasang
          </button>
          <button type="button" className="install-close" aria-label="Tutup" onClick={dismiss}>
            <X size={18} />
          </button>
        </div>
        {ios && showHint && (
          <p className="install-hint">
            Ketuk tombol <Share size={15} aria-label="Bagikan" /> <b>Bagikan</b> di Safari, lalu pilih <b>Tambah ke Layar Utama</b>.
          </p>
        )}
      </div>
    </>
  )
}
