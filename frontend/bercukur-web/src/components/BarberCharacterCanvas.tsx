import { useEffect, useRef, type CSSProperties, type RefObject } from 'react'

interface BarberCharacterCanvasProps {
  heroRef: RefObject<HTMLElement | null>
  isBlurred?: boolean
}

const IMAGE_MASK_STYLE: CSSProperties = {
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0%, black 6%, black 70%, transparent 90%), linear-gradient(to right, transparent 0%, black 12%, black 90%, transparent 100%)',
  WebkitMaskComposite: 'source-in',
  maskImage:
    'linear-gradient(to bottom, transparent 0%, black 6%, black 70%, transparent 90%), linear-gradient(to right, transparent 0%, black 12%, black 90%, transparent 100%)',
  maskComposite: 'intersect',
}

/**
 * Interactive hero barber character visual (/images/hero-barber.png).
 * Tanpa ornamen garis/lingkaran/crosshair; menyatu ke latar solid #050505
 * dengan efek smooth cursor-tracking parallax & subtle 3D tilt (desktop only).
 */
export function BarberCharacterCanvas({
  heroRef,
  isBlurred = false,
}: BarberCharacterCanvasProps) {
  const tiltRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const heroEl = heroRef.current
    const tiltEl = tiltRef.current
    if (!heroEl || !tiltEl || typeof window === 'undefined') return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches

    if (reducedMotion || !finePointer) {
      tiltEl.style.transform =
        'perspective(1000px) translate3d(0px, 0px, 0px) rotateX(0deg) rotateY(0deg)'
      return
    }

    const target = { x: 0, y: 0 }
    const current = { x: 0, y: 0 }
    let rafId = 0
    let isRunning = false

    const updateTransform = () => {
      current.x += (target.x - current.x) * 0.085
      current.y += (target.y - current.y) * 0.085

      const translateX = current.x * 16
      const translateY = current.y * 12
      const rotateY = current.x * 6.5
      const rotateX = -current.y * 5

      tiltEl.style.transform = `perspective(1000px) translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`

      const settled =
        Math.abs(target.x - current.x) < 0.001 &&
        Math.abs(target.y - current.y) < 0.001

      if (!settled) {
        rafId = window.requestAnimationFrame(updateTransform)
      } else {
        isRunning = false
      }
    }

    const startLoop = () => {
      if (!isRunning) {
        isRunning = true
        rafId = window.requestAnimationFrame(updateTransform)
      }
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const rect = heroEl.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return

      const normX = ((e.clientX - rect.left) / rect.width) * 2 - 1
      const normY = ((e.clientY - rect.top) / rect.height) * 2 - 1

      target.x = Math.max(-1, Math.min(1, normX))
      target.y = Math.max(-1, Math.min(1, normY))
      startLoop()
    }

    const handlePointerLeave = () => {
      target.x = 0
      target.y = 0
      startLoop()
    }

    heroEl.addEventListener('pointermove', handlePointerMove, { passive: true })
    heroEl.addEventListener('pointerleave', handlePointerLeave)

    return () => {
      window.cancelAnimationFrame(rafId)
      heroEl.removeEventListener('pointermove', handlePointerMove)
      heroEl.removeEventListener('pointerleave', handlePointerLeave)
    }
  }, [heroRef])

  return (
    <div
      className={`relative pointer-events-none select-none flex items-end justify-center lg:justify-end transition-all duration-300 ${
        isBlurred ? 'blur-md opacity-40 scale-[0.98]' : 'blur-0 opacity-100 scale-100'
      }`}
    >
      <div
        ref={tiltRef}
        className="relative w-full max-w-[260px] sm:max-w-[320px] lg:max-w-[430px] xl:max-w-[460px] will-change-transform"
        style={{
          transform:
            'perspective(1000px) translate3d(0px, 0px, 0px) rotateX(0deg) rotateY(0deg)',
          transformStyle: 'preserve-3d',
        }}
      >
        <div className="relative overflow-hidden" style={IMAGE_MASK_STYLE}>
          <img
            src="/images/hero-barber.png"
            alt="Kapster berCukur"
            draggable={false}
            className="block w-full h-auto max-h-[44svh] sm:max-h-[50svh] lg:max-h-[70svh] object-contain object-top brightness-[0.95] contrast-[1.06]"
          />
          {/* Subtle edge feathering into #050505 so no rectangular edge shows during tilt */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(to right, #050505 0%, rgba(5,5,5,0.45) 14%, transparent 34%), linear-gradient(to top, #050505 8%, rgba(5,5,5,0.7) 22%, transparent 44%)',
            }}
          />
        </div>
      </div>
    </div>
  )
}
