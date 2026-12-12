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
    actions: 'Stand turn. 22 crowd taps per batch at Cartofisserie, then 2 demo fan taps a minute there.',
    impact: 'Cartofisserie is 92% full.',
    decision: 'Promote KAF Free sample.',
  },
  {
    at: 10,
    actions: 'Activation turn. Crowd taps at Ferris Wheel climb from 18 to 37; demo fans tap there.',
    impact: 'Ferris Wheel fills to 92%.',
    decision: 'Promote Enterprise Stand challenge.',
  },
  {
    at: 20,
    actions: 'Bar turn. Crowd taps at Ursus Beer Station climb from 9 to 50; demo fans tap there.',
    impact: 'Its queue grows to about 22 min.',
    decision: 'Promote Burgr Factory Merch drop. A crowd quest waits for ops approval.',
  },
  { at: 30, actions: 'Run ends.', impact: 'No more taps.', decision: 'None.' },
]

const ids = mocks.campaigns.filter((c) => RUN_CAMPAIGNS.some((r) => r.name === `${c.partner_name} ${c.type}`)).map((c) => c.campaign_id)
const nights = [...new Set(mocks.history.map((h) => h.day))].sort().map((day) => {
  const rows = mocks.history.filter((h) => h.day === day && ids.includes(h.campaign_id))
  const sum = (k: 'offered' | 'accepted' | 'completed') => rows.reduce((n, h) => n + h[k], 0)
  return { day, offered: sum('offered'), accepted: sum('accepted'), completed: sum('completed') }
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
          the stand. Fan tap counts are for 1×.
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
            </tr>
          </thead>
          <tbody>
            {nights.map((n) => (
              <tr key={n.day}>
                <td className="text-left">{n.day}</td>
                <td>{n.offered}</td>
                <td>{n.accepted}</td>
                <td>{n.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-white/60">Offers for the three campaigns of a run.</p>
      </section>
    </div>
  )
}
