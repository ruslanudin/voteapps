import { NextResponse } from 'next/server'
import { AdminConfigError, isAdminConfigured, signAdminToken, verifyAdminCredentials } from '@/lib/admin-auth'
import {
  ADMIN_MAX_FAILURES,
  adminAttemptKey,
  clearFailures,
  isRateLimited,
  recordFailure,
} from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const NOT_CONFIGURED =
  'Login admin dinonaktifkan karena ADMIN_SECRET, ADMIN_USERNAME, atau ADMIN_PASSWORD belum diisi di Vercel.'

export async function POST(request: Request) {
  try {
    if (!isAdminConfigured()) {
      return NextResponse.json({ error: NOT_CONFIGURED }, { status: 503 })
    }

    const attemptKey = adminAttemptKey(request)
    if (await isRateLimited(attemptKey, ADMIN_MAX_FAILURES)) {
      return NextResponse.json(
        { error: 'Terlalu banyak percobaan login yang salah. Tunggu 15 menit lalu coba lagi.' },
        { status: 429 },
      )
    }

    const body = await request.json()
    const username = String(body?.username ?? '')
    const password = String(body?.password ?? '')

    if (!verifyAdminCredentials(username, password)) {
      await recordFailure(attemptKey)
      return NextResponse.json({ error: 'Username atau password salah.' }, { status: 401 })
    }

    await clearFailures(attemptKey)
    return NextResponse.json({ token: signAdminToken() })
  } catch (error) {
    if (error instanceof AdminConfigError) {
      return NextResponse.json({ error: NOT_CONFIGURED }, { status: 503 })
    }
    console.error('POST /api/admin/login', error)
    return NextResponse.json({ error: 'Terjadi kesalahan.' }, { status: 500 })
  }
}
