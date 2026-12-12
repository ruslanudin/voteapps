// Jadwal pemilihan selalu dibaca dan ditampilkan dalam WIB (UTC+7),
// berapa pun zona waktu di perangkat pengunjung.
// Kolom "Mulai" dan "Selesai" di admin menyimpan teks "YYYY-MM-DDTHH:mm"
// tanpa zona waktu; teks itu dianggap jam WIB.

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

// Mengubah teks jadwal menjadi waktu absolut (milidetik). Teks dengan zona
// waktu sendiri ("Z" atau "+07:00") tetap dihormati.
export function parseWibDateTime(value: string | null | undefined): number | null {
  if (!value) return null
  const text = value.trim()
  const local = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/)
  if (local) {
    const [, y, m, d, hh = '0', mm = '0', ss = '0'] = local
    const utc = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss))
    return Number.isNaN(utc) ? null : utc - WIB_OFFSET_MS
  }
  const parsed = Date.parse(text)
  return Number.isNaN(parsed) ? null : parsed
}

function wibParts(timestamp: number) {
  const date = new Date(timestamp + WIB_OFFSET_MS)
  return {
    day: DAYS[date.getUTCDay()],
    date: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()],
    year: date.getUTCFullYear(),
    clock: `${String(date.getUTCHours()).padStart(2, '0')}.${String(date.getUTCMinutes()).padStart(2, '0')}`,
    dayKey: `${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}`,
  }
}

// Contoh: "Senin, 14 Des 2026 · 07.00–21.00 WIB".
export function formatSchedule(start: number | null, end: number | null): string {
  if (start === null && end === null) return ''
  if (start !== null && end !== null) {
    const a = wibParts(start)
    const b = wibParts(end)
    if (a.dayKey === b.dayKey) return `${a.day}, ${a.date} ${a.month} ${a.year} · ${a.clock}–${b.clock} WIB`
    return `${a.day}, ${a.date} ${a.month} ${a.clock} – ${b.day}, ${b.date} ${b.month} ${b.year} ${b.clock} WIB`
  }
  const only = wibParts((start ?? end) as number)
  return `${only.day}, ${only.date} ${only.month} ${only.year} · ${only.clock} WIB`
}

// Contoh: "Senin, 14 Des 2026 pukul 07.00 WIB".
export function formatMoment(timestamp: number): string {
  const p = wibParts(timestamp)
  return `${p.day}, ${p.date} ${p.month} ${p.year} pukul ${p.clock} WIB`
}

export type SchedulePhase = 'before' | 'during' | 'after' | 'unknown'

export function schedulePhase(start: number | null, end: number | null, now: number): SchedulePhase {
  if (start === null || end === null || end <= start) return 'unknown'
  if (now < start) return 'before'
  if (now < end) return 'during'
  return 'after'
}

// Sisa waktu dipecah untuk kartu hitung mundur. Lebih dari sehari: hari, jam,
// menit. Kurang dari sehari: jam, menit, detik.
export function countdownUnits(remainingMs: number): { value: string; label: string }[] {
  const total = Math.max(0, Math.floor(remainingMs / 1000))
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (days > 0) return [{ value: pad(days), label: 'HARI' }, { value: pad(hours), label: 'JAM' }, { value: pad(minutes), label: 'MENIT' }]
  return [{ value: pad(hours), label: 'JAM' }, { value: pad(minutes), label: 'MENIT' }, { value: pad(seconds), label: 'DETIK' }]
}
