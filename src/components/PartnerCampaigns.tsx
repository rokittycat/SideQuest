import { useState } from 'react'
import type { OpsCampaignView } from '../backend/partnerTypes'
import { partner, usePolled } from '../lib/partnerApi'
import {
  BLOCK_TEXT, INTEREST_LABEL, LANGUAGE_LABEL, OBJECTIVE_LABEL, REWARD_LABEL, shownCount,
} from '../lib/partnerLabels'
import { zoneName } from '../lib/zones'

// Ops side of partner campaigns: every campaign needs a click here before any phone sees it.
export default function PartnerCampaigns() {
  const [campaigns, refresh, failed] = usePolled(() => partner.opsCampaigns(), 2000)
  const [note, setNote] = useState('')
  const open = campaigns?.filter((c) => c.status === 'pending' || c.status === 'live') ?? []

  const decide = async (c: OpsCampaignView, action: 'approve' | 'reject' | 'end') => {
    try {
      const r = await partner.opsDecide(c.campaign_id, action)
      setNote(r.result === 'blocked' && r.reason ? `Blocked. ${BLOCK_TEXT[r.reason]}` : '')
    } catch {
      setNote('That did not work. Try again.')
    }
    refresh()
  }

  return (
    <section className="rounded-2xl border border-edge bg-panel p-4">
      <h2 className="mb-3 font-semibold">Partner campaigns</h2>
      {failed && <p className="text-sm text-warn">Partner service not reachable.</p>}
      {note && <p role="status" className="mb-2 text-sm text-bad">{note}</p>}
      {open.length === 0 && <p className="text-sm text-white/50">No campaigns waiting.</p>}
      <ul className="space-y-3">
        {open.map((c) => (
          <li key={c.campaign_id} className="rounded-lg border border-edge p-3 text-sm">
            <p className="font-semibold">
              {c.partner_name} · {zoneName(c.activation_zone)}
              <span className={`ml-2 text-xs ${c.status === 'live' ? 'text-ok' : 'text-warn'}`}>{c.status}</span>
            </p>
            {(['en', 'ro'] as const).map((l) => (
              <p key={l} className="mt-1 break-words">
                <span className="text-xs uppercase text-white/50">{l}</span> <strong>{c.copy[l].title}</strong> {c.copy[l].body}
              </p>
            ))}
            <p className="mt-1 text-xs text-white/60">
              18+ · {c.interests.map((i) => INTEREST_LABEL[i]).join(', ') || 'all interests'} · language{' '}
              {LANGUAGE_LABEL[c.language]} · {OBJECTIVE_LABEL[c.objective]} · {REWARD_LABEL[c.reward]} · {c.duration_min} min · cap{' '}
              {c.alert_cap}
            </p>
            {c.status === 'pending' ? (
              <p className="mt-1 text-xs">
                Near now {shownCount(c.estimate.near)} (includes simulated) · capacity {c.estimate.capacity}
              </p>
            ) : (
              <p className="mt-1 text-xs tabular-nums">
                Sent {shownCount(c.impact.sent)} · interested {shownCount(c.impact.interested)} · dismissed{' '}
                {shownCount(c.impact.dismissed)} · visited {shownCount(c.impact.visited)} (includes simulated)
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
