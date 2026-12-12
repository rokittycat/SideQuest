import { STATUS_WORD } from './status'

/** The heat legend: says it is simulated, and shows each status as word + shape + colour. */
export function Legend() {
  return (
    <div className="legend glass" aria-label="Simulated crowd. Free, busy, packed.">
      <span className="legend-title">Simulated crowd</span>
      {(['free', 'busy', 'packed'] as const).map((s) => (
        <span key={s} className={'legend-item st-' + s}><i aria-hidden="true" />{STATUS_WORD[s]}</span>
      ))}
    </div>
  )
}
