// Mengecilkan foto di browser sebelum disimpan, supaya halaman pemilih tetap
// ringan di HP. Hasilnya JPEG dalam bentuk data URL (cara simpan foto yang
// sama seperti sebelumnya).
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024

export async function compressImage(file: File, maxSide: number, quality = 0.82): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('File harus berupa gambar (JPG, PNG, atau WEBP).')
  if (file.size > MAX_SOURCE_BYTES) throw new Error('Ukuran foto maksimal 15 MB.')
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('Foto tidak dapat dibaca.'))
      element.src = url
    })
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
    return canvas.toDataURL('image/jpeg', quality)
  } finally {
    URL.revokeObjectURL(url)
  }
}
