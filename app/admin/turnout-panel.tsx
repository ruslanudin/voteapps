'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy, EyeOff, RefreshCw, Users } from 'lucide-react'
import type { TurnoutData } from '@/lib/supabase/repository'

const REFRESH_MS = 30_000

function percent(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 100) : 0
}

function clock(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(date).replace(/:/g, '.')
}

export default function TurnoutPanel({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [data, setData] = useState<TurnoutData | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [onlyPending, setOnlyPending] = useState(false)
  const [copied, setCopied] = useState('')
  // Simpan di ref agar pemuatan berkala tidak diulang setiap kali halaman admin dirender.
  const unauthorized = useRef(onUnauthorized)
  unauthorized.current = onUnauthorized

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = window.sessionStorage.getItem('suarakita-admin')
      const response = await fetch('/api/admin/turnout', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      if (response.status === 401) { unauthorized.current(); return }
      if (!response.ok) throw new Error()
      setData(await response.json() as TurnoutData)
      setUpdatedAt(new Date())
      setError('')
    } catch {
      setError('Pantauan belum bisa dimuat. Periksa koneksi, lalu tekan Perbarui.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [load])

  async function copyNames(className: string, names: string[]) {
    const text = `Kelas ${className}: belum memilih (${names.length} siswa)\n${names.map((name, index) => `${index + 1}. ${name}`).join('\n')}`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(className)
      window.setTimeout(() => setCopied((current) => (current === className ? '' : current)), 2200)
    } catch {
      setCopied('')
    }
  }

  const classes = data?.classes ?? []
  const shown = onlyPending ? classes.filter((entry) => entry.voted < entry.total) : classes
  const overall = percent(data?.voted ?? 0, data?.total ?? 0)

  return (
    <div className="turnout">
      <section className="admin-card turnout-summary">
        <div className="turnout-summary-head">
          <div>
            <h2>Kehadiran pemilih</h2>
            <p>Diperbarui otomatis setiap 30 detik{updatedAt ? <>, terakhir pukul <strong>{clock(updatedAt)} WIB</strong></> : null}.</p>
          </div>
          <button type="button" className="admin-secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={15} className={loading ? 'is-spinning' : ''} /> {loading ? 'Memuat…' : 'Perbarui'}</button>
        </div>
        {error ? <p className="admin-helper admin-helper-warning">{error}</p> : null}
        <div className="turnout-stats">
          <div className="turnout-stat is-main"><span>Sudah memilih</span><strong>{data ? data.voted : '–'}<small> / {data ? data.total : '–'}</small></strong></div>
          <div className="turnout-stat"><span>Persentase</span><strong>{data ? `${overall}%` : '–'}</strong></div>
          <div className="turnout-stat"><span>Belum memilih</span><strong>{data ? data.total - data.voted : '–'}</strong></div>
        </div>
        <div className="turnout-bar is-large" role="progressbar" aria-label="Persentase sudah memilih" aria-valuemin={0} aria-valuemax={100} aria-valuenow={overall}><span style={{ width: `${overall}%` }} /></div>
        <p className="turnout-privacy"><EyeOff size={15} aria-hidden="true" /><span>Pantauan ini hanya menunjukkan sudah atau belum memilih, tidak pernah pilihannya. Waktu memilih setiap siswa juga tidak ditampilkan.</span></p>
      </section>

      <section className="admin-card turnout-classes">
        <div className="turnout-classes-head">
          <h2>Per kelas</h2>
          <label className="turnout-filter"><input type="checkbox" checked={onlyPending} onChange={(event) => setOnlyPending(event.target.checked)} /> Hanya kelas yang belum lengkap</label>
        </div>
        {data && !classes.length ? <p className="admin-helper">Belum ada pemilih terdaftar. Tambahkan di tab Pemilih.</p> : null}
        {data && classes.length > 0 && !shown.length ? <p className="admin-helper">Semua kelas sudah lengkap memilih.</p> : null}
        <ul className="turnout-list">
          {shown.map((entry) => {
            const value = percent(entry.voted, entry.total)
            const done = entry.voted === entry.total
            return (
              <li key={entry.className} className={done ? 'is-done' : ''}>
                <details>
                  <summary>
                    <span className="turnout-class"><Users size={15} aria-hidden="true" /> {entry.className}</span>
                    <span className="turnout-bar"><span style={{ width: `${value}%` }} /></span>
                    <span className="turnout-count"><strong>{entry.voted}/{entry.total}</strong> <small>{value}%</small></span>
                    {done ? <span className="turnout-done"><Check size={14} aria-hidden="true" /> Lengkap</span> : <span className="turnout-pending">{entry.notVoted.length} belum</span>}
                    <ChevronDown size={16} className="turnout-chevron" aria-hidden="true" />
                  </summary>
                  {done ? (
                    <p className="turnout-empty">Semua siswa di kelas ini sudah memilih.</p>
                  ) : (
                    <div className="turnout-names">
                      <div className="turnout-names-head">
                        <span>Belum memilih ({entry.notVoted.length})</span>
                        <button type="button" className="admin-secondary" onClick={() => void copyNames(entry.className, entry.notVoted)}>{copied === entry.className ? <><Check size={14} /> Tersalin</> : <><Copy size={14} /> Salin daftar</>}</button>
                      </div>
                      <ol>{entry.notVoted.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}</ol>
                    </div>
                  )}
                </details>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
