import { getSupabaseAdmin } from './server'

// Foto disimpan sebagai berkas di Supabase Storage (bucket publik "foto");
// database hanya menyimpan alamatnya. Nama berkas selalu baru, jadi berkas
// boleh disimpan lama di cache browser/CDN (1 tahun).
export const PHOTO_BUCKET = 'foto'
export const PHOTO_KINDS = ['header', 'paslon', 'ketua', 'wakil'] as const
export type StoredPhotoKind = (typeof PHOTO_KINDS)[number]
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024
const CONTENT_TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' }

export const STORAGE_SQL_MESSAGE =
  'Tempat penyimpanan foto belum dibuat. Jalankan supabase/foto-storage.sql di Supabase SQL Editor agar foto dimuat cepat.'

export class PhotoStorageMissingError extends Error {
  constructor() {
    super(STORAGE_SQL_MESSAGE)
  }
}

export function isPhotoKind(value: string | null): value is StoredPhotoKind {
  return PHOTO_KINDS.includes(value as StoredPhotoKind)
}

export function isAllowedPhotoType(type: string): boolean {
  return type in CONTENT_TYPES
}

export async function storePhoto(bytes: Uint8Array, contentType: string, kind: StoredPhotoKind): Promise<string> {
  const extension = CONTENT_TYPES[contentType]
  if (!extension) throw new Error('Format foto tidak didukung.')
  if (bytes.byteLength > MAX_PHOTO_BYTES) throw new Error('Ukuran foto terlalu besar.')
  const db = getSupabaseAdmin()
  const path = `${kind}/${Date.now()}-${crypto.randomUUID()}.${extension}`
  const { error } = await db.storage
    .from(PHOTO_BUCKET)
    .upload(path, bytes, { contentType, cacheControl: '31536000', upsert: false })
  if (error) {
    if (/bucket not found/i.test(error.message)) throw new PhotoStorageMissingError()
    throw new Error(`Foto gagal diunggah: ${error.message}`)
  }
  return db.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl
}

/**
 * Memindahkan foto lama (data URL base64) ke penyimpanan berkas. Nilai lain
 * dikembalikan apa adanya. Bila penyimpanan belum dibuat, foto tetap
 * disimpan seperti sebelumnya agar penyimpanan admin tidak gagal.
 */
export async function moveInlinePhoto(value: string | undefined, kind: StoredPhotoKind): Promise<string | undefined> {
  if (!value || !value.startsWith('data:image/')) return value
  const match = /^data:(image\/[a-z+.-]+);base64,(.+)$/i.exec(value)
  if (!match) return value
  const contentType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase()
  if (!isAllowedPhotoType(contentType)) return value
  try {
    return await storePhoto(Buffer.from(match[2], 'base64'), contentType, kind)
  } catch (error) {
    if (error instanceof PhotoStorageMissingError) return value
    throw error
  }
}
