import { NextResponse } from 'next/server'
import { getPublicElection, withoutPhotos } from '@/lib/supabase/repository'

export const dynamic = 'force-dynamic'

// ?lite=1 dipakai penyegaran status berkala di halaman pemilih: tanpa foto,
// supaya ratusan siswa tidak mengunduh ulang semua foto setiap 30 detik.
export async function GET(request: Request) {
  try {
    const data = await getPublicElection()
    const lite = new URL(request.url).searchParams.get('lite') === '1'
    return NextResponse.json(lite ? withoutPhotos(data) : data)
  } catch (error) {
    console.error('GET /api/election', error)
    return NextResponse.json({ error: 'Gagal memuat data pemilihan.' }, { status: 500 })
  }
}
