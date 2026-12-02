import axios from 'axios'
import {
  calculateDPAmount,
  calculateRemainingAmount,
  createDPDeadlineISO,
  createInitialMockBookings,
  createInitialMockExpenses,
  createInitialMockManualCommissions,
  createPriceSnapshot,
  formatMonthShort,
  getRecentMonthKeys,
  getTodayDateString,
  isBarberBookable,
  isBookingExpired,
  isSlotOccupiedStatus,
  MAX_DP_PROOF_SIZE_BYTES,
  MOCK_BARBERS,
  MOCK_SERVICES,
  MOCK_STAFF_ACCOUNTS,
  OPERATIONAL_TIME_SLOTS,
  type ApiEnvelopeDTO,
  type BarberDTO,
  type BarberEarningsSummary,
  type BarberProfile,
  type BarberSchedule,
  type BarberScheduleDTO,
  type BarberStatus,
  type BookingDTO,
  type BookingRecord,
  type BookingStatus,
  type CreateBookingPayload,
  type CreateBookingRequestDTO,
  type CreateExpensePayload,
  type CreateManualCommissionPayload,
  type CreateServicePayload,
  type CreateStaffAccountPayload,
  type FinanceAuthResponse,
  type ManualCommission,
  type MonthlyFinanceChartPoint,
  type MonthlyFinanceReport,
  type OperationalExpense,
  type ScheduleSlot,
  type ServiceDTO,
  type ServiceItem,
  type StaffAccountRecord,
  type StaffLoginPayload,
  type StaffLoginRequestDTO,
  type StaffLoginResponse,
  type StaffLoginResponseDTO,
  type TimelineBookingItem,
  type UpdateServicePayload,
  type UserRole,
} from '../data/barbershopData'

// ============================================================================
// Single Decoupled Data Layer — berCukur®
// Menggunakan VITE_API_BASE_URL (/api/v1/*) saat terkonfigurasi,
// atau Mock Service Adapter lokal yang selaras kontrak BACKEND_STRUCTURE.md.
// ============================================================================

const RAW_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim()
export const API_BASE_URL = RAW_API_BASE_URL.replace(/\/+$/, '')
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/i, '')
export const IS_MOCK_MODE = API_BASE_URL.length === 0

function resolveMediaUrl(url?: string | null): string | null {
  if (!url) return null
  if (/^https?:\/\//i.test(url) || url.startsWith('blob:') || url.startsWith('data:')) {
    return url
  }
  if (API_ORIGIN && url.startsWith('/')) {
    return `${API_ORIGIN}${url}`
  }
  return url
}

const MOCK_STORAGE_KEY = 'bercukur_landing_mock_bookings_v1'
const MOCK_DELAY_MS = 200

const http = axios.create({
  baseURL: API_BASE_URL || undefined,
  timeout: 12000,
  headers: {
    Accept: 'application/json',
  },
})

export class ApiClientError extends Error {
  code: string
  statusCode: number

  constructor(message: string, code = 'API_ERROR', statusCode = 400) {
    super(message)
    this.name = 'ApiClientError'
    this.code = code
    this.statusCode = statusCode
  }
}

// --- DTO Normalizers & Mappers (snake_case <-> camelCase) ---

function normalizeBarberStatus(raw?: string): BarberStatus {
  if (raw === 'busy' || raw === 'off') return raw
  return 'ready'
}

/** Menyelaraskan status bercukur-api (waiting_dp/dp_uploaded) dengan kontrak UI (awaiting_dp/dp_submitted) */
function normalizeBookingStatus(raw?: string): BookingStatus {
  switch (raw) {
    case 'waiting_dp':
    case 'awaiting_dp':
      return 'awaiting_dp'
    case 'dp_uploaded':
    case 'dp_submitted':
      return 'dp_submitted'
    case 'confirmed':
      return 'confirmed'
    case 'in_progress':
      return 'in_progress'
    case 'completed':
      return 'completed'
    case 'rejected':
      return 'rejected'
    case 'expired':
      return 'expired'
    case 'pending_approval':
    default:
      return 'pending_approval'
  }
}

function normalizeUserRole(raw?: string): UserRole {
  if (raw === 'owner' || raw === 'admin' || raw === 'barber') return raw
  return 'barber'
}

function mapServiceDTO(dto: ServiceDTO): ServiceItem {
  const price = Number(dto.price) || 0
  return {
    id: dto.id,
    name: dto.name,
    summary: dto.summary ?? dto.description ?? '',
    durationMinutes: dto.duration_minutes ?? 45,
    price,
    dpAmount: dto.dp_amount ?? calculateDPAmount(price),
    remainingAmount: dto.remaining_amount ?? calculateRemainingAmount(price),
    isActive: dto.is_active ?? true,
  }
}

function mapBarberDTO(dto: BarberDTO): BarberProfile {
  return {
    id: dto.id,
    userId: dto.user_id ?? dto.user?.id,
    name: dto.name ?? dto.user?.full_name ?? 'Kapster berCukur',
    role: dto.role ?? 'Barber',
    specialty: dto.specialty ?? 'Precision Cut',
    experienceYears: dto.experience_years ?? 3,
    status: normalizeBarberStatus(dto.status),
    statusNote: dto.status_note,
    bio: dto.bio,
    photoUrl: dto.photo_url,
  }
}

function mapScheduleDTO(dto: BarberScheduleDTO): BarberSchedule {
  const barberStatus = normalizeBarberStatus(dto.barber_status)
  const slots: ScheduleSlot[] = (dto.slots ?? []).map((item) => {
    const rawState = item.state ?? item.status ?? (item.is_available ? 'available' : 'booked')
    const state = rawState === 'booked' || rawState === 'pending' ? rawState : 'available'
    const isAvailable =
      barberStatus !== 'off' &&
      (typeof item.is_available === 'boolean' ? item.is_available : state === 'available')

    return {
      timeSlot: item.time_slot ?? item.time ?? '',
      isAvailable,
      status: isAvailable ? 'available' : state === 'pending' ? 'pending' : 'booked',
      bookingId: item.booking_id,
    }
  })

  return {
    barberId: dto.barber_id,
    barberStatus,
    date: dto.date,
    slots,
  }
}

function mapBookingDTO(dto: BookingDTO): BookingRecord {
  const lockedPrice = Number(dto.locked_price ?? dto.service_price_snapshot ?? 0)
  const dpAmount = Number(dto.dp_amount ?? calculateDPAmount(lockedPrice))
  const remainingAmount = Number(dto.remaining_amount ?? Math.max(0, lockedPrice - dpAmount))
  const normalizedDate = dto.booking_date.includes('T')
    ? dto.booking_date.slice(0, 10)
    : dto.booking_date

  return {
    id: dto.id,
    bookingCode: dto.booking_code,
    customerName: dto.customer_name,
    customerPhone: dto.customer_phone,
    customerNotes: dto.customer_notes,
    serviceId: dto.service_id,
    serviceName: dto.service_name ?? dto.service?.name ?? 'Layanan berCukur',
    serviceDurationMinutes: dto.service?.duration_minutes ?? 45,
    barberId: dto.barber_id,
    barberName: dto.barber_name ?? dto.barber?.name ?? dto.barber?.user?.full_name ?? 'Kapster',
    bookingDate: normalizedDate,
    timeSlot: dto.time_slot ?? dto.booking_time ?? '',
    lockedPrice,
    dpAmount,
    remainingAmount,
    status: normalizeBookingStatus(dto.status),
    dpExpiresAt: dto.dp_expires_at ?? dto.dp_deadline_at ?? null,
    dpProofUrl: resolveMediaUrl(dto.dp_proof_url),
    dpUploadedAt: dto.dp_uploaded_at ?? null,
    rejectionReason: dto.rejection_reason ?? null,
    createdAt: dto.created_at ?? new Date().toISOString(),
  }
}

function extractAxiosError(err: unknown, fallbackMessage: string): ApiClientError {
  if (err instanceof ApiClientError) return err
  if (axios.isAxiosError(err)) {
    if (!err.response) {
      return new ApiClientError(
        `${fallbackMessage} (Tidak dapat terhubung ke server API — pastikan bercukur-api aktif).`,
        err.code || 'NETWORK_ERROR',
        0,
      )
    }
    const body = err.response.data as ApiEnvelopeDTO<unknown> | undefined
    return new ApiClientError(
      body?.message || fallbackMessage,
      body?.error_code || 'HTTP_ERROR',
      err.response.status || 500,
    )
  }
  return new ApiClientError(fallbackMessage, 'UNKNOWN_ERROR', 500)
}

// --- Mock Persistence Helpers ---

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

let inMemoryMockBookings: BookingRecord[] | null = null
let inMemoryMockServices: ServiceItem[] = MOCK_SERVICES.map((s) => ({ ...s }))
let inMemoryMockBarbers: BarberProfile[] = MOCK_BARBERS.map((b) => ({ ...b }))
let inMemoryMockStaff: StaffAccountRecord[] = MOCK_STAFF_ACCOUNTS.map((s) => ({ ...s }))
let inMemoryMockExpenses: OperationalExpense[] = createInitialMockExpenses()
let inMemoryMockManualCommissions: ManualCommission[] = createInitialMockManualCommissions()

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
  }
}

/** Dual-token headers untuk endpoint /owner/finance/* (JWT sesi Owner + X-Finance-Token) */
function financeHeaders(token: string, financeToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'X-Finance-Token': financeToken,
  }
}

function buildTimelineWithConflicts(bookings: BookingRecord[]): TimelineBookingItem[] {
  const slotCounts = new Map<string, number>()
  for (const bk of bookings) {
    if (isSlotOccupiedStatus(bk.status)) {
      const key = `${bk.barberId}|${bk.bookingDate}|${bk.timeSlot}`
      slotCounts.set(key, (slotCounts.get(key) ?? 0) + 1)
    }
  }
  return bookings.map((bk) => {
    const key = `${bk.barberId}|${bk.bookingDate}|${bk.timeSlot}`
    return {
      ...bk,
      hasConflict: isSlotOccupiedStatus(bk.status) && (slotCounts.get(key) ?? 0) > 1,
    }
  })
}

function loadMockBookings(): BookingRecord[] {
  if (inMemoryMockBookings) {
    return syncExpiredMockBookings(inMemoryMockBookings)
  }

  try {
    const stored = window.localStorage.getItem(MOCK_STORAGE_KEY)
    if (stored) {
      const parsed = JSON.parse(stored) as BookingRecord[]
      if (Array.isArray(parsed) && parsed.length > 0) {
        inMemoryMockBookings = syncExpiredMockBookings(parsed)
        return inMemoryMockBookings
      }
    }
  } catch {
    // Fallback aman bila localStorage tidak tersedia
  }

  inMemoryMockBookings = createInitialMockBookings()
  saveMockBookings(inMemoryMockBookings)
  return inMemoryMockBookings
}

function saveMockBookings(bookings: BookingRecord[]): void {
  inMemoryMockBookings = bookings
  try {
    window.localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(bookings))
  } catch {
    // Abaikan quota error pada mode privat
  }
}

/** BR-04: Booking awaiting_dp yang melewati 60 menit otomatis berubah ke expired */
function syncExpiredMockBookings(bookings: BookingRecord[]): BookingRecord[] {
  let changed = false
  const updated = bookings.map((bk) => {
    if (bk.status === 'awaiting_dp' && isBookingExpired(bk)) {
      changed = true
      return { ...bk, status: 'expired' as const }
    }
    return bk
  })
  if (changed) {
    saveMockBookings(updated)
  }
  return updated
}

function generateBookingCode(existingCodes: Set<string>): string {
  for (let i = 0; i < 20; i++) {
    const num = Math.floor(1000 + Math.random() * 9000)
    const candidate = `BCK-${num}`
    if (!existingCodes.has(candidate)) return candidate
  }
  return `BCK-${String(Date.now()).slice(-4)}`
}

function validateDPProofFile(file: File): void {
  if (file.size > MAX_DP_PROOF_SIZE_BYTES) {
    throw new ApiClientError('Ukuran file bukti DP maksimal 2 MB.', 'FILE_TOO_LARGE', 400)
  }
  const allowedMime = IS_MOCK_MODE
    ? ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf']
    : ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
  const ext = file.name.toLowerCase().split('.').pop() ?? ''
  const allowedExt = IS_MOCK_MODE ? ['jpg', 'jpeg', 'png', 'webp', 'pdf'] : ['jpg', 'jpeg', 'png', 'webp']
  if (!allowedMime.includes(file.type) && !allowedExt.includes(ext)) {
    throw new ApiClientError(
      IS_MOCK_MODE
        ? 'Format file harus JPG, PNG, WEBP, atau PDF.'
        : 'Format file harus JPG, JPEG, PNG, atau WEBP.',
      'INVALID_FILE_TYPE',
      400,
    )
  }
}

// ============================================================================
// Public & Staff Auth API Client (/api/v1/*)
// ============================================================================

export const apiClient = {
  /** GET /api/v1/services */
  async getServices(): Promise<ServiceItem[]> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      return inMemoryMockServices.filter((s) => s.isActive)
    }

    try {
      const { data } = await http.get<ApiEnvelopeDTO<ServiceDTO[]>>('/services')
      return (data.data ?? []).map(mapServiceDTO).filter((s) => s.isActive)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat katalog layanan.')
    }
  },

  /** GET /api/v1/barbers */
  async getBarbers(): Promise<BarberProfile[]> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      return inMemoryMockBarbers.map((b) => ({ ...b }))
    }

    try {
      const { data } = await http.get<ApiEnvelopeDTO<BarberDTO[]>>('/barbers')
      return (data.data ?? []).map(mapBarberDTO)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat daftar kapster.')
    }
  },

  /** GET /api/v1/barbers/:id/schedule?date= */
  async getBarberSchedule(barberId: string, date: string): Promise<BarberSchedule> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const barber = inMemoryMockBarbers.find((b) => b.id === barberId)
      if (!barber) {
        throw new ApiClientError('Kapster tidak ditemukan.', 'BARBER_NOT_FOUND', 404)
      }

      const bookings = loadMockBookings().filter(
        (bk) =>
          bk.barberId === barberId &&
          bk.bookingDate === date &&
          isSlotOccupiedStatus(bk.status),
      )
      const slotMap = new Map<string, BookingRecord>()
      for (const bk of bookings) {
        slotMap.set(bk.timeSlot, bk)
      }

      const slots: ScheduleSlot[] = OPERATIONAL_TIME_SLOTS.map((timeSlot) => {
        if (!isBarberBookable(barber)) {
          return { timeSlot, isAvailable: false, status: 'booked' }
        }
        const occupant = slotMap.get(timeSlot)
        if (!occupant) {
          return { timeSlot, isAvailable: true, status: 'available' }
        }
        const isConfirmed =
          occupant.status === 'confirmed' || occupant.status === 'in_progress'
        return {
          timeSlot,
          isAvailable: false,
          status: isConfirmed ? 'booked' : 'pending',
          bookingId: occupant.id,
        }
      })

      return {
        barberId: barber.id,
        barberStatus: barber.status,
        date,
        slots,
      }
    }

    try {
      const { data } = await http.get<ApiEnvelopeDTO<BarberScheduleDTO>>(
        `/barbers/${encodeURIComponent(barberId)}/schedule`,
        {
          params: { date },
        },
      )
      if (!data.data) {
        throw new ApiClientError('Data jadwal tidak tersedia.', 'NOT_FOUND', 404)
      }
      return mapScheduleDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat jadwal kapster.')
    }
  },

  /** POST /api/v1/bookings (BR-01, BR-02, BR-03, BR-06) */
  async createBooking(payload: CreateBookingPayload): Promise<BookingRecord> {
    const customerName = payload.customerName.trim()
    const customerPhone = payload.customerPhone.trim()

    if (customerName.length < 2) {
      throw new ApiClientError('Nama lengkap minimal 2 karakter.', 'VALIDATION_ERROR', 400)
    }
    if (customerPhone.replace(/\D/g, '').length < 9) {
      throw new ApiClientError('Nomor WhatsApp aktif minimal 9 digit.', 'VALIDATION_ERROR', 400)
    }
    if (payload.bookingDate < getTodayDateString()) {
      throw new ApiClientError('Tanggal tidak boleh sebelum hari ini.', 'INVALID_DATE', 400)
    }

    if (IS_MOCK_MODE) {
      await delay(300)
      const service = inMemoryMockServices.find((s) => s.id === payload.serviceId && s.isActive)
      if (!service) {
        throw new ApiClientError('Layanan tidak ditemukan.', 'SERVICE_NOT_FOUND', 404)
      }

      const barber = inMemoryMockBarbers.find((b) => b.id === payload.barberId)
      if (!barber) {
        throw new ApiClientError('Kapster tidak ditemukan.', 'BARBER_NOT_FOUND', 404)
      }
      if (!isBarberBookable(barber)) {
        throw new ApiClientError('Kapster sedang off.', 'BARBER_OFF', 409)
      }

      const bookings = loadMockBookings()
      const hasConflict = bookings.some(
        (bk) =>
          bk.barberId === barber.id &&
          bk.bookingDate === payload.bookingDate &&
          bk.timeSlot === payload.timeSlot &&
          isSlotOccupiedStatus(bk.status),
      )
      if (hasConflict) {
        throw new ApiClientError('Slot jam sudah terisi.', 'SLOT_ALREADY_BOOKED', 409)
      }

      const existingCodes = new Set(bookings.map((b) => b.bookingCode.toUpperCase()))
      const snapshot = createPriceSnapshot(service.price)

      const newBooking: BookingRecord = {
        id: `bk-${Date.now()}`,
        bookingCode: generateBookingCode(existingCodes),
        customerName,
        customerPhone,
        customerNotes: payload.customerNotes?.trim() || undefined,
        serviceId: service.id,
        serviceName: service.name,
        serviceDurationMinutes: service.durationMinutes,
        barberId: barber.id,
        barberName: barber.name,
        bookingDate: payload.bookingDate,
        timeSlot: payload.timeSlot,
        lockedPrice: snapshot.lockedPrice,
        dpAmount: snapshot.dpAmount,
        remainingAmount: snapshot.remainingAmount,
        status: 'pending_approval',
        dpExpiresAt: null,
        dpProofUrl: null,
        dpProofName: null,
        dpUploadedAt: null,
        rejectionReason: null,
        createdAt: new Date().toISOString(),
      }

      saveMockBookings([newBooking, ...bookings])
      return newBooking
    }

    try {
      const requestBody: CreateBookingRequestDTO = {
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_notes: payload.customerNotes?.trim() || '',
        service_id: payload.serviceId,
        barber_id: payload.barberId,
        booking_date: payload.bookingDate,
        time_slot: payload.timeSlot,
        booking_time: payload.timeSlot,
      }
      const { data } = await http.post<ApiEnvelopeDTO<BookingDTO>>('/bookings', requestBody)
      if (!data.data) {
        throw new ApiClientError('Respons booking tidak lengkap.', 'INVALID_RESPONSE', 500)
      }
      return mapBookingDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal mengajukan booking.')
    }
  },

  /** GET /api/v1/bookings/track?code=&phone= */
  async trackBooking(bookingCode: string, customerPhone?: string): Promise<BookingRecord> {
    const cleanCode = bookingCode.trim().toUpperCase()
    const cleanPhone = (customerPhone ?? '').trim()
    if (!cleanCode) {
      throw new ApiClientError('Masukkan kode booking.', 'VALIDATION_ERROR', 400)
    }

    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const bookings = loadMockBookings()
      const found = bookings.find(
        (bk) =>
          bk.bookingCode.toUpperCase() === cleanCode &&
          (!cleanPhone || bk.customerPhone.trim() === cleanPhone),
      )
      if (!found) {
        throw new ApiClientError(
          `Kode booking "${cleanCode}" tidak ditemukan.`,
          'BOOKING_NOT_FOUND',
          404,
        )
      }
      return { ...found }
    }

    if (!cleanPhone) {
      throw new ApiClientError('Masukkan nomor WhatsApp pemesan.', 'VALIDATION_ERROR', 400)
    }

    try {
      const { data } = await http.get<ApiEnvelopeDTO<BookingDTO>>('/bookings/track', {
        params: { code: cleanCode, phone: cleanPhone },
      })
      if (!data.data) {
        throw new ApiClientError('Booking tidak ditemukan.', 'BOOKING_NOT_FOUND', 404)
      }
      return mapBookingDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Booking tidak ditemukan.')
    }
  },

  /** POST /api/v1/bookings/:id/dp-proof (field multipart: 'proof') */
  async uploadDPProof(bookingIdOrCode: string, file: File): Promise<BookingRecord> {
    const cleanTarget = bookingIdOrCode.trim()
    validateDPProofFile(file)

    if (IS_MOCK_MODE) {
      await delay(300)
      const bookings = loadMockBookings()
      const idx = bookings.findIndex(
        (bk) =>
          bk.id === cleanTarget || bk.bookingCode.toUpperCase() === cleanTarget.toUpperCase(),
      )
      if (idx === -1) {
        throw new ApiClientError('Booking tidak ditemukan.', 'BOOKING_NOT_FOUND', 404)
      }

      const target = bookings[idx]
      if (isBookingExpired(target)) {
        bookings[idx] = { ...target, status: 'expired' }
        saveMockBookings(bookings)
        throw new ApiClientError('Batas waktu DP 60 menit telah habis.', 'DP_DEADLINE_EXPIRED', 409)
      }

      if (target.status !== 'awaiting_dp') {
        throw new ApiClientError(
          'Unggah bukti DP hanya tersedia saat status Menunggu DP 50%.',
          'INVALID_BOOKING_STATUS',
          409,
        )
      }

      const previewUrl = URL.createObjectURL(file)
      const updated: BookingRecord = {
        ...target,
        status: 'dp_submitted',
        dpProofUrl: previewUrl,
        dpProofName: file.name,
        dpUploadedAt: new Date().toISOString(),
      }
      bookings[idx] = updated
      saveMockBookings(bookings)
      return updated
    }

    try {
      const formData = new FormData()
      formData.append('proof', file)
      const { data } = await http.post<ApiEnvelopeDTO<BookingDTO>>(
        `/bookings/${encodeURIComponent(cleanTarget)}/dp-proof`,
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
        },
      )
      if (!data.data) {
        throw new ApiClientError('Gagal memproses bukti DP.', 'INVALID_RESPONSE', 500)
      }
      return mapBookingDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal mengunggah bukti DP.')
    }
  },

  /** POST /api/v1/auth/login — Portal Tim (owner / admin / barber) */
  async loginStaff(payload: StaffLoginPayload): Promise<StaffLoginResponse> {
    const identifier = payload.identifier.trim()
    const password = payload.password

    if (!identifier || !password) {
      throw new ApiClientError('Email/username dan kata sandi wajib diisi.', 'VALIDATION_ERROR', 400)
    }

    if (IS_MOCK_MODE) {
      await delay(300)
      const lower = identifier.toLowerCase()
      const mockStaffAccounts: Record<
        string,
        {
          id: string
          name: string
          email: string
          role: UserRole
          barberId?: string
          password: string
        }
      > = {
        'owner@bercukur.local': {
          id: 'usr-owner-1',
          name: 'Owner berCukur',
          email: 'owner@bercukur.local',
          role: 'owner',
          password: 'ChangeMe123!',
        },
        'admin@bercukur.local': {
          id: 'usr-admin-1',
          name: 'Admin Operasional',
          email: 'admin@bercukur.local',
          role: 'admin',
          password: 'ChangeMe123!',
        },
        'raka@bercukur.local': {
          id: 'usr-barber-1',
          name: 'Raka Pratama',
          email: 'raka@bercukur.local',
          role: 'barber',
          barberId: 'brb-raka',
          password: 'ChangeMe123!',
        },
      }

      const matched = mockStaffAccounts[lower]
      if (!matched || matched.password !== password) {
        throw new ApiClientError('Email/username atau kata sandi salah.', 'INVALID_CREDENTIALS', 401)
      }

      return {
        token: `mock-jwt-${matched.role}-${Date.now()}`,
        user: {
          id: matched.id,
          name: matched.name,
          email: matched.email,
          role: matched.role,
          barberId: matched.barberId,
        },
        mode: 'mock',
      }
    }

    try {
      const requestBody: StaffLoginRequestDTO = {
        email: identifier,
        username: identifier,
        password,
      }
      const { data } = await http.post<ApiEnvelopeDTO<StaffLoginResponseDTO>>(
        '/auth/login',
        requestBody,
      )
      if (!data.data?.token || !data.data?.user) {
        throw new ApiClientError('Respons autentikasi tidak valid.', 'INVALID_RESPONSE', 500)
      }
      const rawUser = data.data.user as StaffLoginResponseDTO['user'] & {
        barber?: { id?: string }
      }
      return {
        token: data.data.token,
        user: {
          id: rawUser.id,
          name: rawUser.name ?? rawUser.full_name ?? 'Staf berCukur',
          email: rawUser.email,
          role: normalizeUserRole(rawUser.role),
          barberId: rawUser.barber?.id,
        },
        mode: 'api',
      }
    } catch (err) {
      throw extractAxiosError(err, 'Email/username atau kata sandi salah.')
    }
  },

  // ==========================================================================
  // Staff Workspace Methods (Barber, Admin, Owner + Finance Gate)
  // ==========================================================================

  /** GET /api/v1/barber/bookings?date= — Antrean harian khusus role barber */
  async getBarberQueue(
    token: string,
    barberId: string | undefined,
    date: string,
  ): Promise<TimelineBookingItem[]> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const list = loadMockBookings()
        .filter((bk) => (!date || bk.bookingDate === date) && (!barberId || bk.barberId === barberId))
        .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot))
      return buildTimelineWithConflicts(list)
    }

    try {
      const { data } = await http.get<
        ApiEnvelopeDTO<Array<BookingDTO & { has_conflict?: boolean }>>
      >('/barber/bookings', {
        headers: authHeaders(token),
        params: { date: date || undefined },
      })
      return (data.data ?? []).map((item) => ({
        ...mapBookingDTO(item),
        hasConflict: Boolean(item.has_conflict),
      }))
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat antrean kapster.')
    }
  },

  /** GET /api/v1/admin/bookings (owner & admin) */
  async getAdminTimeline(
    token: string,
    date?: string,
    barberId?: string,
  ): Promise<TimelineBookingItem[]> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const list = loadMockBookings()
        .filter((bk) => (!date || bk.bookingDate === date) && (!barberId || bk.barberId === barberId))
        .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot))
      return buildTimelineWithConflicts(list)
    }

    try {
      const { data } = await http.get<
        ApiEnvelopeDTO<Array<BookingDTO & { has_conflict?: boolean }>>
      >('/admin/bookings', {
        headers: authHeaders(token),
        params: { date: date || undefined, barber_id: barberId || undefined },
      })
      return (data.data ?? []).map((item) => ({
        ...mapBookingDTO(item),
        hasConflict: Boolean(item.has_conflict),
      }))
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat timeline booking.')
    }
  },

  /** PATCH /api/v1/bookings/:id/start */
  async startBooking(token: string, bookingId: string): Promise<BookingRecord> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const bookings = loadMockBookings()
      const idx = bookings.findIndex((b) => b.id === bookingId)
      if (idx === -1) throw new ApiClientError('Booking tidak ditemukan.', 'BOOKING_NOT_FOUND', 404)
      if (bookings[idx].status !== 'confirmed') {
        throw new ApiClientError('Hanya booking confirmed yang bisa dimulai.', 'INVALID_STATUS', 409)
      }
      const updated: BookingRecord = { ...bookings[idx], status: 'in_progress' }
      bookings[idx] = updated
      saveMockBookings(bookings)
      return updated
    }

    try {
      const { data } = await http.patch<ApiEnvelopeDTO<BookingDTO>>(
        `/bookings/${encodeURIComponent(bookingId)}/start`,
        {},
        { headers: authHeaders(token) },
      )
      if (!data.data) throw new ApiClientError('Gagal memulai sesi.', 'INVALID_RESPONSE', 500)
      return mapBookingDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memulai sesi.')
    }
  },

  /** PATCH /api/v1/bookings/:id/complete */
  async completeBooking(token: string, bookingId: string): Promise<BookingRecord> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const bookings = loadMockBookings()
      const idx = bookings.findIndex((b) => b.id === bookingId)
      if (idx === -1) throw new ApiClientError('Booking tidak ditemukan.', 'BOOKING_NOT_FOUND', 404)
      if (bookings[idx].status !== 'in_progress') {
        throw new ApiClientError(
          'Hanya booking in_progress yang bisa diselesaikan.',
          'INVALID_STATUS',
          409,
        )
      }
      const updated: BookingRecord = { ...bookings[idx], status: 'completed' }
      bookings[idx] = updated
      saveMockBookings(bookings)
      return updated
    }

    try {
      const { data } = await http.patch<ApiEnvelopeDTO<BookingDTO>>(
        `/bookings/${encodeURIComponent(bookingId)}/complete`,
        {},
        { headers: authHeaders(token) },
      )
      if (!data.data) throw new ApiClientError('Gagal menyelesaikan sesi.', 'INVALID_RESPONSE', 500)
      return mapBookingDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal menyelesaikan sesi.')
    }
  },

  /** GET /api/v1/barber/earnings */
  async getMyEarnings(token: string, barberId?: string): Promise<BarberEarningsSummary> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const targetId = barberId || 'brb-raka'
      const barber = inMemoryMockBarbers.find((b) => b.id === targetId)
      const completed = loadMockBookings().filter(
        (bk) => bk.barberId === targetId && bk.status === 'completed',
      )
      const totalServiceAmount = completed.reduce((acc, bk) => acc + bk.lockedPrice, 0)
      return {
        barberId: targetId,
        barberName: barber?.name ?? 'Kapster',
        totalCompleted: completed.length,
        totalServiceAmount,
        totalBarberIncome: Math.round(totalServiceAmount * 0.5),
        commissionRate: 0.5,
      }
    }

    try {
      const { data } = await http.get<
        ApiEnvelopeDTO<{
          barber_id: string
          barber_name?: string
          total_completed: number
          total_service_amount: number
          total_barber_income: number
          commission_rate: number
        }>
      >('/barber/earnings', { headers: authHeaders(token) })
      const d = data.data
      return {
        barberId: d?.barber_id ?? barberId ?? '',
        barberName: d?.barber_name ?? 'Kapster',
        totalCompleted: d?.total_completed ?? 0,
        totalServiceAmount: d?.total_service_amount ?? 0,
        totalBarberIncome: d?.total_barber_income ?? 0,
        commissionRate: d?.commission_rate ?? 0.5,
      }
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat pendapatan kapster.')
    }
  },

  /** GET /api/v1/admin/earnings?from=&to= — Rekap komisi per kapster (Owner & Admin) */
  async getAdminEarnings(
    token: string,
    from?: string,
    to?: string,
  ): Promise<BarberEarningsSummary[]> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const currentMonth = getTodayDateString().slice(0, 7)
      const targetMonth = from ? from.slice(0, 7) : currentMonth
      const monthFactor = (() => {
        const parts = targetMonth.split('-').map(Number)
        if (parts.length !== 2 || parts.some(Number.isNaN)) return 1
        const seed = ((parts[0] * 12 + parts[1]) % 6)
        return [0.84, 0.92, 1.0, 0.88, 1.06, 0.95][seed] ?? 1
      })()

      const completed = loadMockBookings().filter(
        (bk) =>
          bk.status === 'completed' &&
          (!from || bk.bookingDate >= from) &&
          (!to || bk.bookingDate <= to),
      )

      const baseSessions = [16, 13, 9, 4]
      const baseRevenue = [1680000, 1430000, 1080000, 440000]

      return inMemoryMockBarbers.map((barber, index) => {
        const live = completed.filter((bk) => bk.barberId === barber.id)
        const liveAmount = live.reduce((acc, bk) => acc + bk.lockedPrice, 0)
        const histSessions = Math.max(0, Math.round((baseSessions[index] ?? 6) * monthFactor))
        const histRevenue = Math.round((baseRevenue[index] ?? 550000) * monthFactor)
        const totalServiceAmount = histRevenue + liveAmount
        return {
          barberId: barber.id,
          barberName: barber.name,
          totalCompleted: histSessions + live.length,
          totalServiceAmount,
          totalBarberIncome: Math.round(totalServiceAmount * 0.5),
          commissionRate: 0.5,
        }
      })
    }

    try {
      const { data } = await http.get<
        ApiEnvelopeDTO<
          Array<{
            barber_id: string
            barber_name?: string
            total_completed: number
            total_service_amount: number
            total_barber_income: number
            commission_rate: number
          }>
        >
      >('/admin/earnings', {
        headers: authHeaders(token),
        params: {
          from: from || undefined,
          to: to || undefined,
        },
      })
      return (data.data ?? []).map((item) => ({
        barberId: item.barber_id,
        barberName: item.barber_name || 'Kapster',
        totalCompleted: item.total_completed ?? 0,
        totalServiceAmount: Number(item.total_service_amount) || 0,
        totalBarberIncome: Number(item.total_barber_income) || 0,
        commissionRate: Number(item.commission_rate) || 0.5,
      }))
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat performa komisi kapster.')
    }
  },

  /** PATCH /api/v1/admin/barbers/:id/status */
  async updateBarberStatus(
    token: string,
    barberId: string,
    status: BarberStatus,
  ): Promise<BarberProfile> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const idx = inMemoryMockBarbers.findIndex((b) => b.id === barberId)
      if (idx === -1) throw new ApiClientError('Kapster tidak ditemukan.', 'BARBER_NOT_FOUND', 404)
      inMemoryMockBarbers[idx] = { ...inMemoryMockBarbers[idx], status }
      return { ...inMemoryMockBarbers[idx] }
    }

    try {
      const { data } = await http.patch<ApiEnvelopeDTO<BarberDTO>>(
        `/admin/barbers/${encodeURIComponent(barberId)}/status`,
        { status },
        { headers: authHeaders(token) },
      )
      if (!data.data) throw new ApiClientError('Gagal memperbarui status.', 'INVALID_RESPONSE', 500)
      return mapBarberDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memperbarui status kapster.')
    }
  },

  /** PATCH /api/v1/admin/bookings/:id/approve */
  async approveBooking(token: string, bookingId: string): Promise<BookingRecord> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const bookings = loadMockBookings()
      const idx = bookings.findIndex((b) => b.id === bookingId)
      if (idx === -1) throw new ApiClientError('Booking tidak ditemukan.', 'BOOKING_NOT_FOUND', 404)
      const updated: BookingRecord = {
        ...bookings[idx],
        status: 'awaiting_dp',
        dpExpiresAt: createDPDeadlineISO(),
      }
      bookings[idx] = updated
      saveMockBookings(bookings)
      return updated
    }

    try {
      const { data } = await http.patch<ApiEnvelopeDTO<BookingDTO>>(
        `/admin/bookings/${encodeURIComponent(bookingId)}/approve`,
        {},
        { headers: authHeaders(token) },
      )
      if (!data.data) throw new ApiClientError('Gagal menyetujui booking.', 'INVALID_RESPONSE', 500)
      return mapBookingDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal menyetujui booking.')
    }
  },

  /** PATCH /api/v1/admin/bookings/:id/reject */
  async rejectBooking(token: string, bookingId: string, reason: string): Promise<BookingRecord> {
    const cleanReason = reason.trim() || 'Jadwal tidak tersedia.'
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const bookings = loadMockBookings()
      const idx = bookings.findIndex((b) => b.id === bookingId)
      if (idx === -1) throw new ApiClientError('Booking tidak ditemukan.', 'BOOKING_NOT_FOUND', 404)
      const updated: BookingRecord = {
        ...bookings[idx],
        status: 'rejected',
        rejectionReason: cleanReason,
      }
      bookings[idx] = updated
      saveMockBookings(bookings)
      return updated
    }

    try {
      const { data } = await http.patch<ApiEnvelopeDTO<BookingDTO>>(
        `/admin/bookings/${encodeURIComponent(bookingId)}/reject`,
        { reason: cleanReason },
        { headers: authHeaders(token) },
      )
      if (!data.data) throw new ApiClientError('Gagal menolak booking.', 'INVALID_RESPONSE', 500)
      return mapBookingDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal menolak booking.')
    }
  },

  /** PATCH /api/v1/admin/bookings/:id/verify-dp */
  async verifyDP(token: string, bookingId: string): Promise<BookingRecord> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const bookings = loadMockBookings()
      const idx = bookings.findIndex((b) => b.id === bookingId)
      if (idx === -1) throw new ApiClientError('Booking tidak ditemukan.', 'BOOKING_NOT_FOUND', 404)
      const updated: BookingRecord = { ...bookings[idx], status: 'confirmed' }
      bookings[idx] = updated
      saveMockBookings(bookings)
      return updated
    }

    try {
      const { data } = await http.patch<ApiEnvelopeDTO<BookingDTO>>(
        `/admin/bookings/${encodeURIComponent(bookingId)}/verify-dp`,
        {},
        { headers: authHeaders(token) },
      )
      if (!data.data) throw new ApiClientError('Gagal memverifikasi DP.', 'INVALID_RESPONSE', 500)
      return mapBookingDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memverifikasi DP.')
    }
  },

  /** PATCH /api/v1/admin/bookings/:id/reschedule */
  async rescheduleBooking(
    token: string,
    bookingId: string,
    bookingDate: string,
    timeSlot: string,
  ): Promise<BookingRecord> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const bookings = loadMockBookings()
      const idx = bookings.findIndex((b) => b.id === bookingId)
      if (idx === -1) throw new ApiClientError('Booking tidak ditemukan.', 'BOOKING_NOT_FOUND', 404)
      const updated: BookingRecord = { ...bookings[idx], bookingDate, timeSlot }
      bookings[idx] = updated
      saveMockBookings(bookings)
      return updated
    }

    try {
      const { data } = await http.patch<ApiEnvelopeDTO<BookingDTO>>(
        `/admin/bookings/${encodeURIComponent(bookingId)}/reschedule`,
        { booking_date: bookingDate, booking_time: timeSlot, time_slot: timeSlot },
        { headers: authHeaders(token) },
      )
      if (!data.data) throw new ApiClientError('Gagal mengubah jadwal.', 'INVALID_RESPONSE', 500)
      return mapBookingDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal mengubah jadwal.')
    }
  },

  /** POST /api/v1/admin/services */
  async createService(token: string, payload: CreateServicePayload): Promise<ServiceItem> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const snap = createPriceSnapshot(payload.price)
      const created: ServiceItem = {
        id: `svc-${Date.now()}`,
        name: payload.name.trim(),
        summary: payload.summary.trim(),
        durationMinutes: payload.durationMinutes,
        price: snap.lockedPrice,
        dpAmount: snap.dpAmount,
        remainingAmount: snap.remainingAmount,
        isActive: true,
      }
      inMemoryMockServices = [...inMemoryMockServices, created]
      return created
    }

    try {
      const { data } = await http.post<ApiEnvelopeDTO<ServiceDTO>>(
        '/admin/services',
        {
          name: payload.name.trim(),
          description: payload.summary.trim(),
          summary: payload.summary.trim(),
          duration_minutes: payload.durationMinutes,
          price: payload.price,
        },
        { headers: authHeaders(token) },
      )
      if (!data.data) throw new ApiClientError('Gagal menambah layanan.', 'INVALID_RESPONSE', 500)
      return mapServiceDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal menambah layanan.')
    }
  },

  /** PUT /api/v1/admin/services/:id */
  async updateService(
    token: string,
    serviceId: string,
    payload: UpdateServicePayload,
  ): Promise<ServiceItem> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const idx = inMemoryMockServices.findIndex((s) => s.id === serviceId)
      if (idx === -1) throw new ApiClientError('Layanan tidak ditemukan.', 'SERVICE_NOT_FOUND', 404)
      const snap = createPriceSnapshot(payload.price)
      const updated: ServiceItem = {
        ...inMemoryMockServices[idx],
        name: payload.name.trim(),
        summary: payload.summary.trim(),
        durationMinutes: payload.durationMinutes,
        price: snap.lockedPrice,
        dpAmount: snap.dpAmount,
        remainingAmount: snap.remainingAmount,
        isActive: payload.isActive ?? inMemoryMockServices[idx].isActive,
      }
      inMemoryMockServices[idx] = updated
      return updated
    }

    try {
      const { data } = await http.put<ApiEnvelopeDTO<ServiceDTO>>(
        `/admin/services/${encodeURIComponent(serviceId)}`,
        {
          name: payload.name.trim(),
          description: payload.summary.trim(),
          summary: payload.summary.trim(),
          duration_minutes: payload.durationMinutes,
          price: payload.price,
          is_active: payload.isActive,
        },
        { headers: authHeaders(token) },
      )
      if (!data.data) throw new ApiClientError('Gagal memperbarui layanan.', 'INVALID_RESPONSE', 500)
      return mapServiceDTO(data.data)
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memperbarui layanan.')
    }
  },

  /** DELETE /api/v1/admin/services/:id */
  async deleteService(token: string, serviceId: string): Promise<void> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      inMemoryMockServices = inMemoryMockServices.map((s) =>
        s.id === serviceId ? { ...s, isActive: false } : s,
      )
      return
    }

    try {
      await http.delete(`/admin/services/${encodeURIComponent(serviceId)}`, {
        headers: authHeaders(token),
      })
    } catch (err) {
      throw extractAxiosError(err, 'Gagal menonaktifkan layanan.')
    }
  },

  /** Daftar akun staf (Owner) */
  async getStaffAccounts(token: string): Promise<StaffAccountRecord[]> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      return inMemoryMockStaff.map((s) => ({ ...s }))
    }

    try {
      const { data } = await http.get<ApiEnvelopeDTO<BarberDTO[]>>('/barbers', {
        headers: authHeaders(token),
      })
      return (data.data ?? []).map((b) => ({
        id: b.user_id ?? b.user?.id ?? b.id,
        name: b.name ?? b.user?.full_name ?? 'Kapster',
        email: b.user?.email ?? '-',
        phone: b.user?.phone ?? '-',
        role: 'barber' as const,
        specialty: b.specialty,
        isActive: true,
      }))
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat daftar staf.')
    }
  },

  /** Tambah staf baru (Barber via POST /admin/barbers, Admin via POST /auth/register-admin) */
  async createStaffAccount(
    token: string,
    payload: CreateStaffAccountPayload,
  ): Promise<StaffAccountRecord> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const created: StaffAccountRecord = {
        id: `usr-${Date.now()}`,
        name: payload.name.trim(),
        email: payload.email.trim().toLowerCase(),
        phone: payload.phone.trim(),
        role: payload.role,
        specialty: payload.specialty?.trim() || undefined,
        isActive: true,
      }
      inMemoryMockStaff = [...inMemoryMockStaff, created]
      if (payload.role === 'barber') {
        inMemoryMockBarbers = [
          ...inMemoryMockBarbers,
          {
            id: `brb-${Date.now()}`,
            name: created.name,
            role: 'Barber',
            specialty: created.specialty || 'Precision Cut',
            experienceYears: 2,
            status: 'ready',
          },
        ]
      }
      return created
    }

    try {
      if (payload.role === 'barber') {
        const { data } = await http.post<ApiEnvelopeDTO<BarberDTO>>(
          '/admin/barbers',
          {
            full_name: payload.name.trim(),
            email: payload.email.trim(),
            phone: payload.phone.trim(),
            password: payload.password,
            specialty: payload.specialty?.trim() || '',
          },
          { headers: authHeaders(token) },
        )
        return {
          id: data.data?.id ?? `brb-${Date.now()}`,
          name: payload.name.trim(),
          email: payload.email.trim().toLowerCase(),
          phone: payload.phone.trim(),
          role: 'barber',
          specialty: payload.specialty?.trim(),
          isActive: true,
        }
      }

      const { data: adminRes } = await http.post<ApiEnvelopeDTO<{ id?: string }>>(
        '/auth/register-admin',
        {
          full_name: payload.name.trim(),
          email: payload.email.trim(),
          phone: payload.phone.trim(),
          password: payload.password,
          invite_code:
            payload.inviteCode?.trim() ||
            (import.meta.env.VITE_ADMIN_INVITE_CODE ?? '').trim() ||
            'BERCUKUR-ADMIN-2026',
        },
        { headers: authHeaders(token) },
      )
      return {
        id: adminRes.data?.id ?? `adm-${Date.now()}`,
        name: payload.name.trim(),
        email: payload.email.trim().toLowerCase(),
        phone: payload.phone.trim(),
        role: 'admin',
        isActive: true,
      }
    } catch (err) {
      throw extractAxiosError(err, 'Gagal menambahkan staf.')
    }
  },

  /** GET /api/v1/owner/finance/auth/status */
  async getFinanceAuthStatus(token: string): Promise<{ isConfigured: boolean }> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      return { isConfigured: true }
    }

    try {
      const { data } = await http.get<ApiEnvelopeDTO<{ is_configured?: boolean }>>(
        '/owner/finance/auth/status',
        { headers: authHeaders(token) },
      )
      return { isConfigured: Boolean(data.data?.is_configured) }
    } catch (err) {
      throw extractAxiosError(err, 'Gagal mengecek status keuangan.')
    }
  },

  /** POST /api/v1/owner/finance/auth/setup */
  async setupFinancePassword(token: string, password: string): Promise<void> {
    if (password.trim().length < 6) {
      throw new ApiClientError('Password keuangan minimal 6 karakter.', 'WEAK_FINANCE_PASSWORD', 400)
    }

    if (IS_MOCK_MODE) {
      await delay(250)
      return
    }

    try {
      await http.post(
        '/owner/finance/auth/setup',
        { password },
        { headers: authHeaders(token) },
      )
    } catch (err) {
      throw extractAxiosError(err, 'Gagal mengatur password keuangan.')
    }
  },

  /** POST /api/v1/owner/finance/auth/verify — Gerbang finance_token khusus Owner */
  async verifyFinancePassword(token: string, password: string): Promise<FinanceAuthResponse> {
    if (!password.trim()) {
      throw new ApiClientError('Masukkan kata sandi keuangan.', 'VALIDATION_ERROR', 400)
    }

    if (IS_MOCK_MODE) {
      await delay(280)
      if (password !== 'Finance123!' && password !== 'ChangeMe123!') {
        throw new ApiClientError('Kata sandi keuangan salah.', 'INVALID_FINANCE_PASSWORD', 401)
      }
      return {
        financeToken: `mock-finance-token-${Date.now()}`,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      }
    }

    try {
      const { data } = await http.post<
        ApiEnvelopeDTO<{ finance_token: string; expires_in_seconds?: number; expires_at?: string }>
      >(
        '/owner/finance/auth/verify',
        { password },
        { headers: authHeaders(token) },
      )
      if (!data.data?.finance_token) {
        throw new ApiClientError('Token keuangan tidak diterima.', 'INVALID_RESPONSE', 500)
      }
      const ttlMs = (data.data.expires_in_seconds ?? 1800) * 1000
      return {
        financeToken: data.data.finance_token,
        expiresAt: data.data.expires_at ?? new Date(Date.now() + ttlMs).toISOString(),
      }
    } catch (err) {
      throw extractAxiosError(err, 'Verifikasi kata sandi keuangan gagal.')
    }
  },

  /** GET /api/v1/owner/finance/reports/monthly */
  async getMonthlyFinanceReport(
    token: string,
    financeToken: string,
    month: string,
  ): Promise<MonthlyFinanceReport> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const currentMonth = getTodayDateString().slice(0, 7)
      const isCurrent = month === currentMonth
      const parts = month.split('-').map(Number)
      const seed =
        parts.length === 2 && !parts.some(Number.isNaN) ? (parts[0] * 12 + parts[1]) % 6 : 2
      const factor = isCurrent ? 1 : ([0.78, 0.89, 0.94, 0.85, 1.07, 0.96][seed] ?? 0.9)

      const completed = loadMockBookings().filter(
        (b) => b.status === 'completed' && b.bookingDate.startsWith(month),
      )
      const bookingRevenue = completed.reduce((acc, b) => acc + b.lockedPrice, 0)
      const baseRevenue = Math.round(4850000 * factor) + bookingRevenue
      const barberComm = Math.round(baseRevenue * 0.5)
      const manualComm = isCurrent
        ? inMemoryMockManualCommissions.reduce((acc, c) => acc + c.amount, 0)
        : Math.round(150000 * factor)
      const expenses = isCurrent
        ? inMemoryMockExpenses.reduce((acc, e) => acc + e.amount, 0)
        : Math.round(1250000 * factor)
      return {
        month,
        totalRevenue: baseRevenue,
        totalBarberCommission: barberComm,
        totalManualCommission: manualComm,
        manualBarberCommission: manualComm,
        totalOperationalExpense: expenses,
        netProfit: baseRevenue - barberComm - manualComm - expenses,
        completedBookings: Math.round(42 * factor) + completed.length,
      }
    }

    try {
      const { data } = await http.get<
        ApiEnvelopeDTO<{
          month?: string
          completed_bookings_count?: number
          gross_service_revenue?: number
          automatic_barber_commissions?: number
          manual_commissions?: number
          manual_barber_commissions?: number
          operational_expenses?: number
          net_profit?: number
        }>
      >('/owner/finance/reports/monthly', {
        headers: financeHeaders(token, financeToken),
        params: { month },
      })
      const d = data.data
      return {
        month: d?.month ?? month,
        totalRevenue: Number(d?.gross_service_revenue) || 0,
        totalBarberCommission: Number(d?.automatic_barber_commissions) || 0,
        totalManualCommission: Number(d?.manual_commissions) || 0,
        manualBarberCommission: Number(d?.manual_barber_commissions) || 0,
        totalOperationalExpense: Number(d?.operational_expenses) || 0,
        netProfit: Number(d?.net_profit) || 0,
        completedBookings: Number(d?.completed_bookings_count) || 0,
      }
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat laporan keuangan.')
    }
  },

  /** Multi-period financial series untuk Interactive Financial Chart Owner (/api/v1/owner/finance/reports/monthly) */
  async getFinanceChartSeries(
    token: string,
    financeToken: string,
    endMonth: string,
    monthCount: 3 | 6 | 12,
    bookingsSnapshot?: TimelineBookingItem[],
  ): Promise<MonthlyFinanceChartPoint[]> {
    const monthKeys = getRecentMonthKeys(endMonth, monthCount)
    const dpEligibleStatuses: readonly BookingStatus[] = [
      'dp_submitted',
      'confirmed',
      'in_progress',
      'completed',
    ]

    const [reports, allBookings] = await Promise.all([
      Promise.all(
        monthKeys.map((monthKey) => this.getMonthlyFinanceReport(token, financeToken, monthKey)),
      ),
      bookingsSnapshot
        ? Promise.resolve(bookingsSnapshot)
        : this.getAdminTimeline(token).catch(() => [] as TimelineBookingItem[]),
    ])

    const dpByMonth = new Map<string, number>()
    for (const bk of allBookings) {
      if (!dpEligibleStatuses.includes(bk.status)) continue
      const monthKey = bk.bookingDate.slice(0, 7)
      dpByMonth.set(monthKey, (dpByMonth.get(monthKey) ?? 0) + (Number(bk.dpAmount) || 0))
    }

    return reports.map((report) => {
      const bookingDpSum = dpByMonth.get(report.month) ?? 0
      const completedBaselineDp = calculateDPAmount(report.totalRevenue)
      // Total DP masuk mencakup DP dari booking yang sudah setor/terkonfirmasi pada bulan tsb,
      // minimal sebesar 50% DP dari layanan yang sudah selesai (BR-03 & BR-06).
      const dpCollected = Math.max(bookingDpSum, completedBaselineDp)
      const barberCommission =
        report.totalBarberCommission + (report.manualBarberCommission ?? 0)

      return {
        month: report.month,
        label: formatMonthShort(report.month),
        grossRevenue: report.totalRevenue,
        dpCollected,
        barberCommission,
        manualCommission: report.totalManualCommission,
        operationalExpense: report.totalOperationalExpense,
        netProfit: report.netProfit,
        completedBookings: report.completedBookings,
      }
    })
  },

  /** GET /api/v1/owner/finance/expenses */
  async getOperationalExpenses(
    token: string,
    financeToken: string,
    month?: string,
  ): Promise<OperationalExpense[]> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      return inMemoryMockExpenses.map((e) => ({ ...e }))
    }

    try {
      const { data } = await http.get<
        ApiEnvelopeDTO<{
          items?: Array<{
            id: string
            category: string
            title: string
            notes?: string
            amount: number
            expense_date: string
          }>
        }>
      >('/owner/finance/expenses', {
        headers: financeHeaders(token, financeToken),
        params: { month: month || undefined },
      })
      return (data.data?.items ?? []).map((e) => ({
        id: e.id,
        category: e.category,
        description: e.title || e.notes || '-',
        amount: e.amount,
        expenseDate: e.expense_date.includes('T') ? e.expense_date.slice(0, 10) : e.expense_date,
      }))
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat pengeluaran operasional.')
    }
  },

  /** POST /api/v1/owner/finance/expenses */
  async createOperationalExpense(
    token: string,
    financeToken: string,
    payload: CreateExpensePayload,
  ): Promise<OperationalExpense> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const created: OperationalExpense = {
        id: `exp-${Date.now()}`,
        category: payload.category.trim(),
        description: payload.description.trim(),
        amount: Math.round(payload.amount),
        expenseDate: payload.expenseDate,
      }
      inMemoryMockExpenses = [created, ...inMemoryMockExpenses]
      return created
    }

    try {
      const { data } = await http.post<
        ApiEnvelopeDTO<{
          id: string
          category: string
          title: string
          amount: number
          expense_date: string
        }>
      >(
        '/owner/finance/expenses',
        {
          category: payload.category.trim(),
          title: payload.description.trim(),
          amount: payload.amount,
          expense_date: payload.expenseDate,
          notes: '',
        },
        { headers: financeHeaders(token, financeToken) },
      )
      const e = data.data
      if (!e) throw new ApiClientError('Gagal mencatat pengeluaran.', 'INVALID_RESPONSE', 500)
      return {
        id: e.id,
        category: e.category,
        description: e.title,
        amount: e.amount,
        expenseDate: e.expense_date.includes('T') ? e.expense_date.slice(0, 10) : e.expense_date,
      }
    } catch (err) {
      throw extractAxiosError(err, 'Gagal mencatat pengeluaran.')
    }
  },

  /** DELETE /api/v1/owner/finance/expenses/:id */
  async deleteOperationalExpense(
    token: string,
    financeToken: string,
    expenseId: string,
  ): Promise<void> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      inMemoryMockExpenses = inMemoryMockExpenses.filter((e) => e.id !== expenseId)
      return
    }

    try {
      await http.delete(`/owner/finance/expenses/${encodeURIComponent(expenseId)}`, {
        headers: financeHeaders(token, financeToken),
      })
    } catch (err) {
      throw extractAxiosError(err, 'Gagal menghapus pengeluaran operasional.')
    }
  },

  /** GET /api/v1/owner/finance/commissions */
  async getManualCommissions(
    token: string,
    financeToken: string,
    month?: string,
  ): Promise<ManualCommission[]> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      return inMemoryMockManualCommissions.map((c) => ({ ...c }))
    }

    try {
      const { data } = await http.get<
        ApiEnvelopeDTO<{
          items?: Array<{
            id: string
            staff_user_id: string
            barber_id?: string | null
            amount: number
            notes: string
            created_at: string
            staff_user?: { full_name?: string }
          }>
        }>
      >('/owner/finance/commissions', {
        headers: financeHeaders(token, financeToken),
        params: { month: month || undefined },
      })
      return (data.data?.items ?? []).map((c) => ({
        id: c.id,
        barberId: c.barber_id ?? c.staff_user_id,
        barberName: c.staff_user?.full_name ?? 'Staf',
        amount: c.amount,
        note: c.notes,
        commissionDate: c.created_at.includes('T') ? c.created_at.slice(0, 10) : c.created_at,
      }))
    } catch (err) {
      throw extractAxiosError(err, 'Gagal memuat komisi manual.')
    }
  },

  /** POST /api/v1/owner/finance/commissions */
  async createManualCommission(
    token: string,
    financeToken: string,
    payload: CreateManualCommissionPayload,
  ): Promise<ManualCommission> {
    if (IS_MOCK_MODE) {
      await delay(MOCK_DELAY_MS)
      const barber = inMemoryMockBarbers.find(
        (b) => b.userId === payload.staffUserId || b.id === payload.barberId,
      )
      const created: ManualCommission = {
        id: `com-${Date.now()}`,
        barberId: barber?.id ?? payload.staffUserId,
        barberName: barber?.name ?? 'Kapster',
        amount: Math.round(payload.amount),
        note: payload.note.trim(),
        commissionDate: payload.commissionDate,
      }
      inMemoryMockManualCommissions = [created, ...inMemoryMockManualCommissions]
      return created
    }

    try {
      const { data } = await http.post<
        ApiEnvelopeDTO<{
          id: string
          staff_user_id: string
          barber_id?: string | null
          amount: number
          notes: string
          created_at: string
          staff_user?: { full_name?: string }
        }>
      >(
        '/owner/finance/commissions',
        {
          staff_user_id: payload.staffUserId,
          amount: payload.amount,
          notes: payload.note.trim(),
        },
        { headers: financeHeaders(token, financeToken) },
      )
      const c = data.data
      if (!c) throw new ApiClientError('Gagal mencatat komisi manual.', 'INVALID_RESPONSE', 500)
      return {
        id: c.id,
        barberId: c.barber_id ?? c.staff_user_id,
        barberName: c.staff_user?.full_name ?? 'Staf',
        amount: c.amount,
        note: c.notes,
        commissionDate: c.created_at.includes('T') ? c.created_at.slice(0, 10) : c.created_at,
      }
    } catch (err) {
      throw extractAxiosError(err, 'Gagal mencatat komisi manual.')
    }
  },
}
