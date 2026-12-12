import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { getVoterAccess } from '@/lib/supabase/repository'
import { VOTER_COOKIE, signVoterToken, voterCookieOptions } from '@/lib/voter-auth'
import {
  TOO_MANY_ATTEMPTS,
  VOTER_MAX_FAILURES,
  clearFailures,
  isRateLimited,
  recordFailure,
  voterAttemptKey,
} from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

// Membuka akses realcount untuk pemilih yang sudah menggunakan hak suara.
// NISN saja tidak cukup: token undangan juga harus cocok.
export async function POST(request: Request) {
  try {
    const body = await request.json()
    const studentId = String(body?.studentId ?? '').trim()
    const token = String(body?.token ?? '').trim()
    if (!studentId || !token) {
      return NextResponse.json({ ok: false, reason: 'empty' }, { status: 400 })
    }

    const attemptKey = voterAttemptKey(studentId)
    if (await isRateLimited(attemptKey, VOTER_MAX_FAILURES)) {
      return NextResponse.json({ ok: false, reason: TOO_MANY_ATTEMPTS }, { status: 429 })
    }

    const status = await getVoterAccess(studentId, token)
    if (!status.found) {
      await recordFailure(attemptKey)
      return NextResponse.json({ ok: false, reason: 'not_found' }, { status: 404 })
    }
    if (!status.tokenOk) {
      await recordFailure(attemptKey)
      return NextResponse.json({ ok: false, reason: 'invalid_token' }, { status: 403 })
    }
    await clearFailures(attemptKey)
    if (!status.hasVoted) {
      return NextResponse.json({ ok: false, reason: 'not_voted' }, { status: 403 })
    }

    const cookieStore = await cookies()
    cookieStore.set({
      name: VOTER_COOKIE,
      value: signVoterToken(studentId),
      ...voterCookieOptions,
    })

    return NextResponse.json({ ok: true, name: status.name })
  } catch (error) {
    console.error('POST /api/results/access', error)
    return NextResponse.json({ ok: false, reason: 'server_error' }, { status: 500 })
  }
}
