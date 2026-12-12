// The presenter's controls. Opened from the connection chip.
import type { LiveState } from '@vendor/lib/types'
import { backend, mode, setMode, useDemoOffline } from '../live/mode'
import { supabaseConfigured } from '@vendor/lib/supabase'
import { ICON } from '../design/icons'

export function DemoPanel({ state, onClose }: { state: LiveState; onClose: () => void }) {
  const [offline, setOffline] = useDemoOffline()
  const proposed = [...state.quests].reverse().find((q) => q.status === 'proposed')
  return (
    <div className="demo-panel glass-thick" role="dialog" aria-label="Demo controls">
      <div className="demo-head">
        <strong>Demo</strong>
        <button className="icon-btn" aria-label="Close" onClick={onClose}>
          <span dangerouslySetInnerHTML={{ __html: ICON.close }} />
        </button>
      </div>

      <div className="demo-row">
        <span>Mode</span>
        <div className="seg">
          <button aria-pressed={mode === 'live'} disabled={!supabaseConfigured} onClick={() => mode !== 'live' && setMode('live')}>Live</button>
          <button aria-pressed={mode === 'local'} onClick={() => mode !== 'local' && setMode('local')}>Local</button>
        </div>
      </div>

      <label className="demo-row">
        <span>Offline</span>
        <input type="checkbox" role="switch" checked={offline} onChange={(e) => setOffline(e.target.checked)} />
      </label>

      {mode === 'local' && (
        <>
          <div className="demo-row">
            <span>Speed</span>
            <div className="seg">
              <button aria-pressed={state.sim.speed === 1} onClick={() => void backend.setSpeed(1)}>1×</button>
              <button aria-pressed={state.sim.speed === 10} onClick={() => void backend.setSpeed(10)}>10×</button>
            </div>
          </div>
          <div className="demo-row">
            <span>Simulation</span>
            <div className="seg">
              <button aria-pressed={state.sim.running} onClick={() => void backend.setRunning(!state.sim.running)}>
                {state.sim.running ? 'Pause' : 'Run'}
              </button>
              <button onClick={() => void backend.resetState()}>Reset</button>
            </div>
          </div>
          <button className="btn" disabled={!proposed} onClick={() => proposed && void backend.opsApprove(proposed.quest_id)}>
            {proposed ? `Approve proposed quest: ${proposed.title}` : 'No quest proposed yet'}
          </button>
        </>
      )}
      {mode === 'live' && <p className="demo-note">Live runs on the QUESTLINE ops console. Pause, speed and approvals are there.</p>}
    </div>
  )
}
