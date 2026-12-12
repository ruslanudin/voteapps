import { NextResponse } from 'next/server'
import { verifyAdminToken } from '@/lib/admin-auth'
import { getTurnout } from '@/lib/supabase/repository'

export const dynamic = 'force-dynamic'

function isAuthorized(request: Request): boolean {
  const auth = request.headers.get('authorization')
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null
  return verifyAdminToken(token)
}

// Pantauan sudah/belum memilih per kelas. Hanya untuk admin.
export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const data = await getTurnout()
    return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('GET /api/admin/turnout', error)
    return NextResponse.json({ error: 'Gagal memuat pantauan pemilih.' }, { status: 500 })
  }
}
