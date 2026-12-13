import { useState, type FormEvent, type ReactNode } from 'react'
import type { CampaignView } from '../backend/partnerTypes'
import { uuid } from '../lib/band'
import { partner, usePolled } from '../lib/partnerApi'
import { INTEREST_LABEL, DEMO_LABEL, LANGUAGE_LABEL, REWARD_LABEL, TYPE_LABEL, questStatus, shownCount } from '../lib/partnerLabels'
import { CAMPAIGN_TYPES, INTERESTS, REWARDS, validateBrief, type CampaignBrief, type CampaignType, type Estimate, type Interest, type Language, type Reward } from '../lib/partnerRules'
import { FUNDERS, PARTNERS } from '../lib/partners'
import { displayName, entityName } from '../lib/entities'
import { useLiveState } from '../lib/api'
import { funderResults, movedLabel } from '../lib/impact'
import PartnerCopilot from '../overwatch/PartnerCopilot'

const SESSION_KEY = 'questline:partner'
const IDS_KEY = 'questline:partner-ids'
const CAPACITY = {
  green: { text: 'Room to fill', className: 'text-ok' },
  amber: { text: 'Getting busy', className: 'text-warn' },
  red: { text: 'Full', className: 'text-bad' },
}
const INPUT = 'min-h-11 w-full rounded-lg border border-edge bg-night px-3 text-white'

interface Session {
  partner_id: string
  name: string
}

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

function readSession(): Session | null {
  const s = readJson<Session>(SESSION_KEY)
  return s && (PARTNERS.some((p) => p.name === s.name) || FUNDERS.some((f) => f.name === s.name)) && s.partner_id ? s : null
}

// One id per partner in this browser, so switching back shows the same campaigns.
function partnerId(name: string): string {
  const ids = readJson<Record<string, string>>(IDS_KEY) ?? {}
  ids[name] ??= uuid()
  localStorage.setItem(IDS_KEY, JSON.stringify(ids))
  return ids[name]
}

export default function PartnerPage() {
  const [session, setSession] = useState(readSession)
  const [name, setName] = useState('')
  if (session) {
    const leave = () => {
      localStorage.removeItem(SESSION_KEY)
      setName('')
      setSession(null)
    }
    const funder = FUNDERS.find((f) => f.name === session.name)
    if (funder) return <FunderPortal name={funder.name} entity_id={funder.entity_id} onSwitch={leave} />
    // keyed, so a different partner never inherits the previous one's half-filled form
    return <Portal key={session.partner_id} session={session} onSwitch={leave} />
  }
  const login = (e: FormEvent) => {
    e.preventDefault()
    if (!name) return
    const next = { partner_id: partnerId(name), name }
    localStorage.setItem(SESSION_KEY, JSON.stringify(next))
    setSession(next)
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="font-display text-3xl">Partner portal</h1>
      <p className="text-sm text-white/70">Demo login, no password. Not affiliated with the brands listed.</p>
      <form onSubmit={login} className="space-y-3">
        <select value={name} onChange={(e) => setName(e.target.value)} aria-label="Partner" className={INPUT}>
          <option value="" disabled>
            Choose a partner
          </option>
          <optgroup label="Brands (partner quests)">
            {PARTNERS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Activations (fund crowd quests)">
            {FUNDERS.map((f) => (
              <option key={f.name} value={f.name}>
                {f.name}
              </option>
            ))}
          </optgroup>
        </select>
        <button disabled={!name} className="min-h-12 w-full rounded-lg bg-hot font-bold text-night disabled:opacity-50">
          Continue
        </button>
      </form>
    </main>
  )
}

// An activation partner funds the free item on crowd quests to its place. It sees what those quests did tonight,
// counted as on the /ops impact card (src/lib/impact.ts): people moved, items given on arrival, and their cost.
function FunderPortal({ name, entity_id, onSwitch }: { name: string; entity_id: string; onSwitch: () => void }) {
  const state = useLiveState()
  const r = funderResults(entity_id, state?.quests ?? [], state?.offers ?? [])
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Partner portal</h1>
          <p className="text-sm text-white/70">{name} · demo login</p>
        </div>
        <button onClick={onSwitch} className="min-h-11 rounded-lg border border-edge px-4 text-sm">
          Switch partner
        </button>
      </header>
      <section className="space-y-3 rounded-2xl border border-sea/50 bg-panel p-4">
        <h2 className="font-semibold">Crowd quests to {displayName(entity_id)} tonight</h2>
        {!r.quests && (
          <p className="text-sm text-white/70">No crowd quest has sent people here tonight yet. When ops approve one, its results show here.</p>
        )}
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          <FunderStat label={movedLabel(r.moved)} value={r.moved} />
          <FunderStat label="With the app" value={r.withApp} />
          <FunderStat label="Rewards given" value={r.rewards} />
          <FunderStat label="Cost (lei, est.)" value={r.cost_lei} />
        </div>
        <ul className="space-y-2 text-sm">
          {r.rows.map((q) => (
            <li key={q.quest_id} className="rounded-lg border border-edge p-3">
              <p className="font-medium">
                {displayName(q.from_entity)} → {displayName(entity_id)}{' '}
                <span className="text-white/60">· {q.status === 'approved' ? 'live' : 'ended'}</span>
              </p>
              <p className="text-white/70">
                {q.moved.toLocaleString()} moved · {q.item ? `${q.rewards.toLocaleString()} × ${q.item}` : 'no reward'} · {q.cost_lei.toLocaleString()} lei
              </p>
            </li>
          ))}
        </ul>
        <p className="text-xs text-white/50">
          People moved counts everyone who arrived on these quests: fans with the app and the simulated crowd, as on the ops impact card. Your
          item is given on arrival; the cost is the planner's value of the item. Counts only, never who. Demo data, not a real offer.
        </p>
      </section>
    </main>
  )
}

function FunderStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-white/5 p-2">
      <p className="font-mono text-2xl font-bold tabular-nums">{value.toLocaleString()}</p>
      <p className="text-[10px] uppercase tracking-wider text-white/50">{label}</p>
    </div>
  )
}

function Portal({ session, onSwitch }: { session: Session; onSwitch: () => void }) {
  const stands = PARTNERS.find((p) => p.name === session.name)!.stands
  const [campaigns, refresh, failed] = usePolled(
    async () => (await Promise.all(stands.map((s) => partner.partnerCampaigns(s.id)))).flat(),
    3000,
  )
  return (
    <main className="mx-auto max-w-5xl space-y-4 p-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Partner portal</h1>
          <p className="text-sm text-white/70">{session.name} · demo login</p>
        </div>
        <button onClick={onSwitch} className="min-h-11 rounded-lg border border-edge px-4 text-sm">
          Switch partner
        </button>
      </header>
      {failed && <p role="alert" className="rounded-lg border border-bad p-3 text-sm text-bad">The partner service is not reachable.</p>}
      <PartnerCopilot partnerName={session.name} partnerId={session.partner_id} stands={stands} campaigns={campaigns} onSubmitted={refresh} />
      <div className="grid gap-4 lg:grid-cols-2">
        <BriefForm session={session} onSubmitted={refresh} />
        <section className="space-y-3 rounded-2xl border border-edge bg-panel p-4">
          <h2 className="font-semibold">My quests</h2>
          {!campaigns?.length && <p className="text-sm text-white/60">Nothing submitted yet.</p>}
          {campaigns?.map((c) => <CampaignRow key={c.campaign_id} campaign={c} onChange={refresh} />)}
        </section>
      </div>
    </main>
  )
}

function BriefForm({ session, onSubmitted }: { session: Session; onSubmitted: () => void }) {
  const stands = PARTNERS.find((p) => p.name === session.name)!.stands
  const [brief, setBrief] = useState<CampaignBrief>({
    type: 'sample', partner_name: session.name, stand_id: stands[0].id, interests: [], language: 'any', reward: 'none', cap: 200,
    copy: { en: { title: '', body: '', disclaimer: '' }, ro: { title: '', body: '', disclaimer: '' } },
  })
  const [estimate, setEstimate] = useState<Estimate>()
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>()
  const [busy, setBusy] = useState(false)

  const set = (patch: Partial<CampaignBrief>) => setBrief((b) => ({ ...b, ...patch }))
  const setAudience = (patch: Partial<CampaignBrief>) => {
    set(patch)
    setEstimate(undefined)
  }
  const setCopy = (lang: 'en' | 'ro', field: 'title' | 'body' | 'disclaimer', value: string) =>
    setBrief((b) => ({ ...b, copy: { ...b.copy, [lang]: { ...b.copy[lang], [field]: value } } }))

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setMessage(undefined)
    try {
      await action()
    } catch {
      setMessage({ text: 'That did not work. Check your connection and the numbers, then try again.', bad: true })
    } finally {
      setBusy(false)
    }
  }

  const askEstimate = () =>
    run(async () => {
      const { stand_id, interests, language, cap } = brief
      const r = await partner.estimate(session.partner_id, { stand_id, interests, language, cap })
      if (r === 'too_soon') setMessage({ text: 'Wait 10 seconds between estimates.' })
      else setEstimate(r)
    })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const errors = validateBrief(brief)
    if (errors.length) return setMessage({ text: errors.join(' '), bad: true })
    void run(async () => {
      const r = await partner.submit(session.partner_id, brief)
      setMessage(r.result === 'rejected' ? { text: r.errors.join(' '), bad: true } : { text: 'Sent to ops for approval.' })
      onSubmitted()
    })
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl border border-edge bg-panel p-4">
      <h2 className="font-semibold">New activation</h2>
      <p className="text-sm text-white/70">
        It runs as a quest: it launches by itself when a place nearby is crowded and your stand has room.
      </p>
      {stands.length > 1 && (
        <Field label="Stand">
          <select className={INPUT} value={brief.stand_id} onChange={(e) => setAudience({ stand_id: e.target.value })}>
            {stands.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <select className={INPUT} value={brief.type} onChange={(e) => set({ type: e.target.value as CampaignType })}>
            {CAMPAIGN_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </Field>
        <Field label="Reward">
          <select className={INPUT} value={brief.reward} onChange={(e) => set({ reward: e.target.value as Reward })}>
            {REWARDS.map((r) => <option key={r} value={r}>{REWARD_LABEL[r]}</option>)}
          </select>
        </Field>
        <Field label="Language">
          <select className={INPUT} value={brief.language} onChange={(e) => setAudience({ language: e.target.value as Language | 'any' })}>
            {(['any', 'ro', 'en', 'other'] as const).map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
          </select>
        </Field>
        <Field label="Stock or cap (50–1000)">
          <input type="number" min={50} max={1000} className={INPUT} value={brief.cap} onChange={(e) => setAudience({ cap: e.target.valueAsNumber || 0 })} />
        </Field>
      </div>
      <fieldset>
        <legend className="text-sm text-white/70">Interests (up to 5, none means everyone)</legend>
        <div className="mt-1 grid grid-cols-2 sm:grid-cols-3">
          {INTERESTS.map((i: Interest) => (
            <label key={i} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={brief.interests.includes(i)}
                disabled={!brief.interests.includes(i) && brief.interests.length >= 5}
                onChange={(e) =>
                  setAudience({ interests: e.target.checked ? [...brief.interests, i] : brief.interests.filter((x) => x !== i) })
                }
              />
              {INTEREST_LABEL[i]}
            </label>
          ))}
        </div>
      </fieldset>
      {(['en', 'ro'] as const).map((lang) => (
        <div key={lang} className="space-y-2">
          <Field label={`Title (${lang.toUpperCase()}, 40 characters)`}>
            <input className={INPUT} maxLength={40} value={brief.copy[lang].title} onChange={(e) => setCopy(lang, 'title', e.target.value)} />
          </Field>
          <Field label={`Message (${lang.toUpperCase()}, 140 characters)`}>
            <textarea className={`${INPUT} py-2`} rows={2} maxLength={140} value={brief.copy[lang].body} onChange={(e) => setCopy(lang, 'body', e.target.value)} />
          </Field>
          <Field label={`Your disclaimer (${lang.toUpperCase()}, optional, 200 characters)`}>
            <textarea className={`${INPUT} py-2`} rows={2} maxLength={200} value={brief.copy[lang].disclaimer} onChange={(e) => setCopy(lang, 'disclaimer', e.target.value)} />
          </Field>
        </div>
      ))}
      <p className="text-sm text-white/70">
        App pop-ups reach opted-in adults (18+) who fit. LED screens are public.
      </p>

      {estimate && (
        <div className="rounded-lg border border-sea/50 p-3 text-sm">
          <p>Matching people near your stand now: <strong>{shownCount(estimate.near)}</strong></p>
          <p>Next 30 minutes: {shownCount(estimate.range[0])} to {shownCount(estimate.range[1])}</p>
          <p>
            Area capacity: <strong className={CAPACITY[estimate.capacity].className}>{CAPACITY[estimate.capacity].text}</strong>
          </p>
          <p className="mt-1 text-white/60">Includes a simulated audience. Counts only opted-in people.</p>
        </div>
      )}
      {message && <p role="status" className={`text-sm ${message.bad ? 'text-bad' : 'text-ok'}`}>{message.text}</p>}

      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={askEstimate} disabled={busy} className="min-h-11 rounded-lg border border-sea font-semibold text-sea disabled:opacity-50">
          Estimate audience
        </button>
        <button disabled={busy} className="min-h-11 rounded-lg bg-hot font-bold text-night disabled:opacity-50">
          Send to ops
        </button>
      </div>
    </form>
  )
}

function CampaignRow({ campaign: c, onChange }: { campaign: CampaignView; onChange: () => void }) {
  const [busy, setBusy] = useState(false)
  const toggle = async () => {
    setBusy(true)
    try {
      await partner.setEnabled(c.stand_id, c.campaign_id, c.status === 'paused')
    } finally {
      setBusy(false)
      onChange()
    }
  }
  return (
    <div className="rounded-lg border border-edge p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold">{c.copy.en.title}</p>
          <p className="text-xs text-white/60">{TYPE_LABEL[c.type]}</p>
          {c.demo && <p className="text-xs text-warn">{DEMO_LABEL}</p>}
        </div>
        {(c.status === 'live' || c.status === 'paused') && (
          <button onClick={toggle} disabled={busy} className={`min-h-11 rounded-lg px-4 font-bold disabled:opacity-50 ${c.status === 'live' ? 'border border-white/30' : 'bg-ok text-night'}`}>
            {c.status === 'live' ? 'Disable' : 'Enable'}
          </button>
        )}
      </div>
      <p className={c.promoted ? 'text-ok' : 'text-white/70'}>{questStatus(c)}</p>
      {c.status !== 'pending' && c.status !== 'rejected' && c.results && (
        <p className="mt-1 tabular-nums">
          All evenings incl. tonight: offered {shownCount(c.results.offered)} · accepted {shownCount(c.results.accepted)} · completed {shownCount(c.results.completed)}
        </p>
      )}
      {c.trend.length > 0 && <Trend rows={c.trend} />}
      {c.status === 'live' && <Patterns standId={c.stand_id} campaignId={c.campaign_id} />}
    </div>
  )
}

const line = (fills: number[]) => fills.map((f, i) => `${(i / Math.max(1, fills.length - 1)) * 100},${20 - f * 20}`).join(' ')

// Offered and completed per hour on the earlier evenings.
function Trend({ rows }: { rows: CampaignView['trend'] }) {
  const max = Math.max(1, ...rows.map((r) => r.offered))
  return (
    <figure className="mt-2">
      <svg viewBox={`0 0 ${rows.length * 6} 30`} preserveAspectRatio="none" className="h-8 w-full" role="img" aria-label="Offered and completed per hour, earlier evenings">
        {rows.map((r, i) => (
          <g key={r.label}>
            <rect x={i * 6} width="5" y={30 - (r.offered / max) * 30} height={(r.offered / max) * 30} style={{ fill: 'var(--color-edge)' }} />
            <rect x={i * 6} width="5" y={30 - (r.completed / max) * 30} height={(r.completed / max) * 30} style={{ fill: 'var(--color-sea)' }} />
          </g>
        ))}
      </svg>
      <figcaption className="text-xs text-white/60">Earlier evenings, by hour: offered (dark), completed (teal)</figcaption>
    </figure>
  )
}

// Entity totals around the stand: now, and the last 30 festival minutes of how full each was.
function Patterns({ standId, campaignId }: { standId: string; campaignId: string }) {
  const [patterns] = usePolled(() => partner.patterns(standId, campaignId), 3000)
  if (!patterns?.length) return null
  return (
    <div className="mt-2 border-t border-edge pt-2">
      <p className="text-xs text-white/60">Crowd around your stand, last 30 minutes</p>
      {patterns.map((z) => (
        <div key={z.entity_id} className="mt-1 grid grid-cols-[1fr_6rem_auto] items-center gap-2 text-xs">
          <span>{entityName(z.entity_id)}</span>
          {/* dashed: the last earlier evening, hour by hour; solid: tonight so far */}
          <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="h-5 w-24" aria-hidden>
            <polyline fill="none" strokeWidth="1" strokeDasharray="3 2" stroke="rgba(255,255,255,0.35)" points={line(z.past)} />
            <polyline fill="none" strokeWidth="1.5" style={{ stroke: 'var(--color-sea)' }} points={line(z.history.map((h) => h.fill))} />
          </svg>
          <span className="tabular-nums">{Math.round(z.fill * 100)}% · {Math.round(z.wait_min)} min</span>
        </div>
      ))}
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm text-white/70">
      {label}
      <span className="mt-1 block">{children}</span>
    </label>
  )
}
