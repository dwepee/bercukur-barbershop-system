import { useMemo, useState } from 'react'
import { Check, Clock, Copy, RotateCcw, Sparkles, X } from 'lucide-react'
import rawDataset from '../data/haircutDataset.json'

type FaceShapeId = 'oval' | 'round' | 'square' | 'oblong' | 'diamond' | 'heart'
type HairTypeId = 'straight' | 'wavy' | 'curly' | 'coily'
type HairLengthId = 'very_short' | 'short' | 'medium' | 'long'
type VibeId = 'clean' | 'textured' | 'classic' | 'bold'

interface ParameterOption<T extends string> {
  id: T
  label: string
  hint: string
}

interface CombinationAdjustment {
  when: Partial<{
    face_shape: FaceShapeId
    hair_type: HairTypeId
    hair_length: HairLengthId
    vibe: VibeId
  }>
  delta: number
  reason: string
}

interface HaircutEntry {
  id: string
  name: string
  category: string
  tagline: string
  scores: {
    face_shape: Record<FaceShapeId, number>
    hair_type: Record<HairTypeId, number>
    hair_length: Record<HairLengthId, number>
    vibe: Record<VibeId, number>
  }
  combination_adjustments: CombinationAdjustment[]
  why_by_face: Partial<Record<FaceShapeId, string>> & { default: string }
  barber_brief: string
  maintenance: string
  styling_effort: string
}

interface HaircutDataset {
  metadata: {
    version: string
    description: string
    weights: {
      face_shape: number
      hair_type: number
      hair_length: number
      vibe: number
    }
    parameters: {
      face_shape: ParameterOption<FaceShapeId>[]
      hair_type: ParameterOption<HairTypeId>[]
      hair_length: ParameterOption<HairLengthId>[]
      vibe: ParameterOption<VibeId>[]
    }
  }
  haircuts: HaircutEntry[]
}

const dataset = rawDataset as HaircutDataset

interface ScoredRecommendation {
  entry: HaircutEntry
  score: number
  reason: string
}

interface StyleSimulatorPanelProps {
  isOpen: boolean
  onClose: () => void
  onBookNow: (suggestedStyleNote?: string) => void
}

const DEFAULT_SELECTION = {
  faceShape: 'oval' as FaceShapeId,
  hairType: 'wavy' as HairTypeId,
  hairLength: 'short' as HairLengthId,
  vibe: 'textured' as VibeId,
}

export function StyleSimulatorPanel({
  isOpen,
  onClose,
  onBookNow,
}: StyleSimulatorPanelProps) {
  const [faceShape, setFaceShape] = useState<FaceShapeId>(DEFAULT_SELECTION.faceShape)
  const [hairType, setHairType] = useState<HairTypeId>(DEFAULT_SELECTION.hairType)
  const [hairLength, setHairLength] = useState<HairLengthId>(DEFAULT_SELECTION.hairLength)
  const [vibe, setVibe] = useState<VibeId>(DEFAULT_SELECTION.vibe)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const topThree = useMemo<ScoredRecommendation[]>(() => {
    const { weights } = dataset.metadata

    const scored = dataset.haircuts.map((entry) => {
      const baseScore =
        entry.scores.face_shape[faceShape] * weights.face_shape +
        entry.scores.hair_type[hairType] * weights.hair_type +
        entry.scores.hair_length[hairLength] * weights.hair_length +
        entry.scores.vibe[vibe] * weights.vibe

      let deltaSum = 0
      for (const adj of entry.combination_adjustments) {
        const matchesFace = !adj.when.face_shape || adj.when.face_shape === faceShape
        const matchesType = !adj.when.hair_type || adj.when.hair_type === hairType
        const matchesLength = !adj.when.hair_length || adj.when.hair_length === hairLength
        const matchesVibe = !adj.when.vibe || adj.when.vibe === vibe

        if (matchesFace && matchesType && matchesLength && matchesVibe) {
          deltaSum += adj.delta
        }
      }

      const finalScore = Math.max(1, Math.min(99, Math.round(baseScore + deltaSum)))
      const reason = entry.why_by_face[faceShape] ?? entry.why_by_face.default

      return {
        entry,
        score: finalScore,
        reason,
      }
    })

    return scored.sort((a, b) => b.score - a.score).slice(0, 3)
  }, [faceShape, hairType, hairLength, vibe])

  if (!isOpen) return null

  const { parameters } = dataset.metadata

  const handleCopyBrief = async (entry: HaircutEntry) => {
    const text = `${entry.name} — ${entry.barber_brief}`
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = text
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }
    setCopiedId(entry.id)
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === entry.id ? null : prev))
    }, 2000)
  }

  const handleReset = () => {
    setFaceShape(DEFAULT_SELECTION.faceShape)
    setHairType(DEFAULT_SELECTION.hairType)
    setHairLength(DEFAULT_SELECTION.hairLength)
    setVibe(DEFAULT_SELECTION.vibe)
  }

  const activeFaceHint = parameters.face_shape.find((p) => p.id === faceShape)?.hint
  const activeTypeHint = parameters.hair_type.find((p) => p.id === hairType)?.hint
  const activeLengthHint = parameters.hair_length.find((p) => p.id === hairLength)?.hint
  const activeVibeHint = parameters.vibe.find((p) => p.id === vibe)?.hint

  return (
    <div
      className="fixed inset-0 z-30 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="simulator-panel-title"
      onClick={onClose}
    >
      <div
        className="animate-panel-enter relative w-full max-w-4xl max-h-[92svh] md:max-h-[88svh] rounded-t-2xl md:rounded-2xl border border-white/12 bg-[rgba(10,10,10,0.88)] backdrop-blur-xl flex flex-col overflow-hidden text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/12 px-5 py-4 md:px-6 md:py-4 shrink-0">
          <div>
            <h2 id="simulator-panel-title" className="text-lg md:text-xl font-medium text-white">
              Style Simulator
            </h2>
            <p className="mt-0.5 text-xs text-[#D7E2EA]/65 tabular-nums">
              4 parameter inti · {dataset.haircuts.length} potongan pria · Client-side.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset pilihan"
              title="Reset"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs text-[#D7E2EA]/75 hover:border-white/40 hover:text-white transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-white/75 hover:border-white/40 hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="panel-scroll overflow-y-auto px-5 py-5 md:px-6 md:py-5 space-y-5">
          {/* 4 Core Parameters (Single-Tap Chips) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* 1. Bentuk Wajah */}
            <div className="rounded-xl border border-white/12 bg-white/[0.02] p-3.5">
              <div className="text-xs font-medium text-white">Bentuk Wajah</div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {parameters.face_shape.map((opt) => {
                  const active = faceShape === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.hint}
                      onClick={() => setFaceShape(opt.id)}
                      className={`rounded-full px-3 py-1 text-xs transition-all ${
                        active
                          ? 'bg-white text-[#050505] font-medium'
                          : 'border border-white/15 text-[#D7E2EA]/80 hover:border-white/40 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
              {activeFaceHint && (
                <p className="mt-2 text-[11px] text-[#D7E2EA]/55 truncate">{activeFaceHint}</p>
              )}
            </div>

            {/* 2. Tipe Rambut */}
            <div className="rounded-xl border border-white/12 bg-white/[0.02] p-3.5">
              <div className="text-xs font-medium text-white">Tipe Rambut</div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {parameters.hair_type.map((opt) => {
                  const active = hairType === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.hint}
                      onClick={() => setHairType(opt.id)}
                      className={`rounded-full px-3 py-1 text-xs transition-all ${
                        active
                          ? 'bg-white text-[#050505] font-medium'
                          : 'border border-white/15 text-[#D7E2EA]/80 hover:border-white/40 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
              {activeTypeHint && (
                <p className="mt-2 text-[11px] text-[#D7E2EA]/55 truncate">{activeTypeHint}</p>
              )}
            </div>

            {/* 3. Panjang Rambut */}
            <div className="rounded-xl border border-white/12 bg-white/[0.02] p-3.5">
              <div className="text-xs font-medium text-white">Panjang Rambut</div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {parameters.hair_length.map((opt) => {
                  const active = hairLength === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.hint}
                      onClick={() => setHairLength(opt.id)}
                      className={`rounded-full px-3 py-1 text-xs transition-all ${
                        active
                          ? 'bg-white text-[#050505] font-medium'
                          : 'border border-white/15 text-[#D7E2EA]/80 hover:border-white/40 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
              {activeLengthHint && (
                <p className="mt-2 text-[11px] text-[#D7E2EA]/55 truncate">{activeLengthHint}</p>
              )}
            </div>

            {/* 4. Vibe */}
            <div className="rounded-xl border border-white/12 bg-white/[0.02] p-3.5">
              <div className="text-xs font-medium text-white">Vibe</div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {parameters.vibe.map((opt) => {
                  const active = vibe === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.hint}
                      onClick={() => setVibe(opt.id)}
                      className={`rounded-full px-3 py-1 text-xs transition-all ${
                        active
                          ? 'bg-white text-[#050505] font-medium'
                          : 'border border-white/15 text-[#D7E2EA]/80 hover:border-white/40 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
              {activeVibeHint && (
                <p className="mt-2 text-[11px] text-[#D7E2EA]/55 truncate">{activeVibeHint}</p>
              )}
            </div>
          </div>

          {/* Top 3 Recommendations */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-[#D7E2EA]/75">
              <Sparkles className="h-3.5 w-3.5 text-white/75" />
              <span>Top 3 Rekomendasi</span>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {topThree.map((item, idx) => {
                const isCopied = copiedId === item.entry.id
                return (
                  <article
                    key={item.entry.id}
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      idx === 0
                        ? 'border-white/30 bg-white/[0.045]'
                        : 'border-white/12 bg-white/[0.02]'
                    }`}
                  >
                    {/* Top Row: Rank + Name + Score % */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center rounded-full border border-white/20 px-2 py-0.5 text-[11px] font-medium tabular-nums text-white">
                            #{idx + 1}
                          </span>
                          <h3 className="text-base md:text-lg font-medium text-white truncate">
                            {item.entry.name}
                          </h3>
                        </div>
                        <p className="mt-1.5 text-xs md:text-sm text-[#D7E2EA]/80 leading-snug">
                          {item.reason}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-xl md:text-2xl font-medium tabular-nums text-white">
                          {item.score}%
                        </span>
                        <div className="mt-1 h-1 w-16 ml-auto rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-white transition-all duration-300"
                            style={{ width: `${item.score}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Brief untuk Kapster */}
                    <div className="rounded-lg border border-white/10 bg-[#0C0C0C] px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] uppercase tracking-[0.14em] text-[#D7E2EA]/55">
                          Brief untuk Kapster
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyBrief(item.entry)}
                          className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] text-white/85 hover:border-white/40 hover:text-white transition-colors"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              <span>Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Salin</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="mt-1 text-xs text-[#D7E2EA]/85 leading-relaxed">
                        {item.entry.barber_brief}
                      </p>
                    </div>

                    {/* Footer Row: Maintenance + Optional Booking Button */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#D7E2EA]/70">
                        <Clock className="h-3.5 w-3.5 text-white/55 shrink-0" />
                        <span>Maintenance: {item.entry.maintenance}</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => onBookNow(`Referensi gaya: ${item.entry.name}`)}
                        className="rounded-full bg-white px-4 py-1.5 text-xs font-medium text-[#050505] hover:bg-white/90 transition-colors"
                      >
                        Booking
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
