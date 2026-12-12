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

export const metadata: Metadata = {
  title: 'SuaraKita — Pemilihan OSIS',
  description: 'Portal pemilihan Ketua dan Wakil Ketua OSIS yang aman, transparan, dan mudah digunakan.',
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
