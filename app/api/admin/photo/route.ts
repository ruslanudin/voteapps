import { NextResponse } from 'next/server'
import { verifyAdminToken } from '@/lib/admin-auth'
import {
  isAllowedPhotoType,
  isPhotoKind,
  MAX_PHOTO_BYTES,
  PhotoStorageMissingError,
  storePhoto,
} from '@/lib/supabase/storage'

export const dynamic = 'force-dynamic'

function isAuthorized(request: Request): boolean {
  const auth = request.headers.get('authorization')
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null
  return verifyAdminToken(token)
}

// Admin mengunggah satu foto (sudah dikecilkan & diubah ke WebP di browser).
// Hasilnya alamat publik berkas; alamat itu yang disimpan di database.
export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const kind = request.headers.get('x-photo-kind')
  const contentType = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (!isPhotoKind(kind)) return NextResponse.json({ error: 'Jenis foto tidak dikenal.' }, { status: 400 })
  if (!isAllowedPhotoType(contentType)) {
    return NextResponse.json({ error: 'Format foto harus WEBP, JPG, atau PNG.' }, { status: 415 })
  }
  try {
    const bytes = new Uint8Array(await request.arrayBuffer())
    if (bytes.byteLength === 0) return NextResponse.json({ error: 'Foto kosong.' }, { status: 400 })
    if (bytes.byteLength > MAX_PHOTO_BYTES) {
      return NextResponse.json({ error: 'Ukuran foto setelah dikecilkan masih lebih dari 3 MB.' }, { status: 413 })
    }
    const url = await storePhoto(bytes, contentType, kind)
    return NextResponse.json({ url })
  } catch (error) {
    if (error instanceof PhotoStorageMissingError) {
      return NextResponse.json({ error: error.message, code: 'storage_missing' }, { status: 409 })
    }
    console.error('POST /api/admin/photo', error)
    return NextResponse.json({ error: 'Foto gagal diunggah. Coba lagi.' }, { status: 500 })
  }
}
