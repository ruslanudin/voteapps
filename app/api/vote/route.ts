import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { castVote } from '@/lib/supabase/repository'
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

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const studentId = String(body?.studentId ?? '').trim()
    const candidateNumber = String(body?.candidateNumber ?? '').trim()
    // Token undangan divalidasi ulang di server, bukan hanya saat verifikasi.
    const token = String(body?.token ?? '').trim()
    if (!studentId || !candidateNumber || !token) {
      return NextResponse.json({ ok: false, reason: 'invalid' }, { status: 400 })
    }

    const attemptKey = voterAttemptKey(studentId)
    if (await isRateLimited(attemptKey, VOTER_MAX_FAILURES)) {
      return NextResponse.json({ ok: false, reason: TOO_MANY_ATTEMPTS }, { status: 429 })
    }

    const result = await castVote(studentId, candidateNumber, token)
    if (!result.ok) {
      if (result.reason === 'invalid_token' || result.reason === 'not_found') {
        await recordFailure(attemptKey)
      }
      return NextResponse.json(result, { status: 409 })
    }
    await clearFailures(attemptKey)

    // Suara sudah tercatat. Cookie realcount hanya pelengkap: bila gagal dibuat
    // (mis. rahasia belum diisi), pemilih tetap mendapat jawaban sukses.
    try {
      const cookieStore = await cookies()
      cookieStore.set({
        name: VOTER_COOKIE,
        value: signVoterToken(studentId),
        ...voterCookieOptions,
      })
    } catch (cookieError) {
      console.error('POST /api/vote cookie', cookieError)
    }
    return NextResponse.json(result)
  } catch (error) {
    console.error('POST /api/vote', error)
    return NextResponse.json({ ok: false, reason: 'server_error' }, { status: 500 })
  }
}
