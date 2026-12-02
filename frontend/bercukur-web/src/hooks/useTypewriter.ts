import { useEffect, useState } from 'react'

interface UseTypewriterOptions {
  speedMs?: number
  startDelayMs?: number
}

export function useTypewriter(
  fullText: string,
  { speedMs = 28, startDelayMs = 220 }: UseTypewriterOptions = {},
): { displayedText: string; isComplete: boolean } {
  const [prefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })

  const [index, setIndex] = useState<number>(() =>
    prefersReducedMotion ? fullText.length : 0,
  )

  useEffect(() => {
    if (prefersReducedMotion || index >= fullText.length) return

    const delay = index === 0 ? startDelayMs : speedMs
    const timer = window.setTimeout(() => {
      setIndex((prev) => Math.min(prev + 1, fullText.length))
    }, delay)

    return () => window.clearTimeout(timer)
  }, [fullText, index, prefersReducedMotion, speedMs, startDelayMs])

  const effectiveIndex = prefersReducedMotion ? fullText.length : index

  return {
    displayedText: fullText.slice(0, effectiveIndex),
    isComplete: effectiveIndex >= fullText.length,
  }
}
