import { formatMoment, parseWibDateTime } from '@/lib/schedule'

export type Candidate = {
  number: string
  president: string
  vice: string
  color: 'coral' | 'sage' | 'blue'
  initials: string
  photo?: string
  vicePhoto?: string
  // Foto gabungan ketua & wakil (supabase/foto-header-paslon.sql). Bila diisi,
  // kartu pemilih memakai foto ini; bila kosong, memakai foto masing-masing.
  pairPhoto?: string
  profile: string
  vision: string
  program: string
  // Kolom tambahan (supabase/paslon-srmp-2026.sql). Opsional agar data lama
  // dan data contoh tetap valid.
  presidentClass?: string
  viceClass?: string
  slogan?: string
  mission?: string
}

export type Voter = {
  id: string
  name: string
  className: string
  hasVoted: boolean
  // Token rahasia yang tercetak pada surat undangan. Pemilih wajib memasukkan
  // NISN/NIS beserta token ini untuk membuka surat suara.
  token: string
}

// Token undangan: 6 karakter tanpa huruf/angka yang mudah tertukar (0/O, 1/I/L)
// agar mudah diketik ulang siswa dari kertas undangan.
export const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const TOKEN_LENGTH = 6

// Token disimpan dan dibandingkan dalam huruf besar tanpa spasi.
export function normalizeToken(value: string | null | undefined): string {
  return String(value ?? '').trim().toUpperCase()
}

function randomIndex(max: number): number {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
  if (cryptoApi?.getRandomValues) {
    const buffer = new Uint32Array(1)
    cryptoApi.getRandomValues(buffer)
    return buffer[0] % max
  }
  return Math.floor(Math.random() * max)
}

// Buat token acak yang belum dipakai pada daftar "taken". Dipakai dashboard
// admin maupun server sehingga format token selalu sama.
export function makeRandomToken(taken: Iterable<string> = []): string {
  const used = taken instanceof Set ? taken : new Set(taken)
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    let candidate = ''
    while (candidate.length < TOKEN_LENGTH) candidate += TOKEN_ALPHABET[randomIndex(TOKEN_ALPHABET.length)]
    if (!used.has(candidate)) return candidate
  }
  // Praktis tidak pernah tercapai: geser satu karakter sampai ditemukan yang unik.
  let fallback = ''
  while (fallback.length < TOKEN_LENGTH) fallback += TOKEN_ALPHABET[randomIndex(TOKEN_ALPHABET.length)]
  while (used.has(fallback)) {
    fallback = fallback.slice(1) + TOKEN_ALPHABET[randomIndex(TOKEN_ALPHABET.length)]
  }
  return fallback
}

// Status yang disimpan panitia di tab Event:
// - draft      Draft: tidak pernah dibuka.
// - scheduled  Terjadwal: terbuka otomatis hanya antara jam Mulai dan Selesai.
// - active     Berlangsung: dibuka manual.
// - closed     Ditutup: ditutup manual (selalu menang atas jadwal).
export type ElectionStatus = 'draft' | 'scheduled' | 'active' | 'closed'

// Keadaan nyata saat ini setelah status dan jadwal digabungkan.
// "upcoming" = Terjadwal tetapi jam Mulai belum tiba.
export type EffectiveStatus = 'draft' | 'upcoming' | 'active' | 'closed'

export type ElectionSettings = {
  schoolName: string
  eventTitle: string
  startDate: string
  endDate: string
  status: ElectionStatus
  theme: 'violet' | 'emerald' | 'sunset' | 'ocean' | 'midnight'
  // Foto header event di halaman pemilih (supabase/foto-header-paslon.sql).
  headerPhoto?: string
  // Kontak panitia di halaman Tentang (supabase/kontak-panitia.sql). Opsional.
  contactName?: string
  contactWhatsapp?: string
}

// Nomor WhatsApp disimpan sebagai angka saja berawalan kode negara (62...).
// "0812-3456-7890", "+62 812 3456 7890" dan "812..." semuanya jadi "6281234567890".
// Mengembalikan '' bila kosong, atau null bila bukan nomor yang masuk akal.
export function normalizeWhatsapp(value: string | null | undefined): string | null {
  const digits = String(value ?? '').replace(/[^0-9]/g, '')
  if (!digits) return ''
  let number = digits
  if (number.startsWith('0')) number = `62${number.slice(1)}`
  else if (number.startsWith('8')) number = `62${number}`
  return /^[1-9][0-9]{9,14}$/.test(number) ? number : null
}

// Tampilan nomor yang mudah dibaca: "6281234567890" -> "0812-3456-7890".
export function formatWhatsapp(number: string): string {
  if (!number.startsWith('62')) return `+${number}`
  const local = `0${number.slice(2)}`
  return local.replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3')
}

export const electionStorageKey = 'suarakita-election'

// Gabungkan status panitia dengan jadwal Mulai/Selesai (WIB). Status manual
// selalu menang: Berlangsung = terbuka, Ditutup/Draft = tertutup. Terjadwal
// terbuka hanya bila "now" berada di antara Mulai dan Selesai; jadwal yang
// kosong atau tidak masuk akal tidak pernah membuka pemilihan.
export function effectiveStatus(
  settings: Pick<ElectionSettings, 'status' | 'startDate' | 'endDate'> | null | undefined,
  now: number,
): EffectiveStatus {
  const status = settings?.status
  if (status === 'active' || status === 'closed' || status === 'draft') return status
  if (status !== 'scheduled') return 'draft'
  const start = parseWibDateTime(settings?.startDate)
  const end = parseWibDateTime(settings?.endDate)
  if (start === null || end === null || end <= start) return 'upcoming'
  if (now < start) return 'upcoming'
  if (now < end) return 'active'
  return 'closed'
}

// Surat suara hanya menerima suara saat keadaan nyatanya "active". Draft,
// Terjadwal sebelum jam Mulai, dan Ditutup sama-sama menutup pemilihan,
// termasuk untuk pemilih terdaftar yang belum memakai hak suaranya.
export function isVotingOpen(status: EffectiveStatus | undefined | null): boolean {
  return status === 'active'
}

export function votingUnavailableTitle(status: EffectiveStatus | undefined | null): string {
  return status === 'closed' ? 'Pemilihan sudah ditutup' : 'Pemilihan belum dibuka'
}

// Pesan yang sama dipakai halaman pemilih dan notifikasi admin agar tidak
// berbeda penjelasan antara keduanya. startDate dipakai untuk menyebut jam
// buka otomatis pada status Terjadwal.
export function votingUnavailableMessage(status: EffectiveStatus | undefined | null, startDate?: string): string {
  if (status === 'closed') {
    return 'Pemilihan sudah ditutup. Surat suara tidak dapat dibuka lagi, termasuk untuk pemilih terdaftar yang belum memakai hak suaranya.'
  }
  if (status === 'upcoming') {
    const start = parseWibDateTime(startDate)
    return start !== null
      ? `Pemilihan akan dibuka otomatis pada ${formatMoment(start)}. Surat suara bisa dibuka setelah waktu itu.`
      : 'Pemilihan akan dibuka otomatis sesuai jadwal panitia.'
  }
  return 'Pemilihan belum dibuka oleh panitia. Surat suara dapat dibuka setelah panitia membuka pemilihan.'
}

export const defaultElectionSettings: ElectionSettings = {
  schoolName: 'SMA Nusantara',
  eventTitle: 'PEMILIHAN KETUA & WAKIL KETUA OSIS 2026',
  startDate: '2026-12-14T07:00',
  endDate: '2026-12-14T21:00',
  status: 'active',
  theme: 'violet',
}

export const defaultCandidates: Candidate[] = [
  { number: '01', president: 'Nadia Putri Ramadhani', vice: 'Raka Aditya Pratama', color: 'coral', initials: 'NP', profile: 'Ketua kelas XI IPA 1 yang aktif di ekstrakurikuler debat dan pernah memimpin kegiatan sosial sekolah.', vision: 'Mewujudkan sekolah yang aktif, inklusif, dan menjadi ruang bertumbuh bagi semua.', program: 'Ruang aspirasi siswa · Jumat berkarya · Pekan olahraga bersama' },
  { number: '02', president: 'Farhan Maulana', vice: 'Alya Safitri N.', color: 'sage', initials: 'FM', profile: 'Pengurus OSIS bidang lingkungan yang berpengalaman mengelola proyek kebersihan dan kegiatan berbagi.', vision: 'Membangun OSIS yang dekat, tanggap, dan membawa perubahan nyata.', program: 'OSIS mendengar · Kelas berbagi · Sekolah minim sampah' },
  { number: '03', president: 'Keisha Anindya', vice: 'Bima Arya Wijaya', color: 'blue', initials: 'KA', profile: 'Aktif di teater sekolah dan komunitas literasi; terbiasa membangun kolaborasi lintas kelas.', vision: 'Bersama menciptakan lingkungan sekolah yang kreatif dan berprestasi.', program: 'Festival kreativitas · Teman belajar · Panggung ekspresi' },
]

export const defaultVoters: Voter[] = [
  { id: '0012345678', name: 'Siswa Contoh 1', className: 'XI IPA 1', hasVoted: false, token: 'A7K2QX' },
  { id: '0087654321', name: 'Siswa Contoh 2', className: 'XI IPS 2', hasVoted: false, token: 'B4M9RT' },
]

export type ReportSettings = {
  logo: string
  number: string
  place: string
  date: string
  chair: string
  chairNip: string
  secretary: string
  secretaryNip: string
  principal: string
  principalNip: string
  includeClasses: boolean
}

export const defaultReportSettings: ReportSettings = {
  logo: '',
  number: '',
  place: '',
  date: '',
  chair: '',
  chairNip: '',
  secretary: '',
  secretaryNip: '',
  principal: '',
  principalNip: '',
  includeClasses: false,
}

export type ElectionData = {
  settings: ElectionSettings
  candidates: Candidate[]
  voters: Voter[]
  report?: ReportSettings
  // Perubahan status "sudah memilih" yang dilakukan admin secara eksplisit.
  // Status pemilih lain dipertahankan apa adanya di database.
  voterStatusEdits?: { id: string; hasVoted: boolean }[]
}

export type TallyRow = {
  candidate: Candidate
  votes: number
  percent: number
}

export type ClassParticipation = {
  className: string
  voterCount: number
  votedCount: number
  turnout: number
}

export type TallySummary = {
  rows: TallyRow[]
  totalVotes: number
  votedCount: number
  voterCount: number
  turnout: number
  participationByClass: ClassParticipation[]
}


