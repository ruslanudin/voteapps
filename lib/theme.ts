import type { ElectionSettings } from '@/lib/election'

// Warna tema yang bisa dipilih admin. Dipakai di server (agar halaman langsung
// tampil dengan warna yang benar) dan di klien (saat admin mengganti tema).
export const THEMES: Record<ElectionSettings['theme'], { primary: string; accent: string; background: string }> = {
  violet: { primary: '#7054e8', accent: '#d2f277', background: '#241d3c' },
  emerald: { primary: '#168664', accent: '#a7e8d1', background: '#123c30' },
  sunset: { primary: '#ed7758', accent: '#ffd166', background: '#5a2b2b' },
  ocean: { primary: '#2683a9', accent: '#77d6dc', background: '#123848' },
  midnight: { primary: '#8b6fcb', accent: '#c4b5fd', background: '#17132b' },
}

export function themeColors(name: ElectionSettings['theme'] | undefined | null) {
  return (name && THEMES[name]) || THEMES.violet
}

// CSS untuk tag <style> yang dirender di server.
export function themeCss(name: ElectionSettings['theme'] | undefined | null): string {
  const theme = themeColors(name)
  return `:root{--app-primary:${theme.primary};--app-accent:${theme.accent};--app-background:${theme.background}}`
}

export function applyTheme(name: ElectionSettings['theme'] | undefined | null): void {
  const theme = themeColors(name)
  document.documentElement.style.setProperty('--app-primary', theme.primary)
  document.documentElement.style.setProperty('--app-accent', theme.accent)
  document.documentElement.style.setProperty('--app-background', theme.background)
}
