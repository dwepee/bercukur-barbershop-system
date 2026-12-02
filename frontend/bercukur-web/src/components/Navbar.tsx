import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'
import type { PanelId } from '../data/barbershopData'

interface NavbarProps {
  activePanel: PanelId | null
  onSelectPanel: (panel: PanelId | null) => void
}

const PRIMARY_NAV_ITEMS: { id: PanelId; label: string }[] = [
  { id: 'services', label: 'Layanan' },
  { id: 'barbers', label: 'Kapster' },
  { id: 'schedule', label: 'Jadwal' },
  { id: 'track', label: 'Lacak' },
]

export function Navbar({ activePanel, onSelectPanel }: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    if (!mobileMenuOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileMenuOpen])

  const handleNavigate = (panel: PanelId | null) => {
    setMobileMenuOpen(false)
    onSelectPanel(panel)
  }

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-20 border-b border-white/10 bg-[#050505]/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 md:h-[70px] max-w-7xl items-center justify-between px-5 md:px-10">
          {/* Kiri: Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleNavigate(null)}
            className="font-display inline-flex items-center gap-1.5 text-lg md:text-xl font-medium tracking-[-0.03em] text-white hover:opacity-85 transition-opacity"
            aria-label="berCukur — Kembali ke beranda"
          >
            <span>berCukur®</span>
            <span className="text-white/75 text-base leading-none" aria-hidden="true">
              ✺
            </span>
          </button>

          {/* Tengah (Desktop): Navigasi Pelanggan */}
          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-7">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const isActive = activePanel === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`text-sm transition-colors ${
                    isActive
                      ? 'text-white font-medium'
                      : 'text-[#D7E2EA]/70 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}

            <button
              type="button"
              onClick={() => handleNavigate('simulator')}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                activePanel === 'simulator'
                  ? 'border-white/45 bg-white/10 text-white'
                  : 'border-white/15 text-[#D7E2EA]/75 hover:border-white/35 hover:text-white'
              }`}
            >
              Style Guide
            </button>
          </nav>

          {/* Kanan (Desktop): CTA Booking + Akses Sekunder Portal Tim */}
          <div className="hidden md:flex items-center gap-6">
            <button
              type="button"
              onClick={() => handleNavigate('booking')}
              className="text-sm font-medium text-white underline underline-offset-4 decoration-white/60 hover:decoration-white transition-colors"
            >
              Booking sekarang
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('staff-login')}
              className="text-xs text-[#D7E2EA]/40 hover:text-[#D7E2EA]/80 transition-colors"
            >
              Portal Tim
            </button>
          </div>

          {/* Mobile Menu Trigger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-white hover:border-white/35 transition-colors"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Full-Screen Overlay (z-[9]) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-[9] flex flex-col justify-between bg-[rgba(10,10,10,0.95)] backdrop-blur-xl px-6 pt-24 pb-8 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu mobile"
        >
          <nav className="flex flex-col gap-5">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const isActive = activePanel === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`font-display text-left text-2xl tracking-[-0.02em] transition-colors ${
                    isActive ? 'text-white' : 'text-[#D7E2EA]/75 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}

            <button
              type="button"
              onClick={() => handleNavigate('simulator')}
              className={`font-display text-left text-2xl tracking-[-0.02em] transition-colors ${
                activePanel === 'simulator'
                  ? 'text-white'
                  : 'text-[#D7E2EA]/75 hover:text-white'
              }`}
            >
              Style Guide
            </button>

            <div className="pt-4">
              <button
                type="button"
                onClick={() => handleNavigate('booking')}
                className="w-full rounded-full bg-white px-5 py-3 text-sm font-medium text-[#050505] hover:bg-white/90 transition-colors"
              >
                Booking sekarang
              </button>
            </div>
          </nav>

          <div className="border-t border-white/12 pt-4 flex items-center justify-between text-xs text-[#D7E2EA]/45">
            <span className="tabular-nums">10:00–20:00 WIB</span>
            <button
              type="button"
              onClick={() => handleNavigate('staff-login')}
              className="underline underline-offset-4 decoration-white/25 hover:text-white/80 transition-colors"
            >
              Portal Tim
            </button>
          </div>
        </div>
      )}
    </>
  )
}
