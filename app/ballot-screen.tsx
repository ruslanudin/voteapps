'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Check, LockKeyhole, Vote, X } from 'lucide-react'
import type { Candidate } from '@/lib/election'
import { PointList, initialsOf } from './candidate-text'

// Surat suara layar penuh yang terbuka setelah identitas dan token cocok.
// Semua pasangan calon tampil berdampingan dalam satu baris, juga di HP,
// supaya tidak ada paslon yang lebih dulu terlihat. Mengetuk kartu hanya
// menandai pilihan; suara baru dikirim lewat "Kirim suara" dan konfirmasi.
export default function BallotScreen({
  candidates,
  error,
  onSubmit,
  onCancel,
}: {
  candidates: Candidate[]
  error: string
  onSubmit: (candidate: Candidate) => void
  onCancel: () => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const [detail, setDetail] = useState<Candidate | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const pickedCandidate = candidates.find((candidate) => candidate.number === picked) ?? null

  // Halaman di belakang tidak ikut tergulir selama surat suara terbuka.
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    headingRef.current?.focus()
    return () => { document.body.style.overflow = previous }
  }, [])

  useEffect(() => {
    if (!detail) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setDetail(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [detail])

  const columns = Math.min(Math.max(candidates.length, 1), 3)

  return (
    <div className="ballot" role="dialog" aria-modal="true" aria-labelledby="ballot-title">
      <div className="ballot-inner">
        <header className="ballot-head">
          <span className="ballot-badge"><Vote size={15} /> SURAT SUARA</span>
          <h2 id="ballot-title" ref={headingRef} tabIndex={-1}>Pilih satu pasangan calon</h2>
          <p>Ketuk kartu untuk memilih. Pilihanmu masih bisa diganti sebelum dikirim.</p>
        </header>

        <div className="ballot-grid" role="radiogroup" aria-labelledby="ballot-title" style={{ '--ballot-cols': columns } as React.CSSProperties}>
          {candidates.map((candidate) => {
            const isPicked = picked === candidate.number
            return (
              <div className={`ballot-card ${isPicked ? 'is-picked' : ''} ${picked && !isPicked ? 'is-dimmed' : ''}`} key={candidate.number}>
                <button
                  type="button"
                  className="ballot-pick"
                  role="radio"
                  aria-checked={isPicked}
                  aria-label={`Paslon ${candidate.number}: ${candidate.president} dan ${candidate.vice}`}
                  onClick={() => setPicked(candidate.number)}
                >
                  <span className="ballot-number">{candidate.number}</span>
                  <span className="ballot-check" aria-hidden="true"><Check size={15} strokeWidth={3} /></span>
                  <span className={`ballot-photo ${candidate.color}`}>
                    {candidate.pairPhoto
                      ? <img src={candidate.pairPhoto} alt="" width={600} height={600} decoding="async" />
                      : <>
                          <span className="ballot-portrait portrait-a">{candidate.photo ? <img src={candidate.photo} alt="" width={300} height={390} decoding="async" /> : <span>{candidate.initials || initialsOf(candidate.president)}</span>}</span>
                          <span className="ballot-portrait portrait-b">{candidate.vicePhoto ? <img src={candidate.vicePhoto} alt="" width={300} height={390} decoding="async" /> : <span>{initialsOf(candidate.vice)}</span>}</span>
                        </>}
                  </span>
                  <span className="ballot-names">
                    <span className="ballot-role">KETUA</span>
                    <strong>{candidate.president}</strong>
                    <span className="ballot-role">WAKIL</span>
                    <strong>{candidate.vice}</strong>
                  </span>
                  <span className="ballot-state">{isPicked ? 'Terpilih' : 'Pilih'}</span>
                </button>
                <button type="button" className="ballot-more" onClick={() => setDetail(candidate)}>
                  <BookOpen size={13} /> Visi &amp; misi
                </button>
              </div>
            )
          })}
        </div>

        {error ? <p className="ballot-error" role="alert">{error}</p> : null}
      </div>

      <footer className="ballot-bar">
        <div className="ballot-bar-inner">
          <div className="ballot-summary" aria-live="polite">
            <span>PILIHANMU</span>
            {pickedCandidate
              ? <strong><b>{pickedCandidate.number}</b> {pickedCandidate.president} &amp; {pickedCandidate.vice}</strong>
              : <strong className="is-empty">Belum ada pilihan</strong>}
          </div>
          <div className="ballot-actions">
            <button type="button" className="ballot-cancel" onClick={onCancel}>Batal</button>
            <button type="button" className="ballot-submit" disabled={!pickedCandidate} onClick={() => { if (pickedCandidate) onSubmit(pickedCandidate) }}>
              Kirim suara <ArrowRight size={16} />
            </button>
          </div>
        </div>
        <p className="ballot-privacy"><LockKeyhole size={12} /> Pilihanmu rahasia dan tidak dapat diubah setelah dikirim.</p>
      </footer>

      {detail ? (
        <div className="ballot-sheet-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetail(null) }}>
          <section className="ballot-sheet" role="dialog" aria-modal="true" aria-labelledby="ballot-sheet-title">
            <div className="ballot-sheet-head">
              <span className="ballot-sheet-number">{detail.number}</span>
              <div>
                <h3 id="ballot-sheet-title">{detail.president} &amp; {detail.vice}</h3>
                {detail.presidentClass || detail.viceClass ? <small>Kelas {[detail.presidentClass, detail.viceClass].filter(Boolean).join(' dan ')}</small> : null}
              </div>
              <button type="button" className="ballot-sheet-close" aria-label="Tutup" onClick={() => setDetail(null)}><X size={18} /></button>
            </div>
            <div className="ballot-sheet-body">
              {detail.slogan ? <p className="ballot-sheet-slogan">&ldquo;{detail.slogan}&rdquo;</p> : null}
              {detail.profile ? <div><span className="vision-label">PROFIL</span><p>{detail.profile}</p></div> : null}
              {detail.vision ? <div><span className="vision-label">VISI</span><p>{detail.vision}</p></div> : null}
              {detail.mission ? <div className="programs"><span className="vision-label">MISI</span><PointList text={detail.mission} /></div> : null}
              {detail.program ? <div className="programs"><span className="vision-label">PROGRAM KERJA</span><PointList text={detail.program} /></div> : null}
            </div>
            <div className="ballot-sheet-foot">
              <button type="button" className="ballot-sheet-pick" onClick={() => { setPicked(detail.number); setDetail(null) }}>
                <Check size={16} /> Pilih paslon {detail.number}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}
