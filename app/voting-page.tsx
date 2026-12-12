'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import InstallPrompt from './install-prompt'
import { ArrowRight, BadgeCheck, BarChart3, Check, ChevronRight, Clock3, Fingerprint, LockKeyhole, ShieldCheck, Users, Vote, X } from 'lucide-react'
import {
  Candidate,
  ElectionSettings,
  effectiveStatus,
  isVotingOpen,
  votingUnavailableMessage,
  votingUnavailableTitle,
} from '@/lib/election'
import { applyTheme } from '@/lib/theme'
import { countdownUnits, formatSchedule, parseWibDateTime, schedulePhase } from '@/lib/schedule'

// Status pemilihan bisa berubah dari dashboard admin (mis. ditutup lebih awal),
// jadi halaman pemilih menyegarkan statusnya secara berkala.
const STATUS_POLL_INTERVAL = 30000

// Inisial nama dipakai sebagai pengganti foto bila panitia belum mengunggahnya.
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

type PublicElection = { settings: ElectionSettings; candidates: Candidate[] }

// Teks misi dan program kerja ditulis satu poin per baris, diawali nomor
// ("1. ..."). Baris tanpa nomor di bawah sebuah poin menjadi penjelasannya,
// sehingga baris bernomor tampil tebal sebagai nama program.
function parsePoints(text: string): { title: string; details: string[] }[] {
  const points: { title: string; details: string[] }[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const numbered = line.match(/^\d+[.)]\s*(.*)$/)
    if (numbered || points.length === 0) {
      points.push({ title: numbered ? numbered[1] : line, details: [] })
    } else {
      points[points.length - 1].details.push(line.replace(/^[-•]\s*/, ''))
    }
  }
  return points
}

function PointList({ text }: { text: string }) {
  const points = parsePoints(text)
  if (points.length <= 1 && !/^\s*\d+[.)]/.test(text)) return <p>{text}</p>
  return (
    <ol className="point-list">
      {points.map((point, index) => (
        <li key={index}>
          {point.details.length ? <strong>{point.title}</strong> : point.title}
          {point.details.map((detail, detailIndex) => <span key={detailIndex} className="point-detail">{detail}</span>)}
        </li>
      ))}
    </ol>
  )
}

// Data publik pemilihan (termasuk status buka/tutup). Null bila jaringan
// bermasalah; server tetap menjadi penentu terakhir boleh/tidaknya memilih.
// Penyegaran berkala memakai versi tanpa foto; foto dari muatan sebelumnya
// dipertahankan agar tidak diunduh ulang setiap 30 detik.
function keepPhotos(next: PublicElection, previous: PublicElection | null): PublicElection {
  if (!previous) return next
  const previousByNumber = new Map(previous.candidates.map((candidate) => [candidate.number, candidate]))
  return {
    settings: { ...next.settings, headerPhoto: previous.settings.headerPhoto },
    candidates: next.candidates.map((candidate) => {
      const before = previousByNumber.get(candidate.number)
      return { ...candidate, photo: before?.photo, vicePhoto: before?.vicePhoto, pairPhoto: before?.pairPhoto }
    }),
  }
}

async function fetchElectionData(lite = false): Promise<PublicElection | null> {
  try {
    const response = await fetch(lite ? '/api/election?lite=1' : '/api/election')
    if (!response.ok) return null
    const data = await response.json()
    return data?.settings ? data : null
  } catch {
    return null
  }
}

export default function VotingPage({ initialElection, serverNow }: { initialElection: PublicElection | null; serverNow: number }) {
  const [studentId, setStudentId] = useState('')
  const [token, setToken] = useState('')
  const [idType, setIdType] = useState('NISN')
  const [verified, setVerified] = useState(false)
  const [selected, setSelected] = useState<Candidate | null>(null)
  const [cast, setCast] = useState(false)
  const [message, setMessage] = useState('')
  // Data awal datang dari server bersama halaman. Bila server gagal membacanya,
  // halaman menunggu data dari API tanpa pernah menampilkan data contoh.
  const [election, setElection] = useState<PublicElection | null>(initialElection)
  // null = belum tahu, false = permintaan terakhir ke server pemilihan gagal.
  const [serverReachable, setServerReachable] = useState<boolean | null>(initialElection ? true : null)

  // Menyegarkan data publik pemilihan tanpa menunggu halaman dimuat ulang.
  async function refreshElection() {
    const data = await fetchElectionData()
    setServerReachable(Boolean(data))
    if (data) {
      hasPhotos.current = true
      setElection(data)
    }
  }

  // Foto lengkap sudah ada bila halaman dimuat dari server dengan data.
  const hasPhotos = useRef(Boolean(initialElection))
  useEffect(() => {
    let active = true
    const load = async () => {
      const lite = hasPhotos.current
      const data = await fetchElectionData(lite)
      if (!active) return
      setServerReachable(Boolean(data))
      if (!data) return
      if (lite) {
        setElection((previous) => keepPhotos(data, previous))
      } else {
        hasPhotos.current = true
        setElection(data)
      }
    }
    void load()
    // Panel pemilih ikut terkunci sendiri bila panitia menutup pemilihan saat
    // surat suara masih terbuka di perangkat siswa.
    const interval = window.setInterval(load, STATUS_POLL_INTERVAL)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [])

  const themeName = election?.settings.theme
  useEffect(() => {
    if (themeName) applyTheme(themeName)
  }, [themeName])

  const candidates = election?.candidates ?? []
  // Hitung mundur mengikuti jadwal Mulai/Selesai di admin (jam WIB). Render
  // pertama memakai jam server agar tampilan server dan browser sama.
  const [now, setNow] = useState(serverNow)
  useEffect(() => {
    setNow(Date.now())
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [])

  // Keadaan nyata pemilihan: status panitia digabung dengan jadwal. Status
  // Terjadwal membuka dan menutup panel sendiri saat jamnya tiba; server dan
  // database tetap memeriksa ulang setiap suara.
  const status = effectiveStatus(election?.settings, now)
  // Surat suara hanya terbuka saat keadaannya "berlangsung"; Draft, Terjadwal
  // sebelum jam Mulai, dan Ditutup menolak pemilih, walau belum memilih.
  const votingOpen = isVotingOpen(status)
  const startDate = election?.settings.startDate
  const unavailableMessage = votingUnavailableMessage(status, startDate)
  const scheduleStart = parseWibDateTime(election?.settings.startDate)
  const scheduleEnd = parseWibDateTime(election?.settings.endDate)
  const phase = schedulePhase(scheduleStart, scheduleEnd, now)
  const scheduleText = formatSchedule(scheduleStart, scheduleEnd)
  let countdownLabel: string
  let countdownTarget: number | null = null
  let countdownNote = ''
  if (status === 'closed') {
    countdownLabel = 'PEMILIHAN SUDAH DITUTUP'
    countdownNote = unavailableMessage
  } else if (phase === 'before') {
    countdownLabel = 'PEMILIHAN DIBUKA DALAM'
    countdownTarget = scheduleStart
  } else if (phase === 'during') {
    if (votingOpen) {
      countdownLabel = 'PEMILIHAN DITUTUP DALAM'
      countdownTarget = scheduleEnd
    } else {
      countdownLabel = 'PEMILIHAN BELUM DIBUKA'
      countdownNote = 'Jadwal pemilihan sudah tiba. Surat suara terbuka setelah panitia membuka pemilihan.'
    }
  } else if (phase === 'after') {
    countdownLabel = 'WAKTU PEMILIHAN SUDAH SELESAI'
    countdownNote = votingOpen ? 'Jadwal pemilihan sudah selesai. Panitia akan segera menutup pemilihan.' : unavailableMessage
  } else {
    countdownLabel = votingOpen ? 'PEMILIHAN SEDANG BERLANGSUNG' : 'PEMILIHAN BELUM DIBUKA'
    countdownNote = votingOpen ? 'Surat suara sedang dibuka. Gunakan hak pilihmu sebelum panitia menutup pemilihan.' : unavailableMessage
  }
  const units = countdownTarget !== null ? countdownUnits(countdownTarget - now) : []

  // Chip status di bar atas (HP): ringkas, mengikuti keadaan nyata pemilihan.
  const pad2 = (value: number) => String(value).padStart(2, '0')
  const wibClock = (timestamp: number) => {
    const date = new Date(timestamp + 7 * 60 * 60 * 1000)
    return `${pad2(date.getUTCHours())}.${pad2(date.getUTCMinutes())}`
  }
  const wibDay = (timestamp: number) => {
    const date = new Date(timestamp + 7 * 60 * 60 * 1000)
    return `${date.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][date.getUTCMonth()]}`
  }
  let topStatus: { text: string; tone: 'live' | 'soon' | 'off'; label: string }
  if (status === 'active') {
    if (phase === 'during' && scheduleEnd !== null) {
      const left = Math.max(0, Math.floor((scheduleEnd - now) / 60000))
      topStatus = { text: `Sisa ${pad2(Math.floor(left / 60))}:${pad2(left % 60)}`, tone: 'live', label: `Pemilihan berlangsung, sisa ${Math.floor(left / 60)} jam ${left % 60} menit` }
    } else {
      topStatus = { text: 'Berlangsung', tone: 'live', label: 'Pemilihan sedang berlangsung' }
    }
  } else if (status === 'closed') {
    topStatus = { text: 'Ditutup', tone: 'off', label: 'Pemilihan sudah ditutup' }
  } else if (phase === 'before' && scheduleStart !== null) {
    const sameDay = scheduleStart - now < 24 * 60 * 60 * 1000 && wibDay(scheduleStart) === wibDay(now)
    const when = sameDay ? wibClock(scheduleStart) : wibDay(scheduleStart)
    topStatus = { text: `Dibuka ${when}`, tone: 'soon', label: `Pemilihan dibuka ${sameDay ? `pukul ${when} WIB` : `tanggal ${when}`}` }
  } else {
    topStatus = { text: 'Belum dibuka', tone: 'soon', label: 'Pemilihan belum dibuka' }
  }

  // Bar atas di HP mengecil dan agak transparan setelah halaman digulir.
  // Ambang naik dan turun dibedakan agar bar tidak berkedip di batasnya.
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled((current) => (current ? window.scrollY > 8 : window.scrollY > 48))
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  async function verifyStudent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const response = await fetch('/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: studentId.trim(), token: token.trim() }),
    })
    const result = await response.json()
    if (result.ok) {
      setVerified(true)
      setMessage(`Identitas ${result.name} siap untuk pemilihan.`)
    } else if (result.reason === 'not_open') {
      setVerified(false)
      setMessage(votingUnavailableMessage(result.status, startDate))
      void refreshElection()
    } else if (result.reason === 'invalid_token') {
      setVerified(false)
      setMessage('Token undangan tidak cocok. Periksa kembali kode 6 karakter pada surat undanganmu.')
    } else if (result.reason === 'too_many_attempts') {
      setVerified(false)
      setMessage('Terlalu banyak percobaan yang salah untuk nomor ini. Tunggu 15 menit lalu coba lagi, atau hubungi panitia.')
    } else if (result.reason === 'server_error') {
      setVerified(false)
      setMessage('Server pemilihan belum siap. Hubungi panitia untuk mengaktifkan token undangan.')
    } else if (result.reason === 'already_voted') {
      setVerified(false)
      setMessage('Pemilih ini sudah menggunakan hak suaranya.')
    } else {
      setVerified(false)
      setMessage('Identitas tidak ditemukan dalam daftar pemilih.')
    }
  }

  async function submitVote() {
    if (!selected || !votingOpen) return
    const response = await fetch('/api/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: studentId.trim(), candidateNumber: selected.number, token: token.trim() }),
    })
    const result = await response.json()
    if (result.ok) {
      setCast(true)
      setSelected(null)
      setMessage('Pilihan berhasil dicatat.')
    } else if (result.reason === 'not_open') {
      setVerified(false)
      setSelected(null)
      setMessage(votingUnavailableMessage(result.status, startDate))
      void refreshElection()
    } else if (result.reason === 'invalid_token') {
      setVerified(false)
      setSelected(null)
      setMessage('Token undangan tidak cocok. Masukkan kembali NISN/NIS dan token dari surat undangan.')
    } else if (result.reason === 'too_many_attempts') {
      setVerified(false)
      setSelected(null)
      setMessage('Terlalu banyak percobaan yang salah untuk nomor ini. Tunggu 15 menit lalu coba lagi, atau hubungi panitia.')
    } else if (result.reason === 'already_voted') {
      setVerified(false)
      setMessage('Pemilih ini sudah menggunakan hak suaranya.')
    } else {
      setMessage('Gagal mencatat suara. Coba lagi.')
    }
  }

  const navLinks = <><a className="active" href="#pemilihan">Pemilihan</a><a href="/hasil">Hasil</a><a href="#tentang">Tentang</a><a href="/admin">Admin</a></>
  const brand = <a className="brand" href="#home" aria-label="Suara Kita beranda"><span className="brand-mark"><Vote size={19} /></span><span>suara<span className="brand-light">kita</span><small>PEMILIHAN OSIS</small></span></a>

  // Data belum ada: tampilkan keadaan memuat (atau pesan gangguan), bukan data contoh.
  if (!election) {
    return (
      <main className="election-shell">
        <header className="topbar">{brand}</header>
        <section className="page-state" role="status">
          {serverReachable === false
            ? <><strong>Data pemilihan belum bisa dimuat.</strong><span>Muat ulang halaman ini. Bila masih gagal, hubungi panitia.</span><button type="button" onClick={() => { void refreshElection() }}>Coba lagi</button></>
            : <><span className="page-state-spinner" aria-hidden="true" /><span>Memuat data pemilihan…</span></>}
        </section>
      </main>
    )
  }

  return (
    <main className="election-shell">
      <header className={`topbar topbar-sticky ${scrolled ? 'is-scrolled' : ''}`}>
        {brand}
        <span className={`top-status is-${topStatus.tone}`} title={topStatus.label}><span className="top-status-dot" aria-hidden="true" />{topStatus.text}</span>
        <nav className="top-nav top-nav-desktop" aria-label="Navigasi utama">{navLinks}</nav>
        <div className="school-chip"><span className="school-dot" />{election.settings.schoolName.toUpperCase()} <ChevronRight size={14} /></div>
      </header>
      {/* Di HP navigasi berada di bawah bar atas dan ikut tergulir, jadi bar yang menempel tetap tipis. */}
      <nav className="top-nav top-nav-mobile" aria-label="Navigasi utama">{navLinks}</nav>

      {serverReachable === false && <div className="prototype-note" role="status"><span className="note-dot" /><span><strong>Koneksi ke server pemilihan terputus.</strong> Data di bawah mungkin belum yang terbaru. Muat ulang halaman, atau hubungi panitia bila masih gagal.</span></div>}

      {(() => {
        const heroCopy = <div className="hero-copy"><div className="eyebrow"><span className="live-pulse" />{election.settings.eventTitle}</div><h1>Satu suara untuk<br /><em>masa depan kita.</em></h1><p>Pilih pasangan calon yang paling mewakili harapanmu. Suaramu adalah bagian dari perubahan.</p><div className="hero-meta"><span><Users size={15} /> Seluruh siswa</span><span><ShieldCheck size={15} /> Pilihan dirahasiakan</span></div></div>
        const countdownCard = <aside className="countdown-card"><div className="countdown-label"><Clock3 size={15} /> {countdownLabel}</div>{units.length ? <div className="countdown" role="timer" aria-live="off">{units.map((unit, index) => <Fragment key={unit.label}>{index > 0 ? <span>:</span> : null}<div><strong>{unit.value}</strong><small>{unit.label}</small></div></Fragment>)}</div> : <p className="countdown-note">{countdownNote}</p>}<div className="countdown-foot"><span className={`status-pill ${votingOpen ? '' : 'is-closed'}`}><span />{votingOpen ? 'SEDANG BERLANGSUNG' : status === 'closed' ? 'SUDAH DITUTUP' : 'BELUM DIBUKA'}</span>{scheduleText ? <span>{scheduleText}</span> : null}</div></aside>
        const headerPhoto = election.settings.headerPhoto
        return headerPhoto ? (
          <section className="hero has-photo" id="home">
            <div className="hero-main">{heroCopy}{countdownCard}</div>
            <figure className="hero-photo"><img src={headerPhoto} alt={`Foto ${election.settings.eventTitle}`} width={1600} height={1000} fetchPriority="high" decoding="async" /></figure>
            <div className="hero-orb orb-one" /><div className="hero-orb orb-two" />
          </section>
        ) : (
          <section className="hero" id="home">
            {heroCopy}
            {countdownCard}
            <div className="hero-orb orb-one" /><div className="hero-orb orb-two" />
          </section>
        )
      })()}

      <section className="content-grid" id="pemilihan">
        <div className="candidates-section"><div className="section-heading"><div><div className="eyebrow muted">KENALI PILIHANMU</div><h2>Pasangan calon</h2></div><span className="candidate-count">{candidates.length} PASLON</span></div>
          <div className="candidate-list">{candidates.map((candidate) => <article className={`candidate-card ${selected?.number === candidate.number ? 'is-selected' : ''}`} key={candidate.number}>
            <div className={`candidate-art ${candidate.color}`}><span className="candidate-number">{candidate.number}</span>{candidate.pairPhoto ? <><div className="pair-photo"><img src={candidate.pairPhoto} alt={`Foto paslon ${candidate.number}: ${candidate.president} dan ${candidate.vice}`} width={800} height={800} loading="lazy" decoding="async" /></div><span className="portrait-caption">FOTO PASLON</span></> : <><div className="portrait-pair"><div className="portrait-cell"><div className="portrait portrait-a">{candidate.photo ? <img className="portrait-photo" src={candidate.photo} alt={`Foto calon ketua paslon ${candidate.number}`} width={400} height={520} loading="lazy" decoding="async" /> : <span>{candidate.initials || initialsOf(candidate.president)}</span>}</div><span className="portrait-role">KETUA</span></div><div className="portrait-cell"><div className="portrait portrait-b">{candidate.vicePhoto ? <img className="portrait-photo" src={candidate.vicePhoto} alt={`Foto calon wakil ketua paslon ${candidate.number}`} width={400} height={520} loading="lazy" decoding="async" /> : <span>{initialsOf(candidate.vice)}</span>}</div><span className="portrait-role">WAKIL</span></div></div><span className="portrait-caption">FOTO KETUA &amp; WAKIL KETUA</span></>}</div>
            <div className="candidate-info"><div className="candidate-names"><div><span className="role-label">CALON KETUA</span><h3>{candidate.president}</h3>{candidate.presidentClass ? <span className="candidate-class">Kelas {candidate.presidentClass}</span> : null}</div><div><span className="role-label">CALON WAKIL KETUA</span><h3>{candidate.vice}</h3>{candidate.viceClass ? <span className="candidate-class">Kelas {candidate.viceClass}</span> : null}</div></div>{candidate.slogan ? <p className="candidate-slogan">&ldquo;{candidate.slogan}&rdquo;</p> : null}{candidate.profile ? <div className="candidate-profile"><span className="vision-label">PROFIL</span><p>{candidate.profile}</p></div> : null}<div className="candidate-vision"><span className="vision-label">VISI</span><p>{candidate.vision}</p></div>{candidate.mission ? <div className="programs"><span className="vision-label">MISI</span><PointList text={candidate.mission} /></div> : null}{candidate.program ? <div className="programs"><span className="vision-label">PROGRAM KERJA</span><PointList text={candidate.program} /></div> : null}<button className={`choose-button ${selected?.number === candidate.number ? 'chosen' : ''}`} onClick={() => { if (!votingOpen) { setMessage(unavailableMessage); return } setSelected(candidate); setMessage('') }} disabled={!verified || cast || !votingOpen} aria-pressed={selected?.number === candidate.number}>{selected?.number === candidate.number ? <><Check size={16} /> Terpilih</> : <>Pilih pasangan <ArrowRight size={16} /></>}</button></div>
          </article>)}</div>
        </div>

        <aside className="voting-panel"><div className="panel-heading"><span className="panel-icon"><Fingerprint size={18} /></span><div><h2>Hak pilihmu</h2><p>Verifikasi sebelum memilih</p></div></div>
          {cast ? <div className="success-state"><div className="success-icon"><Check size={24} /></div><h3>Terima kasih sudah memilih!</h3><p>Suaramu sudah tercatat. Pilihanmu bersifat rahasia.</p><div className="receipt"><span><BadgeCheck size={16} /> STATUS</span><strong>SUDAH MEMILIH</strong></div><a className="success-results" href="/hasil">Lihat realcount <ArrowRight size={14} /></a></div> : !votingOpen ? <div className="vote-closed" role="status"><div className="vote-closed-icon"><LockKeyhole size={20} /></div><h3>{votingUnavailableTitle(status)}</h3><p>{unavailableMessage}</p><a className="vote-closed-link" href="/hasil">Lihat hasil <ArrowRight size={13} /></a></div> : verified ? <div className="verified-state"><div className="verified-banner"><BadgeCheck size={17} /><span>Identitas siap</span></div><div className="student-summary"><span className="summary-label">NOMOR IDENTITAS</span><strong>{studentId.replace(/.(?=.{3})/g, '•')}</strong><small>Pastikan pasangan pilihanmu sudah benar.</small></div><div className="vote-selection"><span className="summary-label">PILIHANMU</span>{selected ? <div className="selection-value"><span className="selection-number">{selected.number}</span><strong>{selected.president}<small> & {selected.vice}</small></strong></div> : <div className="selection-empty">Pilih salah satu pasangan calon</div>}</div><button className="submit-vote" onClick={submitVote} disabled={!selected}>Kirim suara <ArrowRight size={16} /></button><button className="change-student" onClick={() => { setVerified(false); setStudentId(''); setToken(''); setMessage('') }}>Ganti identitas</button></div> : <form className="verify-form" onSubmit={verifyStudent}><p className="form-intro">Masukkan identitas sekolah dan token dari surat undangan untuk membuka surat suara.</p><label htmlFor="id-number">JENIS IDENTITAS</label><div className="id-toggle" role="group" aria-label="Pilih jenis identitas"><button type="button" className={idType === 'NISN' ? 'selected' : ''} onClick={() => setIdType('NISN')}>NISN</button><button type="button" className={idType === 'NIS' ? 'selected' : ''} onClick={() => setIdType('NIS')}>NIS</button><button type="button" className={idType === 'Manual' ? 'selected' : ''} onClick={() => setIdType('Manual')}>Manual</button></div><label htmlFor="id-number">{idType === 'Manual' ? 'NAMA / KODE PEMILIH' : `NOMOR ${idType}`}</label><input id="id-number" value={studentId} onChange={(event) => setStudentId(event.target.value)} placeholder={idType === 'NISN' ? 'Masukkan 10 digit NISN' : idType === 'NIS' ? 'Masukkan nomor induk siswa' : 'Nama atau kode dari panitia'} required autoComplete="off" /><label htmlFor="voter-token">TOKEN UNDANGAN</label><input id="voter-token" value={token} onChange={(event) => setToken(event.target.value.toUpperCase())} placeholder="6 karakter pada surat undangan" maxLength={16} spellCheck={false} required autoComplete="off" /><div className="privacy-hint"><LockKeyhole size={15} /><span>Identitas dan token undangan hanya dipakai memverifikasi hak pilih dan tidak ditampilkan ke publik.</span></div><button className="verify-button" type="submit">Lanjutkan <ArrowRight size={16} /></button>{message && <p className="form-message" role="status">{message}</p>}</form>}
          <div className="panel-footer"><LockKeyhole size={14} /><span>Realcount hanya untuk pemilih yang sudah memilih selama pemilihan berlangsung, dan terbuka untuk umum setelah pemilihan ditutup.</span></div>
        </aside>
      </section>

      <section className="closing-banner" id="keamanan"><div className="closing-symbol"><LockKeyhole size={19} /></div><div><h3>Hasil akhir diumumkan setelah pemilihan ditutup.</h3><p>Selama pemilihan berlangsung, realcount hanya untuk pemilih yang sudah memilih. Setelah ditutup, hasil final terbuka untuk siapa saja.</p></div><a className="results-hidden" href="/hasil"><BarChart3 size={13} /> LIHAT REALCOUNT</a></section>
      <footer className="footer" id="tentang"><a className="brand footer-brand" href="#home"><span className="brand-mark"><Vote size={17} /></span><span>suara<span className="brand-light">kita</span></span></a><span>Demokrasi dimulai dari suara kita.</span><span className="footer-meta"><span>© 2026 alsyamsDev Production</span><span className="footer-credit">Digunakan untuk Pemilihan OSIS {election.settings.schoolName}</span></span></footer>

      <InstallPrompt hidden={verified && !cast} />
      {selected && !cast && <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}><section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><button className="dialog-close" aria-label="Tutup" onClick={() => setSelected(null)}><X size={18} /></button><div className="dialog-icon"><Vote size={22} /></div><span className="eyebrow muted">KONFIRMASI PILIHAN</span><h2 id="dialog-title">Yakin memilih paslon {selected.number}?</h2><p>{selected.president} & {selected.vice}</p><div className="dialog-warning"><LockKeyhole size={16} /> Setelah dikirim, pilihan tidak dapat diubah.</div><div className="dialog-actions"><button className="cancel-button" onClick={() => setSelected(null)}>Kembali</button><button className="submit-vote" onClick={submitVote}>Ya, kirim suara <ArrowRight size={16} /></button></div></section></div>}
    </main>
  )
}
