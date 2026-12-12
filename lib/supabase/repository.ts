import { getSupabaseAdmin } from './server'
import { moveInlinePhoto } from './storage'
import {
  Candidate,
  ElectionData,
  ElectionSettings,
  ElectionStatus,
  EffectiveStatus,
  ReportSettings,
  TallySummary,
  Voter,
  defaultElectionSettings,
  defaultReportSettings,
  effectiveStatus,
  isVotingOpen,
  makeRandomToken,
  normalizeToken,
  normalizeWhatsapp,
} from '@/lib/election'
import { parseWibDateTime } from '@/lib/schedule'

type SettingsRow = {
  school_name: string
  event_title: string
  start_date: string
  end_date: string
  status: ElectionStatus
  theme: ElectionSettings['theme']
  // Opsional: baru ada setelah supabase/foto-header-paslon.sql dijalankan.
  header_photo?: string | null
  // Opsional: baru ada setelah supabase/kontak-panitia.sql dijalankan.
  contact_name?: string | null
  contact_whatsapp?: string | null
  // Kolom berita acara bersifat opsional agar tetap aman bila migrasi
  // supabase/report-settings.sql belum dijalankan.
  logo?: string | null
  report_number?: string | null
  report_place?: string | null
  report_date?: string | null
  report_chair?: string | null
  report_chair_nip?: string | null
  report_secretary?: string | null
  report_secretary_nip?: string | null
  report_principal?: string | null
  report_principal_nip?: string | null
  report_include_classes?: boolean | null
}

type CandidateRow = {
  number: string
  president: string
  vice: string
  color: Candidate['color']
  initials: string
  photo: string | null
  vice_photo: string | null
  // Opsional: baru ada setelah supabase/foto-header-paslon.sql dijalankan.
  pair_photo?: string | null
  profile: string
  vision: string
  program: string
  position: number
  // Opsional: kolom ini baru ada setelah supabase/paslon-srmp-2026.sql dijalankan.
  president_class?: string | null
  vice_class?: string | null
  slogan?: string | null
  mission?: string | null
}

type VoterRow = {
  id: string
  name: string
  class_name: string
  has_voted: boolean
  // Opsional agar dashboard tetap bisa membaca database yang belum
  // menjalankan supabase/voter-tokens.sql.
  token?: string | null
}

function mapSettings(row: SettingsRow | null): ElectionSettings {
  if (!row) return defaultElectionSettings
  return {
    schoolName: row.school_name,
    eventTitle: row.event_title,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
    theme: row.theme,
    headerPhoto: row.header_photo ?? '',
    contactName: row.contact_name ?? '',
    contactWhatsapp: row.contact_whatsapp ?? '',
  }
}

function mapReportSettings(row: SettingsRow | null | undefined): ReportSettings {
  if (!row) return { ...defaultReportSettings }
  return {
    logo: row.logo ?? '',
    number: row.report_number ?? '',
    place: row.report_place ?? '',
    date: row.report_date ?? '',
    chair: row.report_chair ?? '',
    chairNip: row.report_chair_nip ?? '',
    secretary: row.report_secretary ?? '',
    secretaryNip: row.report_secretary_nip ?? '',
    principal: row.report_principal ?? '',
    principalNip: row.report_principal_nip ?? '',
    includeClasses: Boolean(row.report_include_classes),
  }
}

function mapCandidate(row: CandidateRow): Candidate {
  return {
    number: row.number,
    president: row.president,
    vice: row.vice,
    color: row.color,
    initials: row.initials,
    photo: row.photo ?? undefined,
    vicePhoto: row.vice_photo ?? undefined,
    pairPhoto: row.pair_photo ?? undefined,
    profile: row.profile,
    vision: row.vision,
    program: row.program,
    presidentClass: row.president_class ?? '',
    viceClass: row.vice_class ?? '',
    slogan: row.slogan ?? '',
    mission: row.mission ?? '',
  }
}

function mapVoter(row: VoterRow): Voter {
  return {
    id: row.id,
    name: row.name,
    className: row.class_name,
    hasVoted: row.has_voted,
    token: row.token ?? '',
  }
}

// Supabase (PostgREST) membatasi jumlah baris per permintaan, umumnya 1.000.
// Semua pembacaan yang bisa melebihi batas itu diambil halaman demi halaman
// sampai habis, agar tidak ada pemilih atau suara yang terlewat.
const PAGE_SIZE = 1000

type PageResult<T> = { data: T[] | null; error: { message: string } | null }

async function selectAllRows<T>(
  label: string,
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
): Promise<T[]> {
  const rows: T[] = []
  let from = 0
  for (;;) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(`Gagal memuat ${label}: ${error.message}`)
    const page = data ?? []
    if (!page.length) break
    rows.push(...page)
    // Maju sebanyak baris yang benar-benar diterima, sehingga tetap benar
    // walaupun batas baris di Supabase diatur lebih kecil dari PAGE_SIZE.
    from += page.length
  }
  return rows
}

// Data publik untuk halaman pemilihan (tanpa daftar pemilih & suara).
export async function getPublicElection(): Promise<{
  settings: ElectionSettings
  candidates: Candidate[]
}> {
  const db = getSupabaseAdmin()
  const [settingsResult, candidatesResult] = await Promise.all([
    db.from('settings').select('*').eq('id', 1).maybeSingle<SettingsRow>(),
    db.from('candidates').select('*').order('position', { ascending: true }).returns<CandidateRow[]>(),
  ])

  // Bila database gagal dibaca, lempar galat: halaman pemilih lalu menampilkan
  // pesan gangguan, bukan diam-diam menampilkan data contoh.
  if (settingsResult.error) throw new Error(`Gagal memuat pengaturan: ${settingsResult.error.message}`)
  if (candidatesResult.error) throw new Error(`Gagal memuat pasangan calon: ${candidatesResult.error.message}`)

  return {
    settings: mapSettings(settingsResult.data),
    candidates: (candidatesResult.data ?? []).map(mapCandidate),
  }
}

// Pengaturan publik saja (tanpa data calon dan fotonya), untuk halaman hasil.
export async function getPublicSettings(): Promise<ElectionSettings> {
  const db = getSupabaseAdmin()
  const { data, error } = await db.from('settings').select('*').eq('id', 1).maybeSingle<SettingsRow>()
  if (error) throw new Error(`Gagal memuat pengaturan: ${error.message}`)
  // Halaman hasil tidak memakai foto header; jangan ikut dikirim.
  const { headerPhoto: _headerPhoto, ...settings } = mapSettings(data)
  return settings
}

// Versi ringan data publik untuk penyegaran status berkala di halaman
// pemilih: tanpa foto, karena foto sudah dimuat saat halaman dibuka.
export function withoutPhotos(election: { settings: ElectionSettings; candidates: Candidate[] }) {
  const { headerPhoto: _headerPhoto, ...settings } = election.settings
  return {
    settings,
    candidates: election.candidates.map(({ photo: _photo, vicePhoto: _vicePhoto, pairPhoto: _pairPhoto, ...rest }) => rest),
  }
}

// Data lengkap untuk dashboard admin.
export async function getFullElection(): Promise<ElectionData> {
  const db = getSupabaseAdmin()
  const [settingsResult, candidatesResult, voterRows] = await Promise.all([
    db.from('settings').select('*').eq('id', 1).maybeSingle<SettingsRow>(),
    db.from('candidates').select('*').order('position', { ascending: true }).returns<CandidateRow[]>(),
    selectAllRows<VoterRow>('daftar pemilih', (from, to) =>
      db.from('voters').select('*').order('id', { ascending: true }).range(from, to).returns<VoterRow[]>(),
    ),
  ])

  // Jangan diam-diam mengembalikan daftar kosong: dashboard admin akan
  // menampilkan data "hilang" lalu menimpa database dengan daftar kosong.
  if (settingsResult.error) throw new Error(`Gagal memuat pengaturan: ${settingsResult.error.message}`)
  if (candidatesResult.error) throw new Error(`Gagal memuat pasangan calon: ${candidatesResult.error.message}`)

  const settings = settingsResult.data
  return {
    settings: mapSettings(settings),
    candidates: (candidatesResult.data ?? []).map(mapCandidate),
    voters: voterRows.map(mapVoter),
    report: mapReportSettings(settings),
  }
}

// Pantauan kehadiran untuk admin: hanya sudah/belum memilih per kelas.
// Pilihan pemilih tidak pernah dibaca di sini, dan tidak ada waktu memilih.
export type TurnoutClass = { className: string; total: number; voted: number; notVoted: string[] }
export type TurnoutData = { total: number; voted: number; classes: TurnoutClass[] }

export async function getTurnout(): Promise<TurnoutData> {
  const db = getSupabaseAdmin()
  const rows = await selectAllRows<Pick<VoterRow, 'id' | 'name' | 'class_name' | 'has_voted'>>('daftar pemilih', (from, to) =>
    db.from('voters').select('id, name, class_name, has_voted').order('id', { ascending: true }).range(from, to),
  )
  const byClass = new Map<string, TurnoutClass>()
  for (const row of rows) {
    const className = (row.class_name ?? '').trim() || 'Tanpa kelas'
    const entry = byClass.get(className) ?? { className, total: 0, voted: 0, notVoted: [] }
    entry.total += 1
    if (row.has_voted) entry.voted += 1
    else entry.notVoted.push((row.name ?? '').trim() || `NISN ${row.id}`)
    byClass.set(className, entry)
  }
  const collator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' })
  const classes = [...byClass.values()].sort((a, b) =>
    a.className === 'Tanpa kelas' ? 1 : b.className === 'Tanpa kelas' ? -1 : collator.compare(a.className, b.className),
  )
  for (const entry of classes) entry.notVoted.sort(collator.compare)
  return {
    total: rows.length,
    voted: classes.reduce((sum, entry) => sum + entry.voted, 0),
    classes,
  }
}

// Kesalahan validasi ditampilkan sebagai 400 dengan pesan yang bisa dibaca admin.
export class ElectionValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ElectionValidationError'
  }
}

type CandidateRowInput = {
  number: string
  president: string
  vice: string
  color: Candidate['color']
  initials: string
  photo: string | null
  vice_photo: string | null
  pair_photo: string | null
  profile: string
  vision: string
  program: string
  position: number
  president_class: string
  vice_class: string
  slogan: string
  mission: string
}

const CANDIDATE_DETAIL_COLUMNS = ['president_class', 'vice_class', 'slogan', 'mission'] as const

type VoterRowInput = {
  id: string
  name: string
  class_name: string
  token: string
}

const DELETE_CHUNK_SIZE = 100

function normalizeCandidates(candidates: Candidate[] | undefined): CandidateRowInput[] {
  const list = candidates ?? []
  if (!list.length) {
    throw new ElectionValidationError('Minimal harus ada satu pasangan calon.')
  }

  const numbers = new Set<string>()
  return list.map((candidate, index) => {
    const number = String(candidate?.number ?? '').trim()
    if (!number) {
      throw new ElectionValidationError(`Nomor paslon ke-${index + 1} masih kosong.`)
    }
    if (numbers.has(number)) {
      throw new ElectionValidationError(`Nomor paslon ${number} dipakai lebih dari satu paslon.`)
    }
    numbers.add(number)

    return {
      number,
      president: candidate.president ?? '',
      vice: candidate.vice ?? '',
      color: candidate.color ?? 'sage',
      initials: candidate.initials ?? '',
      photo: candidate.photo ?? null,
      vice_photo: candidate.vicePhoto ?? null,
      pair_photo: candidate.pairPhoto || null,
      profile: candidate.profile ?? '',
      vision: candidate.vision ?? '',
      program: candidate.program ?? '',
      position: index + 1,
      president_class: candidate.presidentClass ?? '',
      vice_class: candidate.viceClass ?? '',
      slogan: candidate.slogan ?? '',
      mission: candidate.mission ?? '',
    }
  })
}

function normalizeVoters(voters: Voter[] | undefined): VoterRowInput[] {
  const ids = new Set<string>()
  const tokens = new Set<string>()
  const rows = (voters ?? []).map((voter, index) => {
    const id = String(voter?.id ?? '').trim()
    if (!id) {
      throw new ElectionValidationError(
        `NIS/NISN pemilih baris ke-${index + 1} masih kosong. Isi nomor identitas atau hapus barisnya.`,
      )
    }
    if (ids.has(id)) {
      throw new ElectionValidationError(`NIS/NISN ${id} dipakai lebih dari satu pemilih.`)
    }
    ids.add(id)

    // Token undangan wajib unik. Baris tanpa token diisi otomatis di bawah,
    // supaya tidak ada pemilih yang kehilangan undangannya.
    const token = normalizeToken(voter.token)
    if (token) {
      if (tokens.has(token)) {
        throw new ElectionValidationError(`Token ${token} dipakai lebih dari satu pemilih.`)
      }
      tokens.add(token)
    }

    return { id, name: voter.name ?? '', class_name: voter.className ?? '', token }
  })

  for (const row of rows) {
    if (row.token) continue
    const token = makeRandomToken(tokens)
    tokens.add(token)
    row.token = token
  }

  return rows
}

const ELECTION_STATUSES: readonly ElectionStatus[] = ['draft', 'scheduled', 'active', 'closed']
const SCHEDULED_SQL_MESSAGE =
  'Status Terjadwal belum aktif di database. Jalankan supabase/status-terjadwal.sql di Supabase SQL Editor, lalu simpan ulang. Pengaturan lain belum tersimpan.'

const CONTACT_SQL_MESSAGE =
  'Kolom kontak panitia belum ada di database. Jalankan supabase/kontak-panitia.sql di Supabase SQL Editor, lalu simpan ulang. Pengaturan lain belum tersimpan.'

const PHOTO_SQL_MESSAGE =
  'Kolom foto header dan foto gabungan paslon belum ada di database. Jalankan supabase/foto-header-paslon.sql di Supabase SQL Editor, lalu simpan ulang.'

function isMissingColumn(message: string, columns: readonly string[]): boolean {
  return columns.some((column) => message.includes(column)) && /does not exist|could not find/i.test(message)
}

async function deleteMissingRows(
  table: 'candidates' | 'voters',
  column: 'number' | 'id',
  values: string[],
): Promise<void> {
  if (!values.length) return
  const db = getSupabaseAdmin()
  for (let start = 0; start < values.length; start += DELETE_CHUNK_SIZE) {
    const chunk = values.slice(start, start + DELETE_CHUNK_SIZE)
    const { error } = await db.from(table).delete().in(column, chunk)
    if (error) throw new Error(`Gagal menghapus data ${table} yang lama: ${error.message}`)
  }
}

// Simpan seluruh data pemilihan (dipakai tombol "Simpan semua" di admin).
// Strategi: upsert dulu, baru hapus baris yang tidak lagi ada di daftar.
// Dengan begitu kegagalan insert tidak pernah meninggalkan tabel kosong
// seperti pada pola lama "delete semua lalu insert".
// Foto lama yang masih berupa teks base64 dipindah ke penyimpanan berkas
// saat admin menyimpan, sehingga database hanya berisi alamat foto.
async function movePhotosToStorage(data: ElectionData): Promise<ElectionData> {
  const headerPhoto = await moveInlinePhoto(data.settings.headerPhoto, 'header')
  const candidates = []
  for (const candidate of data.candidates) {
    candidates.push({
      ...candidate,
      photo: await moveInlinePhoto(candidate.photo, 'ketua'),
      vicePhoto: await moveInlinePhoto(candidate.vicePhoto, 'wakil'),
      pairPhoto: await moveInlinePhoto(candidate.pairPhoto, 'paslon'),
    })
  }
  return { ...data, settings: { ...data.settings, headerPhoto }, candidates }
}

export async function saveFullElection(input: ElectionData): Promise<void> {
  const db = getSupabaseAdmin()
  const data = await movePhotosToStorage(input)
  const { settings } = data
  const candidates = normalizeCandidates(data.candidates)
  const voters = normalizeVoters(data.voters)

  if (!ELECTION_STATUSES.includes(settings.status)) {
    throw new ElectionValidationError('Status pemilihan tidak dikenal.')
  }
  if (settings.status === 'scheduled') {
    const start = parseWibDateTime(settings.startDate)
    const end = parseWibDateTime(settings.endDate)
    if (start === null || end === null || end <= start) {
      throw new ElectionValidationError('Status Terjadwal butuh jam Mulai dan Selesai yang lengkap, dengan Selesai setelah Mulai.')
    }
  }

  const contactName = String(settings.contactName ?? '').trim().slice(0, 80)
  const contactWhatsapp = normalizeWhatsapp(settings.contactWhatsapp)
  if (contactWhatsapp === null) {
    throw new ElectionValidationError('Nomor WhatsApp panitia tidak dikenali. Tulis seperti 0812-3456-7890, atau kosongkan.')
  }

  const settingsRow: Record<string, unknown> = {
    id: 1,
    school_name: settings.schoolName,
    event_title: settings.eventTitle,
    start_date: settings.startDate,
    end_date: settings.endDate,
    status: settings.status,
    theme: settings.theme,
    header_photo: settings.headerPhoto || null,
    contact_name: contactName || null,
    contact_whatsapp: contactWhatsapp || null,
  }
  let { error: settingsError } = await db.from('settings').upsert(settingsRow)
  // Database yang belum menjalankan supabase/kontak-panitia.sql belum punya
  // kolom kontak: simpan tanpa kolom itu bila kontaknya kosong.
  if (settingsError && isMissingColumn(settingsError.message, ['contact_name', 'contact_whatsapp'])) {
    if (contactName || contactWhatsapp) throw new ElectionValidationError(CONTACT_SQL_MESSAGE)
    delete settingsRow.contact_name
    delete settingsRow.contact_whatsapp
    ;({ error: settingsError } = await db.from('settings').upsert(settingsRow))
  }
  // Database yang belum menjalankan supabase/foto-header-paslon.sql belum
  // punya kolom foto header: simpan tanpa kolom itu bila fotonya kosong.
  if (settingsError && isMissingColumn(settingsError.message, ['header_photo'])) {
    if (settings.headerPhoto) throw new ElectionValidationError(PHOTO_SQL_MESSAGE)
    delete settingsRow.header_photo
    ;({ error: settingsError } = await db.from('settings').upsert(settingsRow))
  }
  // Database yang belum menjalankan supabase/status-terjadwal.sql menolak
  // status "scheduled" lewat batasan CHECK. Tidak ada yang tersimpan.
  if (settingsError && settings.status === 'scheduled' && /settings_status_check|check constraint/i.test(settingsError.message)) {
    throw new ElectionValidationError(SCHEDULED_SQL_MESSAGE)
  }
  if (settingsError) throw new Error(`Gagal menyimpan pengaturan: ${settingsError.message}`)

  // Pasangan calon: upsert berdasarkan nomor paslon (unik), lalu hapus sisanya.
  // Database lama mungkin belum punya kolom kelas/slogan/misi
  // (supabase/paslon-srmp-2026.sql) atau foto gabungan
  // (supabase/foto-header-paslon.sql). Kolom yang belum ada dilewati bila
  // isinya kosong; bila ada isinya, panitia diminta menjalankan file SQL-nya.
  let candidateRows: Partial<CandidateRowInput>[] = candidates
  let { error: candidateUpsertError } = await db.from('candidates').upsert(candidateRows, { onConflict: 'number' })
  for (let attempt = 0; candidateUpsertError && attempt < 2; attempt += 1) {
    const message = candidateUpsertError.message
    let dropped: readonly (keyof CandidateRowInput)[] = []
    if (isMissingColumn(message, CANDIDATE_DETAIL_COLUMNS)) {
      if (candidates.some((row) => CANDIDATE_DETAIL_COLUMNS.some((column) => row[column]))) {
        throw new ElectionValidationError(
          'Kolom kelas, slogan, dan misi belum ada di database. Jalankan supabase/paslon-srmp-2026.sql di Supabase SQL Editor, lalu simpan ulang.',
        )
      }
      dropped = CANDIDATE_DETAIL_COLUMNS
    } else if (isMissingColumn(message, ['pair_photo'])) {
      if (candidates.some((row) => row.pair_photo)) throw new ElectionValidationError(PHOTO_SQL_MESSAGE)
      dropped = ['pair_photo']
    } else {
      break
    }
    candidateRows = candidateRows.map((row) => {
      const copy = { ...row }
      for (const column of dropped) delete copy[column]
      return copy
    })
    ;({ error: candidateUpsertError } = await db.from('candidates').upsert(candidateRows, { onConflict: 'number' }))
  }
  if (candidateUpsertError) {
    throw new Error(`Gagal menyimpan pasangan calon: ${candidateUpsertError.message}`)
  }

  const { data: existingCandidateRows, error: candidateReadError } = await db
    .from('candidates')
    .select('number')
    .returns<{ number: string }[]>()
  if (candidateReadError) throw new Error(`Gagal membaca data paslon: ${candidateReadError.message}`)

  const keptNumbers = new Set(candidates.map((candidate) => candidate.number))
  await deleteMissingRows(
    'candidates',
    'number',
    (existingCandidateRows ?? [])
      .map((row) => row.number)
      .filter((number) => !keptNumbers.has(number)),
  )

  // Pemilih: upsert tanpa kolom has_voted agar status pemilih yang sudah
  // memilih tidak ikut ter-reset oleh data dashboard yang usang.
  const { error: voterUpsertError } = await db.from('voters').upsert(voters, { onConflict: 'id' })
  if (voterUpsertError) {
    if (/token/i.test(voterUpsertError.message) && /does not exist/i.test(voterUpsertError.message)) {
      throw new Error(
        'Kolom token belum ada di database. Jalankan supabase/voter-tokens.sql di Supabase SQL Editor, lalu simpan ulang.',
      )
    }
    throw new Error(`Gagal menyimpan daftar pemilih: ${voterUpsertError.message}`)
  }

  const existingVoterRows = await selectAllRows<{ id: string }>('daftar pemilih', (from, to) =>
    db.from('voters').select('id').order('id', { ascending: true }).range(from, to).returns<{ id: string }[]>(),
  )

  const keptIds = new Set(voters.map((voter) => voter.id))
  await deleteMissingRows(
    'voters',
    'id',
    existingVoterRows.map((row) => row.id).filter((id) => !keptIds.has(id)),
  )

  // Status "sudah memilih" hanya ditulis untuk pemilih yang statusnya
  // benar-benar diubah admin di dashboard.
  const statusEdits = (data.voterStatusEdits ?? [])
    .filter((edit) => keptIds.has(String(edit.id ?? '').trim()))
    .map((edit) => ({ id: String(edit.id).trim(), has_voted: Boolean(edit.hasVoted) }))
  if (statusEdits.length) {
    const { error: statusError } = await db.from('voters').upsert(statusEdits, { onConflict: 'id' })
    if (statusError) throw new Error(`Gagal menyimpan status pemilih: ${statusError.message}`)
  }
}

// Gerbang status pemilihan. Server selalu memeriksa ulang status terbaru dari
// database agar pemilih yang halaman surat suaranya masih terbuka tidak bisa
// mengirim suara setelah panitia menutup pemilihan.
// Status Terjadwal dihitung dengan jam server; fungsi cast_vote di database
// memeriksa ulang dengan jam database sebelum suara dicatat.
async function getVotingGate(): Promise<{ open: boolean; status: EffectiveStatus }> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('settings')
    .select('status, start_date, end_date')
    .eq('id', 1)
    .maybeSingle<{ status: ElectionStatus; start_date: string; end_date: string }>()
  // Gagal membaca status = jangan menerima suara (fail closed).
  if (error) throw new Error(`Gagal membaca status pemilihan: ${error.message}`)
  const status = effectiveStatus(
    data ? { status: data.status, startDate: data.start_date, endDate: data.end_date } : null,
    Date.now(),
  )
  return { open: isVotingOpen(status), status }
}

export async function verifyVoter(
  studentId: string,
  token: string,
): Promise<{ ok: boolean; name?: string; reason?: string; status?: EffectiveStatus }> {
  const gate = await getVotingGate()
  if (!gate.open) return { ok: false, reason: 'not_open', status: gate.status }

  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('voters')
    .select('name, has_voted, token')
    .eq('id', studentId)
    .maybeSingle<{ name: string; has_voted: boolean; token: string | null }>()

  if (error) throw new Error(`Gagal membaca data pemilih: ${error.message}`)

  if (!data) return { ok: false, reason: 'not_found', status: gate.status }
  // Token diperiksa sebelum status "sudah memilih" agar status pemilih tidak
  // bisa ditebak tanpa token undangan yang benar.
  if (normalizeToken(data.token) !== normalizeToken(token)) {
    return { ok: false, reason: 'invalid_token', status: gate.status }
  }
  if (data.has_voted) return { ok: false, reason: 'already_voted', status: gate.status }
  return { ok: true, name: data.name, status: gate.status }
}

// Status pemilih tanpa menyiratkan hak memilih: dipakai untuk membuka (atau
// menolak) akses realcount sesuai syarat "sudah memilih".
export async function getVoterStatus(
  studentId: string,
): Promise<{ found: boolean; hasVoted: boolean; name?: string }> {
  const db = getSupabaseAdmin()
  const { data } = await db
    .from('voters')
    .select('name, has_voted')
    .eq('id', studentId)
    .maybeSingle<{ name: string; has_voted: boolean }>()

  if (!data) return { found: false, hasVoted: false }
  return { found: true, hasVoted: Boolean(data.has_voted), name: data.name }
}

// Akses realcount: NISN dan token undangan harus cocok, lalu pemilih harus
// sudah memilih. Status "sudah memilih" tidak dibocorkan tanpa token benar.
export async function getVoterAccess(
  studentId: string,
  token: string,
): Promise<{ found: boolean; tokenOk: boolean; hasVoted: boolean; name?: string }> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('voters')
    .select('name, has_voted, token')
    .eq('id', studentId)
    .maybeSingle<{ name: string; has_voted: boolean; token: string | null }>()
  if (error) throw new Error(`Gagal membaca data pemilih: ${error.message}`)

  if (!data) return { found: false, tokenOk: false, hasVoted: false }
  const expected = normalizeToken(data.token)
  if (!expected || expected !== normalizeToken(token)) {
    return { found: true, tokenOk: false, hasVoted: false }
  }
  return { found: true, tokenOk: true, hasVoted: Boolean(data.has_voted), name: data.name }
}

export async function castVote(
  studentId: string,
  candidateNumber: string,
  token: string,
): Promise<{ ok: boolean; reason?: string; status?: EffectiveStatus }> {
  const gate = await getVotingGate()
  if (!gate.open) return { ok: false, reason: 'not_open', status: gate.status }

  const db = getSupabaseAdmin()

  // Token undangan wajib cocok sebelum suara dicatat, sehingga permintaan
  // langsung ke API tanpa token dari surat undangan tetap ditolak.
  const { data: voter, error: voterError } = await db
    .from('voters')
    .select('token')
    .eq('id', studentId)
    .maybeSingle<{ token: string | null }>()
  if (voterError) throw new Error(`Gagal membaca data pemilih: ${voterError.message}`)
  if (!voter) return { ok: false, reason: 'not_found' }
  if (normalizeToken(voter.token) !== normalizeToken(token)) {
    return { ok: false, reason: 'invalid_token' }
  }

  const { error } = await db.rpc('cast_vote', {
    p_voter_id: studentId,
    p_candidate_number: candidateNumber,
  })

  if (error) {
    const message = error.message.toLowerCase()
    if (message.includes('already_voted')) return { ok: false, reason: 'already_voted' }
    if (message.includes('voter_not_found')) return { ok: false, reason: 'not_found' }
    if (message.includes('invalid_candidate')) return { ok: false, reason: 'invalid_candidate' }
    // Dilempar oleh fungsi database bila pemilihan tertutup menurut jam dan
    // status di database (mis. baru ditutup, atau jam Selesai baru lewat).
    if (message.includes('election_not_open')) {
      const latest = await getVotingGate()
      return { ok: false, reason: 'not_open', status: latest.status }
    }
    return { ok: false, reason: 'update_failed' }
  }

  return { ok: true }
}

// Reset pemilihan: hapus semua surat suara anonim dan kembalikan status pemilih.
export async function resetElection(): Promise<void> {
  const db = getSupabaseAdmin()
  const { error } = await db.rpc('reset_votes')
  if (error) throw new Error(error.message)
}

// Data lengkap berita acara (khusus admin): hasil + rincian per kelas + identitas dokumen.
export async function getReportData(): Promise<{
  settings: ElectionSettings
  tally: TallySummary
  report: ReportSettings
}> {
  const { settings, tally } = await getResults({ includeClassBreakdown: true })
  const db = getSupabaseAdmin()
  const { data: row } = await db.from('settings').select('*').eq('id', 1).maybeSingle<SettingsRow>()

  return { settings, tally, report: mapReportSettings(row) }
}

// Simpan identitas berita acara saja. Bila kolom belum ada di database,
// penyimpanan data pemilihan tetap berhasil dan admin diberi tahu.
export async function saveReportSettings(report: ReportSettings): Promise<{ persisted: boolean }> {
  const db = getSupabaseAdmin()
  const { error } = await db.from('settings').upsert({
    id: 1,
    logo: report.logo || null,
    report_number: report.number,
    report_place: report.place,
    report_date: report.date,
    report_chair: report.chair,
    report_chair_nip: report.chairNip,
    report_secretary: report.secretary,
    report_secretary_nip: report.secretaryNip,
    report_principal: report.principal,
    report_principal_nip: report.principalNip,
    report_include_classes: report.includeClasses,
  })

  if (error) {
    console.error('saveReportSettings', error.message)
    return { persisted: false }
  }

  return { persisted: true }
}
// Penghitung suara per paslon. Bila tabel vote_counts belum dibuat (migrasi
// belum dijalankan), dianggap kosong dan semua suara masih ada di tabel votes.
async function getVoteCounters(): Promise<Map<string, number>> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('vote_counts')
    .select('candidate_number, votes')
    .returns<{ candidate_number: string; votes: number | string }[]>()
  const counters = new Map<string, number>()
  if (error) {
    const missing =
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      /vote_counts.*(does not exist|could not find)|(does not exist|could not find).*vote_counts/i.test(
        error.message ?? '',
      )
    if (missing) return counters
    throw new Error(`Gagal membaca penghitung suara: ${error.message}`)
  }
  for (const row of data ?? []) {
    counters.set(row.candidate_number, (counters.get(row.candidate_number) ?? 0) + Number(row.votes ?? 0))
  }
  return counters
}

// Rincian partisipasi per kelas hanya diambil saat dibutuhkan (berita acara),
// agar endpoint realcount yang di-polling tetap ringan.
export async function getResults(
  options: { includeClassBreakdown?: boolean } = {},
): Promise<{
  settings: ElectionSettings
  tally: TallySummary
}> {
  const db = getSupabaseAdmin()
  const classBreakdownQuery = options.includeClassBreakdown
    ? selectAllRows<{ class_name: string; has_voted: boolean }>('rincian per kelas', (from, to) =>
        db
          .from('voters')
          .select('class_name, has_voted')
          .order('id', { ascending: true })
          .range(from, to)
          .returns<{ class_name: string; has_voted: boolean }[]>(),
      )
    : Promise.resolve([] as { class_name: string; has_voted: boolean }[])

  const [
    { data: settings },
    { data: candidates },
    { count: voterCount },
    { count: votedCount },
    totalRowsResult,
    counters,
    voters,
  ] = await Promise.all([
    db.from('settings').select('*').eq('id', 1).maybeSingle<SettingsRow>(),
    db.from('candidates').select('*').order('position', { ascending: true }).returns<CandidateRow[]>(),
    db.from('voters').select('id', { count: 'exact', head: true }),
    db.from('voters').select('id', { count: 'exact', head: true }).eq('has_voted', true),
    db.from('votes').select('id', { count: 'exact', head: true }),
    getVoteCounters(),
    classBreakdownQuery,
  ])

  // Perolehan = penghitung per paslon (vote_counts, sejak migrasi
  // supabase/security-update.sql) + baris surat suara lama di tabel votes yang
  // belum dipindahkan. Keduanya dihitung di database, berapa pun jumlahnya, dan
  // tetap benar sebelum maupun sesudah migrasi dijalankan.
  if (totalRowsResult.error) throw new Error(`Gagal menghitung suara: ${totalRowsResult.error.message}`)
  let totalVotes = totalRowsResult.count ?? 0
  for (const value of counters.values()) totalVotes += value

  const candidateRows = candidates ?? []
  const voteCounts = await Promise.all(
    candidateRows.map(async (candidate) => {
      const { count, error } = await db
        .from('votes')
        .select('id', { count: 'exact', head: true })
        .eq('candidate_number', candidate.number)
      if (error) throw new Error(`Gagal menghitung suara paslon ${candidate.number}: ${error.message}`)
      return (count ?? 0) + (counters.get(candidate.number) ?? 0)
    }),
  )

  const rows = candidateRows.map((candidate, index) => {
    const votesForCandidate = voteCounts[index]
    return {
      candidate: mapCandidate(candidate),
      votes: votesForCandidate,
      percent: totalVotes ? Math.round((votesForCandidate / totalVotes) * 1000) / 10 : 0,
    }
  })

  rows.sort((a, b) => b.votes - a.votes)

  const classCounts = new Map<string, { voterCount: number; votedCount: number }>()
  for (const voter of voters) {
    const className = voter.class_name?.trim() || 'Tanpa kelas'
    const entry = classCounts.get(className) ?? { voterCount: 0, votedCount: 0 }
    entry.voterCount += 1
    if (voter.has_voted) entry.votedCount += 1
    classCounts.set(className, entry)
  }

  const participationByClass = [...classCounts.entries()]
    .map(([className, entry]) => ({
      className,
      voterCount: entry.voterCount,
      votedCount: entry.votedCount,
      turnout: entry.voterCount ? Math.round((entry.votedCount / entry.voterCount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => a.className.localeCompare(b.className, 'id', { numeric: true, sensitivity: 'base' }))

  return {
    settings: mapSettings(settings),
    tally: {
      rows,
      totalVotes,
      votedCount: votedCount ?? 0,
      voterCount: voterCount ?? 0,
      turnout: voterCount ? Math.round(((votedCount ?? 0) / voterCount) * 1000) / 10 : 0,
      participationByClass,
    },
  }
}
