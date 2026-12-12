import VotingPage from './voting-page'
import { getPublicElection } from '@/lib/supabase/repository'
import { themeCss } from '@/lib/theme'

// Data paslon dan tema diambil dari database setiap kali halaman dibuka, jadi
// halaman langsung tampil dengan data asli, bukan data contoh.
export const dynamic = 'force-dynamic'

export default async function Page() {
  let initialElection: Awaited<ReturnType<typeof getPublicElection>> | null = null
  try {
    initialElection = await getPublicElection()
  } catch (error) {
    console.error('Halaman pemilih: gagal memuat data pemilihan', error)
  }
  return (
    <>
      {initialElection ? <style dangerouslySetInnerHTML={{ __html: themeCss(initialElection.settings.theme) }} /> : null}
      <VotingPage initialElection={initialElection} serverNow={Date.now()} />
    </>
  )
}
