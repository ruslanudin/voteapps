import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const TOKEN_TTL_MS = 1000 * 60 * 60 * 8 // 8 jam

// Dilempar bila ADMIN_SECRET belum diisi. Tanpa rahasia, tanda tangan HMAC
// bisa dibuat siapa saja, jadi login admin sengaja ditolak (fail closed).
export class AdminConfigError extends Error {
  constructor() {
    super('ADMIN_SECRET belum diisi di pengaturan Environment Variables.')
    this.name = 'AdminConfigError'
  }
}

function secret(): string | null {
  const value = (process.env.ADMIN_SECRET ?? '').trim()
  return value ? value : null
}

export function isAdminConfigured(): boolean {
  return Boolean(secret()) && Boolean(process.env.ADMIN_USERNAME) && Boolean(process.env.ADMIN_PASSWORD)
}

// Perbandingan waktu-konstan: kedua nilai di-hash dulu agar panjangnya sama.
function safeEqual(a: string, b: string): boolean {
  const left = createHash('sha256').update(a).digest()
  const right = createHash('sha256').update(b).digest()
  return timingSafeEqual(left, right)
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const expectedUser = process.env.ADMIN_USERNAME ?? ''
  const expectedPass = process.env.ADMIN_PASSWORD ?? ''
  if (!expectedUser || !expectedPass) return false
  // Kedua perbandingan selalu dijalankan agar waktu respons tidak membocorkan
  // bagian mana yang salah.
  const userOk = safeEqual(username, expectedUser)
  const passOk = safeEqual(password, expectedPass)
  return userOk && passOk
}

export function signAdminToken(): string {
  const key = secret()
  if (!key) throw new AdminConfigError()
  const expires = Date.now() + TOKEN_TTL_MS
  const payload = String(expires)
  const sig = createHmac('sha256', key).update(payload).digest('hex')
  return `${payload}.${sig}`
}

export function verifyAdminToken(token: string | null | undefined): boolean {
  const key = secret()
  if (!key || !token) return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [payload, sig] = parts
  const expires = Number(payload)
  if (!Number.isFinite(expires) || expires < Date.now()) return false

  const expected = createHmac('sha256', key).update(payload).digest('hex')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
