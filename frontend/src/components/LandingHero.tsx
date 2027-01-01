import { useEffect, useRef } from 'react'
import type { AnimationItem } from 'lottie-web'

/**
 * Landing illustration: "Isometric Data Analysis" from LottieFiles (Lottie Simple
 * License), played with lottie-web's light SVG renderer. The player and the
 * animation load lazily so they stay out of the main bundle. Decorative only.
 */
export function LandingHero({ paused = false }: { paused?: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const animRef = useRef<AnimationItem | null>(null)

  useEffect(() => {
    let cancelled = false
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    Promise.all([
      import('lottie-web/build/player/lottie_light'),
      import('@/assets/lottie/isometric-analysis.json'),
    ]).then(([player, data]) => {
      if (cancelled || !hostRef.current) return
      const anim = player.default.loadAnimation({
        container: hostRef.current,
        renderer: 'svg',
        loop: true,
        autoplay: !reduce,
        animationData: data.default,
        rendererSettings: { preserveAspectRatio: 'xMidYMid meet' },
      })
      if (reduce) anim.goToAndStop(Math.floor(anim.totalFrames / 2), true)
      animRef.current = anim
    })
    return () => {
      cancelled = true
      animRef.current?.destroy()
      animRef.current = null
    }
  }, [])

  useEffect(() => {
    const anim = animRef.current
    if (!anim || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (paused) anim.pause()
    else anim.play()
  }, [paused])

  return (
    <div className="hero" aria-hidden="true">
      <div className="hero-stage" ref={hostRef} />
    </div>
  )
}
