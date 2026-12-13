// Overwatch for brand partners (/partner): the stand's footprint, when and where to run a perk,
// and a draft of the offer. Deterministic from the same data the partner panel uses: tonight's crowd
// (LiveState) and the earlier evenings in demo-data (mocks.json). Counts under 50 are not shown.
import mocks from '../data/mocks.json'
import { ENTITIES, ENTITY_BY_ID, walkMinutes } from '../lib/entities'
import { K, WALK_MAX, nearEntities, syntheticAudience, validateBrief, type CampaignBrief, type CampaignType, type Reward } from '../lib/partnerRules'
import type { Stand } from '../lib/partners'
import type { LiveState } from '../lib/types'
import type { Lift } from '../lib/targeting'
import { FAILURE_TEXT, ModelError, callModel } from './gemini'
import { unsupportedNumbers } from './briefing'
import { factNumbers, placeName } from './snapshot'

export const REWARD_FOR: Record<CampaignType, Reward> = { sample: 'sample', merch: 'merch', challenge: 'fast_lane' }

const night = (h: number) => (h < 6 ? h + 24 : h)
const hourLabel = (h: number) => `${String(h % 24).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00`
/** Hidden below K, rounded to tens above it: the same rule as every partner count. */
export const shown = (n: number) => (n < K ? null : Math.round(n / 10) * 10)

export interface Footprint {
  partner: string
  stand: string
  now: { fill_pct: number; people: number; nearby: { place: string; fill_pct: number; wait_min: number; walk_min: number }[] }
  past: {
    nights: number
    offered: number
    visits: number
    visit_rate_pct: number
    best_hours: { hours: string; visits_per_night: number }[]
  }
  /** The busiest game place within a short walk, by fill on the earlier evenings at the best hour. */
  source: { place: string; walk_min: number; past_fill_pct: number | null } | null
}

export interface Plan {
  /** Set when the stand is too full for an offer to launch now (canLaunch: under 60%). */
  stand_full: string | null
  hours: string
  source: string | null
  walk_min: number | null
  audience_now: number | null
  expected_visits_per_hour: number | null
  offers_per_visit: number | null
  stock: number
  cost: string
}

const GAME = ENTITIES.filter((z) => z.kind !== 'stand')

export function footprint(partnerName: string, stand: Stand, state: LiveState): Footprint {
  const s = state.entities[stand.id]
  const nearby = nearEntities(stand, GAME).map((z) => ({
    place: placeName(z.id),
    fill_pct: Math.round((state.entities[z.id]?.fill ?? 0) * 100),
    wait_min: Math.round(state.entities[z.id]?.wait_min ?? 0),
    walk_min: walkMinutes(z.id, stand.id),
  }))

  const mine = new Set(mocks.campaigns.filter((c) => c.stand_id === stand.id).map((c) => c.campaign_id))
  const rows = mocks.history.filter((h) => mine.has(h.campaign_id))
  const nights = new Set(rows.map((h) => h.day)).size || 1
  const offered = rows.reduce((n, h) => n + h.offered, 0)
  const visits = rows.reduce((n, h) => n + h.completed, 0)
  const byHour = new Map<number, number>()
  for (const h of rows) byHour.set(night(h.hour), (byHour.get(night(h.hour)) ?? 0) + h.completed)
  const best = [...byHour.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)

  // where the crowd to draw from is: game places within a 5 minute walk that quests may send from
  const bestHour = best[0]?.[0]
  const candidates = ENTITIES.filter((z) => z.quest_allowed && z.kind !== 'stand' && z.id !== stand.id && walkMinutes(z.id, stand.id) <= WALK_MAX)
  const pastFill = (id: string) => {
    const r = mocks.crowds.filter((c) => c.entity_id === id && (bestHour == null || night(c.hour) === bestHour))
    return r.length ? r.reduce((n, c) => n + c.fill, 0) / r.length : null
  }
  const ranked = candidates
    .map((z) => ({ z, fill: pastFill(z.id) ?? state.entities[z.id]?.fill ?? 0 }))
    .sort((a, b) => b.fill - a.fill || walkMinutes(a.z.id, stand.id) - walkMinutes(b.z.id, stand.id))[0]

  return {
    partner: partnerName,
    stand: ENTITY_BY_ID[stand.id] ? placeName(stand.id) : stand.label,
    now: { fill_pct: Math.round((s?.fill ?? 0) * 100), people: s?.occupancy ?? 0, nearby },
    past: {
      nights,
      offered,
      visits,
      visit_rate_pct: offered ? Math.round((visits / offered) * 100) : 0,
      best_hours: best.map(([h, n]) => ({ hours: hourLabel(h), visits_per_night: Math.round(n / nights) })),
    },
    source: ranked
      ? { place: placeName(ranked.z.id), walk_min: walkMinutes(ranked.z.id, stand.id), past_fill_pct: pastFill(ranked.z.id) == null ? null : Math.round(pastFill(ranked.z.id)! * 100) }
      : null,
  }
}

export function plan(f: Footprint, stand: Stand, state: LiveState): Plan {
  const ids = nearEntities(stand, GAME).map((z) => z.id)
  const audience = syntheticAudience(ids.map((id) => state.entities[id]?.occupancy ?? 0), [], 'any')
  const rate = f.past.offered ? f.past.visits / f.past.offered : 0
  const perHour = f.past.best_hours[0]?.visits_per_night ?? null
  // enough stock for two good hours, in steps of 50, inside the 50 to 1000 the rules allow
  const stock = Math.min(1000, Math.max(50, Math.ceil(((perHour ?? 25) * 2) / 50) * 50))
  return {
    stand_full:
      f.now.fill_pct >= 60
        ? `Your stand is ${f.now.fill_pct}% full now: an offer only launches while it is under 60%, so it waits until the stand has room.`
        : null,
    hours: f.past.best_hours[0]?.hours ?? 'when a nearby queue builds',
    source: f.source?.place ?? null,
    walk_min: f.source?.walk_min ?? null,
    audience_now: shown(audience),
    expected_visits_per_hour: perHour,
    offers_per_visit: rate ? Math.round((1 / rate) * 10) / 10 : null,
    stock,
    cost: `1 reward per arrival, from your stock (stock counts arrivals only)${rate ? `. Earlier evenings (demo data): ${Math.round((1 / rate) * 10) / 10} offers per arrival` : ''}.`,
  }
}

const fit = (s: string, max: number) => ([...s].length <= max ? s : [...s].slice(0, max - 1).join('').trimEnd() + '…')

export function draftCopy(partner: string, type: CampaignType, source: string | null, walk: number | null): CampaignBrief['copy'] {
  const where = source && walk ? `, ${walk} min from ${source}` : ''
  const unde = source && walk ? `, la ${walk} min de ${source}` : ''
  const en = {
    sample: { title: `Free sample at ${partner}`, body: `Tap your wristband at ${partner}${where}. One free sample per wristband while stock lasts.` },
    merch: { title: `Merch drop at ${partner}`, body: `Tap your wristband at ${partner}${where} to collect a free merch item while stock lasts.` },
    challenge: { title: `${partner} challenge`, body: `Finish the challenge at ${partner}${where} and win Fast Lane entry. While stock lasts.` },
  }[type]
  const ro = {
    sample: { title: `Mostră gratuită la ${partner}`, body: `Atinge brățara la ${partner}${unde}. O mostră gratuită pe brățară, cât durează stocul.` },
    merch: { title: `Merch gratuit la ${partner}`, body: `Atinge brățara la ${partner}${unde} și primești un produs gratuit, cât durează stocul.` },
    challenge: { title: `Provocarea ${partner}`, body: `Termină provocarea la ${partner}${unde} și câștigi acces Fast Lane. Cât durează stocul.` },
  }[type]
  return {
    en: { title: fit(en.title, 40), body: fit(en.body, 140), disclaimer: '' },
    ro: { title: fit(ro.title, 40), body: fit(ro.body, 140), disclaimer: '' },
  }
}

export function briefFor(partner: string, stand: Stand, type: CampaignType, stock: number, copy: CampaignBrief['copy']): CampaignBrief {
  return { type, partner_name: partner, stand_id: stand.id, interests: [], language: 'any', reward: REWARD_FOR[type], cap: stock, copy }
}

export interface Advice {
  summary: string
  copy: CampaignBrief['copy']
  source: 'model' | 'template'
  note?: string
}

export function templateSummary(f: Footprint, p: Plan): string {
  const parts = [
    p.stand_full ?? `${f.stand} is ${f.now.fill_pct}% full now (${f.now.people} people).`,
    f.past.visits
      ? `Over ${f.past.nights} earlier evenings your offers brought ${f.past.visits} visits from ${f.past.offered} offers (${f.past.visit_rate_pct}%).`
      : 'No earlier evenings on record for this stand.',
    `Run it ${p.hours}${p.source ? `, drawing from ${p.source} (${p.walk_min} min walk)` : ''}` +
      (p.expected_visits_per_hour ? `: about ${p.expected_visits_per_hour} visits an hour, as on earlier evenings.` : '.'),
  ]
  return parts.join(' ')
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING', description: 'Two or three sentences for the brand: footprint, when and where to run the perk, expected visits. Under 60 words.' },
    en: { type: 'OBJECT', properties: { title: { type: 'STRING', description: 'At most 40 characters' }, body: { type: 'STRING', description: 'At most 140 characters' } }, required: ['title', 'body'] },
    ro: { type: 'OBJECT', properties: { title: { type: 'STRING', description: 'Romanian, at most 40 characters' }, body: { type: 'STRING', description: 'Romanian, at most 140 characters' } }, required: ['title', 'body'] },
  },
  required: ['summary', 'en', 'ro'],
}

type Copy = { title?: unknown; body?: unknown }

/** The model writes the summary and the offer text; lengths, numbers and the brief rules are checked. */
export function checkAdvice(raw: unknown, f: Footprint, p: Plan, brief: CampaignBrief): { ok: true; summary: string; copy: CampaignBrief['copy'] } | { ok: false; problems: string[] } {
  const r = raw as { summary?: unknown; en?: Copy; ro?: Copy }
  if (!r || typeof r.summary !== 'string' || typeof r.en?.title !== 'string' || typeof r.en?.body !== 'string' || typeof r.ro?.title !== 'string' || typeof r.ro?.body !== 'string') {
    return { ok: false, problems: ['wrong shape'] }
  }
  const copy = {
    en: { title: r.en.title.trim(), body: r.en.body.trim(), disclaimer: '' },
    ro: { title: r.ro.title.trim(), body: r.ro.body.trim(), disclaimer: '' },
  }
  const problems = validateBrief({ ...brief, copy })
  const known = [...factNumbers(f), ...factNumbers(p), 10, 18]
  const bad = unsupportedNumbers([r.summary, copy.en.body, copy.ro.body, copy.en.title, copy.ro.title].join(' '), known)
  if (bad.length) problems.push(`numbers not in the facts: ${bad.join(', ')}`)
  return problems.length ? { ok: false, problems } : { ok: true, summary: r.summary.trim(), copy }
}

export async function advise(f: Footprint, p: Plan, brief: CampaignBrief, opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<Advice> {
  const fallback = { summary: templateSummary(f, p), copy: brief.copy }
  try {
    const raw = await callModel(
      {
        system: [
          'You are Overwatch, helping a brand partner at the NIBIRU festival plan a perk for festival-goers.',
          'Use ONLY the facts in FACTS. Never invent numbers, places, prices or times. Quote numbers as given.',
          'Write the offer text in English and Romanian within the limits: title 40 characters, body 140 characters.',
          'The offer must say where the stand is and that it lasts while stock lasts. No alcohol claims, no prices, no emojis.',
          'Plain, concrete words. No hype.',
        ].join('\n'),
        prompt: `${JSON.stringify({ FACTS: { footprint: f, plan: p, perk: { type: brief.type, reward: brief.reward, stock: brief.cap } }, DRAFT: brief.copy })}\n\nWrite the summary and improve the DRAFT offer text.`,
        schema: SCHEMA,
        maxTokens: 600,
      },
      opts,
    )
    const checked = checkAdvice(raw, f, p, brief)
    if (checked.ok) return { summary: checked.summary, copy: checked.copy, source: 'model' }
    console.warn('[overwatch] partner advice rejected:', checked.problems.join('; '))
    return { ...fallback, source: 'template', note: FAILURE_TEXT.invalid }
  } catch (e) {
    return { ...fallback, source: 'template', note: FAILURE_TEXT[e instanceof ModelError ? e.reason : 'error'] }
  }
}

// ---------- results: tonight against earlier evenings (audit-1 P1-9) ----------

export interface RoiRow {
  campaign_id: string
  label: string
  status: string
  stock: number
  tonight: { offered: number | null; accepted: number | null; visits: number | null; accept_pct: number | null; visit_pct: number | null }
  earlier: { evenings: number; offered_per_evening: number; visits_per_evening: number; accept_pct: number | null; visit_pct: number | null } | null
  stock_left: number
  offers_per_visit: number | null
  /** Arrivals among the offered against the held-out fans (Targeting); rates only once both groups have 50 fans. */
  holdout: { ready: boolean; offered_pct: number | null; held_out_pct: number | null; lift_pts: number | null }
}

const rate = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null)

/**
 * Tonight from the live offers of the campaign's quests; earlier evenings from the demo history.
 * Counts under 50 stay hidden, and so do rates built on fewer than 50 offers.
 */
export function campaignRoi(
  campaigns: { campaign_id: string; partner_name: string; type: CampaignType; status: string; cap: number; demo?: boolean; lift?: Lift }[],
  state: LiveState,
): RoiRow[] {
  return campaigns
    .filter((c) => c.status !== 'rejected')
    .map((c) => {
      const quests = new Set(state.quests.filter((q) => q.campaign_id === c.campaign_id).map((q) => q.quest_id))
      const offers = state.offers.filter((o) => quests.has(o.quest_id))
      const offered = offers.length
      const accepted = offers.filter((o) => o.accepted_at).length
      const visits = offers.filter((o) => o.completed_at).length
      const enough = offered >= K
      const past = c.demo ? mocks.history.filter((h) => h.campaign_id === c.campaign_id) : []
      const evenings = new Set(past.map((h) => h.day)).size
      const sum = (k: 'offered' | 'accepted' | 'completed') => past.reduce((n, h) => n + h[k], 0)
      const allOffered = offered + sum('offered')
      const allVisits = visits + sum('completed')
      return {
        campaign_id: c.campaign_id,
        label: `${TYPE_TEXT[c.type]}`,
        status: c.status,
        stock: c.cap,
        tonight: {
          offered: shown(offered),
          accepted: shown(accepted),
          visits: shown(visits),
          accept_pct: enough ? rate(accepted, offered) : null,
          visit_pct: enough ? rate(visits, offered) : null,
        },
        earlier: evenings
          ? {
              evenings,
              offered_per_evening: Math.round(sum('offered') / evenings),
              visits_per_evening: Math.round(sum('completed') / evenings),
              accept_pct: rate(sum('accepted'), sum('offered')),
              visit_pct: rate(sum('completed'), sum('offered')),
            }
          : null,
        // stock goes down with arrivals, as inStock() counts them
        stock_left: Math.max(0, c.cap - state.quests.filter((q) => q.campaign_id === c.campaign_id).reduce((n, q) => n + q.completed, 0)),
        offers_per_visit: allVisits ? Math.round((allOffered / allVisits) * 10) / 10 : null,
        holdout: holdoutView(c.lift),
      }
    })
}

function holdoutView(l: Lift | undefined): RoiRow['holdout'] {
  const ready = !!l && l.offered.fans >= K && l.holdout.fans >= K
  return {
    ready,
    offered_pct: ready ? rate(l!.offered.arrived, l!.offered.fans) : null,
    held_out_pct: ready ? rate(l!.holdout.arrived, l!.holdout.fans) : null,
    lift_pts: ready ? l!.lift_pts : null,
  }
}

const TYPE_TEXT: Record<CampaignType, string> = { sample: 'Free sample', merch: 'Merch giveaway', challenge: 'Challenge' }
