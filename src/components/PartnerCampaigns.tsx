import { useState } from 'react'
import type { OpsCampaignView } from '../backend/partnerTypes'
import { partner, usePolled } from '../lib/partnerApi'
import { DEMO_LABEL, INTEREST_LABEL, LANGUAGE_LABEL, REWARD_LABEL, questStatus, shownCount } from '../lib/partnerLabels'
import { entityName } from '../lib/entities'

// Ops side of partner quests: each one is approved once, then is promoted (10 minutes on screen) during crowd control.
export default function PartnerCampaigns() {
  const [campaigns, refresh, failed] = usePolled(() => partner.opsCampaigns(), 2000)
  const [note, setNote] = useState('')
  const running = campaigns?.filter((c) => c.status === 'pending' || c.status === 'live' || c.status === 'paused') ?? []
  const active = running.filter((c) => c.status === 'live')
  const promoted = active.filter((c) => c.promoted)
  // Dozens can be active: list what needs a click or is promoted now, the rest on request.
  const [all, setAll] = useState(false)
  const rank = (c: OpsCampaignView) => (c.status === 'pending' ? 0 : c.promoted ? 1 : c.status === 'live' ? 2 : 3)
  const open = (all ? [...running] : running.filter((c) => c.status === 'pending' || c.promoted)).sort((a, b) => rank(a) - rank(b))

  const decide = async (c: OpsCampaignView, action: 'approve' | 'reject' | 'end') => {
    try {
      const r = await partner.opsDecide(c.campaign_id, action)
      setNote(r.result === 'refused' ? 'That quest has already changed.' : '')
    } catch {
      setNote('That did not work. Try again.')
    }
    refresh()
  }

  return (
    <section aria-label="Partner quests" className="rounded-2xl border border-edge bg-panel p-4">
      <h2 className="font-semibold">Partner Campaigns</h2>
      <p className="mb-3 text-xs text-white/60">{active.length} active · {promoted.length} promoted</p>
      {failed && <p className="text-sm text-warn">Partner service not reachable.</p>}
      {note && <p role="status" className="mb-2 text-sm text-warn">{note}</p>}
      {open.length === 0 && <p className="text-sm text-white/50">None waiting or promoted.</p>}
      {running.some((c) => c.demo) && <p className="mb-2 text-xs text-warn">{DEMO_LABEL}</p>}
      {running.length > 0 && (
        <button onClick={() => setAll((v) => !v)} className="mb-2 min-h-11 text-sm text-sea underline">
          {all ? 'Show promoted only' : `Show all ${running.length}`}
        </button>
      )}
      <ul className="max-h-[32rem] space-y-3 overflow-y-auto">
        {open.map((c) => (
          <li key={c.campaign_id} className="rounded-lg border border-edge p-3 text-sm">
            <p className="font-semibold">
              {c.partner_name}
              <span className={`ml-2 text-xs ${c.promoted ? 'text-ok' : 'text-warn'}`}>{questStatus(c)}</span>
            </p>
            {(['en', 'ro'] as const).map((l) => (
              <div key={l} className="mt-1 break-words">
                <span className="text-xs uppercase text-white/50">{l}</span> <strong>{c.copy[l].title}</strong> {c.copy[l].body}
                {c.copy[l].disclaimer && <p className="whitespace-pre-line text-xs text-white/60">{c.copy[l].disclaimer}</p>}
              </div>
            ))}
            <p className="mt-1 text-xs text-white/60">
              {entityName(c.stand_id)} · 18+ opted in · {c.interests.map((i) => INTEREST_LABEL[i]).join(', ') || 'all interests'} ·
              language {LANGUAGE_LABEL[c.language]} · {REWARD_LABEL[c.reward]} · cap {c.cap}
            </p>
            {c.status === 'pending' || !c.results ? (
              <p className="mt-1 text-xs">
                Matching near the stand {shownCount(c.estimate?.near ?? null)} (includes simulated) · capacity {c.estimate?.capacity}
              </p>
            ) : (
              <p className="mt-1 text-xs tabular-nums">
                Offered {shownCount(c.results.offered)} · accepted {shownCount(c.results.accepted)} · completed {shownCount(c.results.completed)}
              </p>
            )}
            {c.trend.length > 0 && (
              <p className="mt-1 text-xs tabular-nums text-white/60">
                Past nights: offered {c.trend.reduce((n, h) => n + h.offered, 0).toLocaleString()} · completed{' '}
                {c.trend.reduce((n, h) => n + h.completed, 0).toLocaleString()}
              </p>
            )}
            <div className="mt-2 flex gap-2">
              {c.status === 'pending' ? (
                <>
                  <button onClick={() => decide(c, 'approve')} className="min-h-11 flex-1 rounded-lg bg-ok font-bold text-night">
                    Approve
                  </button>
                  <button onClick={() => decide(c, 'reject')} className="min-h-11 flex-1 rounded-lg border border-white/30">
                    Reject
                  </button>
                </>
              ) : (
                <button onClick={() => decide(c, 'end')} className="min-h-11 flex-1 rounded-lg border border-white/30">
                  End
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
