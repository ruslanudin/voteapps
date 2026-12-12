import { ShieldCheck, Vote } from 'lucide-react'

type SiteFooterProps = {
  /** Dipakai di halaman utama: tautan memakai jangkar di halaman yang sama. */
  onHome?: boolean
}

export default function SiteFooter({ onHome = false }: SiteFooterProps) {
  const home = onHome ? '#home' : '/'
  const links = onHome
    ? [{ href: '#pemilihan', label: 'Pemilihan' }, { href: '/hasil', label: 'Hasil' }, { href: '#tentang', label: 'Tentang' }]
    : [{ href: '/', label: 'Pemilihan' }, { href: '/hasil', label: 'Hasil' }, { href: '/#tentang', label: 'Tentang' }]

  return (
    <footer className="site-footer" id={onHome ? 'tentang' : undefined}>
      <div className="site-footer-top">
        <div className="site-footer-intro">
          <a className="brand site-footer-brand" href={home} aria-label="Suara Kita beranda">
            <span className="brand-mark"><Vote size={18} /></span>
            <span>suara<span className="brand-light">kita</span></span>
          </a>
          <p className="site-footer-tagline">Demokrasi dimulai dari suara kita.</p>
        </div>
        <nav className="site-footer-links" aria-label="Tautan footer">
          {links.map((link) => <a key={link.label} href={link.href}>{link.label}</a>)}
        </nav>
      </div>
      <div className="site-footer-bottom">
        <span className="site-footer-copy">© 2026 alsyamsDev Production</span>
        <span className="site-footer-badge"><ShieldCheck size={14} aria-hidden="true" /> Suara rahasia &amp; terenkripsi</span>
      </div>
    </footer>
  )
}
