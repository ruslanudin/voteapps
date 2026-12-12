import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans, Space_Grotesk } from 'next/font/google'
import './globals.css'
import PwaRegister from './pwa-register'

// Font dipasang sendiri oleh Next.js (tanpa memanggil Google saat halaman
// dibuka) dan ukurannya disesuaikan sehingga teks tidak bergeser saat font dimuat.
const bodyFont = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-body',
})

const headingFont = Space_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-heading',
})

const SHARE_TITLE = 'Pemilihan Ketua & Wakil Ketua OSIS SRMP Soreang 2026'
const SHARE_DESCRIPTION =
  'Pilih pasangan calon Ketua dan Wakil Ketua OSIS SRMP Soreang pada Senin, 14 Desember 2026. Aman, rahasia, dan hasilnya transparan.'

export const metadata: Metadata = {
  // Alamat utama situs, agar gambar pratinjau di WhatsApp dan media sosial
  // memakai alamat lengkap.
  metadataBase: new URL('https://voteapps.vercel.app'),
  title: 'SuaraKita — Pemilihan OSIS',
  description: 'Portal pemilihan Ketua dan Wakil Ketua OSIS yang aman, transparan, dan mudah digunakan.',
  // Tampilan saat tautan dibagikan (WhatsApp, Telegram, Facebook, X, dll.).
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'SuaraKita',
    locale: 'id_ID',
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    images: [
      {
        url: '/og.jpg',
        width: 1200,
        height: 630,
        type: 'image/jpeg',
        alt: 'SuaraKita: Pemilihan Ketua dan Wakil Ketua OSIS SRMP Soreang 2026, Senin 14 Desember 2026',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    images: ['/og.jpg'],
  },
  generator: 'v0.app',
  // Ikon tab: kotak suara dengan surat suara bercentang, warna tema Sunset
  // (marun, emas, oranye). favicon.ico untuk browser lama, icon.svg tajam di
  // semua ukuran, apple-icon untuk layar utama iPhone/iPad.
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
      { url: '/icon-32x32.png', type: 'image/png', sizes: '32x32' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: { url: '/apple-icon.png', sizes: '180x180' },
  },
  // Saat dipasang di iPhone/iPad dari Safari (Bagikan > Tambah ke Layar Utama).
  appleWebApp: {
    capable: true,
    title: 'SuaraKita',
    statusBarStyle: 'default',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#f8f7fc',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="id" className={`${bodyFont.variable} ${headingFont.variable}`}>
      <body className="antialiased">
        {children}
        <PwaRegister />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
