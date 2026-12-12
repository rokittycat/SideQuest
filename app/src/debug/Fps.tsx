import { useEffect, useState } from 'react'

/** Frames per second over the last second; shown with ?fps=1 for the feel test. */
export function Fps() {
  const [fps, setFps] = useState(0)
  useEffect(() => {
    let n = 0, t0 = performance.now(), raf = 0
    const loop = (t: number) => {
      n++
      if (t - t0 >= 1000) { setFps(Math.round((n * 1000) / (t - t0))); n = 0; t0 = t }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <div className="fps">{fps} fps</div>
}
