import type { CSSProperties } from 'react'
import { HEAT_STEPS } from '@map/core/heat.js'
import { STATUS_WORD } from './status'

/** The legend's swatches are the heat's own colours (Free is the pale wash, not the blue status colour). */
const SWATCH = Object.fromEntries(HEAT_STEPS.map(([w, c]) => [w.toLowerCase(), c]))

/** The heat legend: says it is simulated, and shows each status as word + shape + colour. */
export function Legend() {
  return (
    <div className="legend glass" aria-label="Simulated crowd. Free, busy, packed.">
      <span className="legend-title">Simulated crowd</span>
      {(['free', 'busy', 'packed'] as const).map((s) => (
        <span key={s} className={'legend-item st-' + s} style={SWATCH[s] ? ({ '--st': SWATCH[s] } as CSSProperties) : undefined}><i aria-hidden="true" />{STATUS_WORD[s]}</span>
      ))}
    </div>
  )
}
