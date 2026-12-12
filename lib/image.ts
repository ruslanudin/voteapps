// Mengecilkan foto di browser sebelum diunggah: diperkecil sesuai ukuran
// tampilnya lalu diubah ke WebP (JPEG bila browser belum bisa membuat WebP).
// Hasilnya berupa berkas, bukan teks base64, supaya halaman pemilih ringan.
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024

// Sisi terpanjang foto (piksel) untuk setiap jenis foto.
export const PHOTO_SIZES = { header: 1600, paslon: 800, ketua: 400, wakil: 400 } as const
export type PhotoKind = keyof typeof PHOTO_SIZES

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const element = new Image()
    element.onload = () => resolve(element)
    element.onerror = () => reject(new Error('Foto tidak dapat dibaca.'))
    element.src = src
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** Foto dari berkas yang dipilih admin, atau dari data URL lama di database. */
export async function compressImage(source: File | string, maxSide: number, quality = 0.8): Promise<Blob> {
  if (typeof source !== 'string') {
    if (!source.type.startsWith('image/')) throw new Error('File harus berupa gambar (JPG, PNG, atau WEBP).')
    if (source.size > MAX_SOURCE_BYTES) throw new Error('Ukuran foto maksimal 15 MB.')
  }
  const url = typeof source === 'string' ? source : URL.createObjectURL(source)
  try {
    const image = await loadImage(url)
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
    const width = Math.max(1, Math.round(image.naturalWidth * scale))
    const height = Math.max(1, Math.round(image.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Foto tidak dapat diproses di browser ini.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.drawImage(image, 0, 0, width, height)
    // Browser lama yang tidak bisa membuat WebP mengembalikan PNG: pakai JPEG.
    const webp = await canvasToBlob(canvas, 'image/webp', quality)
    if (webp && webp.type === 'image/webp') return webp
    const jpeg = await canvasToBlob(canvas, 'image/jpeg', quality)
    if (!jpeg) throw new Error('Foto tidak dapat diproses di browser ini.')
    return jpeg
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(url)
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Foto tidak dapat dibaca.'))
    reader.readAsDataURL(blob)
  })
}

export class PhotoStorageMissingError extends Error {}

/**
 * Mengunggah foto ke penyimpanan berkas dan mengembalikan alamat publiknya.
 * Bila tempat penyimpanan belum dibuat di Supabase, melempar
 * PhotoStorageMissingError agar admin tetap bisa memakai cara lama.
 */
export async function uploadPhoto(blob: Blob, kind: PhotoKind, token: string | null): Promise<string> {
  const response = await fetch('/api/admin/photo', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': blob.type, 'X-Photo-Kind': kind },
    body: blob,
  })
  const json = (await response.json().catch(() => ({}))) as { url?: string; error?: string; code?: string }
  if (response.status === 409 && json.code === 'storage_missing') throw new PhotoStorageMissingError(json.error)
  if (!response.ok || !json.url) throw new Error(json.error || 'Foto gagal diunggah. Coba lagi.')
  return json.url
}

/** Foto lama yang masih tersimpan sebagai teks base64 di database. */
export function isInlinePhoto(value: string | undefined | null): value is string {
  return typeof value === 'string' && value.startsWith('data:image/')
}
