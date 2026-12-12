import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { animate, motion, useDragControls, useMotionValue, type PanInfo } from 'motion/react'

export type Detent = 'peek' | 'half' | 'full'
const ORDER: Detent[] = ['peek', 'half', 'full']
const SPRING = { type: 'spring', stiffness: 420, damping: 40, mass: 0.9 } as const

function useViewport() {
  const [h, setH] = useState(() => window.innerHeight)
  useEffect(() => {
    const on = () => setH(window.innerHeight)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return h
}

/**
 * Apple Maps style bottom sheet with three heights. It follows the finger and, on release,
 * springs to the nearest height; a flick moves one height in its direction. Dragging down past
 * the peek height closes it.
 */
export function Sheet({ open, detent, onDetentChange, onClose, header, children }: {
  open: boolean; detent: Detent; onDetentChange: (d: Detent) => void; onClose: () => void
  header: ReactNode; children?: ReactNode
}) {
  const vh = useViewport()
  const top = 64 // below the top capsule
  const height = vh - top
  const visible: Record<Detent, number> = { peek: 150, half: Math.round(vh * 0.5), full: height }
  const offset = (d: Detent) => height - visible[d]
  const y = useMotionValue(height)
  const drag = useDragControls()

  useLayoutEffect(() => {
    void animate(y, open ? offset(detent) : height, SPRING)
  }, [open, detent, height]) // eslint-disable-line react-hooks/exhaustive-deps

  function onDragEnd(_: unknown, info: PanInfo) {
    const cur = y.get(), v = info.velocity.y
    if (cur > offset('peek') + 60 || (detent === 'peek' && v > 600)) { onClose(); return }
    let i = ORDER.indexOf(detent)
    if (Math.abs(v) > 500) i = Math.max(0, Math.min(2, i + (v < 0 ? 1 : -1)))
    else i = ORDER.reduce((best, d, k) => (Math.abs(offset(d) - cur) < Math.abs(offset(ORDER[best]) - cur) ? k : best), 0)
    const next = ORDER[i]
    if (next === detent) void animate(y, offset(next), { ...SPRING, velocity: v })
    else onDetentChange(next)
  }

  return (
    <motion.section
      className="sheet glass-thick"
      style={{ y, height }}
      drag="y"
      dragControls={drag}
      dragListener={false}
      dragConstraints={{ top: 0, bottom: height }}
      dragElastic={{ top: 0.08, bottom: 0.4 }}
      dragMomentum={false}
      onDragEnd={onDragEnd}
      aria-hidden={!open}
    >
      <div className="sheet-grab" onPointerDown={(e) => drag.start(e)}>
        <div className="sheet-handle" />
        {header}
      </div>
      <div className="sheet-body" onPointerDown={(e) => { if (detent !== 'full') drag.start(e) }}>
        {children}
      </div>
    </motion.section>
  )
}
