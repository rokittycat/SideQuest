// The run written out for /admin: what happens when, and what the seeded past nights looked like.
import mocks from '../data/mocks.json'
import { SIM_MIN_PER_SEC } from '../engine/engine'
import { RUN_CAMPAIGNS } from '../engine/fans'
import { SCENARIO, formatClock } from '../lib/entities'

// Minutes from the start of the night, at 1×. Worked out from engine.ts, crowd.ts and fans.ts: keep in step.
interface Step {
  at: number
  actions: string
  impact: string
  decision: string
}
const SCRIPT: Step[] = [
  {
    at: 0,
    actions: 'Crowd taps per batch: Center Stage 552, Cartofisserie 20, Treevi/Bao House 14, Ursus Beer Station 9. Demo fans: 2 taps a minute at Cartofisserie.',
    impact: 'Bar queue 4 min, steady. Center Stage packed.',
    decision: 'Promote KAF Free sample to Cartofisserie.',
  },
  {
    at: 1,
    actions: 'Add 2 demo fan taps a minute at Treevi/Bao House.',
    impact: 'Bar queue 4 min, steady.',
    decision: 'Promote Enterprise Stand challenge to Treevi/Bao House.',
  },
  {
    at: 2,
    actions: 'Ursus Beer Station crowd taps start rising from 9.',
    impact: 'Queue starts growing, about 2 min every minute.',
    decision: 'Crowd quest Ursus Beer Station → Aryo Gaming, waiting for ops approval. No new campaign.',
  },
  {
    at: 5,
    actions: 'Bar crowd taps 25. Add 2 demo fan taps a minute there.',
    impact: 'Queue about 11 min and growing.',
    decision: 'Promote Burgr Factory Merch drop to move people from the bar.',
  },
  { at: 10, actions: 'Bar crowd taps 49.', impact: 'Queue peaks at about 22 min.', decision: 'No new campaign.' },
  { at: 18, actions: 'Demo fan taps stop: all 97 opted-in adults have tapped.', impact: 'Queue about 22 min.', decision: 'No new campaign.' },
  { at: 25, actions: 'Bar crowd taps 50.', impact: 'Queue starts to ease.', decision: 'No new campaign.' },
  { at: 30, actions: 'Bar crowd taps 41. Run ends.', impact: 'Queue about 18 min.', decision: 'None.' },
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
  const now = SCRIPT.reduce((current, step, i) => (t >= step.at ? i : current), 0)
  return (
    <div className="space-y-4 text-left">
      <section className="rounded-2xl border border-edge bg-panel p-4">
        <h2 className="mb-2 font-semibold">Simulation script</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="text-left text-xs text-white/50">
              <tr>
                <th className="p-2">Time</th>
                <th className="p-2">Actions</th>
                <th className="p-2">Impact</th>
                <th className="p-2">Expected decision</th>
              </tr>
            </thead>
            <tbody>
              {SCRIPT.map((step, i) => (
                <tr key={step.at} aria-current={i === now ? 'step' : undefined} className={`border-t border-edge align-top ${i === now ? 'bg-hot/20' : 'text-white/70'}`}>
                  <td className="p-2 font-mono tabular-nums">
                    {formatClock(SCENARIO.start_clock + step.at)}
                    <span className="block text-xs text-white/50">{Math.round(step.at / (SIM_MIN_PER_SEC * speed))} s</span>
                  </td>
                  <td className="p-2">{step.actions}</td>
                  <td className="p-2">{step.impact}</td>
                  <td className="p-2">{step.decision}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-white/60">
          A crowd tap stands for 5 people; two batches go out every real second. About half the demo fans offered something accept and tap
          the stand. Queue figures are before quests. Fan tap counts are for 1×.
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
