import { useEffect, useState } from 'react'
import { useReducedMotion } from 'motion/react'

/** Count from 0 up to a number, easing out — scores and records landing. */
export default function CountUp({
  to,
  delay = 0,
  duration = 900
}: {
  to: number
  delay?: number
  duration?: number
}): JSX.Element {
  const reduced = useReducedMotion()
  const [n, setN] = useState(reduced ? to : 0)
  useEffect(() => {
    if (reduced) {
      setN(to)
      return
    }
    let raf = 0
    const start = performance.now() + delay
    const tick = (now: number): void => {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      setN(Math.round(to * (1 - Math.pow(1 - t, 3))))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, delay, duration, reduced])
  return <>{n}</>
}
