import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'

/**
 * Tween a number without a state library, so SVG geometry can follow it.
 *
 * Two behaviours, matching FRONTEND.md §8:
 *  - direct manipulation: `enabled: false` snaps, so a drag follows the pointer;
 *  - discrete change: 260 ms ease-out, or no animation under reduced motion.
 */
export function useAnimatedNumber(
  target: number,
  { duration = 0.26, enabled = true }: { duration?: number; enabled?: boolean } = {},
): number {
  const reduce = useReducedMotion()
  const shouldAnimate = enabled && !reduce
  const [value, setValue] = useState(target)
  const fromRef = useRef(target)
  const frameRef = useRef<number | null>(null)

  useEffect(() => {
    if (!shouldAnimate) {
      fromRef.current = target
      return
    }
    const from = fromRef.current
    if (from === target) return
    const started = performance.now()
    const step = (now: number) => {
      const progress = Math.min(1, (now - started) / (duration * 1000))
      const eased = 1 - (1 - progress) ** 3
      const next = from + (target - from) * eased
      fromRef.current = next
      setValue(next)
      if (progress < 1) frameRef.current = requestAnimationFrame(step)
    }
    frameRef.current = requestAnimationFrame(step)
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    }
  }, [target, duration, shouldAnimate])

  return shouldAnimate ? value : target
}
