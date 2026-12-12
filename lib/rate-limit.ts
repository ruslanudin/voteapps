import { createHash } from 'node:crypto'
import { getSupabaseAdmin } from '@/lib/supabase/server'

// Batas percobaan yang salah. Dicatat di database (bukan memori server) karena
// Vercel menjalankan banyak instance sekaligus.
export const ATTEMPT_WINDOW_SECONDS = 15 * 60
export const VOTER_MAX_FAILURES = 8
export const ADMIN_MAX_FAILURES = 5

export const TOO_MANY_ATTEMPTS = 'too_many_attempts'

// Kunci pemilih memakai hash NISN, bukan IP: satu sekolah biasanya memakai satu
// jaringan Wi-Fi, sehingga batas per IP akan mengunci semua siswa sekaligus.
export function voterAttemptKey(studentId: string): string {
  return `voter:${createHash('sha256').update(studentId.trim()).digest('hex')}`
}

export function adminAttemptKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const ip = forwarded || request.headers.get('x-real-ip') || 'unknown'
  return `admin:${createHash('sha256').update(ip).digest('hex')}`
}

// Bila migrasi supabase/security-update.sql belum dijalankan, fungsi database
// belum ada. Pemilihan tetap berjalan (tanpa batas) dan kesalahannya dicatat.
function logMissing(where: string, message: string) {
  console.error(`rate-limit ${where}: ${message}`)
}

export async function isRateLimited(key: string, maxFailures: number): Promise<boolean> {
  try {
    const { data, error } = await getSupabaseAdmin().rpc('auth_failure_count', {
      p_key: key,
      p_window_seconds: ATTEMPT_WINDOW_SECONDS,
    })
    if (error) {
      logMissing('count', error.message)
      return false
    }
    return Number(data ?? 0) >= maxFailures
  } catch (error) {
    logMissing('count', error instanceof Error ? error.message : String(error))
    return false
  }
}

export async function recordFailure(key: string): Promise<void> {
  try {
    const { error } = await getSupabaseAdmin().rpc('auth_failure_record', {
      p_key: key,
      p_window_seconds: ATTEMPT_WINDOW_SECONDS,
    })
    if (error) logMissing('record', error.message)
  } catch (error) {
    logMissing('record', error instanceof Error ? error.message : String(error))
  }
}

export async function clearFailures(key: string): Promise<void> {
  try {
    const { error } = await getSupabaseAdmin().rpc('auth_failure_clear', { p_key: key })
    if (error) logMissing('clear', error.message)
  } catch (error) {
    logMissing('clear', error instanceof Error ? error.message : String(error))
  }
}
