// ============================================================================
// berCukur® — Domain Types, Business Rules (PRD v1.0) & Mock Fallback Data
// Selaras dengan kontrak bercukur-api (/api/v1/*) pada BACKEND_STRUCTURE.md
// ============================================================================

export type PanelId =
  | 'services'
  | 'barbers'
  | 'schedule'
  | 'booking'
  | 'track'
  | 'simulator'
  | 'staff-login'

export type UserRole = 'owner' | 'admin' | 'barber'

export type BarberStatus = 'ready' | 'busy' | 'off'

export type BookingStatus =
  | 'pending_approval'
  | 'awaiting_dp'
  | 'dp_submitted'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'rejected'
  | 'expired'

export type SlotState = 'available' | 'pending' | 'booked'

// --- Backend Contract DTOs (snake_case, selaras BACKEND_STRUCTURE.md) ---

export interface ApiEnvelopeDTO<T> {
  success?: boolean
  message?: string
  data?: T
  error_code?: string
}

export interface ServiceDTO {
  id: string
  name: string
  summary?: string
  description?: string
  duration_minutes?: number
  price: number
  dp_amount?: number
  remaining_amount?: number
  is_active?: boolean
}

export interface BarberDTO {
  id: string
  user_id?: string
  name?: string
  role?: string
  specialty?: string
  experience_years?: number
  status?: BarberStatus | string
  status_note?: string
  bio?: string
  photo_url?: string
  user?: {
    id?: string
    full_name?: string
    email?: string
    phone?: string
    role?: string
  }
}

export interface ScheduleSlotDTO {
  time_slot?: string
  time?: string
  is_available?: boolean
  status?: string
  state?: string
  booking_id?: string
}

export interface BarberScheduleDTO {
  barber_id: string
  barber_status?: BarberStatus | string
  date: string
  slots?: ScheduleSlotDTO[]
}

export interface CreateBookingRequestDTO {
  customer_name: string
  customer_phone: string
  customer_notes?: string
  service_id: string
  barber_id: string
  booking_date: string
  time_slot: string
  booking_time?: string
}

export interface BookingDTO {
  id: string
  booking_code: string
  customer_name: string
  customer_phone: string
  customer_notes?: string
  service_id: string
  service_name?: string
  service?: {
    id?: string
    name?: string
    duration_minutes?: number
    price?: number
  }
  barber_id: string
  barber_name?: string
  barber?: {
    id?: string
    name?: string
    user?: {
      full_name?: string
    }
  }
  booking_date: string
  time_slot?: string
  booking_time?: string
  locked_price?: number
  service_price_snapshot?: number
  dp_amount?: number
  remaining_amount?: number
  status: BookingStatus | string
  dp_expires_at?: string | null
  dp_deadline_at?: string | null
  dp_proof_url?: string | null
  dp_uploaded_at?: string | null
  rejection_reason?: string | null
  created_at?: string
}

export interface StaffLoginRequestDTO {
  email?: string
  username?: string
  password: string
}

export interface StaffLoginResponseDTO {
  token: string
  user: {
    id: string
    name?: string
    full_name?: string
    email: string
    role: UserRole | string
  }
}

// --- Core Entities (Frontend Domain Layer) ---

export interface ServiceItem {
  id: string
  name: string
  summary: string
  durationMinutes: number
  price: number
  dpAmount: number
  remainingAmount: number
  isActive: boolean
}

export interface BarberProfile {
  id: string
  userId?: string
  name: string
  role: string
  specialty: string
  experienceYears: number
  status: BarberStatus
  statusNote?: string
  bio?: string
  photoUrl?: string
}

export interface ScheduleSlot {
  timeSlot: string
  isAvailable: boolean
  status: SlotState
  bookingId?: string
}

export interface BarberSchedule {
  barberId: string
  barberStatus: BarberStatus
  date: string
  slots: ScheduleSlot[]
}

export interface PriceSnapshot {
  lockedPrice: number
  dpAmount: number
  remainingAmount: number
}

export interface BookingRecord {
  id: string
  bookingCode: string
  customerName: string
  customerPhone: string
  customerNotes?: string
  serviceId: string
  serviceName: string
  serviceDurationMinutes: number
  barberId: string
  barberName: string
  bookingDate: string // YYYY-MM-DD
  timeSlot: string // HH:MM
  lockedPrice: number // BR-06: Price snapshot saat booking dibuat
  dpAmount: number // BR-03 & BR-06: 50% dari lockedPrice
  remainingAmount: number
  status: BookingStatus
  dpExpiresAt?: string | null // BR-04: Batas waktu unggah bukti DP 60 menit
  dpProofUrl?: string | null
  dpProofName?: string | null
  dpUploadedAt?: string | null
  rejectionReason?: string | null
  createdAt: string
}

export interface CreateBookingPayload {
  customerName: string
  customerPhone: string
  customerNotes?: string
  serviceId: string
  barberId: string
  bookingDate: string
  timeSlot: string
}

export interface BookingPrefill {
  serviceId?: string
  barberId?: string
  bookingDate?: string
  timeSlot?: string
  customerNotes?: string
}

export interface StaffLoginPayload {
  identifier: string // Email atau Username
  password: string
}

export interface StaffUser {
  id: string
  name: string
  email: string
  role: UserRole
  barberId?: string
}

export interface StaffLoginResponse {
  token: string
  user: StaffUser
  mode: 'api' | 'mock'
}

export interface TimelineBookingItem extends BookingRecord {
  hasConflict: boolean
}

export interface BarberEarningsSummary {
  barberId: string
  barberName: string
  totalCompleted: number
  totalServiceAmount: number
  totalBarberIncome: number
  commissionRate: number
}

export interface CreateServicePayload {
  name: string
  summary: string
  durationMinutes: number
  price: number
}

export interface UpdateServicePayload extends CreateServicePayload {
  isActive?: boolean
}

export interface StaffAccountRecord {
  id: string
  name: string
  email: string
  phone: string
  role: UserRole
  specialty?: string
  isActive: boolean
}

export interface CreateStaffAccountPayload {
  name: string
  email: string
  phone: string
  password: string
  role: 'admin' | 'barber'
  specialty?: string
  inviteCode?: string
}

export interface FinanceAuthResponse {
  financeToken: string
  expiresAt: string
}

export interface OperationalExpense {
  id: string
  category: string
  description: string
  amount: number
  expenseDate: string
}

export interface CreateExpensePayload {
  category: string
  description: string
  amount: number
  expenseDate: string
}

export interface ManualCommission {
  id: string
  barberId: string
  barberName: string
  amount: number
  note: string
  commissionDate: string
}

export interface CreateManualCommissionPayload {
  staffUserId: string
  barberId?: string
  amount: number
  note: string
  commissionDate: string
}

export interface MonthlyFinanceReport {
  month: string
  totalRevenue: number
  totalBarberCommission: number
  totalManualCommission: number
  manualBarberCommission?: number
  totalOperationalExpense: number
  netProfit: number
  completedBookings: number
}

export interface MonthlyFinanceChartPoint {
  month: string // YYYY-MM
  label: string // e.g., "Des 26"
  grossRevenue: number // Pendapatan kotor layanan selesai
  dpCollected: number // Total DP 50% masuk pada periode
  barberCommission: number // Total komisi kapster (otomatis + manual kapster)
  manualCommission: number
  operationalExpense: number
  netProfit: number
  completedBookings: number
}

// --- Business Rules Constants (PRD v1.0: BR-01 s.d. BR-06) ---

export const DP_PERCENTAGE = 0.5
export const DP_DEADLINE_MINUTES = 60
export const DP_DEADLINE_MS = DP_DEADLINE_MINUTES * 60 * 1000
export const MAX_DP_PROOF_SIZE_BYTES = 2 * 1024 * 1024 // 2 MB
export const CONTACT_EMAIL = 'booking@bercukur.id'

/** Jam operasional harian selaras defaultDailySlots bercukur-api (09:00 – 20:00 WIB) */
export const OPERATIONAL_TIME_SLOTS: readonly string[] = [
  '09:00',
  '10:00',
  '11:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '19:00',
  '20:00',
]

/** BR-02: Status booking aktif yang mengunci/menghalangi slot jadwal kapster */
export const ACTIVE_SLOT_STATUSES: readonly BookingStatus[] = [
  'pending_approval',
  'awaiting_dp',
  'dp_submitted',
  'confirmed',
  'in_progress',
]

/** Terminal statuses di luar jalur normal 6 tahap */
export const TERMINAL_FAILURE_STATUSES: readonly BookingStatus[] = ['rejected', 'expired']

export const BOOKING_PIPELINE_STEPS: readonly {
  status: BookingStatus
  label: string
  shortLabel: string
  description: string
}[] = [
  {
    status: 'pending_approval',
    label: 'Menunggu ACC',
    shortLabel: 'Pengajuan',
    description: 'Jadwal sedang ditinjau admin.',
  },
  {
    status: 'awaiting_dp',
    label: 'Menunggu DP 50%',
    shortLabel: 'Bayar DP',
    description: 'Unggah bukti QRIS dalam 60 menit.',
  },
  {
    status: 'dp_submitted',
    label: 'Verifikasi DP',
    shortLabel: 'Verifikasi',
    description: 'Bukti QRIS sedang diperiksa admin.',
  },
  {
    status: 'confirmed',
    label: 'Terkonfirmasi',
    shortLabel: 'Terkunci',
    description: 'Slot terkunci, datang 10 menit awal.',
  },
  {
    status: 'in_progress',
    label: 'Berlangsung',
    shortLabel: 'Proses',
    description: 'Sesi cukur sedang berjalan.',
  },
  {
    status: 'completed',
    label: 'Selesai',
    shortLabel: 'Selesai',
    description: 'Layanan telah selesai.',
  },
]

/** Badge status minimal 1 kata sesuai DESIGN.md */
export const BARBER_STATUS_META: Record<
  BarberStatus,
  { label: string; dotClass: string; textClass: string; badgeClass: string }
> = {
  ready: {
    label: 'Ready',
    dotClass: 'bg-emerald-400',
    textClass: 'text-white',
    badgeClass: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  },
  busy: {
    label: 'Busy',
    dotClass: 'bg-[#FBBF24]',
    textClass: 'text-[#FBBF24]',
    badgeClass: 'border-[#FBBF24]/30 bg-[#FBBF24]/10 text-[#FBBF24]',
  },
  off: {
    label: 'Off',
    dotClass: 'bg-white/35',
    textClass: 'text-white/35',
    badgeClass: 'border-white/10 bg-white/5 text-white/40',
  },
}

// --- Pure Business Rule Helpers (BR-01 s.d. BR-06) ---

/** BR-06: Hitung nominal DP 50% terkunci dari locked_price */
export function calculateDPAmount(lockedPrice: number): number {
  return Math.round(lockedPrice * DP_PERCENTAGE)
}

export function calculateRemainingAmount(lockedPrice: number): number {
  return Math.max(0, lockedPrice - calculateDPAmount(lockedPrice))
}

/** BR-06: Buat objek snapshot harga & DP 50% saat booking dibuat */
export function createPriceSnapshot(servicePrice: number): PriceSnapshot {
  const lockedPrice = Math.max(0, Math.round(servicePrice))
  const dpAmount = calculateDPAmount(lockedPrice)
  return {
    lockedPrice,
    dpAmount,
    remainingAmount: Math.max(0, lockedPrice - dpAmount),
  }
}

/** BR-04: Hitung ISO timestamp batas waktu unggah DP (60 menit dari waktu ACC) */
export function createDPDeadlineISO(fromMs = Date.now()): string {
  return new Date(fromMs + DP_DEADLINE_MS).toISOString()
}

/** BR-04: Sisa detik menuju batas waktu DP 60 menit (0 jika kedaluwarsa) */
export function getDPRemainingSeconds(
  dpExpiresAt?: string | null,
  nowMs = Date.now(),
): number {
  if (!dpExpiresAt) return 0
  const expiresMs = new Date(dpExpiresAt).getTime()
  if (Number.isNaN(expiresMs)) return 0
  return Math.max(0, Math.floor((expiresMs - nowMs) / 1000))
}

/** BR-02: Cek apakah status booking mengisi/memblokir slot */
export function isSlotOccupiedStatus(status: BookingStatus): boolean {
  return ACTIVE_SLOT_STATUSES.includes(status)
}

/** BR-02: Kapster dengan status 'off' tidak dapat dipilih untuk booking baru */
export function isBarberBookable(barber: Pick<BarberProfile, 'status'>): boolean {
  return barber.status !== 'off'
}

/** BR-03 & BR-04: Cek apakah booking sudah melewati batas waktu DP 60 menit */
export function isBookingExpired(
  booking: Pick<BookingRecord, 'status' | 'dpExpiresAt'>,
  nowMs = Date.now(),
): boolean {
  if (booking.status === 'expired') return true
  if (booking.status === 'awaiting_dp' && booking.dpExpiresAt) {
    return nowMs > new Date(booking.dpExpiresAt).getTime()
  }
  return false
}

/** BR-03 & BR-04: Unggah bukti DP hanya diizinkan saat status awaiting_dp & belum expired */
export function canUploadDPProof(
  booking: Pick<BookingRecord, 'status' | 'dpExpiresAt'>,
  nowMs = Date.now(),
): boolean {
  return booking.status === 'awaiting_dp' && !isBookingExpired(booking, nowMs)
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount)
}

export function getTodayDateString(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function formatDisplayDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr
  const d = new Date(parts[0], parts[1] - 1, parts[2])
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d)
}

export function getRecentMonthKeys(endMonth: string, count: number): string[] {
  const parts = endMonth.split('-').map(Number)
  const baseYear = parts.length === 2 && !Number.isNaN(parts[0]) ? parts[0] : new Date().getFullYear()
  const baseMonth =
    parts.length === 2 && !Number.isNaN(parts[1]) ? parts[1] : new Date().getMonth() + 1

  const keys: string[] = []
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(baseYear, baseMonth - 1 - i, 1)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    keys.push(`${y}-${m}`)
  }
  return keys
}

export function formatMonthShort(monthKey: string): string {
  const parts = monthKey.split('-').map(Number)
  if (parts.length !== 2 || parts.some(Number.isNaN)) return monthKey
  const d = new Date(parts[0], parts[1] - 1, 1)
  return new Intl.DateTimeFormat('id-ID', {
    month: 'short',
    year: '2-digit',
  }).format(d)
}

export function getMonthDateBounds(monthKey: string): { from: string; to: string } {
  const parts = monthKey.split('-').map(Number)
  if (parts.length !== 2 || parts.some(Number.isNaN)) {
    const today = getTodayDateString()
    return { from: `${today.slice(0, 7)}-01`, to: today }
  }
  const [year, month] = parts
  const lastDay = new Date(year, month, 0).getDate()
  const mm = String(month).padStart(2, '0')
  return {
    from: `${year}-${mm}-01`,
    to: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  }
}

export function parseTimeToMinutes(timeStr: string): number {
  const [hh, mm] = timeStr.split(':').map(Number)
  if (Number.isNaN(hh) || Number.isNaN(mm)) return -1
  return hh * 60 + mm
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60)
  const hh = Math.floor(clamped / 60)
  const mm = clamped % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

// --- Mock Fallback Data (Ringkas, Selaras Entitas Backend) ---

export const MOCK_SERVICES: ServiceItem[] = [
  {
    id: 'svc-signature-cut',
    name: 'Signature Precision Cut',
    summary: 'Konsultasi, potong presisi, keramas dingin, dan styling matte.',
    durationMinutes: 45,
    price: 75000,
    ...(() => {
      const snap = createPriceSnapshot(75000)
      return { dpAmount: snap.dpAmount, remainingAmount: snap.remainingAmount }
    })(),
    isActive: true,
  },
  {
    id: 'svc-skin-fade',
    name: 'Architectural Skin Fade',
    summary: 'Gradasi skin fade halus dengan detail razor line-up.',
    durationMinutes: 50,
    price: 90000,
    ...(() => {
      const snap = createPriceSnapshot(90000)
      return { dpAmount: snap.dpAmount, remainingAmount: snap.remainingAmount }
    })(),
    isActive: true,
  },
  {
    id: 'svc-cut-beard',
    name: 'Full Grooming (Cut + Beard)',
    summary: 'Potong rambut, sculpting jenggot, hot towel, dan beard oil.',
    durationMinutes: 60,
    price: 120000,
    ...(() => {
      const snap = createPriceSnapshot(120000)
      return { dpAmount: snap.dpAmount, remainingAmount: snap.remainingAmount }
    })(),
    isActive: true,
  },
  {
    id: 'svc-textured-perm',
    name: 'Korean Layer & Down-Taper',
    summary: 'Layering two-block, comma, atau curtain dengan sisi rapi.',
    durationMinutes: 55,
    price: 110000,
    ...(() => {
      const snap = createPriceSnapshot(110000)
      return { dpAmount: snap.dpAmount, remainingAmount: snap.remainingAmount }
    })(),
    isActive: true,
  },
  {
    id: 'svc-executive-ritual',
    name: 'Executive Cut & Scalp Ritual',
    summary: 'Precision cut, detox kulit kepala, pijat bahu, dan blow-dry.',
    durationMinutes: 75,
    price: 150000,
    ...(() => {
      const snap = createPriceSnapshot(150000)
      return { dpAmount: snap.dpAmount, remainingAmount: snap.remainingAmount }
    })(),
    isActive: true,
  },
]

export const MOCK_BARBERS: BarberProfile[] = [
  {
    id: 'brb-raka',
    userId: 'usr-barber-1',
    name: 'Raka Pratama',
    role: 'Master Barber',
    specialty: 'Skin Fade & Crop',
    experienceYears: 7,
    status: 'ready',
  },
  {
    id: 'brb-dimas',
    userId: 'usr-barber-2',
    name: 'Dimas Ardiansyah',
    role: 'Senior Stylist',
    specialty: 'Korean Layer & Comma',
    experienceYears: 5,
    status: 'ready',
  },
  {
    id: 'brb-bima',
    userId: 'usr-barber-3',
    name: 'Bima Mahendra',
    role: 'Senior Barber',
    specialty: 'Classic Cut & Beard',
    experienceYears: 6,
    status: 'busy',
    statusNote: 'Sedang menangani sesi aktif.',
  },
  {
    id: 'brb-galih',
    userId: 'usr-barber-4',
    name: 'Galih Saputra',
    role: 'Texture Specialist',
    specialty: 'Curly & Burst Fade',
    experienceYears: 4,
    status: 'off',
    statusNote: 'Libur hari ini.',
  },
]

export function createInitialMockBookings(): BookingRecord[] {
  const today = getTodayDateString()
  const now = Date.now()

  const snapFade = createPriceSnapshot(90000)
  const snapCut = createPriceSnapshot(75000)
  const snapKorean = createPriceSnapshot(110000)
  const snapBeard = createPriceSnapshot(120000)

  return [
    {
      id: 'bk-seed-1',
      bookingCode: 'BCK-2041',
      customerName: 'Reza Pratama',
      customerPhone: '081288990011',
      customerNotes: 'Mid taper, tekstur natural.',
      serviceId: 'svc-skin-fade',
      serviceName: 'Architectural Skin Fade',
      serviceDurationMinutes: 50,
      barberId: 'brb-raka',
      barberName: 'Raka Pratama',
      bookingDate: today,
      timeSlot: '14:00',
      lockedPrice: snapFade.lockedPrice,
      dpAmount: snapFade.dpAmount,
      remainingAmount: snapFade.remainingAmount,
      status: 'awaiting_dp',
      dpExpiresAt: createDPDeadlineISO(now - 5 * 60 * 1000), // Sisa 55 menit dari batas 60 menit
      dpProofUrl: null,
      dpProofName: null,
      dpUploadedAt: null,
      rejectionReason: null,
      createdAt: new Date(now - 10 * 60 * 1000).toISOString(),
    },
    {
      id: 'bk-seed-2',
      bookingCode: 'BCK-2042',
      customerName: 'Fajar Nugroho',
      customerPhone: '081355442211',
      serviceId: 'svc-signature-cut',
      serviceName: 'Signature Precision Cut',
      serviceDurationMinutes: 45,
      barberId: 'brb-raka',
      barberName: 'Raka Pratama',
      bookingDate: today,
      timeSlot: '11:00',
      lockedPrice: snapCut.lockedPrice,
      dpAmount: snapCut.dpAmount,
      remainingAmount: snapCut.remainingAmount,
      status: 'confirmed',
      dpExpiresAt: null,
      dpProofUrl: '/uploads/payments/sample-qris.png',
      dpProofName: 'bukti-qris-bck2042.png',
      dpUploadedAt: new Date(now - 90 * 60 * 1000).toISOString(),
      rejectionReason: null,
      createdAt: new Date(now - 120 * 60 * 1000).toISOString(),
    },
    {
      id: 'bk-seed-3',
      bookingCode: 'BCK-2043',
      customerName: 'Bagas Kurniawan',
      customerPhone: '085611223344',
      serviceId: 'svc-textured-perm',
      serviceName: 'Korean Layer & Down-Taper',
      serviceDurationMinutes: 55,
      barberId: 'brb-dimas',
      barberName: 'Dimas Ardiansyah',
      bookingDate: today,
      timeSlot: '16:00',
      lockedPrice: snapKorean.lockedPrice,
      dpAmount: snapKorean.dpAmount,
      remainingAmount: snapKorean.remainingAmount,
      status: 'pending_approval',
      dpExpiresAt: null,
      dpProofUrl: null,
      dpProofName: null,
      dpUploadedAt: null,
      rejectionReason: null,
      createdAt: new Date(now - 15 * 60 * 1000).toISOString(),
    },
    {
      id: 'bk-seed-4',
      bookingCode: 'BCK-2044',
      customerName: 'Hendra Wijaya',
      customerPhone: '081299004455',
      serviceId: 'svc-cut-beard',
      serviceName: 'Full Grooming (Cut + Beard)',
      serviceDurationMinutes: 60,
      barberId: 'brb-bima',
      barberName: 'Bima Mahendra',
      bookingDate: today,
      timeSlot: '13:00',
      lockedPrice: snapBeard.lockedPrice,
      dpAmount: snapBeard.dpAmount,
      remainingAmount: snapBeard.remainingAmount,
      status: 'in_progress',
      dpExpiresAt: null,
      dpProofUrl: '/uploads/payments/sample-qris-2.png',
      dpProofName: 'bukti-qris-bck2044.png',
      dpUploadedAt: new Date(now - 180 * 60 * 1000).toISOString(),
      rejectionReason: null,
      createdAt: new Date(now - 240 * 60 * 1000).toISOString(),
    },
    {
      id: 'bk-seed-5',
      bookingCode: 'BCK-2045',
      customerName: 'Dika Saputra',
      customerPhone: '081277001122',
      serviceId: 'svc-signature-cut',
      serviceName: 'Signature Precision Cut',
      serviceDurationMinutes: 45,
      barberId: 'brb-dimas',
      barberName: 'Dimas Ardiansyah',
      bookingDate: today,
      timeSlot: '15:00',
      lockedPrice: snapCut.lockedPrice,
      dpAmount: snapCut.dpAmount,
      remainingAmount: snapCut.remainingAmount,
      status: 'dp_submitted',
      dpExpiresAt: null,
      dpProofUrl: '/uploads/payments/sample-qris-3.png',
      dpProofName: 'qris-bck2045.jpg',
      dpUploadedAt: new Date(now - 12 * 60 * 1000).toISOString(),
      rejectionReason: null,
      createdAt: new Date(now - 35 * 60 * 1000).toISOString(),
    },
  ]
}

export const MOCK_STAFF_ACCOUNTS: StaffAccountRecord[] = [
  {
    id: 'usr-owner-1',
    name: 'Owner berCukur',
    email: 'owner@bercukur.local',
    phone: '081200000000',
    role: 'owner',
    isActive: true,
  },
  {
    id: 'usr-admin-1',
    name: 'Admin Operasional',
    email: 'admin@bercukur.local',
    phone: '081200000001',
    role: 'admin',
    isActive: true,
  },
  {
    id: 'usr-barber-1',
    name: 'Raka Pratama',
    email: 'raka@bercukur.local',
    phone: '081200000002',
    role: 'barber',
    specialty: 'Skin Fade & Crop',
    isActive: true,
  },
  {
    id: 'usr-barber-2',
    name: 'Dimas Ardiansyah',
    email: 'dimas@bercukur.local',
    phone: '081200000003',
    role: 'barber',
    specialty: 'Korean Layer & Comma',
    isActive: true,
  },
]

export function createInitialMockExpenses(): OperationalExpense[] {
  const today = getTodayDateString()
  return [
    {
      id: 'exp-seed-1',
      category: 'Perlengkapan',
      description: 'Restock pomade, hair powder & blade clipper',
      amount: 450000,
      expenseDate: today,
    },
    {
      id: 'exp-seed-2',
      category: 'Utilitas',
      description: 'Listrik & air studio bulan berjalan',
      amount: 850000,
      expenseDate: today,
    },
  ]
}

export function createInitialMockManualCommissions(): ManualCommission[] {
  const today = getTodayDateString()
  return [
    {
      id: 'com-seed-1',
      barberId: 'brb-raka',
      barberName: 'Raka Pratama',
      amount: 150000,
      note: 'Bonus performa akhir pekan',
      commissionDate: today,
    },
  ]
}
