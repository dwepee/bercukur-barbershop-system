import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Sparkles } from 'lucide-react'
import { BarberCharacterCanvas } from './components/BarberCharacterCanvas'
import { BookingPanels } from './components/BookingPanels'
import { Navbar } from './components/Navbar'
import { StaffLoginModal } from './components/StaffLoginModal'
import { StaffWorkspace } from './components/StaffWorkspace'
import { StyleSimulatorPanel } from './components/StyleSimulatorPanel'
import {
  CONTACT_EMAIL,
  type BookingPrefill,
  type PanelId,
  type StaffLoginResponse,
} from './data/barbershopData'
import { useTypewriter } from './hooks/useTypewriter'

const HERO_HEADLINE = 'Pilih kapster, kunci jadwalmu. Tanpa buat akun.'
const STAFF_SESSION_KEY = 'bercukur_staff_session_v1'

function loadStoredStaffSession(): StaffLoginResponse | null {
  try {
    const raw = window.sessionStorage.getItem(STAFF_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StaffLoginResponse
    if (parsed?.token && parsed?.user?.role) return parsed
  } catch {
    // Abaikan bila sessionStorage tidak tersedia
  }
  return null
}

export function App() {
  const heroSectionRef = useRef<HTMLElement | null>(null)
  const [activePanel, setActivePanel] = useState<PanelId | null>(null)
  const [staffSession, setStaffSession] = useState<StaffLoginResponse | null>(() =>
    loadStoredStaffSession(),
  )
  const [bookingPrefill, setBookingPrefill] = useState<BookingPrefill>({})
  const [trackCodePrefill, setTrackCodePrefill] = useState('')
  const [trackPhonePrefill, setTrackPhonePrefill] = useState('')
  const [emailCopied, setEmailCopied] = useState(false)

  const { displayedText, isComplete } = useTypewriter(HERO_HEADLINE, {
    speedMs: 28,
    startDelayMs: 180,
  })

  useEffect(() => {
    if (!activePanel) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePanel(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activePanel])

  const handleCopyContactEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL)
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = CONTACT_EMAIL
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }
    setEmailCopied(true)
    window.setTimeout(() => setEmailCopied(false), 2000)
  }

  const handlePrefillBooking = (
    next: BookingPrefill,
    targetPanel: 'booking' | 'schedule' = 'booking',
  ) => {
    setBookingPrefill((prev) => ({ ...prev, ...next }))
    setActivePanel(targetPanel)
  }

  const handleOpenTrackWithCode = (code: string, phone = '') => {
    setTrackCodePrefill(code)
    setTrackPhonePrefill(phone)
    setActivePanel('track')
  }

  const handleBookFromSimulator = (suggestedStyleNote?: string) => {
    if (suggestedStyleNote) {
      setBookingPrefill((prev) => ({ ...prev, customerNotes: suggestedStyleNote }))
    }
    setActivePanel('booking')
  }

  const publicBookingPanel =
    activePanel === 'services' ||
    activePanel === 'barbers' ||
    activePanel === 'schedule' ||
    activePanel === 'booking' ||
    activePanel === 'track'
      ? activePanel
      : null

  const handleStaffAuthenticated = (session: StaffLoginResponse) => {
    try {
      window.sessionStorage.setItem(STAFF_SESSION_KEY, JSON.stringify(session))
    } catch {
      // Abaikan quota/private mode error
    }
    setActivePanel(null)
    setStaffSession(session)
  }

  const handleStaffLogout = () => {
    try {
      window.sessionStorage.removeItem(STAFF_SESSION_KEY)
    } catch {
      // Abaikan error storage
    }
    setStaffSession(null)
  }

  if (staffSession) {
    return (
      <StaffWorkspace
        session={staffSession}
        onLogout={handleStaffLogout}
      />
    )
  }

  return (
    <div className="relative min-h-[100svh] w-full bg-[#050505] text-white overflow-x-hidden flex flex-col">
      <Navbar activePanel={activePanel} onSelectPanel={setActivePanel} />

      <main
        ref={heroSectionRef}
        className="relative z-10 flex flex-1 flex-col justify-between px-5 pt-22 pb-6 md:px-10 md:pt-28 md:pb-8 mx-auto w-full max-w-7xl"
      >
        <div className="my-auto grid grid-cols-1 lg:grid-cols-12 items-center gap-6 lg:gap-8 py-4 md:py-6">
          {/* Left Column: Editorial Headline & Action Pills */}
          <div className="relative z-10 lg:col-span-7 max-w-2xl">
            {/* 1 Baris Intro Pendek */}
            <p className="text-xs sm:text-sm tracking-[0.02em] text-[#D7E2EA]/70">
              berCukur® · Reservasi &amp; Manajemen Barbershop
            </p>

            {/* 1 Headline Utama (Typewriter) */}
            <h1
              className="mt-4 md:mt-5 font-display text-[2.2rem] leading-[1.08] sm:text-5xl md:text-[3.5rem] lg:text-[3.75rem] md:leading-[1.05] font-medium tracking-[-0.025em] text-white min-h-[3.2em] sm:min-h-[2.3em]"
              aria-label={HERO_HEADLINE}
            >
              <span>{displayedText}</span>
              {!isComplete && (
                <span
                  className="typewriter-cursor ml-1 inline-block h-[0.86em] w-[2px] align-[-0.08em] bg-white/80"
                  aria-hidden="true"
                />
              )}
            </h1>

            {/* Action Pills Ringkas */}
            <div className="mt-7 md:mt-9 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActivePanel('booking')}
                  className="rounded-full bg-white px-5 py-2.5 md:px-6 md:py-3 text-xs sm:text-sm font-medium text-[#050505] hover:bg-white/90 active:scale-[0.99] transition-all"
                >
                  Ajukan booking
                </button>

                <button
                  type="button"
                  onClick={() => setActivePanel('schedule')}
                  className="rounded-full bg-white px-5 py-2.5 md:px-6 md:py-3 text-xs sm:text-sm font-medium text-[#050505] hover:bg-white/90 active:scale-[0.99] transition-all"
                >
                  Cek jadwal
                </button>

                <button
                  type="button"
                  onClick={() => setActivePanel('track')}
                  className="rounded-full bg-white px-5 py-2.5 md:px-6 md:py-3 text-xs sm:text-sm font-medium text-[#050505] hover:bg-white/90 active:scale-[0.99] transition-all"
                >
                  Lacak booking
                </button>

                <button
                  type="button"
                  onClick={() => setActivePanel('services')}
                  className="rounded-full bg-white px-5 py-2.5 md:px-6 md:py-3 text-xs sm:text-sm font-medium text-[#050505] hover:bg-white/90 active:scale-[0.99] transition-all"
                >
                  Layanan
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => setActivePanel('simulator')}
                  className="inline-flex items-center gap-2 rounded-full border border-white/22 bg-[rgba(10,10,10,0.65)] backdrop-blur-md px-5 py-2.5 text-xs sm:text-sm text-white/90 hover:border-white/55 hover:bg-white/[0.06] transition-all"
                >
                  <Sparkles className="h-3.5 w-3.5 text-white/75" />
                  <span>Style Simulator</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyContactEmail}
                  className="inline-flex items-center gap-2 rounded-full border border-white/16 bg-[rgba(10,10,10,0.65)] backdrop-blur-md px-5 py-2.5 text-xs sm:text-sm text-[#D7E2EA]/80 hover:border-white/45 hover:text-white transition-all"
                >
                  {emailCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-white">Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-white/55" />
                      <span>{CONTACT_EMAIL}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Barber Character Image */}
          <div className="lg:col-span-5 relative z-0">
            <BarberCharacterCanvas
              heroRef={heroSectionRef}
              isBlurred={activePanel !== null}
            />
          </div>
        </div>

        <footer className="relative z-10 flex items-center justify-between gap-4 border-t border-white/10 pt-4 text-[11px] sm:text-xs text-[#D7E2EA]/50">
          <span className="tabular-nums">09:00–20:00 WIB</span>

          <button
            type="button"
            onClick={() => setActivePanel('staff-login')}
            className="text-[#D7E2EA]/40 hover:text-[#D7E2EA]/85 transition-colors"
          >
            Portal Tim
          </button>
        </footer>
      </main>

      <BookingPanels
        activePanel={publicBookingPanel}
        prefill={bookingPrefill}
        initialTrackCode={trackCodePrefill}
        initialTrackPhone={trackPhonePrefill}
        onClose={() => setActivePanel(null)}
        onPrefillBooking={handlePrefillBooking}
        onOpenTrackWithCode={handleOpenTrackWithCode}
      />

      <StyleSimulatorPanel
        isOpen={activePanel === 'simulator'}
        onClose={() => setActivePanel(null)}
        onBookNow={handleBookFromSimulator}
      />

      <StaffLoginModal
        isOpen={activePanel === 'staff-login'}
        onClose={() => setActivePanel(null)}
        onAuthenticated={handleStaffAuthenticated}
      />
    </div>
  )
}

export default App
