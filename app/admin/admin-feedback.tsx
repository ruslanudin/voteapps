'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock3, Info, Loader2, Plus, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react'

export type ConfirmRequest = {
  tone: 'danger' | 'primary'
  icon?: 'trash' | 'plus' | 'refresh' | 'reset' | 'warning'
  title: string
  message: string
  // Baris ringkas yang menyebut data yang terkena, mis. Nama, Kelas, NISN.
  details?: { label: string; value: string }[]
  note?: string
  confirmLabel: string
  // Bila diisi, tombol konfirmasi baru aktif setelah kata ini diketik.
  requireText?: string
}

const ICONS = { trash: Trash2, plus: Plus, refresh: RefreshCw, reset: RotateCcw, warning: AlertTriangle }

export function ConfirmDialog({ request, onClose }: { request: ConfirmRequest | null; onClose: (ok: boolean) => void }) {
  const [typed, setTyped] = useState('')
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const textId = useId()

  useEffect(() => {
    if (!request) return
    setTyped('')
    // Untuk tindakan menghapus, fokus awal di "Batal" agar Enter tidak langsung menghapus.
    const target = request.requireText ? inputRef.current : request.tone === 'danger' ? cancelRef.current : confirmRef.current
    window.setTimeout(() => target?.focus(), 30)
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(false) }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow }
  }, [request, onClose])

  if (!request) return null
  const Icon = ICONS[request.icon ?? (request.tone === 'danger' ? 'trash' : 'plus')]
  const locked = Boolean(request.requireText) && typed.trim().toUpperCase() !== request.requireText
  return (
    <div className="adm-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(false) }}>
      <section className={`adm-dialog is-${request.tone}`} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={textId}>
        <button type="button" className="adm-dialog-x" aria-label="Tutup" onClick={() => onClose(false)}><X size={18} /></button>
        <span className="adm-dialog-icon" aria-hidden="true"><Icon size={22} /></span>
        <h2 id={titleId}>{request.title}</h2>
        <p id={textId}>{request.message}</p>
        {request.details?.length ? (
          <dl className="adm-dialog-details">
            {request.details.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value || '—'}</dd></div>)}
          </dl>
        ) : null}
        {request.note ? <p className="adm-dialog-note"><Info size={15} aria-hidden="true" /><span>{request.note}</span></p> : null}
        {request.requireText ? (
          <label className="adm-dialog-type"><span>Ketik <strong>{request.requireText}</strong> untuk melanjutkan</span>
            <input ref={inputRef} value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" spellCheck={false}
              onKeyDown={(event) => { if (event.key === 'Enter' && !locked) onClose(true) }} />
          </label>
        ) : null}
        <div className="adm-dialog-actions">
          <button ref={cancelRef} type="button" className="adm-dialog-cancel" onClick={() => onClose(false)}>Batal</button>
          <button ref={confirmRef} type="button" className="adm-dialog-confirm" disabled={locked} onClick={() => onClose(true)}>{request.confirmLabel}</button>
        </div>
      </section>
    </div>
  )
}

type ToastTone = 'success' | 'pending' | 'error' | 'loading'

// Pesan dashboard ditulis dalam kalimat biasa; nadanya ditebak dari isinya.
export function toastTone(message: string): ToastTone {
  if (/^(Mengunggah|Memindahkan)/.test(message)) return 'loading'
  if (/^Gagal|gagal|^Belum disimpan|belum termuat|tidak lengkap|tidak dapat|harus berupa|maksimal|belum tersimpan|jalankan supabase|Jalankan supabase|tetapi/i.test(message)) return 'error'
  if (/Simpan semua/.test(message)) return 'pending'
  return 'success'
}

const TOAST_TITLES: Record<ToastTone, string> = {
  success: 'Berhasil',
  pending: 'Belum disimpan',
  error: 'Perlu perhatian',
  loading: 'Sedang diproses',
}
const TOAST_ICONS = { success: CheckCircle2, pending: Clock3, error: AlertTriangle, loading: Loader2 }

export function AdminToast({ message, title, onClose }: { message: string; title?: string; onClose: () => void }) {
  if (!message) return null
  const tone = toastTone(message)
  const Icon = TOAST_ICONS[tone]
  return (
    <div className="adm-toast-wrap" aria-live={tone === 'error' ? 'assertive' : 'polite'}>
      <div key={message} className={`adm-toast is-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
        <span className="adm-toast-icon" aria-hidden="true"><Icon size={20} /></span>
        <div className="adm-toast-text"><strong>{title ?? (tone === 'success' && /disimpan|tersimpan/i.test(message) ? 'Tersimpan' : TOAST_TITLES[tone])}</strong><span>{message}</span></div>
        <button type="button" className="adm-toast-x" aria-label="Tutup notifikasi" onClick={onClose}><X size={16} /></button>
      </div>
    </div>
  )
}
