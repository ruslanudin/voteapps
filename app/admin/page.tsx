'use client'

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, BarChart3, CalendarDays, FileText, GraduationCap, LockKeyhole, LogOut, Mail, Palette, Printer, RefreshCw, RotateCcw, Save, School, Search, Trash2, Upload, UserPlus, Users, Vote } from 'lucide-react'
import * as XLSX from 'xlsx'
import { Candidate, ElectionData, ElectionSettings, ReportSettings, Voter, defaultCandidates, defaultElectionSettings, defaultReportSettings, defaultVoters, effectiveStatus, makeRandomToken, normalizeToken } from '@/lib/election'
import { formatMoment, parseWibDateTime } from '@/lib/schedule'
import { blobToDataUrl, compressImage, isInlinePhoto, PHOTO_SIZES, PhotoStorageMissingError, uploadPhoto, type PhotoKind } from '@/lib/image'
import { importVotersFromWorkbook } from '@/lib/voter-import'
import TurnoutPanel from './turnout-panel'
import { AdminToast, ConfirmDialog, toastTone, type ConfirmRequest } from './admin-feedback'

type AdminVoter = Voter & { statusDirty?: boolean }

// Isi token undangan untuk pemilih yang belum punya. Dipakai saat impor dan
// tombol "Generate token" agar setiap undangan selalu punya kode unik.
function assignMissingTokens(voters: Voter[]): Voter[] {
  const taken = new Set(voters.map((voter) => normalizeToken(voter.token)).filter(Boolean))
  return voters.map((voter) => {
    if (normalizeToken(voter.token)) return voter
    const token = makeRandomToken(taken)
    taken.add(token)
    return { ...voter, token }
  })
}

// Validasi sisi klien supaya tombol simpan tidak pernah mengirim daftar yang
// akan ditolak database (mis. NIS ganda) setelah data lama terhapus.
function validateElection(value: ElectionData): string | null {
  if (!value.candidates.length) {
    return 'minimal harus ada satu pasangan calon.'
  }

  const numbers = new Set<string>()
  for (const [index, candidate] of value.candidates.entries()) {
    const number = String(candidate.number ?? '').trim()
    if (!number) return `nomor paslon ke-${index + 1} masih kosong.`
    if (numbers.has(number)) return `nomor paslon ${number} dipakai lebih dari satu paslon.`
    numbers.add(number)
  }

  const ids = new Set<string>()
  const tokens = new Set<string>()
  for (const [index, voter] of value.voters.entries()) {
    const id = String(voter.id ?? '').trim()
    if (!id) {
      return `NIS/NISN pemilih baris ke-${index + 1} masih kosong. Isi nomor identitas atau hapus barisnya.`
    }
    if (ids.has(id)) return `NIS/NISN ${id} dipakai lebih dari satu pemilih.`
    ids.add(id)
  }

  // Token boleh kosong (server akan membuatnya otomatis), tetapi token yang
  // diisi tidak boleh dipakai dua pemilih.
  for (const voter of value.voters) {
    const token = normalizeToken(voter.token)
    if (!token) continue
    if (tokens.has(token)) return `token ${token} dipakai lebih dari satu pemilih.`
    tokens.add(token)
  }

  return null
}

export default function AdminPage() {
  const [loggedIn, setLoggedIn] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [tab, setTab] = useState<'event' | 'turnout' | 'school' | 'voters' | 'candidates' | 'theme' | 'report' | 'undangan'>('event')
  const [data, setData] = useState<ElectionData>({
    settings: defaultElectionSettings,
    candidates: defaultCandidates,
    voters: defaultVoters,
  })
  const [notice, setNotice] = useState('')
  // Notifikasi hilang sendiri: pesan baru selalu mendapat waktu tampil penuh,
  // pesan galat tampil lebih lama, dan "Mengunggah…" menunggu hasilnya.
  useEffect(() => {
    if (!notice) return
    const tone = toastTone(notice)
    // Pesan yang meminta muat ulang tetap tampil sampai ditutup.
    if (tone === 'loading' || (tone === 'error' && /muat ulang|buka ulang/i.test(notice))) return
    const timer = window.setTimeout(() => setNotice(''), tone === 'error' ? 8000 : 5200)
    return () => window.clearTimeout(timer)
  }, [notice])
  // Jendela konfirmasi: askConfirm() menunggu admin menekan tombol di jendela.
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null)
  const confirmResolver = useRef<((ok: boolean) => void) | null>(null)
  const askConfirm = useCallback((request: ConfirmRequest) => new Promise<boolean>((resolve) => {
    confirmResolver.current?.(false)
    confirmResolver.current = resolve
    setConfirmRequest(request)
  }), [])
  const closeConfirm = useCallback((ok: boolean) => {
    confirmResolver.current?.(ok)
    confirmResolver.current = null
    setConfirmRequest(null)
  }, [])
  // Jam acuan untuk keadaan status Terjadwal; diisi di browser saja.
  const [clock, setClock] = useState(0)
  useEffect(() => {
    setClock(Date.now())
    const tick = window.setInterval(() => setClock(Date.now()), 15000)
    return () => window.clearInterval(tick)
  }, [])
  const [resetting, setResetting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [reportDirty, setReportDirty] = useState(false)
  // Nomor identitas yang baru dibuat acak oleh impor (belum disimpan). Dipakai
  // untuk menyorot kolom NIS/NISN yang perlu diperiksa; sorotan hilang sendiri
  // begitu nilainya diedit.
  const [generatedIds, setGeneratedIds] = useState<Set<string>>(() => new Set())
  // Indeks pemilih yang dicentang untuk aksi massal (hapus/ubah kelas/status).
  const [selectedVoters, setSelectedVoters] = useState<Set<number>>(() => new Set())
  // Form tambah pemilih di atas daftar, plus pencarian dan halaman agar daftar
  // ribuan pemilih tidak perlu digulir sampai bawah.
  const [newVoter, setNewVoter] = useState({ id: '', name: '', className: '', token: '' })
  const [newVoterError, setNewVoterError] = useState('')
  const newVoterIdRef = useRef<HTMLInputElement>(null)
  const [voterQuery, setVoterQuery] = useState('')
  const [voterPage, setVoterPage] = useState(0)
  const selectAllRef = useRef<HTMLInputElement>(null)
  const VOTERS_PER_PAGE = 50
  // Indeks asli pemilih yang cocok dengan pencarian (NIS/NISN, nama, kelas, token).
  const visibleVoterIndexes = useMemo(() => {
    const query = voterQuery.trim().toLowerCase()
    const all = data.voters.map((_, index) => index)
    if (!query) return all
    return all.filter((index) => {
      const voter = data.voters[index]
      return [voter.id, voter.name, voter.className, voter.token].some((value) => String(value ?? '').toLowerCase().includes(query))
    })
  }, [data.voters, voterQuery])
  const voterPageCount = Math.max(1, Math.ceil(visibleVoterIndexes.length / VOTERS_PER_PAGE))
  const currentVoterPage = Math.min(voterPage, voterPageCount - 1)
  const pagedVoterIndexes = visibleVoterIndexes.slice(currentVoterPage * VOTERS_PER_PAGE, (currentVoterPage + 1) * VOTERS_PER_PAGE)
  const allVotersSelected = visibleVoterIndexes.length > 0 && visibleVoterIndexes.every((index) => selectedVoters.has(index))
  // Hanya satu permintaan muat awal yang boleh berjalan, dan respons yang
  // datang terlambat (mis. setelah admin menambah/mengimpor pemilih) tidak
  // boleh menimpa perubahan yang belum disimpan.
  const initialLoadRef = useRef(false)
  const loadSeqRef = useRef(0)

  // Muat data dari server. Dashboard tidak boleh menyimpan sebelum data
  // benar-benar termuat, agar data default/contoh tidak menimpa database.
  async function loadElection(token: string | null): Promise<boolean> {
    const seq = ++loadSeqRef.current
    try {
      const response = await fetch('/api/admin/election', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (response.status === 401) {
        logout()
        return false
      }
      // Respons usang: sudah ada permintaan yang lebih baru atau data sudah
      // diubah admin, jadi jangan timpa state lokal.
      if (seq !== loadSeqRef.current) return false
      if (!response.ok) {
        setLoaded(false)
        setNotice('Gagal memuat data pemilihan dari server. Muat ulang halaman sebelum menyimpan.')
        return false
      }
      const json = await response.json()
      if (seq !== loadSeqRef.current) return false
      if (!json?.settings || !Array.isArray(json.candidates) || !Array.isArray(json.voters)) {
        setLoaded(false)
        setNotice('Data pemilihan dari server tidak lengkap. Muat ulang halaman sebelum menyimpan.')
        return false
      }
      setData(json)
      setLoaded(true)
      void migrateInlinePhotos(json)
      return true
    } catch {
      setLoaded(false)
      setNotice('Gagal memuat data pemilihan dari server. Periksa koneksi lalu muat ulang halaman.')
      return false
    }
  }

  useEffect(() => {
    if (initialLoadRef.current) return
    initialLoadRef.current = true
    const token = window.sessionStorage.getItem('suarakita-admin')
    if (!token) return
    setLoggedIn(true)
    void loadElection(token)
  }, [])

  // Tandai kotak "pilih semua" sebagai setengah-tercentang bila hanya sebagian
  // baris yang dipilih.
  useEffect(() => {
    const checkbox = selectAllRef.current
    if (!checkbox) return
    const selectedShown = visibleVoterIndexes.filter((index) => selectedVoters.has(index)).length
    checkbox.indeterminate = selectedShown > 0 && selectedShown < visibleVoterIndexes.length
  }, [selectedVoters, visibleVoterIndexes])

  async function login(event: FormEvent) {
    event.preventDefault()
    const response = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    if (response.ok) {
      const json = await response.json()
      window.sessionStorage.setItem('suarakita-admin', json.token)
      setLoggedIn(true)
      setLoginError('')
      void loadElection(json.token)
      return
    }
    // Tampilkan pesan dari server (mis. batas percobaan atau konfigurasi
    // ADMIN_SECRET yang belum diisi), bukan selalu "password salah".
    const json = await response.json().catch(() => null)
    setLoginError(typeof json?.error === 'string' ? json.error : 'Username atau password salah.')
  }

  async function persistReport(value: ReportSettings, token: string | null): Promise<'ok' | 'missing' | 'error'> {
    try {
      const response = await fetch('/api/admin/report', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(value),
      })
      if (response.status === 401) {
        logout()
        return 'error'
      }
      if (!response.ok) return 'error'
      const json = await response.json()
      return json?.persisted === false ? 'missing' : 'ok'
    } catch {
      return 'error'
    }
  }

  async function saveData(next: ElectionData = data) {
    if (!loaded) {
      setNotice('Data pemilihan belum termuat dari server. Muat ulang halaman sebelum menyimpan.')
      return
    }

    const problem = validateElection(next)
    if (problem) {
      setNotice(`Belum disimpan: ${problem}`)
      return
    }

    // Menutup pemilihan memutus akses surat suara untuk semua pemilih, jadi
    // admin dikonfirmasi lebih dulu bila masih ada yang belum memilih.
    const pendingVoters = next.voters.filter((voter) => !voter.hasVoted).length
    if (next.settings.status === 'closed' && data.settings.status !== 'closed' && pendingVoters > 0) {
      const confirmed = await askConfirm({
        tone: 'danger',
        icon: 'warning',
        title: 'Tutup pemilihan sekarang?',
        message: `${pendingVoters} pemilih terdaftar belum memakai hak suaranya dan tidak akan bisa memilih setelah status Ditutup disimpan.`,
        confirmLabel: 'Ya, tutup pemilihan',
      })
      if (!confirmed) return
    }

    const token = window.sessionStorage.getItem('suarakita-admin')
    const pendingReport = next.report ?? data.report ?? defaultReportSettings
    const voterStatusEdits = next.voters
      .filter((voter) => Boolean((voter as AdminVoter).statusDirty))
      .map((voter) => ({ id: voter.id.trim(), hasVoted: voter.hasVoted }))
    const payload: ElectionData = {
      ...next,
      voters: next.voters.map((voter) => ({
        id: voter.id,
        name: voter.name,
        className: voter.className,
        hasVoted: voter.hasVoted,
        token: normalizeToken(voter.token),
      })),
      voterStatusEdits,
    }

    setData(next)
    setSaving(true)
    try {
      const response = await fetch('/api/admin/election', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      })
      if (response.status === 401) {
        logout()
        return
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        setNotice(body?.error ? `Gagal menyimpan: ${body.error}` : 'Gagal menyimpan perubahan.')
      } else {
        const refreshed = await loadElection(token)
        if (refreshed && reportDirty) {
          setData((current) => ({ ...current, report: pendingReport }))
        }
        if (reportDirty) {
          const result = await persistReport(pendingReport, token)
          if (result === 'ok') {
            setReportDirty(false)
            setNotice('Semua perubahan sudah tersimpan, termasuk identitas berita acara.')
          } else if (result === 'missing') {
            setNotice('Data pemilihan tersimpan, tetapi identitas berita acara belum: jalankan supabase/report-settings.sql di Supabase.')
          } else {
            setNotice('Data pemilihan tersimpan, tetapi identitas berita acara gagal disimpan.')
          }
        } else if (refreshed) {
          setNotice('Semua perubahan sudah tersimpan dan langsung berlaku di halaman pemilih.')
        }
      }
    } catch {
      setNotice('Gagal menyimpan perubahan.')
    } finally {
      setSaving(false)
    }
  }

  async function saveReport(value: ReportSettings = data.report ?? defaultReportSettings) {
    const token = window.sessionStorage.getItem('suarakita-admin')
    const result = await persistReport(value, token)
    if (result === 'ok') {
      setReportDirty(false)
      setNotice('Identitas berita acara berhasil disimpan.')
    } else if (result === 'missing') {
      setNotice('Identitas berita acara belum tersimpan: jalankan supabase/report-settings.sql di Supabase SQL Editor.')
    } else {
      setNotice('Gagal menyimpan identitas berita acara.')
    }
  }

  function updateReport<K extends keyof ReportSettings>(field: K, value: ReportSettings[K]) {
    setReportDirty(true)
    setData((current) => ({
      ...current,
      report: { ...(current.report ?? defaultReportSettings), [field]: value },
    }))
  }

  function uploadLogo(file?: File) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setNotice('Logo sekolah harus berupa gambar.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setNotice('Ukuran logo maksimal 2 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      updateReport('logo', String(reader.result))
      setNotice('Logo berhasil dipilih. Tekan Simpan semua untuk menerapkan perubahan.')
    }
    reader.readAsDataURL(file)
  }

  async function openReport() {
    if (reportDirty) await saveReport()
    window.location.href = '/admin/berita-acara'
  }

  async function handleReset() {
    const confirmed = await askConfirm({
      tone: 'danger',
      icon: 'reset',
      title: 'Reset pemilihan?',
      message: 'Semua surat suara akan dihapus dan seluruh pemilih kembali berstatus "Belum memilih". Daftar pemilih tetap tersimpan.',
      note: 'Reset langsung berlaku dan tidak bisa dibatalkan.',
      confirmLabel: 'Ya, reset pemilihan',
      requireText: 'RESET',
    })
    if (!confirmed) return
    const token = window.sessionStorage.getItem('suarakita-admin')
    setResetting(true)
    try {
      const response = await fetch('/api/admin/election', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (response.status === 401) {
        logout()
        return
      }
      if (response.ok) {
        const refreshed = await loadElection(token)
        if (refreshed) {
          setNotice('Pemilihan berhasil direset. Semua surat suara dihapus dan status pemilih dikembalikan.')
        }
      } else {
        setNotice('Gagal mereset pemilihan.')
      }
    } catch {
      setNotice('Gagal mereset pemilihan.')
    } finally {
      setResetting(false)
    }
  }

  function updateSettings(field: keyof ElectionSettings, value: string) {
    setData((current) => ({
      ...current,
      settings: { ...current.settings, [field]: value },
    }))
  }

  function updateCandidate(index: number, field: keyof Candidate, value: string) {
    setData((current) => ({
      ...current,
      candidates: current.candidates.map((candidate, candidateIndex) =>
        candidateIndex === index ? { ...candidate, [field]: value } : candidate,
      ),
    }))
  }

  async function addCandidate() {
    const number = String(data.candidates.length + 1).padStart(2, '0')
    const ok = await askConfirm({
      tone: 'primary',
      icon: 'plus',
      title: `Tambah paslon ${number}?`,
      message: `Kartu paslon ${number} yang masih kosong akan ditambahkan di bawah. Isi nama, visi, misi, dan fotonya, lalu tekan Simpan semua.`,
      confirmLabel: 'Tambah paslon',
    })
    if (!ok) return
    setNotice(`Paslon ${number} ditambahkan. Lengkapi datanya, lalu tekan Simpan semua.`)
    setData((current) => ({
      ...current,
      candidates: [
        ...current.candidates,
        { number, president: '', vice: '', profile: '', vision: '', program: '', color: 'sage', initials: 'PA' },
      ],
    }))
  }

  async function removeCandidate(index: number) {
    const candidate = data.candidates[index]
    if (!candidate) return
    const ok = await askConfirm({
      tone: 'danger',
      title: `Hapus paslon ${candidate.number || index + 1}?`,
      message: 'Data, foto, visi, misi, dan program kerja paslon ini ikut terhapus.',
      details: [
        { label: 'Calon ketua', value: candidate.president },
        { label: 'Calon wakil', value: candidate.vice },
      ],
      note: 'Penghapusan berlaku setelah Simpan semua. Sebelum itu, muat ulang halaman untuk membatalkan.',
      confirmLabel: 'Ya, hapus paslon',
    })
    if (!ok) return
    setNotice(`Paslon ${candidate.number || index + 1} dihapus dari daftar. Tekan Simpan semua untuk menerapkan.`)
    setData((current) => ({
      ...current,
      candidates: current.candidates.filter((_, candidateIndex) => candidateIndex !== index),
    }))
  }

  // Token baru untuk form tambah pemilih, unik terhadap daftar yang ada.
  function freshNewVoterToken() {
    const taken = new Set(data.voters.map((voter) => normalizeToken(voter.token)).filter(Boolean))
    return makeRandomToken(taken)
  }

  function addVoter(event: FormEvent) {
    event.preventDefault()
    const id = newVoter.id.trim()
    const name = newVoter.name.trim()
    const className = newVoter.className.trim()
    if (!id || !name) {
      setNewVoterError('Isi NIS/NISN dan nama dulu.')
      return
    }
    if (data.voters.some((voter) => voter.id.trim() === id)) {
      setNewVoterError(`NIS/NISN ${id} sudah ada di daftar.`)
      return
    }
    const taken = new Set(data.voters.map((voter) => normalizeToken(voter.token)).filter(Boolean))
    let token = normalizeToken(newVoter.token)
    if (token && taken.has(token)) {
      setNewVoterError(`Token ${token} sudah dipakai pemilih lain. Tekan tombol ↻ untuk token baru.`)
      return
    }
    if (!token) token = makeRandomToken(taken)
    setData((current) => ({
      ...current,
      voters: [{ id, name, className, hasVoted: false, token }, ...current.voters],
    }))
    // Pemilih baru masuk di baris pertama, jadi indeks yang dicentang bergeser satu.
    setSelectedVoters((current) => new Set([...current].map((index) => index + 1)))
    setVoterQuery('')
    setVoterPage(0)
    setNewVoterError('')
    taken.add(token)
    // Kelas dibiarkan agar menambah beberapa siswa sekelas lebih cepat.
    setNewVoter({ id: '', name: '', className, token: makeRandomToken(taken) })
    setNotice(`${name} ditambahkan di baris teratas. Tekan Simpan semua untuk menerapkan.`)
    newVoterIdRef.current?.focus()
  }

  function updateVoter(index: number, field: keyof Voter, value: string | boolean) {
    setData((current) => ({
      ...current,
      voters: current.voters.map((voter, voterIndex) =>
        voterIndex === index ? { ...voter, [field]: value } : voter,
      ),
    }))
  }

  // Tandai bahwa status pemilih ini diubah admin, agar hanya perubahan yang
  // disengaja tersebut yang ditulis ke database saat menyimpan.
  function toggleVoterStatus(index: number, hasVoted: boolean) {
    setData((current) => ({
      ...current,
      voters: current.voters.map((voter, voterIndex) =>
        voterIndex === index ? ({ ...voter, hasVoted, statusDirty: true } as AdminVoter) : voter,
      ),
    }))
  }

  // Buat ulang token satu pemilih (mis. undangan hilang atau token bocor).
  // Setelah disimpan, undangan lama dengan token tersebut tidak berlaku lagi.
  function regenerateVoterToken(index: number) {
    setData((current) => {
      const taken = new Set(current.voters.map((voter) => normalizeToken(voter.token)).filter(Boolean))
      const token = makeRandomToken(taken)
      return {
        ...current,
        voters: current.voters.map((voter, voterIndex) =>
          voterIndex === index ? { ...voter, token } : voter,
        ),
      }
    })
  }

  function generateMissingTokens() {
    const missing = data.voters.filter((voter) => !normalizeToken(voter.token)).length
    if (!missing) {
      setNotice('Semua pemilih sudah memiliki token undangan.')
      return
    }
    setData((current) => ({ ...current, voters: assignMissingTokens(current.voters) }))
    setNotice(`${missing} token undangan dibuat otomatis. Tekan Simpan semua untuk menerapkan.`)
  }

  async function bulkGenerateTokens() {
    const count = selectedVoters.size
    if (!count) return
    const ok = await askConfirm({
      tone: 'danger',
      icon: 'refresh',
      title: `Buat token baru untuk ${count} pemilih?`,
      message: 'Undangan lama milik pemilih terpilih tidak berlaku lagi, jadi undangannya perlu dicetak ulang.',
      confirmLabel: 'Ya, buat token baru',
    })
    if (!ok) return
    setData((current) => {
      const taken = new Set(current.voters.map((voter) => normalizeToken(voter.token)).filter(Boolean))
      return {
        ...current,
        voters: current.voters.map((voter, index) => {
          if (!selectedVoters.has(index)) return voter
          const token = makeRandomToken(taken)
          taken.add(token)
          return { ...voter, token }
        }),
      }
    })
    setNotice(`Token baru dibuat untuk ${count} pemilih terpilih. Tekan Simpan semua untuk menerapkan.`)
  }

  async function removeVoter(index: number) {
    const voter = data.voters[index]
    if (!voter) return
    const ok = await askConfirm({
      tone: 'danger',
      title: 'Hapus pemilih ini?',
      message: voter.hasVoted
        ? 'Pemilih ini sudah memilih. Namanya akan hilang dari daftar dan dari surat undangan.'
        : 'Pemilih ini akan hilang dari daftar dan tidak bisa memilih dengan token undangannya.',
      details: [
        { label: 'Nama', value: voter.name },
        { label: 'Kelas', value: voter.className },
        { label: 'NISN/NIS', value: voter.id },
      ],
      note: 'Penghapusan berlaku setelah Simpan semua. Sebelum itu, muat ulang halaman untuk membatalkan.',
      confirmLabel: 'Ya, hapus pemilih',
    })
    if (!ok) return
    setNotice(`${voter.name || 'Pemilih'} dihapus dari daftar. Tekan Simpan semua untuk menerapkan.`)
    setData((current) => ({
      ...current,
      voters: current.voters.filter((_, voterIndex) => voterIndex !== index),
    }))
    // Indeks bergeser setelah penghapusan, jadi pilihan dibersihkan.
    setSelectedVoters(new Set())
  }

  function toggleVoterSelected(index: number) {
    setSelectedVoters((current) => {
      const next = new Set(current)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  // Kotak "pilih semua" memilih semua pemilih yang cocok dengan pencarian
  // (semua halaman), atau seluruh daftar bila pencarian kosong.
  function toggleSelectAllVoters() {
    setSelectedVoters((current) => {
      const next = new Set(current)
      if (allVotersSelected) visibleVoterIndexes.forEach((index) => next.delete(index))
      else visibleVoterIndexes.forEach((index) => next.add(index))
      return next
    })
  }

  function bulkSetClass() {
    const kelas = window.prompt(`Kelas baru untuk ${selectedVoters.size} pemilih terpilih:`, '')
    if (kelas === null) return
    setData((current) => ({
      ...current,
      voters: current.voters.map((voter, index) =>
        selectedVoters.has(index) ? { ...voter, className: kelas } : voter,
      ),
    }))
  }

  function bulkSetVoted(hasVoted: boolean) {
    setData((current) => ({
      ...current,
      voters: current.voters.map((voter, index) =>
        selectedVoters.has(index) ? ({ ...voter, hasVoted, statusDirty: true } as AdminVoter) : voter,
      ),
    }))
  }

  async function deleteSelectedVoters() {
    const count = selectedVoters.size
    if (!count) return
    const names = data.voters.filter((_, index) => selectedVoters.has(index)).map((voter) => voter.name || voter.id || 'Tanpa nama')
    const ok = await askConfirm({
      tone: 'danger',
      title: `Hapus ${count} pemilih terpilih?`,
      message: 'Pemilih terpilih akan hilang dari daftar dan tidak bisa memilih dengan token undangannya.',
      details: [{ label: 'Pemilih', value: names.length > 4 ? `${names.slice(0, 4).join(', ')}, dan ${names.length - 4} lainnya` : names.join(', ') }],
      note: 'Penghapusan berlaku setelah Simpan semua. Sebelum itu, muat ulang halaman untuk membatalkan.',
      confirmLabel: `Ya, hapus ${count} pemilih`,
    })
    if (!ok) return
    setData((current) => ({
      ...current,
      voters: current.voters.filter((_, index) => !selectedVoters.has(index)),
    }))
    setSelectedVoters(new Set())
    setNotice(`${count} pemilih dihapus dari daftar. Tekan Simpan semua untuk menerapkan.`)
  }

  async function clearAllVoters() {
    if (!data.voters.length) return
    const ok = await askConfirm({
      tone: 'danger',
      title: `Kosongkan seluruh daftar pemilih?`,
      message: `Semua ${data.voters.length} pemilih beserta token undangannya akan dihapus dari daftar.`,
      note: 'Penghapusan berlaku setelah Simpan semua. Sebelum itu, muat ulang halaman untuk membatalkan.',
      confirmLabel: 'Ya, kosongkan daftar',
      requireText: 'HAPUS',
    })
    if (!ok) return
    setData((current) => ({ ...current, voters: [] }))
    setSelectedVoters(new Set())
    setNotice('Daftar pemilih dikosongkan. Tekan Simpan semua untuk menerapkan.')
  }

  async function importVoters(file?: File) {
    if (!file) return
    if (!loaded) {
      setNotice('Data pemilihan belum termuat dari server. Tunggu sebentar lalu impor ulang.')
      return
    }
    try {
      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer, { type: 'array' })
      const existingIds = data.voters.map((voter) => voter.id.trim()).filter(Boolean)
      const existingTokens = data.voters.map((voter) => voter.token)
      const outcome = importVotersFromWorkbook(workbook, existingIds, existingTokens)

      if (!outcome.ok) {
        setNotice(
          outcome.reason === 'no_sheet'
            ? `Kolom Nama tidak ditemukan pada sheet: ${outcome.sheetNames.join(', ') || '(kosong)'}. Pastikan ada kolom Nama (NISN/NIS dan Kelas opsional).`
            : 'Sheet terpilih tidak berisi baris nama pemilih. Periksa kembali isi file.',
        )
        return
      }

      const { summary } = outcome
      setData((current) => ({ ...current, voters: [...current.voters, ...summary.voters] }))
      if (summary.generatedIds.length) {
        setGeneratedIds((current) => new Set([...current, ...summary.generatedIds]))
      }

      const parts = [
        summary.voters.length > 0
          ? `${summary.voters.length} pemilih diimpor dari sheet "${summary.sheetName}"`
          : `Tidak ada pemilih baru dari sheet "${summary.sheetName}"`,
      ]
      if (summary.generatedIds.length > 0) {
        parts.push(
          `${summary.generatedIds.length} baris tanpa NISN/NIS diberi nomor acak 10 digit (mis. ${summary.generatedIds[0]}) — kolomnya tetap bisa diedit di tabel`,
        )
      }
      if (summary.tokensGenerated > 0) {
        parts.push(`${summary.tokensGenerated} token undangan dibuat otomatis`)
      }
      if (summary.duplicateIds > 0) parts.push(`${summary.duplicateIds} baris dilewati karena NIS/NISN sudah terdaftar`)
      if (summary.skippedRows > 0) parts.push(`${summary.skippedRows} baris tanpa nama dilewati`)
      if (summary.sheetCount > 1) {
        parts.push(
          summary.usedActiveSheet
            ? `${summary.sheetCount} sheet terdeteksi, hanya sheet aktif yang dibaca`
            : `${summary.sheetCount} sheet terdeteksi, dipakai sheet pertama yang memuat kolom pemilih`,
        )
      }
      setNotice(`${parts.join('. ')}. Tekan Simpan semua untuk menerapkan.`)
    } catch {
      setNotice('File tidak dapat dibaca. Gunakan format CSV, XLS, atau XLSX.')
    }
  }

  // Foto dikecilkan & diubah ke WebP di browser, lalu disimpan sebagai berkas
  // di Supabase Storage. Database hanya menyimpan alamatnya, sehingga halaman
  // pemilih tetap ringan. Bila penyimpanan berkas belum dibuat, foto WebP
  // disimpan dengan cara lama agar admin tetap bisa bekerja.
  async function preparePhoto(source: File | string, kind: PhotoKind): Promise<{ value: string; stored: boolean }> {
    const blob = await compressImage(source, PHOTO_SIZES[kind])
    try {
      const url = await uploadPhoto(blob, kind, window.sessionStorage.getItem('suarakita-admin'))
      return { value: url, stored: true }
    } catch (error) {
      if (!(error instanceof PhotoStorageMissingError)) throw error
      return { value: await blobToDataUrl(blob), stored: false }
    }
  }

  const STORAGE_HINT = 'Jalankan supabase/foto-storage.sql di Supabase SQL Editor agar foto dimuat cepat.'

  async function uploadCandidatePhoto(index: number, field: 'photo' | 'vicePhoto' | 'pairPhoto', file?: File) {
    if (!file) return
    setNotice('Mengunggah foto…')
    try {
      const kind: PhotoKind = field === 'pairPhoto' ? 'paslon' : field === 'photo' ? 'ketua' : 'wakil'
      const { value, stored } = await preparePhoto(file, kind)
      updateCandidate(index, field, value)
      setNotice(stored ? 'Foto berhasil diunggah. Tekan Simpan semua.' : `Foto dipilih. ${STORAGE_HINT} Lalu tekan Simpan semua.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Foto tidak dapat dibaca.')
    }
  }

  async function uploadHeaderPhoto(file?: File) {
    if (!file) return
    setNotice('Mengunggah foto header…')
    try {
      const { value, stored } = await preparePhoto(file, 'header')
      updateSettings('headerPhoto', value)
      setNotice(stored
        ? 'Foto header berhasil diunggah. Tekan Simpan semua untuk menampilkannya di halaman pemilih.'
        : `Foto header dipilih. ${STORAGE_HINT} Lalu tekan Simpan semua.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Foto tidak dapat dibaca.')
    }
  }

  // Foto lama yang masih tersimpan sebagai teks base64 dikecilkan, diubah ke
  // WebP, dan dipindah ke penyimpanan berkas sekali saat dashboard dibuka.
  // Admin cukup menekan Simpan semua untuk menerapkannya.
  const photoMigrationRef = useRef(false)
  async function migrateInlinePhotos(source: ElectionData) {
    if (photoMigrationRef.current) return
    const jobs: { kind: PhotoKind; value: string; index: number; field: 'headerPhoto' | 'photo' | 'vicePhoto' | 'pairPhoto' }[] = []
    if (isInlinePhoto(source.settings.headerPhoto)) jobs.push({ kind: 'header', value: source.settings.headerPhoto, index: -1, field: 'headerPhoto' })
    source.candidates.forEach((candidate, index) => {
      if (isInlinePhoto(candidate.pairPhoto)) jobs.push({ kind: 'paslon', value: candidate.pairPhoto, index, field: 'pairPhoto' })
      if (isInlinePhoto(candidate.photo)) jobs.push({ kind: 'ketua', value: candidate.photo, index, field: 'photo' })
      if (isInlinePhoto(candidate.vicePhoto)) jobs.push({ kind: 'wakil', value: candidate.vicePhoto, index, field: 'vicePhoto' })
    })
    if (jobs.length === 0) return
    photoMigrationRef.current = true
    const token = window.sessionStorage.getItem('suarakita-admin')
    let moved = 0
    for (const job of jobs) {
      try {
        const url = await uploadPhoto(await compressImage(job.value, PHOTO_SIZES[job.kind]), job.kind, token)
        // Jangan menimpa foto yang sudah diganti admin selama proses berjalan.
        const { field, index, value } = job
        setData((current) => {
          if (field === 'headerPhoto') {
            return current.settings.headerPhoto === value ? { ...current, settings: { ...current.settings, headerPhoto: url } } : current
          }
          return {
            ...current,
            candidates: current.candidates.map((candidate, candidateIndex) =>
              candidateIndex === index && candidate[field] === value ? { ...candidate, [field]: url } : candidate,
            ),
          }
        })
        moved += 1
      } catch (error) {
        if (error instanceof PhotoStorageMissingError) {
          setNotice(`Foto masih tersimpan dengan cara lama sehingga lambat dimuat. ${STORAGE_HINT} Lalu buka ulang dashboard ini.`)
          return
        }
      }
    }
    if (moved > 0) {
      setNotice(`${moved} foto lama sudah dikecilkan dan diubah ke WebP. Tekan Simpan semua untuk menerapkannya di halaman pemilih.`)
    }
  }

  function logout() {
    window.sessionStorage.removeItem('suarakita-admin')
    setLoggedIn(false)
  }


  if (!loggedIn) {
    return (
      <main className="admin-login-shell">
        <form className="admin-login-card" onSubmit={login}>
          <div className="admin-login-mark"><LockKeyhole size={24} /></div>
          <div>
            <span className="admin-kicker">SUARAKITA</span>
            <h1>Masuk Admin</h1>
            <p>Kelola event, sekolah, daftar pemilih, dan pasangan calon.</p>
          </div>
          <label>USERNAME<input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required /></label>
          <label>PASSWORD<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label>
          {loginError && <p className="admin-error" role="alert">{loginError}</p>}
          <button className="admin-primary" type="submit">Masuk dashboard</button>
          <a className="admin-back" href="/"><ArrowLeft size={15} /> Kembali ke pemilihan</a>
        </form>
      </main>
    )
  }

  const votedCount = data.voters.filter((voter) => voter.hasVoted).length
  const pendingCount = data.voters.length - votedCount
  // Keadaan nyata pemilihan menurut status dan jadwal yang sedang diisi.
  const currentStatus = effectiveStatus(data.settings, clock || Date.now())
  const isClosedNow = currentStatus === 'closed'
  const scheduleStartMs = parseWibDateTime(data.settings.startDate)
  const scheduleEndMs = parseWibDateTime(data.settings.endDate)
  const scheduleValid = scheduleStartMs !== null && scheduleEndMs !== null && scheduleEndMs > scheduleStartMs
  let statusState = ''
  if (data.settings.status === 'draft') statusState = 'Belum dibuka. Draft tidak pernah dibuka otomatis.'
  else if (data.settings.status === 'active') statusState = 'Sedang berlangsung (dibuka manual oleh panitia).'
  else if (data.settings.status === 'closed') statusState = 'Sudah ditutup (ditutup manual oleh panitia).'
  else if (!scheduleValid) statusState = 'Isi jam Mulai dan Selesai dengan benar (Selesai setelah Mulai). Tanpa jadwal yang benar, pemilihan tidak akan dibuka.'
  else if (currentStatus === 'upcoming') statusState = `Akan dibuka otomatis ${formatMoment(scheduleStartMs as number)}, lalu ditutup otomatis ${formatMoment(scheduleEndMs as number)}.`
  else if (currentStatus === 'active') statusState = `Sedang berlangsung. Ditutup otomatis ${formatMoment(scheduleEndMs as number)}.`
  else statusState = 'Sudah ditutup. Jam Selesai sudah lewat.'
  const tokenReady = data.voters.filter((voter) => normalizeToken(voter.token)).length
  const report = data.report ?? defaultReportSettings

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-brand" href="/"><span className="brand-mark"><Vote size={18} /></span><span>suara<span>kita</span><small>ADMIN PANEL</small></span></a>
        <nav className="admin-nav" aria-label="Menu admin">
          <button className={tab === 'event' ? 'active' : ''} onClick={() => setTab('event')}><CalendarDays size={17} /> Event</button>
          <button className={tab === 'turnout' ? 'active' : ''} onClick={() => setTab('turnout')}><BarChart3 size={17} /> Pantauan</button>
          <button className={tab === 'school' ? 'active' : ''} onClick={() => setTab('school')}><School size={17} /> Sekolah</button>
          <button className={tab === 'voters' ? 'active' : ''} onClick={() => setTab('voters')}><Users size={17} /> Pemilih</button>
          <button className={tab === 'candidates' ? 'active' : ''} onClick={() => setTab('candidates')}><GraduationCap size={17} /> Pasangan Calon</button>
          <button className={tab === 'theme' ? 'active' : ''} onClick={() => setTab('theme')}><Palette size={17} /> Tema Warna</button>
          <button className={tab === 'report' ? 'active' : ''} onClick={() => setTab('report')}><FileText size={17} /> Berita Acara</button>
          <button className={tab === 'undangan' ? 'active' : ''} onClick={() => setTab('undangan')}><Mail size={17} /> Surat Undangan</button>
        </nav>
        <button className="admin-logout" onClick={logout}><LogOut size={16} /> Keluar</button>
      </aside>

      <section className="admin-main">
        <header className="admin-header">
          <div><span className="admin-kicker">DASHBOARD PEMILIHAN</span><h1>{tab === 'event' ? 'Pengaturan event' : tab === 'turnout' ? 'Pantauan pemilih' : tab === 'school' ? 'Data sekolah' : tab === 'voters' ? 'Daftar pemilih' : tab === 'candidates' ? 'Pasangan calon' : tab === 'theme' ? 'Tema warna aplikasi' : tab === 'report' ? 'Berita acara & PDF' : 'Surat undangan pemilihan'}</h1></div>
          <div className="admin-header-actions">
            {isClosedNow && (
              <button className="admin-report" onClick={openReport}><FileText size={15} /> Berita acara PDF</button>
            )}
            <button className="admin-reset" onClick={handleReset} disabled={resetting}><RotateCcw size={15} /> {resetting ? 'Mereset…' : 'Reset pemilihan'}</button>
            <button className="admin-primary compact" onClick={() => saveData()} disabled={saving || !loaded}><Save size={15} /> {saving ? 'Menyimpan…' : 'Simpan semua'}</button>
          </div>
        </header>

        <AdminToast message={notice} onClose={() => setNotice('')} />
        <ConfirmDialog request={confirmRequest} onClose={closeConfirm} />

        {tab === 'event' && (
          <div className="admin-content-grid">
            <section className="admin-card">
              <h2>Informasi pemilihan</h2>
              <div className="admin-form-grid">
                <label className="span-2">JUDUL EVENT<input value={data.settings.eventTitle} onChange={(event) => updateSettings('eventTitle', event.target.value)} /></label>
                <label>MULAI (WIB)<input type="datetime-local" value={data.settings.startDate} onChange={(event) => updateSettings('startDate', event.target.value)} /></label>
                <label>SELESAI (WIB)<input type="datetime-local" value={data.settings.endDate} onChange={(event) => updateSettings('endDate', event.target.value)} /></label>
                <p className="admin-helper">Jam Mulai dan Selesai dibaca sebagai <strong>WIB</strong> dan dipakai hitung mundur di halaman pemilih. Dengan status <strong>Terjadwal</strong>, surat suara dibuka dan ditutup otomatis pada jam ini.</p>
                <div className="span-2 header-photo-field">
                  <span className="header-photo-label">FOTO HEADER (opsional)</span>
                  {data.settings.headerPhoto ? <img className="header-photo-preview" src={data.settings.headerPhoto} alt="Pratinjau foto header" /> : null}
                  <div className="header-photo-actions">
                    <label className="admin-secondary header-photo-upload"><Upload size={14} /> {data.settings.headerPhoto ? 'Ganti foto header' : 'Unggah foto header'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { void uploadHeaderPhoto(event.target.files?.[0]); event.target.value = '' }} /></label>
                    {data.settings.headerPhoto ? <button type="button" className="admin-secondary" onClick={() => updateSettings('headerPhoto', '')}><Trash2 size={14} /> Hapus foto header</button> : null}
                  </div>
                  <p className="admin-helper">Tampil di bagian atas halaman pemilih, misalnya foto bersama ketiga paslon. Foto tegak (poster) maupun mendatar bisa dipakai dan otomatis dikecilkan. Tanpa foto, header tampil seperti biasa.</p>
                </div>
                <label>NAMA KONTAK PANITIA<input value={data.settings.contactName ?? ''} maxLength={80} placeholder="mis. Bu Rina (Panitia)" onChange={(event) => updateSettings('contactName', event.target.value)} /></label>
                <label>WHATSAPP PANITIA<input value={data.settings.contactWhatsapp ?? ''} inputMode="tel" placeholder="mis. 0812-3456-7890" onChange={(event) => updateSettings('contactWhatsapp', event.target.value)} /></label>
                <p className="admin-helper">Opsional. Tampil di halaman <strong>Tentang</strong> agar siswa tahu siapa yang bisa dihubungi, misalnya bila token undangan hilang. Kosongkan bila belum ingin ditampilkan. Butuh <strong>supabase/kontak-panitia.sql</strong> sekali di Supabase SQL Editor.</p>
                <label className="span-2">STATUS<select value={data.settings.status} onChange={(event) => updateSettings('status', event.target.value)}><option value="draft">Draft</option><option value="scheduled">Terjadwal (otomatis)</option><option value="active">Berlangsung</option><option value="closed">Ditutup</option></select></label>
                <p className={`admin-helper admin-helper-state ${currentStatus === 'active' ? 'is-live' : ''}`}><strong>Keadaan sekarang:</strong> {statusState}</p>
                <p className="admin-helper"><strong>Draft</strong> tidak pernah dibuka. <strong>Terjadwal</strong> membuka surat suara otomatis pada jam Mulai dan menutupnya pada jam Selesai. <strong>Berlangsung</strong> dan <strong>Ditutup</strong> membuka dan menutup secara manual, dan selalu menang atas jadwal. Setelah pemilihan ditutup, hasil final terbuka untuk siapa saja dan tombol <strong>Berita Acara PDF</strong> aktif di kanan atas. Perubahan status berlaku setelah <strong>Simpan semua</strong>.</p>
                {isClosedNow && pendingCount > 0 && (
                  <p className="admin-helper admin-helper-warning">Pemilihan sudah ditutup: {pendingCount} pemilih terdaftar belum memakai hak suaranya dan tidak bisa memilih lagi. Ubah ke <strong>Berlangsung</strong> bila mereka masih perlu memilih, atau gunakan status pemilih di tab <strong>Pemilih</strong> untuk pencatatan manual.</p>
                )}
              </div>
            </section>
            <section className="admin-card admin-stat-card"><span>PEMILIH TERDAFTAR</span><strong>{data.voters.length}</strong><div><b>{votedCount}</b> sudah memilih</div></section>
          </div>
        )}

        {tab === 'turnout' && <TurnoutPanel onUnauthorized={logout} />}

        {tab === 'school' && (
          <section className="admin-card">
            <h2>Identitas sekolah</h2>
            <div className="admin-form-grid">
              <label className="span-2">NAMA SEKOLAH<input value={data.settings.schoolName} onChange={(event) => updateSettings('schoolName', event.target.value)} /></label>
              <div className="span-2 report-logo-field">
                <span className="report-field-label">LOGO SEKOLAH</span>
                <div className="report-logo-row">
                  <label className="report-logo-upload">
                    {report.logo ? <img src={report.logo} alt="Logo sekolah" /> : <Upload size={18} />}
                    <span>{report.logo ? 'Ganti logo' : 'Unggah logo'}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(event) => uploadLogo(event.target.files?.[0])} />
                  </label>
                  <div className="report-logo-meta">
                    <p>Logo tampil pada surat undangan dan kop berita acara. Gunakan PNG, JPG, atau SVG, maksimal 2 MB.</p>
                    {report.logo && (
                      <button className="admin-secondary" onClick={() => updateReport('logo', '')}><Trash2 size={14} /> Hapus logo</button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {tab === 'voters' && (
          <section className="admin-card">
            <div className="admin-card-heading"><div><h2>Daftar pemilih</h2><p>NIS/NISN dan token undangan menjadi identitas untuk masuk surat suara.</p></div><div className="admin-card-actions"><label className="admin-secondary import-button"><Upload size={15} /> Impor CSV/XLS<input type="file" accept=".csv,.xls,.xlsx" onChange={(event) => { importVoters(event.target.files?.[0]); event.target.value = '' }} /></label><button className="admin-secondary" onClick={generateMissingTokens}><RefreshCw size={15} /> Lengkapi token</button><button className="admin-reset" onClick={clearAllVoters} disabled={!data.voters.length}><Trash2 size={15} /> Hapus semua</button></div></div>
            <form className="voter-add" onSubmit={addVoter} aria-label="Tambah pemilih">
              <div className="voter-add-title"><UserPlus size={16} /> <strong>Tambah pemilih</strong><span>Masuk di baris teratas daftar. Kelas tetap terisi untuk siswa berikutnya.</span></div>
              <div className="voter-add-fields">
                <label>NIS/NISN<input ref={newVoterIdRef} value={newVoter.id} onChange={(event) => { setNewVoter((current) => ({ ...current, id: event.target.value })); setNewVoterError('') }} placeholder="Nomor induk" inputMode="numeric" /></label>
                <label>NAMA<input value={newVoter.name} onChange={(event) => { setNewVoter((current) => ({ ...current, name: event.target.value })); setNewVoterError('') }} placeholder="Nama siswa" /></label>
                <label>KELAS<input value={newVoter.className} onChange={(event) => setNewVoter((current) => ({ ...current, className: event.target.value }))} placeholder="mis. 8A" /></label>
                <label>TOKEN<div className="voter-add-token"><input className="token-input" value={newVoter.token} onFocus={() => { if (!newVoter.token) setNewVoter((current) => ({ ...current, token: freshNewVoterToken() })) }} onChange={(event) => { setNewVoter((current) => ({ ...current, token: event.target.value.toUpperCase() })); setNewVoterError('') }} placeholder="Acak" maxLength={6} /><button type="button" className="admin-refresh-button" aria-label="Buat token baru" title="Buat token baru" onClick={() => setNewVoter((current) => ({ ...current, token: freshNewVoterToken() }))}><RefreshCw size={13} /></button></div></label>
                <button type="submit" className="admin-primary voter-add-submit"><UserPlus size={15} /> Tambah</button>
              </div>
              {newVoterError ? <p className="voter-add-error" role="alert">{newVoterError}</p> : null}
            </form>
            <div className="voter-search">
              <label className="voter-search-box"><Search size={15} /><input type="search" value={voterQuery} onChange={(event) => { setVoterQuery(event.target.value); setVoterPage(0) }} placeholder="Cari NIS/NISN, nama, kelas, atau token" aria-label="Cari pemilih" /></label>
              <span className="voter-search-count">{voterQuery.trim() ? `${visibleVoterIndexes.length.toLocaleString('id-ID')} dari ${data.voters.length.toLocaleString('id-ID')} pemilih` : `${data.voters.length.toLocaleString('id-ID')} pemilih`}</span>
            </div>
            <details className="admin-helper voter-help"><summary>Petunjuk impor dan token</summary>Impor mencari kolom <strong>Nama</strong> (wajib), <strong>NISN/NIS</strong>, dan <strong>Kelas</strong> pada baris judul — urutan kolom bebas. Bila NISN/NIS tidak ada, nomor dibuat <strong>acak 10 digit</strong> (mis. <strong>4821093375</strong>) dan ditandai kuning sebagai pengingat — semua kolom NIS/NISN tetap bisa diedit kapan saja. Setiap pemilih baru otomatis mendapat <strong>token undangan 6 karakter</strong> yang tercetak pada surat undangan; token bisa dibuat ulang per baris dengan tombol <strong>↻</strong>. Bila file memiliki beberapa sheet, hanya <strong>sheet aktif</strong> yang dibaca; NISN/NIS yang sudah terdaftar dilewati. <strong>Reset pemilihan tidak menghapus daftar ini</strong> — untuk mengosongkannya pakai tombol <strong>Hapus semua</strong> lalu <strong>Simpan semua</strong>.</details>
            {selectedVoters.size > 0 && (
              <div className="admin-table-toolbar">
                <span><strong>{selectedVoters.size}</strong> pemilih dipilih</span>
                <div className="admin-table-toolbar-actions">
                  <button className="admin-secondary" onClick={bulkSetClass}>Ubah kelas</button>
                  <button className="admin-secondary" onClick={bulkGenerateTokens}><RefreshCw size={15} /> Token baru</button>
                  <button className="admin-secondary" onClick={() => bulkSetVoted(true)}>Tandai sudah memilih</button>
                  <button className="admin-secondary" onClick={() => bulkSetVoted(false)}>Tandai belum memilih</button>
                  <button className="admin-reset" onClick={deleteSelectedVoters}><Trash2 size={15} /> Hapus terpilih</button>
                </div>
              </div>
            )}
            <div className="admin-table">
              <div className="admin-table-head"><span className="admin-select-cell"><input type="checkbox" ref={selectAllRef} checked={allVotersSelected} onChange={toggleSelectAllVoters} aria-label={voterQuery.trim() ? 'Pilih semua hasil pencarian' : 'Pilih semua pemilih'} /></span><span>NIS/NISN</span><span>NAMA</span><span>KELAS</span><span>TOKEN</span><span>STATUS</span><span /></div>
              {pagedVoterIndexes.map((index) => { const voter = data.voters[index]; return (
                <div className="admin-table-row" key={index}>
                  <span className="admin-select-cell"><input type="checkbox" checked={selectedVoters.has(index)} onChange={() => toggleVoterSelected(index)} aria-label={`Pilih ${voter.name || voter.id || 'pemilih'}`} /></span>
                  <input value={voter.id} className={generatedIds.has(voter.id.trim()) ? 'auto-id' : undefined} title={generatedIds.has(voter.id.trim()) ? 'Nomor ini dibuat acak (10 digit) karena file tidak memuat NISN/NIS. Boleh dipakai apa adanya atau diganti dengan nomor asli — kolom tetap bisa diedit.' : undefined} onChange={(event) => updateVoter(index, 'id', event.target.value)} placeholder="Nomor identitas" />
                  <input value={voter.name} onChange={(event) => updateVoter(index, 'name', event.target.value)} placeholder="Nama siswa" />
                  <input value={voter.className} onChange={(event) => updateVoter(index, 'className', event.target.value)} placeholder="Kelas" />
                  <div className="admin-token-cell">
                    <input value={voter.token} className="token-input" title="Token undangan 6 karakter. Tercetak pada surat undangan dan wajib dimasukkan pemilih saat memilih." onChange={(event) => updateVoter(index, 'token', event.target.value.toUpperCase())} placeholder="Token" />
                    <button className="admin-refresh-button" aria-label="Buat ulang token" title="Buat ulang token" onClick={() => regenerateVoterToken(index)}><RefreshCw size={13} /></button>
                  </div>
                  <label className="admin-status-toggle"><input type="checkbox" checked={voter.hasVoted} onChange={(event) => toggleVoterStatus(index, event.target.checked)} /><span>{voter.hasVoted ? 'Sudah' : 'Belum'}</span></label>
                  <button className="admin-icon-button" aria-label="Hapus pemilih" onClick={() => removeVoter(index)}><Trash2 size={15} /></button>
                </div>
              ) })}
              {!pagedVoterIndexes.length ? <p className="voter-empty">{voterQuery.trim() ? 'Tidak ada pemilih yang cocok dengan pencarian.' : 'Belum ada pemilih. Tambahkan lewat form di atas atau impor file.'}</p> : null}
            </div>
            {voterPageCount > 1 ? (
              <nav className="voter-pager" aria-label="Halaman daftar pemilih">
                <button type="button" className="admin-secondary" onClick={() => setVoterPage(Math.max(0, currentVoterPage - 1))} disabled={currentVoterPage === 0}>Sebelumnya</button>
                <span>Baris {currentVoterPage * VOTERS_PER_PAGE + 1}–{Math.min((currentVoterPage + 1) * VOTERS_PER_PAGE, visibleVoterIndexes.length)} dari {visibleVoterIndexes.length.toLocaleString('id-ID')} · halaman {currentVoterPage + 1}/{voterPageCount}</span>
                <button type="button" className="admin-secondary" onClick={() => setVoterPage(Math.min(voterPageCount - 1, currentVoterPage + 1))} disabled={currentVoterPage >= voterPageCount - 1}>Berikutnya</button>
              </nav>
            ) : null}
          </section>
        )}

        {tab === 'candidates' && (
          <section className="admin-card">
            <div className="admin-card-heading"><div><h2>Pasangan calon</h2><p>Isi nama, kelas, slogan, visi, misi, dan program kerja. Foto bisa berupa satu foto gabungan paslon, atau foto ketua dan wakil masing-masing. Bila foto gabungan diisi, kartu pemilih memakai foto gabungan.</p></div><button className="admin-secondary" onClick={addCandidate}><UserPlus size={15} /> Tambah paslon</button></div>
            <div className="candidate-admin-list">
              {data.candidates.map((candidate, index) => (
                <div className="candidate-admin-card" key={index}>
                  <div className="candidate-admin-number"><span>PASLON</span><input value={candidate.number} onChange={(event) => updateCandidate(index, 'number', event.target.value)} />
                    {([
                      { field: 'pairPhoto', label: 'Foto gabungan', alt: 'Foto gabungan paslon' },
                      { field: 'photo', label: 'Foto ketua', alt: 'Foto calon ketua paslon' },
                      { field: 'vicePhoto', label: 'Foto wakil', alt: 'Foto calon wakil ketua paslon' },
                    ] as const).map(({ field, label, alt }) => (
                      <div className="candidate-photo-slot" key={field}>
                        <label className={`candidate-photo-upload ${field === 'pairPhoto' ? 'is-pair' : ''}`}>{candidate[field] ? <img src={candidate[field]} alt={`${alt} ${candidate.number}`} /> : <Upload size={16} />}<span>{candidate[field] ? `Ganti ${label.toLowerCase()}` : label}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { void uploadCandidatePhoto(index, field, event.target.files?.[0]); event.target.value = '' }} /></label>
                        {candidate[field] ? <button type="button" className="photo-remove" onClick={() => updateCandidate(index, field, '')}>Hapus</button> : null}
                      </div>
                    ))}
                  </div>
                  <div className="admin-form-grid candidate-fields">
                    <label>CALON KETUA<input value={candidate.president} onChange={(event) => updateCandidate(index, 'president', event.target.value)} /></label>
                    <label>CALON WAKIL KETUA<input value={candidate.vice} onChange={(event) => updateCandidate(index, 'vice', event.target.value)} /></label>
                    <label>KELAS KETUA<input value={candidate.presidentClass ?? ''} onChange={(event) => updateCandidate(index, 'presidentClass', event.target.value)} /></label>
                    <label>KELAS WAKIL<input value={candidate.viceClass ?? ''} onChange={(event) => updateCandidate(index, 'viceClass', event.target.value)} /></label>
                    <label className="span-2">SLOGAN<input value={candidate.slogan ?? ''} onChange={(event) => updateCandidate(index, 'slogan', event.target.value)} /></label>
                    <label className="span-2">PROFIL (opsional)<textarea value={candidate.profile} onChange={(event) => updateCandidate(index, 'profile', event.target.value)} /></label>
                    <label className="span-2">VISI<textarea value={candidate.vision} onChange={(event) => updateCandidate(index, 'vision', event.target.value)} /></label>
                    <label className="span-2">MISI (satu poin per baris, diawali nomor: 1. …)<textarea value={candidate.mission ?? ''} onChange={(event) => updateCandidate(index, 'mission', event.target.value)} /></label>
                    <label className="span-2">PROGRAM KERJA (nama program diawali nomor; penjelasan di baris berikutnya tanpa nomor)<textarea value={candidate.program} onChange={(event) => updateCandidate(index, 'program', event.target.value)} /></label>
                  </div>
                  <button className="admin-icon-button candidate-remove" aria-label="Hapus pasangan calon" onClick={() => removeCandidate(index)}><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === 'theme' && (
          <section className="admin-card">
            <h2>Pilih tema aplikasi</h2>
            <p className="theme-description">Tema diterapkan pada halaman pemilihan setelah perubahan disimpan.</p>
            <div className="theme-grid">
              {[
                { id: 'violet', name: 'Violet Modern', colors: ['#7054e8', '#d2f277', '#241d3c'] },
                { id: 'emerald', name: 'Emerald Fresh', colors: ['#168664', '#a7e8d1', '#123c30'] },
                { id: 'sunset', name: 'Sunset Warm', colors: ['#ed7758', '#ffd166', '#5a2b2b'] },
                { id: 'ocean', name: 'Ocean Blue', colors: ['#2683a9', '#77d6dc', '#123848'] },
                { id: 'midnight', name: 'Midnight Glow', colors: ['#8b6fcb', '#c4b5fd', '#17132b'] },
              ].map((theme) => (
                <button
                  type="button"
                  className={`theme-option ${data.settings.theme === theme.id ? 'selected' : ''}`}
                  key={theme.id}
                  onClick={() => setData((current) => ({ ...current, settings: { ...current.settings, theme: theme.id as ElectionSettings['theme'] } }))}
                >
                  <span className="theme-preview" style={{ background: theme.colors[2] }}>
                    <i style={{ background: theme.colors[0] }} />
                    <i style={{ background: theme.colors[1] }} />
                  </span>
                  <span><strong>{theme.name}</strong><small>{data.settings.theme === theme.id ? 'Tema aktif' : 'Pilih tema'}</small></span>
                </button>
              ))}
            </div>
          </section>
        )}

        {tab === 'report' && (
          <section className="admin-card">
            <div className="admin-card-heading">
              <div>
                <h2>Berita acara &amp; PDF</h2>
                <p>Atur nomor dan penanda tangan dokumen resmi. Logo sekolah diatur pada tab Sekolah.</p>
              </div>
              <div className="admin-card-actions">
                <button className="admin-secondary" onClick={() => saveReport()}><Save size={15} /> Simpan pengaturan</button>
                <button className="admin-primary compact" onClick={openReport} disabled={!isClosedNow}><FileText size={15} /> Buka berita acara</button>
              </div>
            </div>
            <div className="admin-form-grid">
              <label className="span-2">NOMOR BERITA ACARA<input value={report.number} onChange={(event) => updateReport('number', event.target.value)} placeholder="01/BA-PANPUS/OSIS/2026" /></label>
              <label>TEMPAT<input value={report.place} onChange={(event) => updateReport('place', event.target.value)} placeholder="Contoh: Bandung" /></label>
              <label>TANGGAL<input type="date" value={report.date} onChange={(event) => updateReport('date', event.target.value)} /></label>
              <label>KETUA PANITIA<input value={report.chair} onChange={(event) => updateReport('chair', event.target.value)} placeholder="Nama ketua panitia" /></label>
              <label>NIP KETUA<input value={report.chairNip} onChange={(event) => updateReport('chairNip', event.target.value)} placeholder="NIP ketua panitia" /></label>
              <label>SEKRETARIS PANITIA<input value={report.secretary} onChange={(event) => updateReport('secretary', event.target.value)} placeholder="Nama sekretaris panitia" /></label>
              <label>NIP SEKRETARIS<input value={report.secretaryNip} onChange={(event) => updateReport('secretaryNip', event.target.value)} placeholder="NIP sekretaris panitia" /></label>
              <label>KEPALA SEKOLAH<input value={report.principal} onChange={(event) => updateReport('principal', event.target.value)} placeholder="Nama kepala sekolah" /></label>
              <label>NIP KEPALA SEKOLAH<input value={report.principalNip} onChange={(event) => updateReport('principalNip', event.target.value)} placeholder="NIP kepala sekolah" /></label>
              <div className="span-2 report-switch">
                <label className="admin-status-toggle">
                  <input type="checkbox" checked={report.includeClasses} onChange={(event) => updateReport('includeClasses', event.target.checked)} />
                  <span>{report.includeClasses ? 'Per kelas' : 'Keseluruhan'}</span>
                </label>
                <p>Sertakan tabel rekapitulasi partisipasi pemilih per kelas. Jika dimatikan, berita acara hanya menampilkan rekapitulasi suara secara keseluruhan.</p>
              </div>
              <p className="admin-helper span-2">Perolehan suara selalu diringkas sebagai total dan tidak dirinci menurut kelas untuk menjaga kerahasiaan surat suara. Pilihan di atas hanya mengatur tabel partisipasi pemilih.</p>
              {!isClosedNow && (
                <p className="admin-helper span-2">Berita acara baru dapat dicetak setelah pemilihan ditutup: STATUS diubah menjadi <strong>Ditutup</strong> dan disimpan, atau jam Selesai status <strong>Terjadwal</strong> sudah lewat.</p>
              )}
            </div>
          </section>
        )}
        {tab === 'undangan' && (
          <div className="admin-content-grid">
            <section className="admin-card">
              <h2>Surat undangan pemilihan</h2>
              <div className="admin-form-grid">
                <p className="admin-helper span-2">Setiap pemilih memiliki <strong>token undangan 6 karakter</strong>. Surat undangan memuat nama, kelas, NISN/NIS, dan token tersebut untuk dicetak dan dibagikan kepada siswa. Saat memilih, siswa memasukkan NISN/NIS <strong>beserta token</strong> dari undangannya.</p>
                <div className="span-2 report-logo-row">
                  <button className="admin-primary compact" onClick={() => { window.location.href = '/admin/surat-undangan' }} disabled={!data.voters.length}><Printer size={15} /> Buka &amp; cetak surat undangan</button>
                  <button className="admin-secondary" onClick={generateMissingTokens}><RefreshCw size={15} /> Lengkapi token kosong</button>
                </div>
                <p className="admin-helper span-2">Di halaman cetak, pilih <strong>Semua kelas</strong> untuk seluruh sekolah, satu kelas untuk pencetakan per kelas, atau satu siswa untuk undangan per siswa. Pada dialog cetak pilih “Simpan sebagai PDF” bila ingin berkas digital. Token bersifat rahasia: bagikan hanya kepada pemiliknya dan buat ulang (tombol <strong>↻</strong> di tab Pemilih) bila undangan hilang atau token bocor.</p>
                {tokenReady < data.voters.length && (
                  <p className="admin-helper admin-helper-warning span-2">{data.voters.length - tokenReady} pemilih belum memiliki token. Tekan <strong>Lengkapi token kosong</strong> lalu <strong>Simpan semua</strong> agar undangannya bisa dicetak.</p>
                )}
              </div>
            </section>
            <section className="admin-card admin-stat-card"><span>TOKEN SIAP</span><strong>{tokenReady}</strong><div>dari {data.voters.length} pemilih</div></section>
          </div>
        )}
      </section>
    </main>
  )
}
