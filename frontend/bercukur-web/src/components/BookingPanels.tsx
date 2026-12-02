import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  FileUp,
  Loader2,
  QrCode,
  Scissors,
  Search,
  User,
  X,
  XCircle,
} from 'lucide-react'
import {
  BARBER_STATUS_META,
  BOOKING_PIPELINE_STEPS,
  canUploadDPProof,
  formatDisplayDate,
  formatRupiah,
  getDPRemainingSeconds,
  getTodayDateString,
  isBarberBookable,
  isBookingExpired,
  type BarberProfile,
  type BarberSchedule,
  type BookingPrefill,
  type BookingRecord,
  type ServiceItem,
} from '../data/barbershopData'
import { apiClient, ApiClientError, IS_MOCK_MODE } from '../services/apiClient'
import { BookingStepper } from './BookingStepper'

type PublicBookingPanelId = 'services' | 'barbers' | 'schedule' | 'booking' | 'track'

interface BookingPanelsProps {
  activePanel: PublicBookingPanelId | null
  prefill: BookingPrefill
  initialTrackCode: string
  initialTrackPhone?: string
  onClose: () => void
  onPrefillBooking: (next: BookingPrefill, targetPanel?: 'booking' | 'schedule') => void
  onOpenTrackWithCode: (code: string, phone?: string) => void
}

const PANEL_HEADERS: Record<PublicBookingPanelId, { title: string; subtitle: string }> = {
  services: {
    title: 'Katalog Layanan',
    subtitle: 'Harga terkunci · DP 50% setelah ACC.',
  },
  barbers: {
    title: 'Kapster',
    subtitle: 'Status ketersediaan studio saat ini.',
  },
  schedule: {
    title: 'Cek Jadwal',
    subtitle: 'Slot 09:00–20:00 WIB · Klik slot kosong.',
  },
  booking: {
    title: 'Ajukan Booking',
    subtitle: 'Tanpa buat akun · Kunci harga & slot.',
  },
  track: {
    title: 'Lacak Booking',
    subtitle: 'Pantau status & unggah bukti DP QRIS.',
  },
}

const DEMO_TRACK_CODES = ['BCK-2041', 'BCK-2042', 'BCK-2043'] as const

function formatCountdown(expiresAt: string | null | undefined, nowMs: number): string | null {
  if (!expiresAt) return null
  const remaining = getDPRemainingSeconds(expiresAt, nowMs)
  const mins = Math.floor(remaining / 60)
  const secs = remaining % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function BookingPanels({
  activePanel,
  prefill,
  initialTrackCode,
  initialTrackPhone = '',
  onClose,
  onPrefillBooking,
  onOpenTrackWithCode,
}: BookingPanelsProps) {
  const [services, setServices] = useState<ServiceItem[]>([])
  const [barbers, setBarbers] = useState<BarberProfile[]>([])
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [catalogReloadTick, setCatalogReloadTick] = useState(0)
  const [loadedCatalogTick, setLoadedCatalogTick] = useState(-1)
  const [scheduleReloadTick, setScheduleReloadTick] = useState(0)

  // Schedule panel state
  const [scheduleBarberId, setScheduleBarberId] = useState<string>('')
  const [scheduleDate, setScheduleDate] = useState<string>(getTodayDateString())
  const [scheduleData, setScheduleData] = useState<BarberSchedule | null>(null)
  const [scheduleError, setScheduleError] = useState<string | null>(null)

  // Booking stepper session key (reset hanya saat panel booking dibuka ulang)
  const [bookingSessionKey, setBookingSessionKey] = useState(0)

  // Track panel state
  const [trackInput, setTrackInput] = useState('')
  const [trackPhoneInput, setTrackPhoneInput] = useState('')
  const [trackedBooking, setTrackedBooking] = useState<BookingRecord | null>(null)
  const [trackLoading, setTrackLoading] = useState(false)
  const [trackError, setTrackError] = useState<string | null>(null)
  const [selectedProofFile, setSelectedProofFile] = useState<File | null>(null)
  const [uploadingProof, setUploadingProof] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // Sync prop transitions during render
  const [prevPrefill, setPrevPrefill] = useState<BookingPrefill>(prefill)
  const [prevActivePanel, setPrevActivePanel] = useState<PublicBookingPanelId | null>(activePanel)
  const [prevInitialTrackCode, setPrevInitialTrackCode] = useState(initialTrackCode)
  const [prevInitialTrackPhone, setPrevInitialTrackPhone] = useState(initialTrackPhone)

  if (prefill !== prevPrefill || activePanel !== prevActivePanel) {
    setPrevPrefill(prefill)
    setPrevActivePanel(activePanel)
    if (prefill !== prevPrefill) {
      if (prefill.barberId) {
        setScheduleBarberId(prefill.barberId)
      }
      if (prefill.bookingDate) {
        setScheduleDate(prefill.bookingDate)
      }
    }
    if (activePanel === 'booking' && prevActivePanel !== 'booking') {
      setBookingSessionKey((k) => k + 1)
    }
  }

  if (
    activePanel === 'track' &&
    initialTrackCode &&
    (initialTrackCode !== prevInitialTrackCode || initialTrackPhone !== prevInitialTrackPhone)
  ) {
    setPrevInitialTrackCode(initialTrackCode)
    setPrevInitialTrackPhone(initialTrackPhone)
    setTrackInput(initialTrackCode)
    if (initialTrackPhone) setTrackPhoneInput(initialTrackPhone)
  }

  const todayStr = getTodayDateString()

  const catalogLoading = Boolean(
    activePanel && loadedCatalogTick !== catalogReloadTick && !catalogError,
  )

  const scheduleLoading = Boolean(
    activePanel === 'schedule' &&
      scheduleBarberId &&
      scheduleDate &&
      !scheduleError &&
      (scheduleData?.barberId !== scheduleBarberId || scheduleData?.date !== scheduleDate),
  )

  // Load services & barbers once (atau saat retry)
  useEffect(() => {
    if (!activePanel) return
    if (loadedCatalogTick === catalogReloadTick) return

    let cancelled = false

    Promise.all([apiClient.getServices(), apiClient.getBarbers()])
      .then(([svcList, brbList]) => {
        if (cancelled) return
        setCatalogError(null)
        setServices(svcList)
        setBarbers(brbList)
        setLoadedCatalogTick(catalogReloadTick)
        setScheduleBarberId((prev) => prev || brbList[0]?.id || '')
      })
      .catch((err) => {
        if (cancelled) return
        setCatalogError(
          err instanceof ApiClientError ? err.message : 'Gagal memuat data layanan.',
        )
      })

    return () => {
      cancelled = true
    }
  }, [activePanel, loadedCatalogTick, catalogReloadTick])

  // Load schedule when schedule panel active
  useEffect(() => {
    if (activePanel !== 'schedule' || !scheduleBarberId || !scheduleDate) return
    let cancelled = false

    apiClient
      .getBarberSchedule(scheduleBarberId, scheduleDate)
      .then((res) => {
        if (!cancelled) {
          setScheduleError(null)
          setScheduleData(res)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setScheduleError(
            err instanceof ApiClientError ? err.message : 'Gagal memuat jadwal.',
          )
        }
      })

    return () => {
      cancelled = true
    }
  }, [activePanel, scheduleBarberId, scheduleDate, scheduleReloadTick])

  const executeTrackSearch = useCallback(async (codeToSearch: string, phoneToSearch = '') => {
    const clean = codeToSearch.trim().toUpperCase()
    if (!clean) {
      setTrackError('Masukkan kode booking.')
      return
    }
    setTrackLoading(true)
    setTrackError(null)
    setUploadError(null)
    setSelectedProofFile(null)

    try {
      const record = await apiClient.trackBooking(clean, phoneToSearch)
      setTrackedBooking(record)
    } catch (err) {
      setTrackedBooking(null)
      setTrackError(err instanceof ApiClientError ? err.message : 'Booking tidak ditemukan.')
    } finally {
      setTrackLoading(false)
    }
  }, [])

  // Auto-search when track panel opens with an initial booking code
  useEffect(() => {
    if (activePanel !== 'track' || !initialTrackCode) return
    if (!IS_MOCK_MODE && !initialTrackPhone) return
    let cancelled = false

    apiClient
      .trackBooking(initialTrackCode, initialTrackPhone)
      .then((record) => {
        if (!cancelled) {
          setTrackError(null)
          setUploadError(null)
          setSelectedProofFile(null)
          setTrackedBooking(record)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTrackedBooking(null)
          setTrackError(err instanceof ApiClientError ? err.message : 'Booking tidak ditemukan.')
        }
      })

    return () => {
      cancelled = true
    }
  }, [activePanel, initialTrackCode, initialTrackPhone])

  // 1-second timer for 60-minute DP countdown
  useEffect(() => {
    if (activePanel !== 'track' || trackedBooking?.status !== 'awaiting_dp') return
    const interval = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(interval)
  }, [activePanel, trackedBooking?.status])

  if (!activePanel) return null

  const header = PANEL_HEADERS[activePanel]
  const isBookingPanel = activePanel === 'booking'

  const handleTrackSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    void executeTrackSearch(trackInput, trackPhoneInput)
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setUploadError(null)
    setSelectedProofFile(e.target.files?.[0] ?? null)
  }

  const handleUploadDPProof = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!trackedBooking || !selectedProofFile) {
      setUploadError(
        IS_MOCK_MODE
          ? 'Pilih file bukti transfer (JPG, PNG, WEBP, atau PDF).'
          : 'Pilih file bukti transfer (JPG, PNG, atau WEBP).',
      )
      return
    }

    setUploadingProof(true)
    setUploadError(null)

    try {
      const updated = await apiClient.uploadDPProof(
        trackedBooking.id,
        selectedProofFile,
      )
      setTrackedBooking(updated)
      setSelectedProofFile(null)
    } catch (err) {
      setUploadError(err instanceof ApiClientError ? err.message : 'Gagal mengunggah bukti DP.')
    } finally {
      setUploadingProof(false)
    }
  }

  const trackedExpired = trackedBooking ? isBookingExpired(trackedBooking, nowMs) : false
  const effectiveTrackedStatus =
    trackedBooking && trackedExpired && trackedBooking.status === 'awaiting_dp'
      ? 'expired'
      : trackedBooking?.status
  const activeStepIndex = effectiveTrackedStatus
    ? BOOKING_PIPELINE_STEPS.findIndex((step) => step.status === effectiveTrackedStatus)
    : -1
  const countdownText = trackedBooking
    ? formatCountdown(trackedBooking.dpExpiresAt, nowMs)
    : null

  return (
    <div
      className="fixed inset-0 z-30 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-panel-title"
      onClick={onClose}
    >
      <div
        className={`animate-panel-enter relative w-full ${
          isBookingPanel
            ? 'max-w-4xl rounded-none'
            : 'max-w-3xl rounded-t-2xl md:rounded-2xl'
        } max-h-[92svh] md:max-h-[88svh] border border-white/12 bg-[rgba(10,10,10,0.88)] backdrop-blur-xl flex flex-col overflow-hidden text-white shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Drawer Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/12 px-5 py-4 md:px-6 md:py-4 shrink-0">
          <div>
            <h2 id="booking-panel-title" className="text-lg md:text-xl font-medium text-white">
              {header.title}
            </h2>
            <p className="mt-0.5 text-xs text-[#D7E2EA]/65">{header.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel"
            className={`inline-flex h-8 w-8 items-center justify-center ${
              isBookingPanel ? 'rounded-none' : 'rounded-full'
            } border border-white/15 text-white/75 hover:border-white/40 hover:text-white transition-colors shrink-0`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="panel-scroll overflow-y-auto px-5 py-5 md:px-6 md:py-5">
          {catalogError && activePanel !== 'track' && (
            <div
              className={`mb-4 ${
                isBookingPanel ? 'rounded-none' : 'rounded-xl'
              } border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 flex items-center justify-between gap-2`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{catalogError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCatalogError(null)
                  setCatalogReloadTick((t) => t + 1)
                }}
                className={`${
                  isBookingPanel ? 'rounded-none' : 'rounded-full'
                } border border-red-300/40 px-2.5 py-1 text-[11px] text-red-100 hover:border-red-200 shrink-0`}
              >
                Coba lagi
              </button>
            </div>
          )}

          {/* ================= 1. SERVICES ================= */}
          {activePanel === 'services' && (
            <div className="space-y-2.5">
              {catalogLoading ? (
                <div className="flex items-center justify-center py-10 text-xs text-[#D7E2EA]/65 gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memuat layanan...</span>
                </div>
              ) : services.length === 0 ? (
                <div className="rounded-xl border border-white/12 bg-white/[0.02] px-4 py-8 text-center text-xs text-[#D7E2EA]/60">
                  Belum ada layanan aktif.
                </div>
              ) : (
                services.map((service) => (
                  <div
                    key={service.id}
                    className="rounded-xl border border-white/12 bg-white/[0.02] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-white/25 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm md:text-base font-medium text-white truncate">
                          {service.name}
                        </h3>
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/12 px-2 py-0.5 text-[11px] text-[#D7E2EA]/70 tabular-nums shrink-0">
                          <Clock className="h-3 w-3" />
                          {service.durationMinutes} mnt
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#D7E2EA]/65 truncate">{service.summary}</p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 border-t sm:border-t-0 border-white/10 pt-2.5 sm:pt-0">
                      <div className="sm:text-right">
                        <div className="text-sm md:text-base font-medium tabular-nums text-white">
                          {formatRupiah(service.price)}
                        </div>
                        <div className="text-[11px] text-[#D7E2EA]/60 tabular-nums">
                          DP 50% {formatRupiah(service.dpAmount)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onPrefillBooking({ serviceId: service.id }, 'booking')}
                        className="rounded-full bg-white px-4 py-1.5 text-xs font-medium text-[#050505] hover:bg-white/90 transition-colors"
                      >
                        Pilih
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ================= 2. BARBERS ================= */}
          {activePanel === 'barbers' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {catalogLoading ? (
                <div className="col-span-full flex items-center justify-center py-10 text-xs text-[#D7E2EA]/65 gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memuat kapster...</span>
                </div>
              ) : barbers.length === 0 ? (
                <div className="col-span-full rounded-xl border border-white/12 bg-white/[0.02] px-4 py-8 text-center text-xs text-[#D7E2EA]/60">
                  Belum ada kapster terdaftar.
                </div>
              ) : (
                barbers.map((barber) => {
                  const meta = BARBER_STATUS_META[barber.status]
                  const bookable = isBarberBookable(barber)

                  return (
                    <div
                      key={barber.id}
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-4 transition-colors ${
                        bookable
                          ? 'border-white/12 bg-white/[0.02] hover:border-white/25'
                          : 'border-white/8 bg-white/[0.01] opacity-65'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-medium text-white">{barber.name}</h3>
                            <p className="text-xs text-[#D7E2EA]/65 tabular-nums">
                              {barber.role} · {barber.experienceYears} thn
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium shrink-0 ${meta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs text-[#D7E2EA]/75">
                          <Scissors className="h-3.5 w-3.5 shrink-0 text-white/50" />
                          <span>{barber.specialty}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-3 border-t border-white/10">
                        <button
                          type="button"
                          disabled={!bookable}
                          onClick={() => onPrefillBooking({ barberId: barber.id }, 'booking')}
                          className={`flex-1 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                            bookable
                              ? 'bg-white text-[#050505] hover:bg-white/90'
                              : 'border border-white/10 bg-white/5 text-white/35 cursor-not-allowed'
                          }`}
                        >
                          {bookable ? 'Booking' : 'Off'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrefillBooking({ barberId: barber.id }, 'schedule')}
                          className="rounded-full border border-white/15 px-3.5 py-1.5 text-xs text-[#D7E2EA]/80 hover:border-white/40 hover:text-white transition-colors"
                        >
                          Jadwal
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}

          {/* ================= 3. SCHEDULE (BR-02) ================= */}
          {activePanel === 'schedule' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="schedule-barber"
                    className="block text-xs text-[#D7E2EA]/70 mb-1.5"
                  >
                    Kapster
                  </label>
                  <select
                    id="schedule-barber"
                    value={scheduleBarberId}
                    onChange={(e) => setScheduleBarberId(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#0C0C0C] px-3.5 py-2.5 text-sm text-white focus:border-white/50 focus:outline-none"
                  >
                    {barbers.map((barber) => (
                      <option key={barber.id} value={barber.id}>
                        {barber.name} · {BARBER_STATUS_META[barber.status].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="schedule-date"
                    className="block text-xs text-[#D7E2EA]/70 mb-1.5"
                  >
                    Tanggal
                  </label>
                  <input
                    id="schedule-date"
                    type="date"
                    min={todayStr}
                    value={scheduleDate}
                    onChange={(e) => setScheduleDate(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#0C0C0C] px-3.5 py-2.5 text-sm text-white tabular-nums focus:border-white/50 focus:outline-none"
                  />
                </div>
              </div>

              {scheduleError && (
                <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
                  {scheduleError}
                </div>
              )}

              {scheduleLoading ? (
                <div className="flex items-center justify-center py-10 text-xs text-[#D7E2EA]/65 gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memeriksa slot...</span>
                </div>
              ) : scheduleData ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#D7E2EA]/65">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar className="h-3.5 w-3.5 text-white/55" />
                      {formatDisplayDate(scheduleData.date)}
                    </span>
                    <div className="flex items-center gap-3 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 text-white/85">
                        <span className="h-2 w-2 rounded-full bg-white" /> Tersedia
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-white/40">
                        <span className="h-2 w-2 rounded-full bg-white/25" /> Terisi
                      </span>
                    </div>
                  </div>

                  {scheduleData.barberStatus === 'off' ? (
                    <div className="rounded-xl border border-white/12 bg-white/[0.02] px-4 py-5 text-center text-xs text-[#D7E2EA]/70">
                      Kapster berstatus <span className="text-white font-medium">Off</span>. Pilih
                      kapster lain.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {scheduleData.slots.map((slot) => (
                        <button
                          key={slot.timeSlot}
                          type="button"
                          disabled={!slot.isAvailable}
                          onClick={() =>
                            onPrefillBooking(
                              {
                                barberId: scheduleData.barberId,
                                bookingDate: scheduleData.date,
                                timeSlot: slot.timeSlot,
                              },
                              'booking',
                            )
                          }
                          className={`rounded-xl border px-3 py-2.5 text-center transition-all ${
                            slot.isAvailable
                              ? 'border-white/20 bg-white/[0.04] hover:border-white hover:bg-white hover:text-[#050505] text-white'
                              : 'border-white/8 bg-white/[0.01] text-white/30 cursor-not-allowed'
                          }`}
                        >
                          <div className="text-sm font-medium tabular-nums">{slot.timeSlot}</div>
                          <div className="mt-0.5 text-[10px] uppercase tracking-[0.12em] opacity-70">
                            {slot.isAvailable ? 'Tersedia' : 'Terisi'}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {/* ================= 4. BOOKING STEPPER & TIMELINE GRID (BR-01, BR-02, BR-03, BR-06) ================= */}
          {activePanel === 'booking' && (
            <BookingStepper
              key={bookingSessionKey}
              services={services}
              barbers={barbers}
              catalogLoading={catalogLoading}
              prefill={prefill}
              scheduleReloadTick={scheduleReloadTick}
              onBookingCreated={() => setScheduleReloadTick((t) => t + 1)}
              onOpenTrackWithCode={onOpenTrackWithCode}
            />
          )}

          {/* ================= 5. TRACK & UPLOAD DP QRIS (BR-04) ================= */}
          {activePanel === 'track' && (
            <div className="space-y-4">
              <form onSubmit={handleTrackSubmit} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/45" />
                  <input
                    type="text"
                    value={trackInput}
                    onChange={(e) => setTrackInput(e.target.value.toUpperCase())}
                    placeholder="Kode booking (BC-XXXXXX)"
                    aria-label="Kode booking"
                    className="w-full rounded-full border border-white/15 bg-[#0C0C0C] pl-10 pr-4 py-2.5 text-sm uppercase tracking-[0.06em] tabular-nums text-white placeholder:normal-case placeholder:tracking-normal placeholder:text-white/30 focus:border-white/50 focus:outline-none"
                  />
                </div>
                <input
                  type="tel"
                  required={!IS_MOCK_MODE}
                  value={trackPhoneInput}
                  onChange={(e) => setTrackPhoneInput(e.target.value)}
                  placeholder={IS_MOCK_MODE ? 'WhatsApp (opsional)' : 'Nomor WhatsApp'}
                  aria-label="Nomor WhatsApp pemesan"
                  className="w-full rounded-full border border-white/15 bg-[#0C0C0C] px-4 py-2.5 text-sm tabular-nums text-white placeholder:text-white/30 focus:border-white/50 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={trackLoading}
                  className="rounded-full bg-white px-6 py-2.5 text-sm font-medium text-[#050505] hover:bg-white/90 disabled:opacity-50 transition-colors shrink-0"
                >
                  {trackLoading ? 'Mencari...' : 'Lacak'}
                </button>
              </form>

              {IS_MOCK_MODE && !trackedBooking && !trackError && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#D7E2EA]/50">
                  <span>Sampel:</span>
                  {DEMO_TRACK_CODES.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setTrackInput(code)
                        void executeTrackSearch(code)
                      }}
                      className="rounded-full border border-white/15 px-2.5 py-0.5 tabular-nums text-[#D7E2EA]/80 hover:border-white/40 hover:text-white transition-colors"
                    >
                      {code}
                    </button>
                  ))}
                </div>
              )}

              {trackError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{trackError}</span>
                </div>
              )}

              {trackedBooking && (
                <div className="space-y-4">
                  {/* Compact Key-Value Summary */}
                  <div className="rounded-xl border border-white/15 bg-white/[0.03] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display text-2xl font-medium tracking-[0.05em] tabular-nums text-white">
                        {trackedBooking.bookingCode}
                      </h3>
                      <div className="text-right tabular-nums">
                        <div className="text-sm font-medium text-white">
                          {formatRupiah(trackedBooking.lockedPrice)}
                        </div>
                        <div className="text-[11px] text-[#D7E2EA]/60">
                          DP 50% {formatRupiah(trackedBooking.dpAmount)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2.5 border-t border-white/10 text-xs text-[#D7E2EA]/75">
                      <div className="flex items-center gap-1.5 truncate">
                        <User className="h-3.5 w-3.5 text-white/50 shrink-0" />
                        <span className="truncate">{trackedBooking.customerName}</span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate">
                        <Scissors className="h-3.5 w-3.5 text-white/50 shrink-0" />
                        <span className="truncate">
                          {trackedBooking.serviceName} · {trackedBooking.barberName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 tabular-nums">
                        <Calendar className="h-3.5 w-3.5 text-white/50 shrink-0" />
                        <span>
                          {formatDisplayDate(trackedBooking.bookingDate)}, {trackedBooking.timeSlot}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Terminal Status: Rejected / Expired */}
                  {effectiveTrackedStatus === 'rejected' && (
                    <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-xs text-red-200 flex items-center gap-2">
                      <XCircle className="h-4 w-4 shrink-0" />
                      <span>
                        Ditolak{trackedBooking.rejectionReason ? ` · ${trackedBooking.rejectionReason}` : ''}
                      </span>
                    </div>
                  )}

                  {effectiveTrackedStatus === 'expired' && (
                    <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
                      <Clock className="h-4 w-4 shrink-0" />
                      <span>Kedaluwarsa · Batas waktu DP 60 menit berakhir.</span>
                    </div>
                  )}

                  {/* Compact 6-Stage Stepper */}
                  {effectiveTrackedStatus !== 'rejected' &&
                    effectiveTrackedStatus !== 'expired' && (
                      <ol className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {BOOKING_PIPELINE_STEPS.map((step, index) => {
                          const isCompleted = activeStepIndex > index
                          const isCurrent = activeStepIndex === index
                          return (
                            <li
                              key={step.status}
                              className={`rounded-xl border px-3 py-2.5 flex items-center gap-2.5 ${
                                isCurrent
                                  ? 'border-white/40 bg-white/[0.06] text-white'
                                  : isCompleted
                                    ? 'border-white/15 bg-white/[0.02] text-white/85'
                                    : 'border-white/8 bg-transparent text-white/35'
                              }`}
                            >
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] tabular-nums ${
                                  isCompleted
                                    ? 'border-white bg-white text-[#050505]'
                                    : isCurrent
                                      ? 'border-white text-white'
                                      : 'border-white/15 text-white/35'
                                }`}
                              >
                                {isCompleted ? <Check className="h-3 w-3" /> : index + 1}
                              </span>
                              <span className="text-xs font-medium truncate">{step.label}</span>
                            </li>
                          )
                        })}
                      </ol>
                    )}

                  {/* BR-03 & BR-04: QRIS + Countdown 60m + Upload Bukti HANYA saat awaiting_dp */}
                  {canUploadDPProof(trackedBooking, nowMs) && (
                    <div className="rounded-xl border border-white/22 bg-[#0C0C0C] p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                        <div className="flex items-center gap-2 text-xs font-medium text-white">
                          <QrCode className="h-4 w-4" />
                          <span>QRIS berCukur · DP 50%</span>
                        </div>
                        {countdownText && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FBBF24]/35 bg-[#FBBF24]/10 px-2.5 py-0.5 text-xs font-medium tabular-nums text-[#FBBF24]">
                            <Clock className="h-3.5 w-3.5" />
                            {countdownText}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-[132px_1fr] gap-4 items-center">
                        <div className="mx-auto sm:mx-0 flex flex-col items-center rounded-xl bg-white p-2.5 text-[#050505]">
                          <svg
                            viewBox="0 0 120 120"
                            className="h-24 w-24"
                            role="img"
                            aria-label="QRIS berCukur"
                          >
                            <rect width="120" height="120" fill="#ffffff" />
                            <rect x="8" y="8" width="28" height="28" fill="none" stroke="#050505" strokeWidth="5" />
                            <rect x="16" y="16" width="12" height="12" fill="#050505" />
                            <rect x="84" y="8" width="28" height="28" fill="none" stroke="#050505" strokeWidth="5" />
                            <rect x="92" y="16" width="12" height="12" fill="#050505" />
                            <rect x="8" y="84" width="28" height="28" fill="none" stroke="#050505" strokeWidth="5" />
                            <rect x="16" y="92" width="12" height="12" fill="#050505" />
                            <rect x="46" y="10" width="8" height="8" fill="#050505" />
                            <rect x="62" y="10" width="8" height="8" fill="#050505" />
                            <rect x="46" y="24" width="14" height="8" fill="#050505" />
                            <rect x="68" y="24" width="8" height="14" fill="#050505" />
                            <rect x="10" y="46" width="12" height="8" fill="#050505" />
                            <rect x="30" y="46" width="8" height="16" fill="#050505" />
                            <rect x="46" y="46" width="26" height="26" fill="#050505" />
                            <rect x="52" y="52" width="14" height="14" fill="#ffffff" />
                            <rect x="56" y="56" width="6" height="6" fill="#050505" />
                            <rect x="80" y="46" width="10" height="8" fill="#050505" />
                            <rect x="98" y="46" width="14" height="12" fill="#050505" />
                            <rect x="10" y="64" width="14" height="10" fill="#050505" />
                            <rect x="80" y="64" width="18" height="8" fill="#050505" />
                            <rect x="46" y="80" width="10" height="12" fill="#050505" />
                            <rect x="64" y="80" width="14" height="8" fill="#050505" />
                            <rect x="86" y="80" width="8" height="20" fill="#050505" />
                            <rect x="102" y="80" width="10" height="10" fill="#050505" />
                            <rect x="46" y="100" width="22" height="10" fill="#050505" />
                            <rect x="76" y="100" width="8" height="10" fill="#050505" />
                            <rect x="96" y="98" width="16" height="12" fill="#050505" />
                          </svg>
                          <span className="mt-1 text-[9px] font-semibold tracking-[0.14em] uppercase">
                            QRIS berCukur®
                          </span>
                        </div>

                        <form onSubmit={handleUploadDPProof} className="space-y-2.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs text-[#D7E2EA]/65">Nominal DP 50%</span>
                            <span className="text-xl font-medium tabular-nums text-white">
                              {formatRupiah(trackedBooking.dpAmount)}
                            </span>
                          </div>

                          {uploadError && (
                            <div className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                              {uploadError}
                            </div>
                          )}

                          <label className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-white/25 bg-black/40 px-3.5 py-2.5 text-xs text-[#D7E2EA]/80 hover:border-white/50 cursor-pointer transition-colors">
                            <span className="flex items-center gap-2 truncate">
                              <FileUp className="h-4 w-4 shrink-0 text-white/70" />
                              <span className="truncate">
                                {selectedProofFile
                                  ? selectedProofFile.name
                                  : IS_MOCK_MODE
                                    ? 'Pilih bukti (JPG/PNG/PDF)'
                                    : 'Pilih bukti (JPG/PNG/WEBP)'}
                              </span>
                            </span>
                            <input
                              type="file"
                              accept={IS_MOCK_MODE ? 'image/*,.pdf' : 'image/jpeg,image/png,image/webp'}
                              onChange={handleFileChange}
                              className="sr-only"
                            />
                            <span className="text-[11px] text-white/70 shrink-0">Browse</span>
                          </label>

                          <button
                            type="submit"
                            disabled={!selectedProofFile || uploadingProof}
                            className="w-full rounded-full bg-white px-4 py-2 text-xs font-medium text-[#050505] hover:bg-white/90 disabled:opacity-45 transition-colors"
                          >
                            {uploadingProof ? 'Mengunggah...' : 'Unggah Bukti'}
                          </button>
                        </form>
                      </div>
                    </div>
                  )}

                  {trackedBooking.status === 'dp_submitted' && (
                    <div className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>
                        Bukti DP diterima
                        {trackedBooking.dpProofName ? ` (${trackedBooking.dpProofName})` : ''} ·
                        Menunggu verifikasi admin.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
