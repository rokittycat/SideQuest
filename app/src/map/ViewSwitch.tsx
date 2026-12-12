import { useViewMode, viewMode } from './viewMode'

/** 2D | 3D toggle on the map. 2D is the default. */
export function ViewSwitch() {
  const mode = useViewMode()
  return (
    <div className="view-switch glass" role="group" aria-label="Map view">
      {(['2d', '3d'] as const).map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} className={mode === m ? 'on' : ''} onClick={() => viewMode.set(m)}>
          {m.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
