// The run written out for /admin: what happens when, and what the seeded past nights looked like.
import mocks from '../data/mocks.json'
import { SIM_MIN_PER_SEC } from '../engine/engine'
import { RUN_CAMPAIGNS } from '../engine/fans'
import { SCENARIO, formatClock } from '../lib/entities'

// minutes from the start of the night; keep in step with engine.ts and fans.ts
const SCRIPT: [number, string][] = [
  [0, 'Night starts. Main Stage 92% full, Ursus Beer Station queue about 4 min. KAF Free sample is promoted to people at Cartofisserie.'],
  [1, 'Enterprise Stand challenge is promoted to people at Treevi/Bao House.'],
  [2, 'The Ursus Beer Station queue starts growing, about 2 min every minute.'],
  [5, 'The queue passes 12 min: Burgr Factory Merch drop is promoted to move people away from the bar.'],
  [10, 'The queue peaks at about 22 min and holds.'],
  [25, 'The queue starts to ease.'],
  [30, 'Run ends, queue about 18 min.'],
]

const ids = mocks.campaigns.filter((c) => RUN_CAMPAIGNS.includes(`${c.partner_name} ${c.type}`)).map((c) => c.campaign_id)
const nights = [...new Set(mocks.history.map((h) => h.day))].sort().map((day) => {
  const rows = mocks.history.filter((h) => h.day === day && ids.includes(h.campaign_id))
  const sum = (k: 'offered' | 'accepted' | 'completed') => rows.reduce((n, h) => n + h[k], 0)
  const bar = mocks.crowds.filter((c) => c.day === day && c.entity_id === SCENARIO.hot_bar_entity)
  return { day, offered: sum('offered'), accepted: sum('accepted'), completed: sum('completed'), peak: Math.max(0, ...bar.map((c) => c.fill)) }
})

export default function RunScript({ clock, speed }: { clock: number; speed: number }) {
  const t = clock - SCENARIO.start_clock
  const now = SCRIPT.reduce((current, [at], i) => (t >= at ? i : current), 0)
  return (
    <div className="space-y-4 text-left">
      <section className="rounded-2xl border border-edge bg-panel p-4">
        <h2 className="mb-2 font-semibold">Simulation script</h2>
        <ol className="space-y-2 text-sm">
          {SCRIPT.map(([at, text], i) => (
            <li key={at} aria-current={i === now ? 'step' : undefined} className={`flex gap-3 rounded-lg p-2 ${i === now ? 'bg-hot/20' : 'text-white/70'}`}>
              <span className="shrink-0 font-mono tabular-nums">
                {formatClock(SCENARIO.start_clock + at)}
                <span className="block text-xs text-white/50">{Math.round(at / (SIM_MIN_PER_SEC * speed))} s</span>
              </span>
              <span>{text}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-white/60">
          All run long: each promoted campaign gets one demo fan tap a second. About half accept, walk over and tap the stand. Waits
          are before quests.
        </p>
      </section>

      <section className="rounded-2xl border border-edge bg-panel p-4">
        <h2 className="mb-2 font-semibold">Past nights (demo data)</h2>
        <table className="w-full text-right text-sm tabular-nums">
          <thead className="text-xs text-white/50">
            <tr>
              <th className="text-left">Night</th>
              <th>Offered</th>
              <th>Accepted</th>
              <th>Completed</th>
              <th>Bar peak</th>
            </tr>
          </thead>
          <tbody>
            {nights.map((n) => (
              <tr key={n.day}>
                <td className="text-left">{n.day}</td>
                <td>{n.offered}</td>
                <td>{n.accepted}</td>
                <td>{n.completed}</td>
                <td>{Math.round(n.peak * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-white/60">Offers for the three campaigns of a run; bar peak is Ursus Beer Station's fullest hour.</p>
      </section>
    </div>
  )
}
