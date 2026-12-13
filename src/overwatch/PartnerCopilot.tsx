// Overwatch on /partner: footprint, a suggested slot and source, a drafted offer, and Send to ops.
import { useMemo, useState } from 'react'
import { useLiveState } from '../lib/api'
import { partner as partnerApi } from '../lib/partnerApi'
import { REWARD_LABEL, TYPE_LABEL } from '../lib/partnerLabels'
import { CAMPAIGN_TYPES, validateBrief, type CampaignBrief, type CampaignType } from '../lib/partnerRules'
import type { Stand } from '../lib/partners'
import type { CampaignView } from '../backend/partnerTypes'
import { advise, briefFor, campaignRoi, draftCopy, footprint, plan, type Advice, type RoiRow } from './partnerPlan'

export default function PartnerCopilot({ partnerName, partnerId, stands, campaigns, onSubmitted }: {
  campaigns: CampaignView[] | undefined
  partnerName: string
  partnerId: string
  stands: Stand[]
  onSubmitted: () => void
}) {
  const state = useLiveState()
  const [standId, setStandId] = useState(stands[0].id)
  const stand = stands.find((s) => s.id === standId) ?? stands[0]
  const [type, setType] = useState<CampaignType>('sample')
  // the footprint is read once a festival minute, not every tick
  const minute = Math.floor(state.sim.clock)
  const f = useMemo(() => footprint(partnerName, stand, state), [partnerName, stand, minute]) // eslint-disable-line react-hooks/exhaustive-deps
  const p = useMemo(() => plan(f, stand, state), [f, stand]) // eslint-disable-line react-hooks/exhaustive-deps

  const [copy, setCopy] = useState<CampaignBrief['copy'] | null>(null)
  const [advice, setAdvice] = useState<Advice | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>()

  const draft = copy ?? draftCopy(partnerName, type, p.source, p.walk_min)
  const brief = briefFor(partnerName, stand, type, p.stock, draft)

  const write = async () => {
    setBusy(true)
    setMessage(undefined)
    try {
      const a = await advise(f, p, briefFor(partnerName, stand, type, p.stock, draftCopy(partnerName, type, p.source, p.walk_min)))
      setAdvice(a)
      setCopy(a.copy)
    } finally {
      setBusy(false)
    }
  }

  const send = async () => {
    const errors = validateBrief(brief)
    if (errors.length) return setMessage({ text: errors.join(' '), bad: true })
    setBusy(true)
    try {
      const r = await partnerApi.submit(partnerId, brief)
      setMessage(r.result === 'rejected' ? { text: r.errors.join(' '), bad: true } : { text: 'Sent to ops for approval. It shows under My quests.' })
      onSubmitted()
    } catch {
      setMessage({ text: 'That did not work. Check your connection and try again.', bad: true })
    } finally {
      setBusy(false)
    }
  }

  const edit = (lang: 'en' | 'ro', field: 'title' | 'body', value: string) =>
    setCopy({ ...draft, [lang]: { ...draft[lang], [field]: value } })

  return (
    <section aria-label="Overwatch campaign copilot" className="rounded-2xl border border-edge bg-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-semibold">Overwatch · campaign copilot</h2>
        {advice && (
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/60" title={advice.note}>
            {advice.source === 'model' ? 'Written by Gemini, checked' : 'Offline draft'}
          </span>
        )}
      </div>

      {stands.length > 1 && (
        <select aria-label="Stand" value={standId} onChange={(e) => setStandId(e.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-edge bg-night px-3">
          {stands.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="At your stand now" value={`${f.now.fill_pct}%`} sub={`${f.now.people} people`} />
        <Stat label="Visits, earlier evenings" value={f.past.visits ? f.past.visits.toLocaleString('en-US') : '–'} sub={`${f.past.nights} evening${f.past.nights > 1 ? 's' : ''}`} />
        <Stat label="Offers that led to a visit" value={f.past.offered ? `${f.past.visit_rate_pct}%` : '–'} sub={`${f.past.offered.toLocaleString('en-US')} offers`} />
      </div>

      <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-white/50">Best hours</h3>
          {f.past.best_hours.length === 0 && <p className="mt-1 text-white/60">No earlier evenings on record.</p>}
          <ul className="mt-1 space-y-0.5 tabular-nums">
            {f.past.best_hours.map((h) => <li key={h.hours}>{h.hours} · {h.visits_per_night} visits an evening</li>)}
          </ul>
        </div>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-white/50">Around your stand now</h3>
          <ul className="mt-1 space-y-0.5 tabular-nums">
            {f.now.nearby.slice(0, 4).map((z) => (
              <li key={z.place}>{z.place} · {z.fill_pct}%{z.wait_min > 1 ? ` · ${z.wait_min} min queue` : ''} · {z.walk_min} min walk</li>
            ))}
            {f.now.nearby.length === 0 && <li className="text-white/60">No game place within 150 m.</li>}
          </ul>
        </div>
      </div>

      <Results rows={campaignRoi((campaigns ?? []).filter((c) => c.stand_id === stand.id && (c.status === 'live' || c.promoted || c.launched || !c.demo)), state)} />

      <div className="mt-3 rounded-lg border border-sea/40 p-3 text-sm">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-sea">Suggestion</h3>
        {p.stand_full && <p className="mt-1 text-warn">{p.stand_full}</p>}
        <p className="mt-1 text-white/90">{advice?.summary ?? suggestion(p)}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs text-white/70">
          <dt className="text-white/40">When</dt><dd>{p.hours}</dd>
          <dt className="text-white/40">Where from</dt><dd>{p.source ? `${p.source}, ${p.walk_min} min walk` : 'any crowded place within 5 min'}</dd>
          <dt className="text-white/40">Expected</dt><dd>{p.expected_visits_per_hour ? `about ${p.expected_visits_per_hour} visits an hour` : 'not enough history'}{p.audience_now != null ? ` · ${p.audience_now} people nearby now` : ' · under 50 people nearby now'}</dd>
          <dt className="text-white/40">Cost</dt><dd>{p.cost}</dd>
          <dt className="text-white/40">Stock</dt><dd>{p.stock} × {REWARD_LABEL[brief.reward].toLowerCase()} (two good hours)</dd>
        </dl>
      </div>

      <div className="mt-3 space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto text-xs font-semibold uppercase tracking-wider text-white/50">Offer draft</h3>
          <select aria-label="Perk type" value={type} onChange={(e) => { setType(e.target.value as CampaignType); setCopy(null); setAdvice(null) }} className="min-h-11 rounded-lg border border-edge bg-night px-2">
            {CAMPAIGN_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
          <button onClick={write} disabled={busy} className="min-h-11 rounded-lg border border-sea px-3 font-semibold text-sea disabled:opacity-50">
            {busy ? 'Writing…' : 'Write with Overwatch'}
          </button>
        </div>
        {(['en', 'ro'] as const).map((lang) => (
          <div key={lang} className="grid gap-1">
            <input aria-label={`Title ${lang.toUpperCase()}`} maxLength={40} value={draft[lang].title} onChange={(e) => edit(lang, 'title', e.target.value)} className="min-h-11 rounded-lg border border-edge bg-night px-3 font-semibold" />
            <textarea aria-label={`Message ${lang.toUpperCase()}`} maxLength={140} rows={3} value={draft[lang].body} onChange={(e) => edit(lang, 'body', e.target.value)} className="rounded-lg border border-edge bg-night px-3 py-2" />
            <p className="text-right text-[11px] text-white/40">{lang.toUpperCase()} · {[...draft[lang].title].length}/40 · {[...draft[lang].body].length}/140</p>
          </div>
        ))}
        <p className="text-xs text-white/60">Goes to opted-in adults (18+) near {p.source ?? 'your stand'}. Ops approves before it runs.</p>
        {message && <p role="status" className={`text-sm ${message.bad ? 'text-bad' : 'text-ok'}`}>{message.text}</p>}
        <button onClick={send} disabled={busy} className="min-h-12 w-full rounded-lg bg-hot font-bold text-night disabled:opacity-50">
          Approve and send to ops
        </button>
      </div>
    </section>
  )
}

const pctText = (n: number | null) => (n == null ? '–' : `${n}%`)
const countText = (n: number | null) => (n == null ? 'under 50' : n.toLocaleString('en-US'))

// Tonight against earlier evenings, per campaign, and the offered against the held-out fans once both groups reach 50.
function Results({ rows }: { rows: RoiRow[] }) {
  if (!rows.length) return null
  return (
    <div className="mt-3 text-sm">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-white/50">Results · tonight against earlier evenings</h3>
      <ul className="mt-1 space-y-2 text-xs tabular-nums">
        {rows.map((r) => (
          <li key={r.campaign_id} className="rounded-lg bg-white/5 p-2">
            <p className="flex justify-between gap-2">
              <span className="font-semibold">{r.label}</span>
              <span className="text-white/50">{r.stock_left} of {r.stock} left</span>
            </p>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <div>
                <p className="text-white/40">Tonight</p>
                <p>{countText(r.tonight.offered)} offered · {countText(r.tonight.visits)} visits</p>
                <p>Visit rate {pctText(r.tonight.visit_pct)}</p>
              </div>
              <div>
                <p className="text-white/40">Usual evening{r.earlier ? ` (${r.earlier.evenings})` : ''}</p>
                {r.earlier ? (
                  <>
                    <p>{r.earlier.offered_per_evening} offered · {r.earlier.visits_per_evening} visits</p>
                    <p>Visit rate {pctText(r.earlier.visit_pct)}</p>
                  </>
                ) : (
                  <p className="text-white/50">New campaign</p>
                )}
              </div>
            </div>
            <p className="mt-1 text-white/60">
              {r.holdout.ready
                ? `Against fans held back: ${r.holdout.offered_pct}% of offered fans visited, ${r.holdout.held_out_pct}% of held-back fans did (${(r.holdout.lift_pts ?? 0) >= 0 ? '+' : ''}${r.holdout.lift_pts} points).`
                : 'Against fans held back: shown once 50 fans are held back (1 in 10 qualifying fans gets no offer, for a fair comparison).'}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[11px] text-white/40">
        Cost: one reward per visit, from your stock. Counts under 50 and rates on fewer than 50 offers stay hidden. Tonight includes the simulated
        demo audience.
      </p>
    </div>
  )
}

function suggestion(p: ReturnType<typeof plan>) {
  return `Run it ${p.hours}${p.source ? `, for people at ${p.source} (${p.walk_min} min walk)` : ''}${p.expected_visits_per_hour ? `: about ${p.expected_visits_per_hour} visits an hour, as on earlier evenings` : ''}.`
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl bg-white/5 p-2">
      <p className="font-mono text-xl font-bold tabular-nums">{value}</p>
      <p className="text-[10px] uppercase tracking-wider text-white/50">{label}</p>
      <p className="text-[11px] text-white/40">{sub}</p>
    </div>
  )
}
