import type { Metadata } from 'next'
import { CalendarDays, KeyRound, LockKeyhole, MessageCircle, ShieldCheck, Users, Vote } from 'lucide-react'
import SiteFooter from '../site-footer'
import { formatWhatsapp } from '@/lib/election'
import { formatSchedule, parseWibDateTime } from '@/lib/schedule'
import { getPublicSettings } from '@/lib/supabase/repository'
import { themeCss } from '@/lib/theme'

export const metadata: Metadata = { title: 'Tentang SuaraKita — Pemilihan OSIS' }

// Nama sekolah, jadwal, tema, dan kontak panitia diambil dari database saat
// halaman dibuka, jadi perubahan di admin langsung terlihat.
export const dynamic = 'force-dynamic'

const STEPS = [
  { title: 'Siapkan NISN dan token', text: 'Siapkan NISN (atau NIS) dan token 6 karakter yang tercetak di surat undanganmu.' },
  { title: 'Buka surat suara', text: 'Saat pemilihan dibuka, buka halaman Pemilihan, masukkan NISN dan token, lalu tekan Lanjutkan.' },
  { title: 'Pilih paslon', text: 'Surat suara berisi semua paslon langsung terbuka. Ketuk kartu paslon pilihanmu. Visi dan misi bisa dibaca lewat tombol Visi & misi di bawah kartu.' },
  { title: 'Kirim suara', text: 'Tekan Kirim suara, periksa pilihanmu di jendela konfirmasi, lalu tekan Ya, kirim suara. Setiap siswa hanya bisa memilih satu kali.' },
]

export default async function Page() {
  let settings: Awaited<ReturnType<typeof getPublicSettings>> | null = null
  try {
    settings = await getPublicSettings()
  } catch (error) {
    console.error('Halaman tentang: gagal memuat pengaturan pemilihan', error)
  }

  const schedule = settings ? formatSchedule(parseWibDateTime(settings.startDate), parseWibDateTime(settings.endDate)) : ''
  const contactName = settings?.contactName?.trim() ?? ''
  const contactWhatsapp = settings?.contactWhatsapp?.trim() ?? ''

  return (
    <>
      {settings ? <style dangerouslySetInnerHTML={{ __html: themeCss(settings.theme) }} /> : null}
      <main className="election-shell about-page">
        <header className="topbar">
          <a className="brand" href="/" aria-label="Suara Kita beranda"><span className="brand-mark"><Vote size={19} /></span><span>suara<span className="brand-light">kita</span><small>PEMILIHAN OSIS</small></span></a>
          <nav className="top-nav" aria-label="Navigasi utama"><a href="/">Pemilihan</a><a href="/hasil">Hasil</a><a className="active" href="/tentang" aria-current="page">Tentang</a><a href="/admin">Admin</a></nav>
        </header>

        <section className="about-hero">
          {settings?.eventTitle ? <div className="eyebrow">{settings.eventTitle}</div> : null}
          <h1>Tentang <em>SuaraKita</em></h1>
          <p>
            SuaraKita adalah aplikasi pemilihan ketua dan wakil ketua OSIS{settings?.schoolName ? <> {settings.schoolName}</> : null}.
            Siswa memilih secara daring, dan suara dihitung otomatis.
          </p>
          {schedule ? <div className="about-schedule"><CalendarDays size={17} aria-hidden="true" /><span>{schedule}</span></div> : null}
        </section>

        <section className="about-card" aria-labelledby="cara-memilih">
          <div className="about-card-head"><span className="about-icon"><Users size={18} aria-hidden="true" /></span><h2 id="cara-memilih">Cara memilih</h2></div>
          <ol className="about-steps">
            {STEPS.map((step, index) => (
              <li key={step.title}><span className="about-step-number">{index + 1}</span><div><strong>{step.title}</strong><p>{step.text}</p></div></li>
            ))}
          </ol>
          <a className="about-cta" href="/#pemilihan">Ke halaman Pemilihan</a>
        </section>

        <section className="about-card" aria-labelledby="kerahasiaan">
          <div className="about-card-head"><span className="about-icon"><LockKeyhole size={18} aria-hidden="true" /></span><h2 id="kerahasiaan">Kerahasiaan suara</h2></div>
          <ul className="about-points">
            <li><ShieldCheck size={17} aria-hidden="true" /><span>Pilihanmu tidak disimpan bersama nama atau NISN. Sistem hanya mencatat bahwa kamu sudah memilih, dan suara dihitung sebagai jumlah per paslon.</span></li>
            <li><KeyRound size={17} aria-hidden="true" /><span>NISN dan token hanya dipakai untuk memeriksa hak pilih dan tidak ditampilkan ke publik. Jangan bagikan tokenmu kepada orang lain.</span></li>
            <li><LockKeyhole size={17} aria-hidden="true" /><span>Selama pemilihan, realcount hanya bisa dilihat pemilih yang sudah memilih. Hasil final terbuka untuk umum setelah pemilihan ditutup.</span></li>
          </ul>
        </section>

        <section className="about-card" aria-labelledby="kontak">
          <div className="about-card-head"><span className="about-icon"><MessageCircle size={18} aria-hidden="true" /></span><h2 id="kontak">Kontak panitia</h2></div>
          <p className="about-muted">Hubungi panitia bila token undangan hilang, NISN tidak dikenali, atau ada kendala saat memilih.</p>
          {contactWhatsapp ? (
            <div className="about-contact">
              <div><strong>{contactName || 'Panitia pemilihan'}</strong><span>{formatWhatsapp(contactWhatsapp)}</span></div>
              <a className="about-whatsapp" href={`https://wa.me/${contactWhatsapp}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true" /> Chat WhatsApp</a>
            </div>
          ) : (
            <p className="about-contact-empty">{contactName ? <><strong>{contactName}</strong>. </> : null}Untuk sementara, tanyakan langsung kepada panitia pemilihan di sekolah.</p>
          )}
        </section>

        <SiteFooter />
      </main>
    </>
  )
}
