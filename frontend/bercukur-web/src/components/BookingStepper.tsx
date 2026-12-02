import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import {
  BARBER_STATUS_META,
  calculateDPAmount,
  formatDisplayDate,
  formatMinutesToTime,
  formatRupiah,
  getTodayDateString,
  isBarberBookable,
  OPERATIONAL_TIME_SLOTS,
  parseTimeToMinutes,
  type BarberProfile,
  type BarberSchedule,
  type BookingPrefill,
  type BookingRecord,
  type ScheduleSlot,
  type ServiceItem,
} from '../data/barbershopData'
import { apiClient, ApiClientError } from '../services/apiClient'

interface BookingStepperProps {
  services: ServiceItem[]
  barbers: BarberProfile[]
  catalogLoading: boolean
  prefill: BookingPrefill
  scheduleReloadTick: number
  onBookingCreated: () => void
  onOpenTrackWithCode: (code: string, phone?: string) => void
}

type StepNumber = 1 | 2 | 3

interface SlotEvaluation {
  selectable: boolean
  statusLabel: 'TERSEDIA' | 'TERISI' | 'BENTROK' | 'OFF'
  spanSlots: string[]
}

const STEP_META: readonly { step: StepNumber; code: string; label: string }[] = [
  { step: 1, code: '01', label: 'Layanan' },
  { step: 2, code: '02', label: 'Jadwal & Kapster' },
  { step: 3, code: '03', label: 'Konfirmasi' },
]

function evaluateSlotForBarber(
  barber: BarberProfile,
  schedule: BarberSchedule | undefined,
  slotColumns: string[],
  colIndex: number,
  slotsNeeded: number,
): SlotEvaluation {
  if (!isBarberBookable(barber) || schedule?.barberStatus === 'off') {
    return { selectable: false, statusLabel: 'OFF', spanSlots: [] }
  }

  const slotMap = new Map<string, ScheduleSlot>()
  for (const s of schedule?.slots ?? []) {
    slotMap.set(s.timeSlot, s)
  }

  const startTime = slotColumns[colIndex]
  const currentSlot = slotMap.get(startTime)

  if (!currentSlot) {
    return { selectable: false, statusLabel: 'BENTROK', spanSlots: [] }
  }

  if (!currentSlot.isAvailable) {
    return {
      selectable: false,
      statusLabel: currentSlot.status === 'pending' ? 'BENTROK' : 'TERISI',
      spanSlots: [],
    }
  }

  const spanSlots: string[] = [startTime]

  for (let offset = 1; offset < slotsNeeded; offset++) {
    const nextIdx = colIndex + offset
    if (nextIdx >= slotColumns.length) {
      return { selectable: false, statusLabel: 'BENTROK', spanSlots: [] }
    }

    const prevTime = slotColumns[nextIdx - 1]
    const nextTime = slotColumns[nextIdx]
    const prevMins = parseTimeToMinutes(prevTime)
    const nextMins = parseTimeToMinutes(nextTime)

    // Blok wajib berurutan 60 menit tanpa memotong jam istirahat (mis. 11:00 -> 13:00)
    if (prevMins < 0 || nextMins < 0 || nextMins - prevMins !== 60) {
      return { selectable: false, statusLabel: 'BENTROK', spanSlots: [] }
    }

    const nextSlot = slotMap.get(nextTime)
    if (!nextSlot || !nextSlot.isAvailable) {
      return { selectable: false, statusLabel: 'BENTROK', spanSlots: [] }
    }

    spanSlots.push(nextTime)
  }

  return {
    selectable: true,
    statusLabel: 'TERSEDIA',
    spanSlots,
  }
}

export function BookingStepper({
  services,
  barbers,
  catalogLoading,
  prefill,
  scheduleReloadTick,
  onBookingCreated,
  onOpenTrackWithCode,
}: BookingStepperProps) {
  const todayStr = getTodayDateString()

  const [step, setStep] = useState<StepNumber>(1)
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(() =>
    prefill.serviceId ? [prefill.serviceId] : [],
  )
  const [bookingDate, setBookingDate] = useState<string>(() => prefill.bookingDate || todayStr)
  const [selectedBarberId, setSelectedBarberId] = useState<string>(() => prefill.barberId || '')
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<string>(() => prefill.timeSlot || '')

  // Step 03 form state (BR-01: tanpa akun)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerNotes, setCustomerNotes] = useState(() => prefill.customerNotes || '')
  const [touchedName, setTouchedName] = useState(false)
  const [touchedPhone, setTouchedPhone] = useState(false)

  // Schedule matrix cache (diambil paralel untuk semua kapster)
  const [scheduleCache, setScheduleCache] = useState<{
    date: string
    reloadTick: number
    barberKey: string
    byBarber: Record<string, BarberSchedule>
  } | null>(null)
  const [localRefreshTick, setLocalRefreshTick] = useState(0)
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const [hoveredCell, setHoveredCell] = useState<{ barberId: string; colIndex: number } | null>(
    null,
  )

  // Submission state
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [createdBooking, setCreatedBooking] = useState<BookingRecord | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  // Sync incoming prefill props during render
  const [prevPrefill, setPrevPrefill] = useState<BookingPrefill>(prefill)
  if (prefill !== prevPrefill) {
    setPrevPrefill(prefill)
    if (prefill.serviceId) {
      setSelectedServiceIds([prefill.serviceId])
    }
    if (prefill.barberId) {
      setSelectedBarberId(prefill.barberId)
    }
    if (prefill.bookingDate) {
      setBookingDate(prefill.bookingDate)
    }
    if (prefill.timeSlot) {
      setSelectedTimeSlot(prefill.timeSlot)
    }
    if (typeof prefill.customerNotes === 'string') {
      setCustomerNotes(prefill.customerNotes)
    }
  }

  // Default pilih layanan pertama jika belum ada pilihan saat katalog siap
  const [autoSeededService, setAutoSeededService] = useState(false)
  if (!autoSeededService && services.length > 0 && selectedServiceIds.length === 0) {
    setAutoSeededService(true)
    setSelectedServiceIds([services[0].id])
  }

  const effectiveReloadTick = scheduleReloadTick + localRefreshTick
  const barberKey = useMemo(() => barbers.map((b) => b.id).join(','), [barbers])

  const selectedServices = useMemo(
    () => services.filter((svc) => selectedServiceIds.includes(svc.id)),
    [services, selectedServiceIds],
  )

  const totalDurationMinutes = useMemo(
    () => selectedServices.reduce((sum, svc) => sum + svc.durationMinutes, 0),
    [selectedServices],
  )

  const totalPrice = useMemo(
    () => selectedServices.reduce((sum, svc) => sum + svc.price, 0),
    [selectedServices],
  )

  const estimatedDP = useMemo(() => calculateDPAmount(totalPrice), [totalPrice])
  const slotsNeeded = useMemo(
    () => Math.max(1, Math.ceil(totalDurationMinutes / 60)),
    [totalDurationMinutes],
  )

  // Load schedules untuk semua kapster saat tanggal / kapster / reloadTick berubah
  useEffect(() => {
    if (barbers.length === 0 || !bookingDate) return
    let cancelled = false

    Promise.all(
      barbers.map((barber) =>
        apiClient.getBarberSchedule(barber.id, bookingDate).then((res) => [barber.id, res] as const),
      ),
    )
      .then((entries) => {
        if (cancelled) return
        const byBarber: Record<string, BarberSchedule> = {}
        for (const [id, sched] of entries) {
          byBarber[id] = sched
        }
        setScheduleError(null)
        setScheduleCache({
          date: bookingDate,
          reloadTick: effectiveReloadTick,
          barberKey,
          byBarber,
        })
      })
      .catch((err) => {
        if (cancelled) return
        setScheduleError(err instanceof ApiClientError ? err.message : 'Gagal memuat matriks jadwal.')
      })

    return () => {
      cancelled = true
    }
  }, [barbers, barberKey, bookingDate, effectiveReloadTick])

  const schedulesLoading = Boolean(
    barbers.length > 0 &&
      !scheduleError &&
      (scheduleCache?.date !== bookingDate ||
        scheduleCache?.reloadTick !== effectiveReloadTick ||
        scheduleCache?.barberKey !== barberKey),
  )

  const schedulesByBarber = useMemo(
    () => (scheduleCache?.date === bookingDate ? scheduleCache.byBarber : {}),
    [scheduleCache, bookingDate],
  )

  // Union kronologis seluruh slot waktu dari backend (fallback OPERATIONAL_TIME_SLOTS)
  const slotColumns = useMemo(() => {
    const timeSet = new Set<string>()
    for (const sched of Object.values(schedulesByBarber)) {
      for (const s of sched.slots) {
        if (s.timeSlot) timeSet.add(s.timeSlot)
      }
    }
    if (timeSet.size === 0) {
      return [...OPERATIONAL_TIME_SLOTS]
    }
    return Array.from(timeSet).sort((a, b) => parseTimeToMinutes(a) - parseTimeToMinutes(b))
  }, [schedulesByBarber])

  // Evaluasi ketersediaan per (barber, colIndex) untuk total durasi layanan yang dipilih
  const evaluationMatrix = useMemo(() => {
    const matrix: Record<string, SlotEvaluation[]> = {}
    for (const barber of barbers) {
      const sched = schedulesByBarber[barber.id]
      matrix[barber.id] = slotColumns.map((_, idx) =>
        evaluateSlotForBarber(barber, sched, slotColumns, idx, slotsNeeded),
      )
    }
    return matrix
  }, [barbers, schedulesByBarber, slotColumns, slotsNeeded])

  // Validasi apakah pilihan (selectedBarberId, selectedTimeSlot) masih cocok dengan durasi terkini
  const selectedEvaluation = useMemo(() => {
    if (!selectedBarberId || !selectedTimeSlot) return null
    const colIdx = slotColumns.indexOf(selectedTimeSlot)
    if (colIdx === -1) return null
    const evalItem = evaluationMatrix[selectedBarberId]?.[colIdx]
    if (!evalItem || !evalItem.selectable) return null
    return { colIdx, evalItem }
  }, [selectedBarberId, selectedTimeSlot, slotColumns, evaluationMatrix])

  const selectedBarber = useMemo(
    () => barbers.find((b) => b.id === selectedBarberId) ?? null,
    [barbers, selectedBarberId],
  )

  const selectedTimeRangeLabel = useMemo(() => {
    if (!selectedEvaluation || !selectedTimeSlot) return ''
    const startMins = parseTimeToMinutes(selectedTimeSlot)
    if (startMins < 0) return `${selectedTimeSlot} WIB`
    const endMins = startMins + Math.max(totalDurationMinutes, 30)
    return `${selectedTimeSlot} – ${formatMinutesToTime(endMins)} WIB`
  }, [selectedEvaluation, selectedTimeSlot, totalDurationMinutes])

  // Real-time validation Step 03
  const trimmedName = customerName.trim()
  const digitsPhone = customerPhone.replace(/\D/g, '')
  const nameError =
    trimmedName.length === 0
      ? 'Nama wajib diisi.'
      : trimmedName.length < 2
        ? 'Nama minimal 2 karakter.'
        : null
  const phoneError =
    digitsPhone.length === 0
      ? 'Nomor WhatsApp wajib diisi.'
      : digitsPhone.length < 9
        ? 'Minimal 9 digit angka.'
        : digitsPhone.length > 15
          ? 'Maksimal 15 digit angka.'
          : null

  const step1Valid = selectedServices.length > 0
  const step2Valid = Boolean(selectedEvaluation && selectedBarber)
  const step3Valid = !nameError && !phoneError && step1Valid && step2Valid

  const toggleService = (serviceId: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(serviceId) ? prev.filter((id) => id !== serviceId) : [...prev, serviceId],
    )
  }

  const handleSelectCell = (barberId: string, colIndex: number) => {
    const evalItem = evaluationMatrix[barberId]?.[colIndex]
    if (!evalItem?.selectable) return
    setSelectedBarberId(barberId)
    setSelectedTimeSlot(slotColumns[colIndex])
    setSubmitError(null)
  }

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
    } catch {
      const el = document.createElement('textarea')
      el.value = code
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
    }
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 2000)
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setTouchedName(true)
    setTouchedPhone(true)
    setSubmitError(null)

    if (!step3Valid || !selectedServices[0] || !selectedBarber || !selectedTimeSlot) {
      setSubmitError('Periksa kembali kelengkapan data dan jadwal.')
      return
    }

    const primaryService = selectedServices[0]
    const extraServicesSummary =
      selectedServices.length > 1
        ? `[Multi-layanan: ${selectedServices.map((s) => s.name).join(' + ')} | ${totalDurationMinutes} mnt · ${formatRupiah(totalPrice)}]`
        : ''
    const cleanUserNotes = customerNotes.trim()
    const combinedNotes = [extraServicesSummary, cleanUserNotes].filter(Boolean).join(' ')

    setSubmitting(true)
    try {
      const record = await apiClient.createBooking({
        customerName: trimmedName,
        customerPhone: customerPhone.trim(),
        customerNotes: combinedNotes || undefined,
        serviceId: primaryService.id,
        barberId: selectedBarber.id,
        bookingDate,
        timeSlot: selectedTimeSlot,
      })
      setCreatedBooking(record)
      setLocalRefreshTick((t) => t + 1)
      onBookingCreated()
    } catch (err) {
      setSubmitError(err instanceof ApiClientError ? err.message : 'Gagal mengajukan booking.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleResetForNewBooking = () => {
    setCreatedBooking(null)
    setStep(1)
    setSelectedTimeSlot('')
    setCustomerName('')
    setCustomerPhone('')
    setCustomerNotes('')
    setTouchedName(false)
    setTouchedPhone(false)
    setSubmitError(null)
    setLocalRefreshTick((t) => t + 1)
  }

  // ================= SUCCESS VIEW (100% rounded-none) =================
  if (createdBooking) {
    return (
      <div className="space-y-4">
        <div className="rounded-none border border-white/25 bg-white/[0.04] px-5 py-6 text-center space-y-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-none border border-emerald-400/35 bg-emerald-400/10 px-3 py-1 text-[11px] uppercase tracking-[0.12em] text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Menunggu ACC
          </span>
          <div className="font-display text-3xl md:text-4xl font-medium tracking-[0.08em] tabular-nums text-white">
            {createdBooking.bookingCode}
          </div>
        </div>

        <div className="rounded-none border border-white/12 bg-[#0C0C0C] px-4 py-3.5 space-y-2 text-xs">
          <div className="flex justify-between gap-3">
            <span className="text-[#D7E2EA]/60">Layanan</span>
            <span className="text-white text-right">
              {selectedServices.length > 1
                ? selectedServices.map((s) => s.name).join(' + ')
                : createdBooking.serviceName}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#D7E2EA]/60">Kapster</span>
            <span className="text-white text-right">{createdBooking.barberName}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#D7E2EA]/60">Jadwal</span>
            <span className="text-white tabular-nums text-right">
              {formatDisplayDate(createdBooking.bookingDate)}, {createdBooking.timeSlot} WIB
            </span>
          </div>
          <div className="flex justify-between gap-3 border-t border-white/10 pt-2">
            <span className="text-[#D7E2EA]/60">Harga Terkunci · DP 50%</span>
            <span className="text-white tabular-nums text-right">
              {formatRupiah(createdBooking.lockedPrice)} · {formatRupiah(createdBooking.dpAmount)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => handleCopyCode(createdBooking.bookingCode)}
            className="inline-flex items-center justify-center gap-1.5 rounded-none border border-white/20 bg-[#0C0C0C] px-4 py-2.5 text-xs font-medium text-white hover:border-white/50 transition-colors"
          >
            {copiedCode ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Salin Kode</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenTrackWithCode(createdBooking.bookingCode, createdBooking.customerPhone)
            }
            className="rounded-none bg-white px-4 py-2.5 text-xs font-medium text-[#050505] hover:bg-white/90 transition-colors"
          >
            Lacak Status
          </button>
          <button
            type="button"
            onClick={handleResetForNewBooking}
            className="rounded-none border border-white/15 px-4 py-2.5 text-xs text-[#D7E2EA]/80 hover:border-white/40 hover:text-white transition-colors"
          >
            Booking Baru
          </button>
        </div>
      </div>
    )
  }

  // Hover span calculation for Step 02
  const hoveredSpanSlots =
    hoveredCell && evaluationMatrix[hoveredCell.barberId]?.[hoveredCell.colIndex]?.selectable
      ? evaluationMatrix[hoveredCell.barberId][hoveredCell.colIndex].spanSlots
      : []

  const selectedSpanSlots = selectedEvaluation?.evalItem.spanSlots ?? []

  return (
    <div className="space-y-4">
      {/* ================= SHARP STEPPER INDICATOR (rounded-none) ================= */}
      <nav aria-label="Tahap Booking" className="grid grid-cols-3 border border-white/12 bg-[#0C0C0C]">
        {STEP_META.map((item) => {
          const isActive = step === item.step
          const isCompleted =
            (item.step === 1 && step > 1 && step1Valid) ||
            (item.step === 2 && step > 2 && step2Valid)
          const canJump =
            item.step === 1 ||
            (item.step === 2 && step1Valid) ||
            (item.step === 3 && step1Valid && step2Valid)

          return (
            <button
              key={item.step}
              type="button"
              disabled={!canJump}
              onClick={() => {
                if (canJump) setStep(item.step)
              }}
              className={`rounded-none px-3 py-2.5 text-left transition-colors border-r last:border-r-0 border-white/12 flex items-center justify-between gap-2 ${
                isActive
                  ? 'bg-white text-[#050505]'
                  : isCompleted
                    ? 'bg-white/[0.06] text-white hover:bg-white/[0.11]'
                    : canJump
                      ? 'bg-[#0C0C0C] text-[#D7E2EA]/75 hover:bg-white/[0.04]'
                      : 'bg-[#050505] text-[#D7E2EA]/35 cursor-not-allowed'
              }`}
            >
              <div className="min-w-0">
                <div
                  className={`text-[10px] uppercase tracking-[0.14em] tabular-nums ${
                    isActive ? 'text-[#050505]/70' : 'text-[#D7E2EA]/50'
                  }`}
                >
                  Step {item.code}
                </div>
                <div className="text-xs font-medium truncate">{item.label}</div>
              </div>
              {isCompleted && !isActive && (
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-none border border-white/35 bg-white/10 text-white shrink-0">
                  <Check className="h-3 w-3" />
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* ================= STEP 01: PILIH LAYANAN ================= */}
      {step === 1 && (
        <div className="space-y-4">
          {catalogLoading ? (
            <div className="flex items-center justify-center py-12 text-xs text-[#D7E2EA]/65 gap-2 border border-white/12 bg-[#0C0C0C]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Memuat katalog layanan...</span>
            </div>
          ) : services.length === 0 ? (
            <div className="rounded-none border border-white/12 bg-[#0C0C0C] px-4 py-8 text-center text-xs text-[#D7E2EA]/60">
              Belum ada layanan aktif.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {services.map((service) => {
                const isSelected = selectedServiceIds.includes(service.id)
                return (
                  <button
                    key={service.id}
                    type="button"
                    onClick={() => toggleService(service.id)}
                    aria-pressed={isSelected}
                    className={`rounded-none border p-3.5 text-left transition-colors flex flex-col justify-between gap-3 ${
                      isSelected
                        ? 'border-white bg-white/[0.07]'
                        : 'border-white/12 bg-[#0C0C0C] hover:border-white/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-medium text-white leading-snug">
                          {service.name}
                        </div>
                        {service.summary && (
                          <p className="text-[11px] text-[#D7E2EA]/60 line-clamp-1">
                            {service.summary}
                          </p>
                        )}
                      </div>
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-none border shrink-0 transition-colors ${
                          isSelected
                            ? 'border-white bg-white text-[#050505]'
                            : 'border-white/25 bg-[#050505] text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs tabular-nums">
                      <span className="inline-flex items-center gap-1 rounded-none border border-white/15 px-2 py-0.5 text-[11px] text-[#D7E2EA]/80">
                        <Clock className="h-3 w-3 text-white/60" />
                        {service.durationMinutes} mnt
                      </span>
                      <div className="text-right">
                        <span className="font-medium text-white">
                          {formatRupiah(service.price)}
                        </span>
                        <span className="ml-2 text-[11px] text-[#D7E2EA]/55">
                          DP {formatRupiah(service.dpAmount)}
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {/* Ringkasan Instan Step 01 */}
          <div className="rounded-none border border-white/20 bg-[#0C0C0C] px-4 py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-[#D7E2EA]/55">
                Dipilih
              </div>
              <div className="mt-0.5 text-sm font-medium text-white">
                {selectedServices.length} layanan
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-[#D7E2EA]/55">
                Total Durasi
              </div>
              <div className="mt-0.5 text-sm font-medium text-white">
                {totalDurationMinutes} mnt{' '}
                <span className="text-[11px] text-[#D7E2EA]/55">({slotsNeeded} blok)</span>
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-[#D7E2EA]/55">
                Total Harga
              </div>
              <div className="mt-0.5 text-sm font-medium text-white">
                {formatRupiah(totalPrice)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-[#D7E2EA]/55">
                Estimasi DP 50%
              </div>
              <div className="mt-0.5 text-sm font-medium text-white">
                {formatRupiah(estimatedDP)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!step1Valid}
              onClick={() => setStep(2)}
              className="inline-flex items-center justify-center gap-2 rounded-none bg-white px-5 py-2.5 text-xs font-medium text-[#050505] hover:bg-white/90 disabled:opacity-40 transition-colors w-full sm:w-auto"
            >
              <span>Lanjut ke Jadwal</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ================= STEP 02: INTERACTIVE TIMELINE GRID ================= */}
      {step === 2 && (
        <div className="space-y-3.5">
          {/* Toolbar Tanggal + Durasi + Legenda */}
          <div className="rounded-none border border-white/12 bg-[#0C0C0C] p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 border border-white/15 bg-[#050505] px-2.5 py-1.5 text-xs text-white">
                <Calendar className="h-3.5 w-3.5 text-white/60 shrink-0" />
                <input
                  type="date"
                  min={todayStr}
                  value={bookingDate}
                  aria-label="Tanggal Booking"
                  onChange={(e) => {
                    setBookingDate(e.target.value)
                    setSelectedTimeSlot('')
                  }}
                  className="bg-transparent text-xs text-white tabular-nums focus:outline-none"
                />
              </label>

              <span className="rounded-none border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-white tabular-nums">
                {totalDurationMinutes} mnt · {slotsNeeded} blok
              </span>

              <button
                type="button"
                onClick={() => setLocalRefreshTick((t) => t + 1)}
                aria-label="Muat ulang jadwal"
                className="inline-flex items-center justify-center rounded-none border border-white/15 px-2.5 py-1.5 text-xs text-[#D7E2EA]/80 hover:border-white/45 hover:text-white transition-colors"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${schedulesLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Compact Sharp Legend */}
            <div className="flex flex-wrap items-center gap-3 text-[10px] uppercase tracking-[0.12em]">
              <span className="inline-flex items-center gap-1.5 text-[#D7E2EA]/80">
                <span className="h-2.5 w-2.5 rounded-none border border-white/35 bg-[#050505]" />
                Tersedia
              </span>
              <span className="inline-flex items-center gap-1.5 text-white">
                <span className="h-2.5 w-2.5 rounded-none bg-white" />
                Dipilih
              </span>
              <span className="inline-flex items-center gap-1.5 text-white/45">
                <span className="h-2.5 w-2.5 rounded-none border border-white/15 bg-white/10" />
                Terisi
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-200/80">
                <span className="h-2.5 w-2.5 rounded-none border border-amber-400/40 bg-amber-400/15" />
                Bentrok
              </span>
            </div>
          </div>

          {scheduleError && (
            <div
              role="alert"
              className="rounded-none border border-red-400/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 flex items-center justify-between gap-2"
            >
              <span className="inline-flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {scheduleError}
              </span>
              <button
                type="button"
                onClick={() => {
                  setScheduleError(null)
                  setLocalRefreshTick((t) => t + 1)
                }}
                className="rounded-none border border-red-300/40 px-2.5 py-1 text-[11px] text-red-100 hover:border-red-200"
              >
                Coba lagi
              </button>
            </div>
          )}

          {/* Timeline Matrix */}
          {schedulesLoading ? (
            <div className="flex items-center justify-center py-12 text-xs text-[#D7E2EA]/65 gap-2 border border-white/12 bg-[#0C0C0C]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Memuat matriks slot kapster...</span>
            </div>
          ) : barbers.length === 0 ? (
            <div className="rounded-none border border-white/12 bg-[#0C0C0C] px-4 py-8 text-center text-xs text-[#D7E2EA]/60">
              Belum ada kapster tersedia.
            </div>
          ) : (
            <div className="rounded-none border border-white/12 bg-[#0C0C0C] overflow-x-auto">
              <table className="w-full border-collapse min-w-[740px]">
                <thead>
                  <tr className="border-b border-white/12 bg-[#050505]">
                    <th className="sticky left-0 z-10 bg-[#050505] border-r border-white/12 px-3 py-2.5 text-left text-[10px] uppercase tracking-[0.14em] text-[#D7E2EA]/65 w-[168px]">
                      Kapster
                    </th>
                    {slotColumns.map((time, idx) => {
                      const prevMins = idx > 0 ? parseTimeToMinutes(slotColumns[idx - 1]) : -1
                      const currMins = parseTimeToMinutes(time)
                      const isBreakBoundary = idx > 0 && currMins - prevMins > 60
                      return (
                        <th
                          key={time}
                          className={`px-1.5 py-2.5 text-center text-[11px] font-medium tabular-nums text-[#D7E2EA]/80 border-r last:border-r-0 border-white/10 ${
                            isBreakBoundary ? 'border-l-2 border-l-white/25' : ''
                          }`}
                        >
                          {time}
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {barbers.map((barber) => {
                    const meta = BARBER_STATUS_META[barber.status]
                    const bookable = isBarberBookable(barber)
                    const rowEvals = evaluationMatrix[barber.id] ?? []

                    return (
                      <tr
                        key={barber.id}
                        className={`border-b last:border-b-0 border-white/12 ${
                          bookable ? '' : 'opacity-50'
                        }`}
                      >
                        {/* Sticky Barber Cell */}
                        <td className="sticky left-0 z-10 bg-[#0C0C0C] border-r border-white/12 px-3 py-2.5 align-middle">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-white truncate max-w-[100px]">
                              {barber.name}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-none border px-1.5 py-0.5 text-[9px] uppercase tracking-[0.1em] shrink-0 ${meta.badgeClass}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-none ${meta.dotClass}`} />
                              {meta.label}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-[#D7E2EA]/50 truncate max-w-[148px]">
                            {barber.specialty}
                          </div>
                        </td>

                        {/* Time Block Cells */}
                        {slotColumns.map((time, colIdx) => {
                          const evalItem = rowEvals[colIdx] ?? {
                            selectable: false,
                            statusLabel: 'TERISI' as const,
                            spanSlots: [],
                          }

                          const isSelectedSpan =
                            selectedBarberId === barber.id && selectedSpanSlots.includes(time)
                          const isSelectedStart =
                            selectedBarberId === barber.id &&
                            selectedEvaluation !== null &&
                            selectedTimeSlot === time
                          const isHoveredSpan =
                            hoveredCell?.barberId === barber.id && hoveredSpanSlots.includes(time)

                          const prevMins = colIdx > 0 ? parseTimeToMinutes(slotColumns[colIdx - 1]) : -1
                          const currMins = parseTimeToMinutes(time)
                          const isBreakBoundary = colIdx > 0 && currMins - prevMins > 60

                          let cellClass =
                            'bg-[#050505] text-white/90 hover:bg-white/15 hover:text-white cursor-pointer'
                          let cellLabel = 'PILIH'

                          if (isSelectedSpan) {
                            cellClass = 'bg-white text-[#050505] font-medium cursor-pointer'
                            cellLabel =
                              slotsNeeded > 1 ? (isSelectedStart ? 'MULAI' : 'DURASI') : 'DIPILIH'
                          } else if (isHoveredSpan) {
                            cellClass = 'bg-white/25 text-white cursor-pointer'
                            cellLabel =
                              slotsNeeded > 1
                                ? hoveredCell?.colIndex === colIdx
                                  ? 'MULAI'
                                  : '+DURASI'
                                : 'PILIH'
                          } else if (!evalItem.selectable) {
                            if (evalItem.statusLabel === 'OFF') {
                              cellClass =
                                'bg-white/[0.01] text-white/25 cursor-not-allowed'
                              cellLabel = 'OFF'
                            } else if (evalItem.statusLabel === 'BENTROK') {
                              cellClass =
                                'bg-amber-400/[0.07] text-amber-200/75 cursor-not-allowed'
                              cellLabel = 'BENTROK'
                            } else {
                              cellClass =
                                'bg-white/[0.04] text-white/30 cursor-not-allowed'
                              cellLabel = 'TERISI'
                            }
                          }

                          return (
                            <td
                              key={`${barber.id}-${time}`}
                              className={`p-0 border-r last:border-r-0 border-white/10 ${
                                isBreakBoundary ? 'border-l-2 border-l-white/25' : ''
                              }`}
                            >
                              <button
                                type="button"
                                disabled={!evalItem.selectable}
                                onClick={() => handleSelectCell(barber.id, colIdx)}
                                onMouseEnter={() => {
                                  if (evalItem.selectable) {
                                    setHoveredCell({ barberId: barber.id, colIndex: colIdx })
                                  }
                                }}
                                onMouseLeave={() => setHoveredCell(null)}
                                onFocus={() => {
                                  if (evalItem.selectable) {
                                    setHoveredCell({ barberId: barber.id, colIndex: colIdx })
                                  }
                                }}
                                onBlur={() => setHoveredCell(null)}
                                aria-label={`${barber.name} ${time} ${evalItem.statusLabel}`}
                                className={`w-full h-12 rounded-none px-1 flex flex-col items-center justify-center transition-colors ${cellClass}`}
                              >
                                <span className="text-[11px] tabular-nums leading-none">
                                  {time}
                                </span>
                                <span className="mt-1 text-[9px] uppercase tracking-[0.1em] leading-none opacity-85">
                                  {cellLabel}
                                </span>
                              </button>
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Selected Slot Strip */}
          <div className="rounded-none border border-white/15 bg-[#0C0C0C] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            {step2Valid && selectedBarber ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-white">
                  <span className="font-medium">{selectedBarber.name}</span>
                  <span className="text-white/35">·</span>
                  <span className="tabular-nums text-[#D7E2EA]/85">
                    {formatDisplayDate(bookingDate)}
                  </span>
                </div>
                <span className="rounded-none border border-white/30 bg-white/10 px-2.5 py-0.5 font-medium tabular-nums text-white">
                  {selectedTimeRangeLabel}
                </span>
              </>
            ) : (
              <span className="text-[#D7E2EA]/60">
                Pilih blok jam tersedia pada grid untuk rentang {totalDurationMinutes} mnt.
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 rounded-none border border-white/15 px-4 py-2.5 text-xs text-[#D7E2EA]/85 hover:border-white/45 hover:text-white transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali</span>
            </button>

            <button
              type="button"
              disabled={!step2Valid}
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-2 rounded-none bg-white px-5 py-2.5 text-xs font-medium text-[#050505] hover:bg-white/90 disabled:opacity-40 transition-colors"
            >
              <span>Lanjut ke Konfirmasi</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ================= STEP 03: DATA DIRI & KONFIRMASI ================= */}
      {step === 3 && (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {submitError && (
            <div
              role="alert"
              className="rounded-none border border-red-400/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-[1.15fr_0.85fr] gap-4">
            {/* Input Data Diri Tanpa Login (BR-01) */}
            <div className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 space-y-3.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="stepper-name" className="text-xs text-[#D7E2EA]/80">
                    Nama Lengkap
                  </label>
                  {touchedName && !nameError && (
                    <span className="text-[10px] uppercase tracking-[0.1em] text-emerald-300">
                      Valid
                    </span>
                  )}
                </div>
                <input
                  id="stepper-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value)
                    setTouchedName(true)
                  }}
                  onBlur={() => setTouchedName(true)}
                  placeholder="Nama pelanggan"
                  className={`w-full rounded-none border bg-[#050505] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none ${
                    touchedName && nameError
                      ? 'border-red-400/65 focus:border-red-400'
                      : 'border-white/15 focus:border-white/60'
                  }`}
                />
                {touchedName && nameError && (
                  <p className="mt-1 text-[11px] text-red-300">{nameError}</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="stepper-phone" className="text-xs text-[#D7E2EA]/80">
                    WhatsApp Aktif
                  </label>
                  {touchedPhone && !phoneError && (
                    <span className="text-[10px] uppercase tracking-[0.1em] text-emerald-300">
                      Valid
                    </span>
                  )}
                </div>
                <input
                  id="stepper-phone"
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value)
                    setTouchedPhone(true)
                  }}
                  onBlur={() => setTouchedPhone(true)}
                  placeholder="0812xxxxxxxx"
                  className={`w-full rounded-none border bg-[#050505] px-3.5 py-2.5 text-sm text-white tabular-nums placeholder:text-white/30 focus:outline-none ${
                    touchedPhone && phoneError
                      ? 'border-red-400/65 focus:border-red-400'
                      : 'border-white/15 focus:border-white/60'
                  }`}
                />
                {touchedPhone && phoneError && (
                  <p className="mt-1 text-[11px] text-red-300">{phoneError}</p>
                )}
              </div>

              <div>
                <label htmlFor="stepper-notes" className="block text-xs text-[#D7E2EA]/80 mb-1.5">
                  Catatan <span className="text-[#D7E2EA]/40">(Opsional)</span>
                </label>
                <input
                  id="stepper-notes"
                  type="text"
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  placeholder="Detail potongan atau brief kapster"
                  className="w-full rounded-none border border-white/15 bg-[#050505] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/60 focus:outline-none"
                />
              </div>
            </div>

            {/* Ringkasan Step 01 - 02 */}
            <div className="rounded-none border border-white/20 bg-[#0C0C0C] p-4 flex flex-col justify-between gap-3 text-xs">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-[11px] uppercase tracking-[0.12em] text-[#D7E2EA]/65">
                    Ringkasan Booking
                  </span>
                  <div className="flex items-center gap-2.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-[#D7E2EA]/65 hover:text-white underline"
                    >
                      Layanan
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="text-[#D7E2EA]/65 hover:text-white underline"
                    >
                      Jadwal
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] uppercase tracking-[0.12em] text-[#D7E2EA]/50">
                    Layanan ({selectedServices.length})
                  </div>
                  {selectedServices.map((svc) => (
                    <div key={svc.id} className="flex items-center justify-between gap-2 text-white">
                      <span className="truncate">{svc.name}</span>
                      <span className="tabular-nums text-[#D7E2EA]/80 shrink-0">
                        {formatRupiah(svc.price)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-white/10 pt-2 space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#D7E2EA]/60">Kapster</span>
                    <span className="text-white font-medium">{selectedBarber?.name}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#D7E2EA]/60">Tanggal</span>
                    <span className="text-white tabular-nums">
                      {formatDisplayDate(bookingDate)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#D7E2EA]/60">Waktu</span>
                    <span className="text-white tabular-nums">{selectedTimeRangeLabel}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#D7E2EA]/60">Durasi</span>
                    <span className="text-white tabular-nums">{totalDurationMinutes} mnt</span>
                  </div>
                </div>
              </div>

              <div className="border-t border-white/15 pt-2.5 space-y-1 tabular-nums">
                <div className="flex justify-between text-white font-medium text-sm">
                  <span>Total</span>
                  <span>{formatRupiah(totalPrice)}</span>
                </div>
                <div className="flex justify-between text-[#D7E2EA]/75">
                  <span>DP 50% (setelah ACC)</span>
                  <span className="text-white">{formatRupiah(estimatedDP)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 rounded-none border border-white/15 px-4 py-2.5 text-xs text-[#D7E2EA]/85 hover:border-white/45 hover:text-white transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali</span>
            </button>

            <button
              type="submit"
              disabled={submitting || !step3Valid}
              className="inline-flex items-center justify-center gap-2 rounded-none bg-white px-6 py-2.5 text-xs font-medium text-[#050505] hover:bg-white/90 disabled:opacity-40 transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Mengirim...</span>
                </>
              ) : (
                <span>Konfirmasi Booking</span>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
