import { useMemo, useState } from 'react'
import { BarChart3, Loader2, TrendingUp, Users } from 'lucide-react'
import {
  formatMonthShort,
  formatRupiah,
  type BarberEarningsSummary,
  type MonthlyFinanceChartPoint,
} from '../data/barbershopData'

interface OwnerFinancialChartProps {
  series: MonthlyFinanceChartPoint[]
  barberEarnings: BarberEarningsSummary[]
  selectedMonth: string
  periodMonths: 3 | 6
  loading: boolean
  onPeriodMonthsChange: (months: 3 | 6) => void
  onSelectMonth: (month: string) => void
}

type ChartMode = 'bar' | 'area'
type SeriesKey = 'grossRevenue' | 'dpCollected' | 'barberCommission'

const SERIES_META: readonly {
  key: SeriesKey
  label: string
  color: string
  swatchClass: string
}[] = [
  {
    key: 'grossRevenue',
    label: 'Pendapatan Kotor',
    color: '#FFFFFF',
    swatchClass: 'bg-white',
  },
  {
    key: 'dpCollected',
    label: 'Total DP Masuk',
    color: '#60A5FA',
    swatchClass: 'bg-[#60A5FA]',
  },
  {
    key: 'barberCommission',
    label: 'Komisi Kapster',
    color: '#FBBF24',
    swatchClass: 'bg-[#FBBF24]',
  },
]

function formatCompactRupiah(value: number): string {
  if (value <= 0) return 'Rp 0'
  if (value >= 1_000_000) {
    const jt = value / 1_000_000
    return `Rp ${jt >= 10 ? Math.round(jt) : jt.toFixed(1).replace('.0', '')} jt`
  }
  if (value >= 1_000) {
    return `Rp ${Math.round(value / 1_000)} rb`
  }
  return `Rp ${Math.round(value)}`
}

export function OwnerFinancialChart({
  series,
  barberEarnings,
  selectedMonth,
  periodMonths,
  loading,
  onPeriodMonthsChange,
  onSelectMonth,
}: OwnerFinancialChartProps) {
  const [chartMode, setChartMode] = useState<ChartMode>('bar')
  const [visibleSeries, setVisibleSeries] = useState<Record<SeriesKey, boolean>>({
    grossRevenue: true,
    dpCollected: true,
    barberCommission: true,
  })
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)

  const toggleSeries = (key: SeriesKey) => {
    setVisibleSeries((prev) => {
      const enabledCount = Object.values(prev).filter(Boolean).length
      if (prev[key] && enabledCount <= 1) return prev
      return { ...prev, [key]: !prev[key] }
    })
  }

  const activeSeriesKeys = useMemo(
    () => SERIES_META.filter((s) => visibleSeries[s.key]),
    [visibleSeries],
  )

  // Chart SVG dimensions (100% tajam tanpa radius)
  const svgWidth = 640
  const svgHeight = 250
  const padLeft = 72
  const padRight = 18
  const padTop = 18
  const padBottom = 34
  const plotWidth = svgWidth - padLeft - padRight
  const plotHeight = svgHeight - padTop - padBottom

  const maxValue = useMemo(() => {
    let peak = 0
    for (const pt of series) {
      for (const s of activeSeriesKeys) {
        if (pt[s.key] > peak) peak = pt[s.key]
      }
    }
    if (peak <= 0) return 100_000
    // Bulatkan ke atas agar grid Y-axis rapi
    const magnitude = Math.pow(10, Math.floor(Math.log10(peak)))
    return Math.ceil((peak * 1.12) / (magnitude / 2)) * (magnitude / 2)
  }, [series, activeSeriesKeys])

  const yTicks = useMemo(
    () => [0, 0.33, 0.66, 1].map((ratio) => ({ ratio, value: Math.round(maxValue * ratio) })),
    [maxValue],
  )

  const getY = (val: number) => {
    const clamped = Math.max(0, Math.min(val, maxValue))
    return padTop + plotHeight - (clamped / maxValue) * plotHeight
  }

  const columnCount = Math.max(1, series.length)
  const colWidth = plotWidth / columnCount
  const getCenterX = (index: number) => padLeft + colWidth * index + colWidth / 2

  const safeHoveredIndex =
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < series.length
      ? hoveredIndex
      : null

  const activePoint =
    safeHoveredIndex !== null
      ? series[safeHoveredIndex]
      : series.find((p) => p.month === selectedMonth) ?? series[series.length - 1] ?? null

  const sortedBarbers = useMemo(
    () =>
      [...barberEarnings].sort(
        (a, b) =>
          b.totalBarberIncome - a.totalBarberIncome || b.totalCompleted - a.totalCompleted,
      ),
    [barberEarnings],
  )

  const topBarberIncome = useMemo(
    () => sortedBarbers.reduce((max, b) => Math.max(max, b.totalBarberIncome), 0),
    [sortedBarbers],
  )

  const totalBarberSessions = useMemo(
    () => sortedBarbers.reduce((sum, b) => sum + b.totalCompleted, 0),
    [sortedBarbers],
  )

  const totalBarberIncomeSum = useMemo(
    () => sortedBarbers.reduce((sum, b) => sum + b.totalBarberIncome, 0),
    [sortedBarbers],
  )

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1.65fr_1fr] gap-4">
      {/* ================= LEFT: INTERACTIVE FINANCIAL CHART (rounded-none) ================= */}
      <section className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 flex flex-col justify-between gap-4">
        {/* Header & Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-medium text-white">Tren Keuangan per Periode</h3>
            <div className="mt-0.5 text-[11px] text-[#D7E2EA]/55 tabular-nums">
              {series.length > 0
                ? `${series[0].label} – ${series[series.length - 1].label}`
                : formatMonthShort(selectedMonth)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Period Filter */}
            <div className="inline-flex border border-white/15 bg-[#050505]">
              {([3, 6] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => onPeriodMonthsChange(cnt)}
                  className={`rounded-none px-2.5 py-1 text-[11px] tabular-nums transition-colors ${
                    periodMonths === cnt
                      ? 'bg-white text-[#050505] font-medium'
                      : 'text-[#D7E2EA]/75 hover:text-white'
                  }`}
                >
                  {cnt} Bln
                </button>
              ))}
            </div>

            {/* Chart Type Toggle */}
            <div className="inline-flex border border-white/15 bg-[#050505]">
              <button
                type="button"
                onClick={() => setChartMode('bar')}
                className={`inline-flex items-center gap-1 rounded-none px-2.5 py-1 text-[11px] transition-colors ${
                  chartMode === 'bar'
                    ? 'bg-white text-[#050505] font-medium'
                    : 'text-[#D7E2EA]/75 hover:text-white'
                }`}
              >
                <BarChart3 className="h-3 w-3" />
                <span>Batang</span>
              </button>
              <button
                type="button"
                onClick={() => setChartMode('area')}
                className={`inline-flex items-center gap-1 rounded-none px-2.5 py-1 text-[11px] transition-colors ${
                  chartMode === 'area'
                    ? 'bg-white text-[#050505] font-medium'
                    : 'text-[#D7E2EA]/75 hover:text-white'
                }`}
              >
                <TrendingUp className="h-3 w-3" />
                <span>Area</span>
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {SERIES_META.map((s) => {
              const active = visibleSeries[s.key]
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => toggleSeries(s.key)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-none border px-2 py-1 text-[11px] transition-colors ${
                    active
                      ? 'border-white/25 bg-white/[0.04] text-white'
                      : 'border-white/10 bg-transparent text-white/35'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-none ${s.swatchClass} ${
                      active ? 'opacity-100' : 'opacity-25'
                    }`}
                  />
                  <span>{s.label}</span>
                </button>
              )
            })}
          </div>

          {loading && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#D7E2EA]/60">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>Sinkronisasi...</span>
            </span>
          )}
        </div>

        {/* Chart Canvas + Precision Hover/Click Tooltip */}
        <div
          className="relative w-full select-none"
          onMouseLeave={() => setHoveredIndex(null)}
        >
          {series.length === 0 ? (
            <div className="h-[250px] flex items-center justify-center border border-white/10 bg-[#050505] text-xs text-[#D7E2EA]/55">
              Data periode belum tersedia.
            </div>
          ) : (
            <>
              <svg
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="w-full h-[230px] sm:h-[250px] overflow-visible"
                role="img"
                aria-label="Grafik perbandingan pendapatan kotor, total DP masuk, dan komisi kapster"
              >
                {/* Horizontal Gridlines + Y-axis labels */}
                {yTicks.map((tick) => {
                  const y = getY(tick.value)
                  return (
                    <g key={tick.ratio}>
                      <line
                        x1={padLeft}
                        x2={svgWidth - padRight}
                        y1={y}
                        y2={y}
                        stroke={
                          tick.ratio === 0
                            ? 'rgba(255,255,255,0.22)'
                            : 'rgba(255,255,255,0.08)'
                        }
                        strokeWidth={1}
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        fill="rgba(215,226,234,0.62)"
                        fontSize={10}
                        className="tabular-nums"
                      >
                        {formatCompactRupiah(tick.value)}
                      </text>
                    </g>
                  )
                })}

                {/* Active / Hovered Column Background Band */}
                {series.map((pt, idx) => {
                  const isHovered = safeHoveredIndex === idx
                  const isSelected = pt.month === selectedMonth
                  if (!isHovered && !isSelected) return null
                  return (
                    <rect
                      key={`band-${pt.month}`}
                      x={padLeft + colWidth * idx + 2}
                      y={padTop}
                      width={Math.max(4, colWidth - 4)}
                      height={plotHeight}
                      rx={0}
                      ry={0}
                      fill={isHovered ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.035)'}
                    />
                  )
                })}

                {/* MODE 1: GROUPED SHARP BARS */}
                {chartMode === 'bar' &&
                  series.map((pt, idx) => {
                    const cx = getCenterX(idx)
                    const count = activeSeriesKeys.length
                    const barGap = 4
                    const maxGroupWidth = Math.min(colWidth * 0.68, 72)
                    const barWidth = Math.max(
                      8,
                      Math.floor((maxGroupWidth - barGap * (count - 1)) / count),
                    )
                    const actualGroupWidth = barWidth * count + barGap * (count - 1)
                    const startX = cx - actualGroupWidth / 2
                    const isFocused = safeHoveredIndex === idx || pt.month === selectedMonth

                    return (
                      <g key={`bars-${pt.month}`}>
                        {activeSeriesKeys.map((s, sIdx) => {
                          const val = pt[s.key]
                          const y = getY(val)
                          const h = Math.max(val > 0 ? 2 : 0, padTop + plotHeight - y)
                          return (
                            <rect
                              key={`${pt.month}-${s.key}`}
                              x={startX + sIdx * (barWidth + barGap)}
                              y={y}
                              width={barWidth}
                              height={h}
                              rx={0}
                              ry={0}
                              fill={s.color}
                              fillOpacity={isFocused ? 1 : 0.78}
                            />
                          )
                        })}
                      </g>
                    )
                  })}

                {/* MODE 2: SHARP POLYGONAL AREA + SQUARE NODES */}
                {chartMode === 'area' && (
                  <g>
                    {activeSeriesKeys.map((s) => {
                      const baseY = padTop + plotHeight
                      const coords = series.map((pt, idx) => `${getCenterX(idx)},${getY(pt[s.key])}`)
                      const areaPoints =
                        series.length > 0
                          ? `${getCenterX(0)},${baseY} ${coords.join(' ')} ${getCenterX(
                              series.length - 1,
                            )},${baseY}`
                          : ''

                      return (
                        <g key={`area-${s.key}`}>
                          {series.length > 1 && (
                            <polygon points={areaPoints} fill={s.color} fillOpacity={0.11} />
                          )}
                          {series.length > 1 && (
                            <polyline
                              points={coords.join(' ')}
                              fill="none"
                              stroke={s.color}
                              strokeWidth={2}
                            />
                          )}
                          {series.map((pt, idx) => {
                            const isFocused =
                              safeHoveredIndex === idx || pt.month === selectedMonth
                            const size = isFocused ? 7 : 5
                            return (
                              <rect
                                key={`pt-${pt.month}-${s.key}`}
                                x={getCenterX(idx) - size / 2}
                                y={getY(pt[s.key]) - size / 2}
                                width={size}
                                height={size}
                                rx={0}
                                ry={0}
                                fill={s.color}
                                stroke="#050505"
                                strokeWidth={1}
                              />
                            )
                          })}
                        </g>
                      )
                    })}
                  </g>
                )}

                {/* X-Axis Labels + Active Underline + Full-Height Interactive Hit Targets */}
                {series.map((pt, idx) => {
                  const cx = getCenterX(idx)
                  const isSelected = pt.month === selectedMonth
                  const isHovered = safeHoveredIndex === idx
                  return (
                    <g key={`axis-${pt.month}`}>
                      <text
                        x={cx}
                        y={svgHeight - 12}
                        textAnchor="middle"
                        fill={
                          isSelected || isHovered
                            ? '#FFFFFF'
                            : 'rgba(215,226,234,0.62)'
                        }
                        fontSize={11}
                        fontWeight={isSelected ? 600 : 400}
                        className="tabular-nums"
                      >
                        {pt.label}
                      </text>
                      {isSelected && (
                        <rect
                          x={cx - 18}
                          y={svgHeight - 5}
                          width={36}
                          height={2}
                          rx={0}
                          ry={0}
                          fill="#FFFFFF"
                        />
                      )}
                      <rect
                        x={padLeft + colWidth * idx}
                        y={padTop}
                        width={colWidth}
                        height={plotHeight + padBottom}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIndex(idx)}
                        onClick={() => {
                          setHoveredIndex(idx)
                          onSelectMonth(pt.month)
                        }}
                      />
                    </g>
                  )
                })}
              </svg>

              {/* Floating Sharp Hover Tooltip (rounded-none) */}
              {safeHoveredIndex !== null && series[safeHoveredIndex] && (
                <div
                  className="pointer-events-none absolute top-2 z-20 w-56 rounded-none border border-white/35 bg-[#050505]/95 backdrop-blur-md p-3 shadow-2xl text-xs"
                  style={{
                    left:
                      safeHoveredIndex >= series.length / 2
                        ? '12px'
                        : undefined,
                    right:
                      safeHoveredIndex < series.length / 2
                        ? '12px'
                        : undefined,
                  }}
                >
                  <div className="flex items-center justify-between border-b border-white/12 pb-1.5 mb-2">
                    <span className="font-medium text-white">
                      {series[safeHoveredIndex].label}
                    </span>
                    <span className="text-[10px] uppercase tracking-[0.1em] text-[#D7E2EA]/65 tabular-nums">
                      {series[safeHoveredIndex].completedBookings} selesai
                    </span>
                  </div>

                  <div className="space-y-1.5 tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[#D7E2EA]/75">
                        <span className="h-2 w-2 rounded-none bg-white" />
                        Pendapatan
                      </span>
                      <span className="font-medium text-white">
                        {formatRupiah(series[safeHoveredIndex].grossRevenue)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[#D7E2EA]/75">
                        <span className="h-2 w-2 rounded-none bg-[#60A5FA]" />
                        DP Masuk
                      </span>
                      <span className="font-medium text-white">
                        {formatRupiah(series[safeHoveredIndex].dpCollected)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[#D7E2EA]/75">
                        <span className="h-2 w-2 rounded-none bg-[#FBBF24]" />
                        Komisi
                      </span>
                      <span className="font-medium text-white">
                        {formatRupiah(series[safeHoveredIndex].barberCommission)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5">
                      <span className="text-[#D7E2EA]/65">Laba Bersih</span>
                      <span className="font-medium text-emerald-300">
                        {formatRupiah(series[safeHoveredIndex].netProfit)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Pinned Active Period Numeric Strip (Touch-Friendly & Zero-Clutter) */}
        {activePoint && (
          <div className="rounded-none border border-white/12 bg-[#050505] px-3.5 py-2.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
            <div>
              <div className="text-[10px] uppercase tracking-[0.1em] text-[#D7E2EA]/50">
                Periode Aktif
              </div>
              <div className="mt-0.5 font-medium text-white">
                {activePoint.label} · {activePoint.completedBookings}x
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.1em] text-[#D7E2EA]/50">
                Pendapatan Kotor
              </div>
              <div className="mt-0.5 font-medium text-white">
                {formatRupiah(activePoint.grossRevenue)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.1em] text-[#D7E2EA]/50">
                Total DP Masuk
              </div>
              <div className="mt-0.5 font-medium text-[#60A5FA]">
                {formatRupiah(activePoint.dpCollected)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.1em] text-[#D7E2EA]/50">
                Komisi Kapster
              </div>
              <div className="mt-0.5 font-medium text-[#FBBF24]">
                {formatRupiah(activePoint.barberCommission)}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ================= RIGHT: PER-BARBER COMMISSION BREAKDOWN (rounded-none) ================= */}
      <section className="rounded-none border border-white/12 bg-[#0C0C0C] p-4 flex flex-col justify-between gap-3">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-white/70" />
              <h3 className="text-sm font-medium text-white">Performa &amp; Komisi Kapster</h3>
            </div>
            <span className="rounded-none border border-white/15 bg-[#050505] px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[#D7E2EA]/80 tabular-nums">
              {formatMonthShort(selectedMonth)}
            </span>
          </div>

          {sortedBarbers.length === 0 ? (
            <div className="rounded-none border border-white/10 bg-[#050505] px-4 py-10 text-center text-xs text-[#D7E2EA]/50">
              Belum ada transaksi selesai pada periode ini.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[296px] overflow-y-auto pr-0.5">
              {sortedBarbers.map((barber) => {
                const widthPct =
                  topBarberIncome > 0
                    ? Math.max(4, Math.round((barber.totalBarberIncome / topBarberIncome) * 100))
                    : 0
                const pctRate = Math.round((barber.commissionRate || 0.5) * 100)

                return (
                  <div
                    key={barber.barberId}
                    className="rounded-none border border-white/10 bg-[#050505] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-white truncate">
                        {barber.barberName}
                      </span>
                      <span className="rounded-none border border-white/15 px-1.5 py-0.5 text-[10px] tabular-nums text-[#D7E2EA]/75 shrink-0">
                        {barber.totalCompleted} selesai
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                      <div>
                        <span className="text-[10px] uppercase tracking-[0.1em] text-[#D7E2EA]/50">
                          Komisi {pctRate}%
                        </span>
                        <div className="text-sm font-medium text-[#FBBF24]">
                          {formatRupiah(barber.totalBarberIncome)}
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] uppercase tracking-[0.1em] text-[#D7E2EA]/50">
                          Omzet
                        </span>
                        <div className="text-xs text-[#D7E2EA]/80">
                          {formatRupiah(barber.totalServiceAmount)}
                        </div>
                      </div>
                    </div>

                    {/* Sharp Ratio Bar */}
                    <div className="h-1.5 w-full rounded-none bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-none bg-[#FBBF24] transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer Totals */}
        <div className="rounded-none border-t border-white/12 pt-3 flex items-center justify-between gap-3 text-xs tabular-nums">
          <div>
            <span className="text-[10px] uppercase tracking-[0.1em] text-[#D7E2EA]/50">
              Total Sesi
            </span>
            <div className="font-medium text-white">{totalBarberSessions} selesai</div>
          </div>
          <div className="text-right">
            <span className="text-[10px] uppercase tracking-[0.1em] text-[#D7E2EA]/50">
              Total Komisi Kapster
            </span>
            <div className="font-medium text-white">{formatRupiah(totalBarberIncomeSum)}</div>
          </div>
        </div>
      </section>
    </div>
  )
}
