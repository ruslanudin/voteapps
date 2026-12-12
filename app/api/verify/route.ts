import { NextResponse } from 'next/server'
import { verifyVoter } from '@/lib/supabase/repository'
import {
  TOO_MANY_ATTEMPTS,
  VOTER_MAX_FAILURES,
  clearFailures,
  isRateLimited,
  recordFailure,
  voterAttemptKey,
} from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const studentId = String(body?.studentId ?? '').trim()
    // Token dari surat undangan wajib dikirim bersama NISN/NIS.
    const token = String(body?.token ?? '').trim()
    if (!studentId || !token) {
      return NextResponse.json({ ok: false, reason: 'invalid' }, { status: 400 })
    }

    const attemptKey = voterAttemptKey(studentId)
    if (await isRateLimited(attemptKey, VOTER_MAX_FAILURES)) {
      return NextResponse.json({ ok: false, reason: TOO_MANY_ATTEMPTS }, { status: 429 })
    }

    const result = await verifyVoter(studentId, token)
    if (result.reason === 'invalid_token' || result.reason === 'not_found') {
      await recordFailure(attemptKey)
    } else if (result.ok) {
      await clearFailures(attemptKey)
    }
    return NextResponse.json(result)
  } catch (error) {
    console.error('POST /api/verify', error)
    return NextResponse.json({ ok: false, reason: 'server_error' }, { status: 500 })
  }
}
