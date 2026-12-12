import ResultsPage from './results-page'
import { getPublicSettings } from '@/lib/supabase/repository'
import { themeCss } from '@/lib/theme'

// Nama sekolah, judul acara, dan tema diambil dari database saat halaman
// dibuka, agar tidak sempat tampil data contoh.
export const dynamic = 'force-dynamic'

export default async function Page() {
  let initialSettings: Awaited<ReturnType<typeof getPublicSettings>> | null = null
  try {
    initialSettings = await getPublicSettings()
  } catch (error) {
    console.error('Halaman hasil: gagal memuat pengaturan pemilihan', error)
  }
  return (
    <>
      {initialSettings ? <style dangerouslySetInnerHTML={{ __html: themeCss(initialSettings.theme) }} /> : null}
      <ResultsPage initialSettings={initialSettings} serverNow={Date.now()} />
    </>
  )
}
