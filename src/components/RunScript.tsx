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
    actions: 'The headliner set is finishing. Cartofisserie is crowded; demo fans tap there.',
    impact: 'The planner already flags Ursus Beer Station: its forecast is over the limit before any queue exists.',
    decision: 'Promote KAF Free sample to the crowd at Cartofisserie.',
  },
  {
    at: 2,
    actions: 'The set ends. Crowd taps at Ursus Beer Station start to climb.',
    impact: 'The bar queue builds from minute 4.',
    decision: 'Flag early; the planner holds until people sent away would come back to a short queue (Ops alert feed and Overwatch).',
  },
  {
    at: 10,
    actions: 'Activation turn: Ferris Wheel fills; demo fans tap there.',
    impact: 'Ferris Wheel fills to 92%.',
    decision: 'Promote Enterprise Stand challenge.',
  },
  {
    at: 12,
    actions: 'The Ursus queue peaks.',
    impact: 'About 22 min, held until minute 14, then a slow decay.',
    decision: 'Still holding: anyone sent now would return to a long queue.',
  },
  {
    at: 15,
    actions: 'The queues at the Ursus bars are falling. The planner proposes its first crowd quest for one of them: go to a partner activation now, with a partner item as the reward, and come back to a shorter queue.',
    impact: 'Capped; once approved it goes on the LED with a spots-left counter.',
    decision: 'Waits for ops approval (medium risk). Approve it on Ops. More bars follow until about minute 22.',
  },
  {
    at: 20,
    actions: 'Burgr Factory turn.',
    impact: 'The bar queues keep falling.',
    decision: 'Promote Burgr Factory Merch drop.',
  },
  { at: 46, actions: 'The Ursus queue is back to about 3 min.', impact: 'Quiet tail.', decision: 'None.' },
  { at: 60, actions: 'The night ends and starts again by itself.', impact: 'Profiles and earned rewards are kept.', decision: 'None.' },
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
                    <span className="block text-xs text-white/50">{Math.round(step.at / (SIM_MIN_PER_SEC * speed))} s in</span>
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
          Simulated night: the crowd is scripted and a crowd tap stands for 5 people. About half the demo fans offered something accept and tap
          the stand. Seconds are real time at the current pace; Skip to next decision jumps to the next crowd quest.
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
