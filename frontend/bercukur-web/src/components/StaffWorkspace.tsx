import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  Calendar,
  Check,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react'
import {
  BARBER_STATUS_META,
  formatDisplayDate,
  formatRupiah,
  getMonthDateBounds,
  getTodayDateString,
  OPERATIONAL_TIME_SLOTS,
  type BarberEarningsSummary,
  type BarberProfile,
  type BarberStatus,
  type ManualCommission,
  type MonthlyFinanceChartPoint,
  type MonthlyFinanceReport,
  type OperationalExpense,
  type ServiceItem,
  type StaffAccountRecord,
  type StaffLoginResponse,
  type TimelineBookingItem,
} from '../data/barbershopData'
import { apiClient, ApiClientError, IS_MOCK_MODE } from '../services/apiClient'
import { OwnerFinancialChart } from './OwnerFinancialChart'

interface StaffWorkspaceProps {
  session: StaffLoginResponse
  onLogout: () => void
}

type OwnerTab = 'ops' | 'services' | 'staff' | 'finance'

const ROLE_LABEL: Record<StaffLoginResponse['user']['role'], string> = {
  owner: 'Owner',
  admin: 'Admin',
  barber: 'Barber',
}

const BOOKING_STATUS_BADGE: Record<string, string> = {
  pending_approval: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  awaiting_dp: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  dp_submitted: 'border-violet-400/30 bg-violet-400/10 text-violet-200',
  confirmed: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  in_progress: 'border-white/40 bg-white/15 text-white',
  completed: 'border-white/20 bg-white/5 text-white/75',
  rejected: 'border-red-400/30 bg-red-500/10 text-red-200',
  expired: 'border-white/15 bg-white/5 text-white/45',
}

const BOOKING_STATUS_TEXT: Record<string, string> = {
  pending_approval: 'Menunggu ACC',
  awaiting_dp: 'Menunggu DP',
  dp_submitted: 'Verifikasi DP',
  confirmed: 'Terkonfirmasi',
  in_progress: 'Berlangsung',
  completed: 'Selesai',
  rejected: 'Ditolak',
  expired: 'Kedaluwarsa',
}

export function StaffWorkspace({ session, onLogout }: StaffWorkspaceProps) {
  const { user, token } = session
  const isOwner = user.role === 'owner'
  const isAdminOrOwner = user.role === 'admin' || user.role === 'owner'

  const [ownerTab, setOwnerTab] = useState<OwnerTab>('ops')
  const [selectedDate, setSelectedDate] = useState(getTodayDateString())
  const [barbers, setBarbers] = useState<BarberProfile[]>([])
  const [services, setServices] = useState<ServiceItem[]>([])
  const [timeline, setTimeline] = useState<TimelineBookingItem[]>([])
  const [allPendingBookings, setAllPendingBookings] = useState<TimelineBookingItem[]>([])
  const [barberEarnings, setBarberEarnings] = useState<BarberEarningsSummary | null>(null)
  const [staffAccounts, setStaffAccounts] = useState<StaffAccountRecord[]>([])
  const [sessionAdmins, setSessionAdmins] = useState<StaffAccountRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [actionBusyId, setActionBusyId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  // Reschedule inline state
  const [rescheduleTargetId, setRescheduleTargetId] = useState<string | null>(null)
  const [rescheduleBarberId, setRescheduleBarberId] = useState<string>('')
  const [rescheduleDate, setRescheduleDate] = useState(getTodayDateString())
  const [rescheduleSlot, setRescheduleSlot] = useState('14:00')
  const [rescheduleSlots, setRescheduleSlots] = useState<string[]>([...OPERATIONAL_TIME_SLOTS])

  // Reject inline reason state (QA-12)
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null)
  const [rejectReason, setRejectReason] = useState('')

  // Owner: Service CRUD state
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null)
  const [svcName, setSvcName] = useState('')
  const [svcSummary, setSvcSummary] = useState('')
  const [svcDuration, setSvcDuration] = useState('45')
  const [svcPrice, setSvcPrice] = useState('')

  // Owner: Add Staff state
  const [staffName, setStaffName] = useState('')
  const [staffEmail, setStaffEmail] = useState('')
  const [staffPhone, setStaffPhone] = useState('')
  const [staffPassword, setStaffPassword] = useState('')
  const [staffRole, setStaffRole] = useState<'admin' | 'barber'>('barber')
  const [staffSpecialty, setStaffSpecialty] = useState('')
  const [staffInviteCode, setStaffInviteCode] = useState(
    () => (import.meta.env.VITE_ADMIN_INVITE_CODE ?? '').trim() || 'BERCUKUR-ADMIN-2026',
  )

  // Owner: Finance Gate (finance_token) & Finance Data
  const [financeToken, setFinanceToken] = useState<string | null>(null)
  const [financeConfigured, setFinanceConfigured] = useState<boolean>(true)
  const [financePassword, setFinancePassword] = useState('')
  const [financeVerifying, setFinanceVerifying] = useState(false)
  const [financeMonth, setFinanceMonth] = useState(() => getTodayDateString().slice(0, 7))
  const [financePeriodMonths, setFinancePeriodMonths] = useState<3 | 6>(6)
  const [financeReport, setFinanceReport] = useState<MonthlyFinanceReport | null>(null)
  const [financeChartSeries, setFinanceChartSeries] = useState<MonthlyFinanceChartPoint[]>([])
  const [financeBarberEarnings, setFinanceBarberEarnings] = useState<BarberEarningsSummary[]>([])
  const [financeLoadedKey, setFinanceLoadedKey] = useState('')
  const [expenses, setExpenses] = useState<OperationalExpense[]>([])
  const [commissions, setCommissions] = useState<ManualCommission[]>([])

  // Owner: Add Expense / Manual Commission form state
  const [expCategory, setExpCategory] = useState('Perlengkapan')
  const [expDesc, setExpDesc] = useState('')
  const [expAmount, setExpAmount] = useState('')
  const [commBarberId, setCommBarberId] = useState('')
  const [commAmount, setCommAmount] = useState('')
  const [commNote, setCommNote] = useState('')

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true)
    setFeedback(null)
    try {
      if (user.role === 'barber') {
        const [queue, earnings] = await Promise.all([
          apiClient.getBarberQueue(token, user.barberId, selectedDate),
          apiClient.getMyEarnings(token, user.barberId),
        ])
        setTimeline(queue)
        setBarberEarnings(earnings)
      } else {
        const [brbList, svcList, tl, allTl] = await Promise.all([
          apiClient.getBarbers(),
          apiClient.getServices(),
          apiClient.getAdminTimeline(token, selectedDate),
          apiClient.getAdminTimeline(token),
        ])
        setBarbers(brbList)
        setServices(svcList)
        setTimeline(tl)
        setAllPendingBookings(allTl)
        if (!commBarberId && brbList[0]) {
          setCommBarberId(brbList[0].userId ?? brbList[0].id)
        }
        if (user.role === 'owner') {
          const [staffList, finStatus] = await Promise.all([
            apiClient.getStaffAccounts(token),
            apiClient.getFinanceAuthStatus(token).catch(() => ({ isConfigured: true })),
          ])
          setStaffAccounts(staffList)
          setFinanceConfigured(finStatus.isConfigured)
        }
      }
    } catch (err) {
      setFeedback(err instanceof ApiClientError ? err.message : 'Gagal memuat data workspace.')
    } finally {
      setLoading(false)
    }
  }, [token, selectedDate, user.role, user.barberId, commBarberId])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      try {
        if (user.role === 'barber') {
          const [queue, earnings] = await Promise.all([
            apiClient.getBarberQueue(token, user.barberId, selectedDate),
            apiClient.getMyEarnings(token, user.barberId),
          ])
          if (!cancelled) {
            setTimeline(queue)
            setBarberEarnings(earnings)
          }
        } else {
          const [brbList, svcList, tl, allTl] = await Promise.all([
            apiClient.getBarbers(),
            apiClient.getServices(),
            apiClient.getAdminTimeline(token, selectedDate),
            apiClient.getAdminTimeline(token),
          ])
          if (!cancelled) {
            setBarbers(brbList)
            setServices(svcList)
            setTimeline(tl)
            setAllPendingBookings(allTl)
            if (brbList[0]) {
              setCommBarberId((prev) => prev || brbList[0].userId || brbList[0].id)
            }
          }
          if (user.role === 'owner') {
            const [staffList, finStatus] = await Promise.all([
              apiClient.getStaffAccounts(token),
              apiClient.getFinanceAuthStatus(token).catch(() => ({ isConfigured: true })),
            ])
            if (!cancelled) {
              setStaffAccounts(staffList)
              setFinanceConfigured(finStatus.isConfigured)
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          setFeedback(err instanceof ApiClientError ? err.message : 'Gagal memuat data workspace.')
        }
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [token, selectedDate, user.role, user.barberId])

  // Load live backend slots when inline Reschedule form opens or date changes (QA-04)
  useEffect(() => {
    if (!rescheduleTargetId || !rescheduleBarberId || !rescheduleDate) return
    let cancelled = false
    apiClient
      .getBarberSchedule(rescheduleBarberId, rescheduleDate)
      .then((schedule) => {
        if (cancelled) return
        const validSlots = schedule.slots.map((s) => s.timeSlot).filter(Boolean)
        if (validSlots.length > 0) {
          setRescheduleSlots(validSlots)
          setRescheduleSlot((cur) => (validSlots.includes(cur) ? cur : validSlots[0]))
        }
      })
      .catch(() => {
        if (!cancelled) setRescheduleSlots([...OPERATIONAL_TIME_SLOTS])
      })
    return () => {
      cancelled = true
    }
  }, [rescheduleTargetId, rescheduleBarberId, rescheduleDate])

  const handleFinanceAuthError = useCallback((err: unknown, fallback: string) => {
    if (
      err instanceof ApiClientError &&
      (err.statusCode === 401 ||
        err.code === 'INVALID_FINANCE_TOKEN' ||
        err.code === 'FINANCE_AUTH_REQUIRED' ||
        err.code === 'FINANCE_USER_MISMATCH')
    ) {
      setFinanceToken(null)
    }
    setFeedback(err instanceof ApiClientError ? err.message : fallback)
  }, [])

  const financeRequestKey = financeToken ? `${financeMonth}|${financePeriodMonths}` : ''
  const financeChartLoading = Boolean(financeToken && financeLoadedKey !== financeRequestKey)

  const loadFinanceData = useCallback(async () => {
    if (!financeToken) return
    const bounds = getMonthDateBounds(financeMonth)
    const keySnapshot = `${financeMonth}|${financePeriodMonths}`
    try {
      const [report, expList, commList, chartSeries, earningsList] = await Promise.all([
        apiClient.getMonthlyFinanceReport(token, financeToken, financeMonth),
        apiClient.getOperationalExpenses(token, financeToken, financeMonth),
        apiClient.getManualCommissions(token, financeToken, financeMonth),
        apiClient.getFinanceChartSeries(
          token,
          financeToken,
          financeMonth,
          financePeriodMonths,
          allPendingBookings,
        ),
        apiClient
          .getAdminEarnings(token, bounds.from, bounds.to)
          .catch(() => [] as BarberEarningsSummary[]),
      ])
      setFinanceReport(report)
      setExpenses(expList)
      setCommissions(commList)
      setFinanceChartSeries(chartSeries)
      setFinanceBarberEarnings(earningsList)
      setFinanceLoadedKey(keySnapshot)
    } catch (err) {
      handleFinanceAuthError(err, 'Gagal memuat modul keuangan.')
    }
  }, [
    token,
    financeToken,
    financeMonth,
    financePeriodMonths,
    allPendingBookings,
    handleFinanceAuthError,
  ])

  useEffect(() => {
    if (!isOwner || ownerTab !== 'finance' || !financeToken) return
    let cancelled = false
    const bounds = getMonthDateBounds(financeMonth)
    const keySnapshot = `${financeMonth}|${financePeriodMonths}`
    Promise.all([
      apiClient.getMonthlyFinanceReport(token, financeToken, financeMonth),
      apiClient.getOperationalExpenses(token, financeToken, financeMonth),
      apiClient.getManualCommissions(token, financeToken, financeMonth),
      apiClient.getFinanceChartSeries(
        token,
        financeToken,
        financeMonth,
        financePeriodMonths,
        allPendingBookings,
      ),
      apiClient
        .getAdminEarnings(token, bounds.from, bounds.to)
        .catch(() => [] as BarberEarningsSummary[]),
    ])
      .then(([report, expList, commList, chartSeries, earningsList]) => {
        if (!cancelled) {
          setFinanceReport(report)
          setExpenses(expList)
          setCommissions(commList)
          setFinanceChartSeries(chartSeries)
          setFinanceBarberEarnings(earningsList)
          setFinanceLoadedKey(keySnapshot)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          handleFinanceAuthError(err, 'Gagal memuat modul keuangan.')
        }
      })
    return () => {
      cancelled = true
    }
  }, [
    isOwner,
    ownerTab,
    token,
    financeToken,
    financeMonth,
    financePeriodMonths,
    allPendingBookings,
    handleFinanceAuthError,
  ])

  const runAction = async (busyKey: string, task: () => Promise<void>) => {
    setActionBusyId(busyKey)
    setFeedback(null)
    try {
      await task()
      await loadWorkspaceData()
    } catch (err) {
      setFeedback(err instanceof ApiClientError ? err.message : 'Aksi gagal diproses.')
    } finally {
      setActionBusyId(null)
    }
  }

  // --- Operational Handlers ---

  const handleToggleBarberStatus = (barberId: string, status: BarberStatus) => {
    void runAction(`status-${barberId}`, async () => {
      await apiClient.updateBarberStatus(token, barberId, status)
    })
  }

  const handleApprove = (bookingId: string) => {
    void runAction(`approve-${bookingId}`, async () => {
      await apiClient.approveBooking(token, bookingId)
    })
  }

  const handleReject = (bookingId: string, reason = 'Slot tidak tersedia') => {
    void runAction(`reject-${bookingId}`, async () => {
      await apiClient.rejectBooking(token, bookingId, reason)
      setRejectTargetId(null)
      setRejectReason('')
    })
  }

  const handleOpenReject = (bookingId: string, defaultReason: string) => {
    if (rejectTargetId === bookingId) {
      setRejectTargetId(null)
      setRejectReason('')
    } else {
      setRejectTargetId(bookingId)
      setRejectReason(defaultReason)
    }
  }

  const handleVerifyDP = (bookingId: string) => {
    void runAction(`verify-${bookingId}`, async () => {
      await apiClient.verifyDP(token, bookingId)
    })
  }

  const handleStart = (bookingId: string) => {
    void runAction(`start-${bookingId}`, async () => {
      await apiClient.startBooking(token, bookingId)
    })
  }

  const handleComplete = (bookingId: string) => {
    void runAction(`complete-${bookingId}`, async () => {
      await apiClient.completeBooking(token, bookingId)
    })
  }

  const handleRescheduleSubmit = (e: FormEvent, bookingId: string) => {
    e.preventDefault()
    void runAction(`resched-${bookingId}`, async () => {
      await apiClient.rescheduleBooking(token, bookingId, rescheduleDate, rescheduleSlot)
      setRescheduleTargetId(null)
    })
  }

  // --- Owner: Services CRUD ---

  const handleServiceSubmit = (e: FormEvent) => {
    e.preventDefault()
    const parsedPrice = Number(svcPrice)
    const parsedDuration = Number(svcDuration) || 45
    if (!svcName.trim() || parsedPrice <= 0) return

    void runAction('svc-submit', async () => {
      if (editingServiceId) {
        await apiClient.updateService(token, editingServiceId, {
          name: svcName,
          summary: svcSummary,
          durationMinutes: parsedDuration,
          price: parsedPrice,
          isActive: true,
        })
      } else {
        await apiClient.createService(token, {
          name: svcName,
          summary: svcSummary,
          durationMinutes: parsedDuration,
          price: parsedPrice,
        })
      }
      setEditingServiceId(null)
      setSvcName('')
      setSvcSummary('')
      setSvcDuration('45')
      setSvcPrice('')
    })
  }

  const handleEditService = (svc: ServiceItem) => {
    setEditingServiceId(svc.id)
    setSvcName(svc.name)
    setSvcSummary(svc.summary)
    setSvcDuration(String(svc.durationMinutes))
    setSvcPrice(String(svc.price))
  }

  const handleDeleteService = (serviceId: string) => {
    void runAction(`del-svc-${serviceId}`, async () => {
      await apiClient.deleteService(token, serviceId)
    })
  }

  // --- Owner: Staff Account Creation ---

  const handleCreateStaff = (e: FormEvent) => {
    e.preventDefault()
    if (!staffName.trim() || !staffEmail.trim() || !staffPassword) return

    void runAction('staff-create', async () => {
      const created = await apiClient.createStaffAccount(token, {
        name: staffName,
        email: staffEmail,
        phone: staffPhone,
        password: staffPassword,
        role: staffRole,
        specialty: staffRole === 'barber' ? staffSpecialty : undefined,
        inviteCode: staffRole === 'admin' ? staffInviteCode : undefined,
      })
      if (created.role === 'admin') {
        setSessionAdmins((prev) => [created, ...prev.filter((a) => a.email !== created.email)])
      }
      setStaffName('')
      setStaffEmail('')
      setStaffPhone('')
      setStaffPassword('')
      setStaffSpecialty('')
    })
  }

  // --- Owner: Finance Gate & Mutations ---

  const handleVerifyFinance = async (e: FormEvent) => {
    e.preventDefault()
    setFinanceVerifying(true)
    setFeedback(null)
    try {
      if (!financeConfigured) {
        await apiClient.setupFinancePassword(token, financePassword)
        setFinanceConfigured(true)
      }
      const res = await apiClient.verifyFinancePassword(token, financePassword)
      setFinanceToken(res.financeToken)
      setFinancePassword('')
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'FINANCE_PASSWORD_NOT_SET') {
        setFinanceConfigured(false)
      }
      setFeedback(
        err instanceof ApiClientError ? err.message : 'Verifikasi keuangan gagal.',
      )
    } finally {
      setFinanceVerifying(false)
    }
  }

  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault()
    if (!financeToken || !expDesc.trim() || Number(expAmount) <= 0) return
    setActionBusyId('exp-add')
    setFeedback(null)
    try {
      await apiClient.createOperationalExpense(token, financeToken, {
        category: expCategory,
        description: expDesc,
        amount: Number(expAmount),
        expenseDate: getTodayDateString(),
      })
      setExpDesc('')
      setExpAmount('')
      await loadFinanceData()
    } catch (err) {
      handleFinanceAuthError(err, 'Gagal menambah pengeluaran.')
    } finally {
      setActionBusyId(null)
    }
  }

  const handleDeleteExpense = async (expenseId: string) => {
    if (!financeToken) return
    setActionBusyId(`exp-del-${expenseId}`)
    setFeedback(null)
    try {
      await apiClient.deleteOperationalExpense(token, financeToken, expenseId)
      await loadFinanceData()
    } catch (err) {
      handleFinanceAuthError(err, 'Gagal menghapus pengeluaran.')
    } finally {
      setActionBusyId(null)
    }
  }

  const handleAddCommission = async (e: FormEvent) => {
    e.preventDefault()
    if (!financeToken || !commBarberId || Number(commAmount) <= 0) return
    setActionBusyId('comm-add')
    setFeedback(null)
    try {
      await apiClient.createManualCommission(token, financeToken, {
        staffUserId: commBarberId,
        barberId: barbers.find((b) => (b.userId ?? b.id) === commBarberId)?.id,
        amount: Number(commAmount),
        note: commNote || 'Komisi manual',
        commissionDate: getTodayDateString(),
      })
      setCommAmount('')
      setCommNote('')
      await loadFinanceData()
    } catch (err) {
      handleFinanceAuthError(err, 'Gagal mencatat komisi.')
    } finally {
      setActionBusyId(null)
    }
  }

  const pendingApprovals = allPendingBookings.filter((b) => b.status === 'pending_approval')
  const pendingDPVerifications = allPendingBookings.filter((b) => b.status === 'dp_submitted')

  const displayedStaffAccounts: StaffAccountRecord[] = [
    ...staffAccounts,
    ...sessionAdmins.filter(
      (adm) => !staffAccounts.some((s) => s.id === adm.id || s.email === adm.email),
    ),
  ]

  const commissionRecipients: Array<{ id: string; label: string }> = [
    ...barbers.map((b) => ({ id: b.userId ?? b.id, label: `${b.name} (Barber)` })),
    ...sessionAdmins
      .filter((a) => !barbers.some((b) => (b.userId ?? b.id) === a.id))
      .map((a) => ({ id: a.id, label: `${a.name} (Admin)` })),
  ]

  return (
    <div className="min-h-[100svh] bg-[#050505] text-white flex flex-col">
      {/* Top Workspace Header */}
      <header className="sticky top-0 z-20 border-b border-white/12 bg-[rgba(10,10,10,0.88)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 md:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-lg font-medium tracking-[-0.03em] text-white">
              berCukur® ✺
            </span>
            <span className="rounded-none border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-[0.12em] text-white">
              {ROLE_LABEL[user.role]}
            </span>
            <span className="hidden sm:inline text-xs text-[#D7E2EA]/65 truncate">
              {user.name}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadWorkspaceData()}
              aria-label="Muat ulang data"
              className="inline-flex h-8 w-8 items-center justify-center rounded-none border border-white/15 text-[#D7E2EA]/75 hover:border-white/40 hover:text-white transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-none border border-white/15 px-3.5 py-1.5 text-xs text-[#D7E2EA]/85 hover:border-white/45 hover:text-white transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>

        {/* Owner Navigation Tabs */}
        {isOwner && (
          <div className="mx-auto max-w-7xl px-5 md:px-8 border-t border-white/10 flex items-center gap-1 overflow-x-auto py-2">
            {(
              [
                { id: 'ops', label: 'Operasional' },
                { id: 'services', label: 'Layanan & Tarif' },
                { id: 'staff', label: 'Akun Staf' },
                { id: 'finance', label: 'Keuangan' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOwnerTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-none px-3.5 py-1.5 text-xs transition-colors shrink-0 ${
                  ownerTab === tab.id
                    ? 'bg-white text-[#050505] font-medium'
                    : 'text-[#D7E2EA]/70 hover:text-white'
                }`}
              >
                {tab.id === 'finance' &&
                  (financeToken ? (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  ))}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-6 md:px-8 md:py-7 space-y-6">
        {feedback && (
          <div
            role="alert"
            className="rounded-none border border-red-400/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200 flex items-center justify-between gap-2"
          >
            <span>{feedback}</span>
            <button type="button" onClick={() => setFeedback(null)} aria-label="Tutup pesan">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* 1. BARBER WORKSPACE                                               */}
        {/* ================================================================= */}
        {user.role === 'barber' && (
          <div className="space-y-6">
            {/* Compact Earnings KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-none border border-white/12 bg-[#0C0C0C] p-4">
                <span className="text-[11px] uppercase tracking-[0.14em] text-[#D7E2EA]/60">
                  Selesai
                </span>
                <div className="mt-1 text-2xl font-medium tabular-nums text-white">
                  {barberEarnings?.totalCompleted ?? 0} pelanggan
                </div>
              </div>
              <div className="rounded-none border border-white/12 bg-[#0C0C0C] p-4">
                <span className="text-[11px] uppercase tracking-[0.14em] text-[#D7E2EA]/60">
                  Nilai Layanan
                </span>
                <div className="mt-1 text-2xl font-medium tabular-nums text-white">
                  {formatRupiah(barberEarnings?.totalServiceAmount ?? 0)}
                </div>
              </div>
              <div className="rounded-none border border-white/25 bg-white/[0.04] p-4">
                <span className="text-[11px] uppercase tracking-[0.14em] text-[#D7E2EA]/70">
                  Pendapatan Kapster (50%)
                </span>
                <div className="mt-1 text-2xl font-medium tabular-nums text-white">
                  {formatRupiah(barberEarnings?.totalBarberIncome ?? 0)}
                </div>
              </div>
            </div>

            {/* Barber Daily Queue */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-lg font-medium text-white">Antrean Hari Ini</h1>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="rounded-none border border-white/15 bg-[#0C0C0C] px-3 py-1.5 text-xs text-white tabular-nums focus:border-white/50 focus:outline-none"
                />
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-12 text-xs text-[#D7E2EA]/60 gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memuat antrean...</span>
                </div>
              ) : timeline.length === 0 ? (
                <div className="rounded-none border border-white/12 bg-[#0C0C0C] p-8 text-center text-xs text-[#D7E2EA]/60">
                  Belum ada jadwal pada {formatDisplayDate(selectedDate)}.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {timeline.map((bk) => (
                    <div
                      key={bk.id}
                      className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-base font-medium tabular-nums text-white">
                              {bk.timeSlot} WIB
                            </span>
                            <span className="text-xs tabular-nums text-[#D7E2EA]/55">
                              {bk.bookingCode}
                            </span>
                          </div>
                          <div className="mt-1 text-sm text-white">{bk.customerName}</div>
                          <div className="text-xs text-[#D7E2EA]/65">
                            {bk.serviceName} · {formatRupiah(bk.lockedPrice)}
                          </div>
                        </div>
                        <span
                          className={`rounded-none border px-2.5 py-0.5 text-[11px] ${
                            BOOKING_STATUS_BADGE[bk.status] ?? 'border-white/15 text-white/70'
                          }`}
                        >
                          {BOOKING_STATUS_TEXT[bk.status] ?? bk.status}
                        </span>
                      </div>

                      {(bk.status === 'confirmed' || bk.status === 'in_progress') && (
                        <div className="pt-2.5 border-t border-white/10 flex justify-end">
                          {bk.status === 'confirmed' && (
                            <button
                              type="button"
                              disabled={actionBusyId === `start-${bk.id}`}
                              onClick={() => handleStart(bk.id)}
                              className="inline-flex items-center gap-1.5 rounded-none bg-white px-4 py-1.5 text-xs font-medium text-[#050505] hover:bg-white/90 disabled:opacity-50"
                            >
                              <Play className="h-3 w-3" />
                              <span>Mulai</span>
                            </button>
                          )}
                          {bk.status === 'in_progress' && (
                            <button
                              type="button"
                              disabled={actionBusyId === `complete-${bk.id}`}
                              onClick={() => handleComplete(bk.id)}
                              className="inline-flex items-center gap-1.5 rounded-none bg-white px-4 py-1.5 text-xs font-medium text-[#050505] hover:bg-white/90 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Selesai</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ================================================================= */}
        {/* 2. ADMIN & OWNER — OPERASIONAL TAB                                */}
        {/* ================================================================= */}
        {isAdminOrOwner && (!isOwner || ownerTab === 'ops') && (
          <div className="space-y-6">
            {/* Quick Barber Status Toggles */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-medium uppercase tracking-[0.14em] text-[#D7E2EA]/75">
                  Status Kapster
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {barbers.map((barber) => (
                  <div
                    key={barber.id}
                    className="rounded-none border border-white/12 bg-[#0C0C0C] p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-white truncate">
                        {barber.name}
                      </span>
                      <span
                        className={`h-2 w-2 rounded-none shrink-0 ${
                          BARBER_STATUS_META[barber.status].dotClass
                        }`}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['ready', 'busy', 'off'] as const).map((st) => {
                        const active = barber.status === st
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={actionBusyId === `status-${barber.id}`}
                            onClick={() => handleToggleBarberStatus(barber.id, st)}
                            className={`rounded-none py-1 text-[11px] transition-colors ${
                              active
                                ? 'bg-white text-[#050505] font-medium'
                                : 'border border-white/12 text-[#D7E2EA]/65 hover:border-white/35 hover:text-white'
                            }`}
                          >
                            {BARBER_STATUS_META[st].label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Pending Approval & DP Verification Queues */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Approval Queue */}
              <section className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-medium text-white">Persetujuan Booking</h2>
                  <span className="rounded-none border border-white/15 px-2 py-0.5 text-[11px] tabular-nums text-[#D7E2EA]/75">
                    {pendingApprovals.length}
                  </span>
                </div>

                {pendingApprovals.length === 0 ? (
                  <p className="py-4 text-xs text-[#D7E2EA]/50">Tidak ada antrean persetujuan.</p>
                ) : (
                  <div className="space-y-2.5">
                    {pendingApprovals.map((bk) => (
                      <div
                        key={bk.id}
                        className="rounded-none border border-white/10 bg-white/[0.02] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="text-xs space-y-0.5">
                            <div className="font-medium text-white">
                              {bk.customerName}{' '}
                              <span className="text-[#D7E2EA]/50 tabular-nums">
                                · {bk.bookingCode}
                              </span>
                            </div>
                            <div className="text-[#D7E2EA]/70 tabular-nums">
                              {formatDisplayDate(bk.bookingDate)} · {bk.timeSlot} · {bk.barberName} ·{' '}
                              {bk.serviceName}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={actionBusyId === `approve-${bk.id}`}
                              onClick={() => handleApprove(bk.id)}
                              className="rounded-none bg-white px-3 py-1 text-[11px] font-medium text-[#050505] hover:bg-white/90"
                            >
                              Terima
                            </button>
                            <button
                              type="button"
                              disabled={actionBusyId === `reject-${bk.id}`}
                              onClick={() => handleOpenReject(bk.id, 'Jadwal penuh')}
                              className="rounded-none border border-white/15 px-3 py-1 text-[11px] text-[#D7E2EA]/80 hover:border-red-400/50 hover:text-red-200"
                            >
                              Tolak
                            </button>
                          </div>
                        </div>

                        {rejectTargetId === bk.id && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault()
                              handleReject(bk.id, rejectReason)
                            }}
                            className="pt-2 border-t border-white/10 flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              required
                              minLength={3}
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Alasan penolakan"
                              className="flex-1 rounded-none border border-white/15 bg-[#050505] px-2.5 py-1 text-xs text-white"
                            />
                            <button
                              type="submit"
                              disabled={actionBusyId === `reject-${bk.id}`}
                              className="rounded-none bg-red-500/80 px-3 py-1 text-[11px] font-medium text-white hover:bg-red-500"
                            >
                              Kirim
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTargetId(null)
                                setRejectReason('')
                              }}
                              className="rounded-none border border-white/15 px-2.5 py-1 text-[11px] text-[#D7E2EA]/75"
                            >
                              Batal
                            </button>
                          </form>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* DP Verification Queue */}
              <section className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-medium text-white">Verifikasi Bukti DP QRIS</h2>
                  <span className="rounded-none border border-white/15 px-2 py-0.5 text-[11px] tabular-nums text-[#D7E2EA]/75">
                    {pendingDPVerifications.length}
                  </span>
                </div>

                {pendingDPVerifications.length === 0 ? (
                  <p className="py-4 text-xs text-[#D7E2EA]/50">Tidak ada bukti DP menunggu.</p>
                ) : (
                  <div className="space-y-2.5">
                    {pendingDPVerifications.map((bk) => (
                      <div
                        key={bk.id}
                        className="rounded-none border border-white/10 bg-white/[0.02] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="text-xs space-y-0.5">
                            <div className="font-medium text-white">
                              {bk.customerName}{' '}
                              <span className="text-[#D7E2EA]/50 tabular-nums">
                                · {bk.bookingCode}
                              </span>
                            </div>
                            <div className="text-[#D7E2EA]/70 tabular-nums">
                              DP 50% {formatRupiah(bk.dpAmount)} · {formatDisplayDate(bk.bookingDate)}{' '}
                              · {bk.timeSlot} · {bk.barberName}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {bk.dpProofUrl && (
                              <a
                                href={bk.dpProofUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-none border border-white/15 px-3 py-1 text-[11px] text-[#D7E2EA]/80 hover:border-white/40 hover:text-white"
                              >
                                Bukti
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={actionBusyId === `verify-${bk.id}`}
                              onClick={() => handleVerifyDP(bk.id)}
                              className="rounded-none bg-white px-3 py-1 text-[11px] font-medium text-[#050505] hover:bg-white/90"
                            >
                              Sah
                            </button>
                            <button
                              type="button"
                              disabled={actionBusyId === `reject-${bk.id}`}
                              onClick={() => handleOpenReject(bk.id, 'Bukti DP tidak valid')}
                              className="rounded-none border border-white/15 px-3 py-1 text-[11px] text-[#D7E2EA]/80 hover:border-red-400/50 hover:text-red-200"
                            >
                              Tolak
                            </button>
                          </div>
                        </div>

                        {rejectTargetId === bk.id && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault()
                              handleReject(bk.id, rejectReason)
                            }}
                            className="pt-2 border-t border-white/10 flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              required
                              minLength={3}
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Alasan penolakan bukti DP"
                              className="flex-1 rounded-none border border-white/15 bg-[#050505] px-2.5 py-1 text-xs text-white"
                            />
                            <button
                              type="submit"
                              disabled={actionBusyId === `reject-${bk.id}`}
                              className="rounded-none bg-red-500/80 px-3 py-1 text-[11px] font-medium text-white hover:bg-red-500"
                            >
                              Kirim
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTargetId(null)
                                setRejectReason('')
                              }}
                              className="rounded-none border border-white/15 px-2.5 py-1 text-[11px] text-[#D7E2EA]/75"
                            >
                              Batal
                            </button>
                          </form>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Daily Slot Timeline + Conflict Resolution */}
            <section className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-white/65" />
                  <h2 className="text-sm font-medium text-white">Timeline Slot Harian</h2>
                </div>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="rounded-none border border-white/15 bg-[#050505] px-3 py-1.5 text-xs text-white tabular-nums focus:border-white/50 focus:outline-none"
                />
              </div>

              {timeline.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#D7E2EA]/50">
                  Belum ada booking pada {formatDisplayDate(selectedDate)}.
                </p>
              ) : (
                <div className="space-y-2">
                  {timeline.map((bk) => (
                    <div
                      key={bk.id}
                      className={`rounded-none border p-3 space-y-2 ${
                        bk.hasConflict
                          ? 'border-amber-400/40 bg-amber-400/5'
                          : 'border-white/10 bg-white/[0.02]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <span className="font-medium tabular-nums text-white">
                            {bk.timeSlot}
                          </span>
                          <span className="tabular-nums text-[#D7E2EA]/55">{bk.bookingCode}</span>
                          <span className="text-white">{bk.customerName}</span>
                          <span className="text-[#D7E2EA]/65">
                            · {bk.barberName} · {bk.serviceName}
                          </span>
                          {bk.hasConflict && (
                            <span className="inline-flex items-center gap-1 rounded-none border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                              <AlertTriangle className="h-3 w-3" />
                              Bentrok
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-none border px-2.5 py-0.5 text-[10px] ${
                              BOOKING_STATUS_BADGE[bk.status] ?? 'border-white/15 text-white/70'
                            }`}
                          >
                            {BOOKING_STATUS_TEXT[bk.status] ?? bk.status}
                          </span>
                          {bk.status !== 'completed' && bk.status !== 'rejected' && (
                            <button
                              type="button"
                              onClick={() => {
                                const closing = rescheduleTargetId === bk.id
                                setRescheduleTargetId(closing ? null : bk.id)
                                setRescheduleBarberId(closing ? '' : bk.barberId)
                                setRescheduleDate(bk.bookingDate)
                                setRescheduleSlot(bk.timeSlot)
                              }}
                              className="rounded-none border border-white/15 px-2.5 py-0.5 text-[11px] text-[#D7E2EA]/80 hover:border-white/40 hover:text-white"
                            >
                              Ubah Jam
                            </button>
                          )}
                        </div>
                      </div>

                      {rescheduleTargetId === bk.id && (
                        <form
                          onSubmit={(e) => handleRescheduleSubmit(e, bk.id)}
                          className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2"
                        >
                          <input
                            type="date"
                            min={getTodayDateString()}
                            value={rescheduleDate}
                            onChange={(e) => setRescheduleDate(e.target.value)}
                            className="rounded-none border border-white/15 bg-[#050505] px-2.5 py-1 text-xs text-white tabular-nums"
                          />
                          <select
                            value={rescheduleSlot}
                            onChange={(e) => setRescheduleSlot(e.target.value)}
                            className="rounded-none border border-white/15 bg-[#050505] px-2.5 py-1 text-xs text-white tabular-nums"
                          >
                            {rescheduleSlots.map((slot) => (
                              <option key={slot} value={slot}>
                                {slot} WIB
                              </option>
                            ))}
                          </select>
                          <button
                            type="submit"
                            className="rounded-none bg-white px-3 py-1 text-[11px] font-medium text-[#050505]"
                          >
                            Simpan
                          </button>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ================================================================= */}
        {/* 3. OWNER — SERVICES CRUD TAB                                      */}
        {/* ================================================================= */}
        {isOwner && ownerTab === 'services' && (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5">
            <div className="space-y-2.5">
              {services.map((svc) => (
                <div
                  key={svc.id}
                  className="rounded-none border border-white/12 bg-[#0C0C0C] px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Scissors className="h-3.5 w-3.5 text-white/55 shrink-0" />
                      <span className="text-sm font-medium text-white truncate">{svc.name}</span>
                      <span className="text-xs text-[#D7E2EA]/55 tabular-nums">
                        {svc.durationMinutes} mnt
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#D7E2EA]/60 truncate">{svc.summary}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-medium tabular-nums text-white">
                      {formatRupiah(svc.price)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleEditService(svc)}
                      aria-label="Edit layanan"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-none border border-white/15 text-[#D7E2EA]/75 hover:border-white/40 hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteService(svc.id)}
                      aria-label="Hapus layanan"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-none border border-white/15 text-[#D7E2EA]/75 hover:border-red-400/50 hover:text-red-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleServiceSubmit}
              className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 space-y-3 h-fit"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium text-white">
                  {editingServiceId ? 'Ubah Layanan' : 'Tambah Layanan'}
                </h2>
                {editingServiceId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingServiceId(null)
                      setSvcName('')
                      setSvcSummary('')
                      setSvcDuration('45')
                      setSvcPrice('')
                    }}
                    className="text-xs text-[#D7E2EA]/60 hover:text-white"
                  >
                    Batal
                  </button>
                )}
              </div>

              <input
                type="text"
                required
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
                placeholder="Nama layanan"
                className="w-full rounded-none border border-white/15 bg-[#050505] px-3 py-2 text-xs text-white placeholder:text-white/30"
              />
              <input
                type="text"
                required
                value={svcSummary}
                onChange={(e) => setSvcSummary(e.target.value)}
                placeholder="Ringkasan singkat (≤ 10 kata)"
                className="w-full rounded-none border border-white/15 bg-[#050505] px-3 py-2 text-xs text-white placeholder:text-white/30"
              />
              <div className={IS_MOCK_MODE ? 'grid grid-cols-2 gap-2' : ''}>
                {IS_MOCK_MODE && (
                  <input
                    type="number"
                    required
                    min={15}
                    value={svcDuration}
                    onChange={(e) => setSvcDuration(e.target.value)}
                    placeholder="Durasi (mnt)"
                    className="w-full rounded-none border border-white/15 bg-[#050505] px-3 py-2 text-xs text-white tabular-nums"
                  />
                )}
                <input
                  type="number"
                  required
                  min={10000}
                  step={5000}
                  value={svcPrice}
                  onChange={(e) => setSvcPrice(e.target.value)}
                  placeholder="Harga (Rp)"
                  className="w-full rounded-none border border-white/15 bg-[#050505] px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>
              <button
                type="submit"
                disabled={actionBusyId === 'svc-submit'}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-none bg-white px-4 py-2 text-xs font-medium text-[#050505] hover:bg-white/90"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{editingServiceId ? 'Simpan Perubahan' : 'Simpan Layanan'}</span>
              </button>
            </form>
          </div>
        )}

        {/* ================================================================= */}
        {/* 4. OWNER — STAFF ACCOUNTS TAB                                     */}
        {/* ================================================================= */}
        {isOwner && ownerTab === 'staff' && (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5">
            <div className="space-y-2.5">
              {displayedStaffAccounts.length === 0 ? (
                <div className="rounded-none border border-white/12 bg-[#0C0C0C] p-6 text-center text-xs text-[#D7E2EA]/55">
                  Belum ada akun staf terdaftar.
                </div>
              ) : (
                displayedStaffAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="rounded-none border border-white/12 bg-[#0C0C0C] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">{acc.name}</div>
                      <div className="text-xs text-[#D7E2EA]/60 truncate">
                        {acc.email} · {acc.phone}
                      </div>
                    </div>
                    <span className="rounded-none border border-white/15 px-2.5 py-0.5 text-[11px] uppercase tracking-[0.1em] text-[#D7E2EA]/80 shrink-0">
                      {ROLE_LABEL[acc.role]}
                    </span>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleCreateStaff}
              className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 space-y-3 h-fit"
            >
              <h2 className="text-sm font-medium text-white">Tambah Akun Staf</h2>

              <div className="grid grid-cols-2 gap-1.5">
                {(['barber', 'admin'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setStaffRole(r)}
                    className={`rounded-none py-1.5 text-xs ${
                      staffRole === r
                        ? 'bg-white text-[#050505] font-medium'
                        : 'border border-white/15 text-[#D7E2EA]/75'
                    }`}
                  >
                    {ROLE_LABEL[r]}
                  </button>
                ))}
              </div>

              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Nama lengkap"
                className="w-full rounded-none border border-white/15 bg-[#050505] px-3 py-2 text-xs text-white placeholder:text-white/30"
              />
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="Email staf"
                className="w-full rounded-none border border-white/15 bg-[#050505] px-3 py-2 text-xs text-white placeholder:text-white/30"
              />
              <input
                type="tel"
                required
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                placeholder="Nomor HP"
                className="w-full rounded-none border border-white/15 bg-[#050505] px-3 py-2 text-xs text-white tabular-nums placeholder:text-white/30"
              />
              <input
                type="password"
                required
                minLength={6}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder="Password awal"
                className="w-full rounded-none border border-white/15 bg-[#050505] px-3 py-2 text-xs text-white placeholder:text-white/30"
              />
              {staffRole === 'barber' ? (
                <input
                  type="text"
                  value={staffSpecialty}
                  onChange={(e) => setStaffSpecialty(e.target.value)}
                  placeholder="Spesialisasi (maks. 4 kata)"
                  className="w-full rounded-none border border-white/15 bg-[#050505] px-3 py-2 text-xs text-white placeholder:text-white/30"
                />
              ) : (
                <input
                  type="text"
                  required
                  value={staffInviteCode}
                  onChange={(e) => setStaffInviteCode(e.target.value)}
                  placeholder="Kode undangan admin"
                  className="w-full rounded-none border border-white/15 bg-[#050505] px-3 py-2 text-xs text-white uppercase tracking-[0.04em] placeholder:normal-case placeholder:text-white/30"
                />
              )}

              <button
                type="submit"
                disabled={actionBusyId === 'staff-create'}
                className="w-full rounded-none bg-white px-4 py-2 text-xs font-medium text-[#050505] hover:bg-white/90"
              >
                Simpan Staf
              </button>
            </form>
          </div>
        )}

        {/* ================================================================= */}
        {/* 5. OWNER — FINANCE GATE (finance_token) & MODULE                  */}
        {/* ================================================================= */}
        {isOwner && ownerTab === 'finance' && (
          <div>
            {!financeToken ? (
              <form
                onSubmit={handleVerifyFinance}
                className="mx-auto max-w-md rounded-none border border-white/15 bg-[#0C0C0C] p-6 space-y-4"
              >
                <div className="flex items-center gap-2 text-white">
                  <KeyRound className="h-4 w-4" />
                  <h2 className="text-base font-medium">
                    {financeConfigured
                      ? 'Verifikasi Gerbang Keuangan'
                      : 'Atur Password Keuangan'}
                  </h2>
                </div>

                <input
                  type="password"
                  required
                  minLength={6}
                  value={financePassword}
                  onChange={(e) => setFinancePassword(e.target.value)}
                  placeholder={
                    financeConfigured
                      ? 'Password keuangan (finance_token)'
                      : 'Buat password keuangan (min. 6 karakter)'
                  }
                  className="w-full rounded-none border border-white/15 bg-[#050505] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/50 focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={financeVerifying}
                  className="w-full rounded-none bg-white px-5 py-2.5 text-xs font-medium text-[#050505] hover:bg-white/90 disabled:opacity-50"
                >
                  {financeVerifying
                    ? 'Memverifikasi...'
                    : financeConfigured
                      ? 'Buka Modul Keuangan'
                      : 'Simpan & Buka Keuangan'}
                </button>

                {IS_MOCK_MODE && (
                  <p className="text-[11px] text-[#D7E2EA]/50">
                    Demo password: <span className="text-white/80">Finance123!</span>
                  </p>
                )}
              </form>
            ) : (
              <div className="space-y-6">
                {/* Month Picker & Lock Button */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Wallet className="h-4 w-4 text-white/70" />
                    <h2 className="text-base font-medium text-white">Laporan Keuangan Bulanan</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="month"
                      value={financeMonth}
                      onChange={(e) => setFinanceMonth(e.target.value)}
                      className="rounded-none border border-white/15 bg-[#0C0C0C] px-3 py-1.5 text-xs text-white tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setFinanceToken(null)
                        setFinanceChartSeries([])
                        setFinanceBarberEarnings([])
                        setFinanceLoadedKey('')
                      }}
                      className="inline-flex items-center gap-1.5 rounded-none border border-white/15 px-3 py-1.5 text-xs text-[#D7E2EA]/80 hover:border-white/40 hover:text-white"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>Kunci</span>
                    </button>
                  </div>
                </div>

                {/* 5 Financial KPIs (Dinamis mengikuti filter periode/bulan) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  <div className="rounded-none border border-white/12 bg-[#0C0C0C] p-4">
                    <span className="text-[11px] uppercase tracking-[0.12em] text-[#D7E2EA]/60">
                      Total Pendapatan
                    </span>
                    <div className="mt-1 text-lg xl:text-xl font-medium tabular-nums text-white">
                      {formatRupiah(financeReport?.totalRevenue ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-none border border-white/12 bg-[#0C0C0C] p-4">
                    <span className="text-[11px] uppercase tracking-[0.12em] text-[#D7E2EA]/60">
                      Transaksi Selesai
                    </span>
                    <div className="mt-1 text-lg xl:text-xl font-medium tabular-nums text-white">
                      {financeReport?.completedBookings ?? 0}
                    </div>
                  </div>
                  <div className="rounded-none border border-white/12 bg-[#0C0C0C] p-4">
                    <span className="text-[11px] uppercase tracking-[0.12em] text-[#D7E2EA]/60">
                      Komisi Kapster
                    </span>
                    <div className="mt-1 text-lg xl:text-xl font-medium tabular-nums text-[#FBBF24]">
                      {formatRupiah(
                        (financeReport?.totalBarberCommission ?? 0) +
                          (financeReport?.totalManualCommission ?? 0),
                      )}
                    </div>
                  </div>
                  <div className="rounded-none border border-white/12 bg-[#0C0C0C] p-4">
                    <span className="text-[11px] uppercase tracking-[0.12em] text-[#D7E2EA]/60">
                      Pengeluaran
                    </span>
                    <div className="mt-1 text-lg xl:text-xl font-medium tabular-nums text-white">
                      {formatRupiah(financeReport?.totalOperationalExpense ?? 0)}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 rounded-none border border-white/25 bg-white/[0.04] p-4">
                    <span className="text-[11px] uppercase tracking-[0.12em] text-[#D7E2EA]/70">
                      Laba Bersih
                    </span>
                    <div className="mt-1 text-lg xl:text-xl font-medium tabular-nums text-white">
                      {formatRupiah(financeReport?.netProfit ?? 0)}
                    </div>
                  </div>
                </div>

                {/* Interactive Financial Chart + Per-Barber Breakdown (100% rounded-none) */}
                <OwnerFinancialChart
                  series={financeChartSeries}
                  barberEarnings={financeBarberEarnings}
                  selectedMonth={financeMonth}
                  periodMonths={financePeriodMonths}
                  loading={financeChartLoading}
                  onPeriodMonthsChange={setFinancePeriodMonths}
                  onSelectMonth={setFinanceMonth}
                />

                {/* Expenses & Manual Commissions */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Operational Expenses */}
                  <section className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 space-y-3">
                    <h3 className="text-sm font-medium text-white">Pengeluaran Operasional</h3>

                    <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        required
                        value={expCategory}
                        onChange={(e) => setExpCategory(e.target.value)}
                        placeholder="Kategori"
                        className="rounded-none border border-white/15 bg-[#050505] px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        required
                        value={expDesc}
                        onChange={(e) => setExpDesc(e.target.value)}
                        placeholder="Keterangan"
                        className="rounded-none border border-white/15 bg-[#050505] px-2.5 py-1.5 text-xs text-white"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          required
                          min={1000}
                          value={expAmount}
                          onChange={(e) => setExpAmount(e.target.value)}
                          placeholder="Nominal"
                          className="w-full rounded-none border border-white/15 bg-[#050505] px-2.5 py-1.5 text-xs text-white tabular-nums"
                        />
                        <button
                          type="submit"
                          disabled={actionBusyId === 'exp-add'}
                          aria-label="Tambah pengeluaran"
                          className="rounded-none bg-white px-3 text-xs font-medium text-[#050505] shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </form>

                    <div className="space-y-2">
                      {expenses.map((exp) => (
                        <div
                          key={exp.id}
                          className="rounded-none border border-white/10 bg-white/[0.02] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="text-white">{exp.description}</span>
                            <span className="ml-2 text-[#D7E2EA]/50">· {exp.category}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="tabular-nums text-white">
                              {formatRupiah(exp.amount)}
                            </span>
                            <button
                              type="button"
                              disabled={actionBusyId === `exp-del-${exp.id}`}
                              onClick={() => void handleDeleteExpense(exp.id)}
                              aria-label="Hapus pengeluaran"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-none border border-white/15 text-[#D7E2EA]/70 hover:border-red-400/50 hover:text-red-200 disabled:opacity-45"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Manual Commissions */}
                  <section className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 space-y-3">
                    <h3 className="text-sm font-medium text-white">Komisi Manual</h3>

                    <form
                      onSubmit={handleAddCommission}
                      className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                    >
                      <select
                        value={commBarberId}
                        onChange={(e) => setCommBarberId(e.target.value)}
                        className="rounded-none border border-white/15 bg-[#050505] px-2.5 py-1.5 text-xs text-white"
                      >
                        {commissionRecipients.map((recipient) => (
                          <option key={recipient.id} value={recipient.id}>
                            {recipient.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        value={commNote}
                        onChange={(e) => setCommNote(e.target.value)}
                        placeholder="Catatan"
                        className="rounded-none border border-white/15 bg-[#050505] px-2.5 py-1.5 text-xs text-white"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          required
                          min={1000}
                          value={commAmount}
                          onChange={(e) => setCommAmount(e.target.value)}
                          placeholder="Nominal"
                          className="w-full rounded-none border border-white/15 bg-[#050505] px-2.5 py-1.5 text-xs text-white tabular-nums"
                        />
                        <button
                          type="submit"
                          disabled={actionBusyId === 'comm-add'}
                          aria-label="Tambah komisi manual"
                          className="rounded-none bg-white px-3 text-xs font-medium text-[#050505] shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </form>

                    <div className="space-y-2">
                      {commissions.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-none border border-white/10 bg-white/[0.02] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="text-white">{c.barberName}</span>
                            <span className="ml-2 text-[#D7E2EA]/55">· {c.note}</span>
                          </div>
                          <span className="tabular-nums text-white shrink-0">
                            {formatRupiah(c.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
