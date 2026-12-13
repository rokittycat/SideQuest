// Overwatch on /ops: the snapshot, the recommended actions with Approve and Dismiss, the briefing,
// "Ask Overwatch" and the decisions log with measured results.
import { memo, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { opsApprove, opsCloseQuest } from '../lib/api'
import { partner, usePolled } from '../lib/partnerApi'
import type { LiveState } from '../lib/types'
import { buildActions, expectQuest, type Action, type Expect } from './actions'
import { FAILURE_TEXT } from './gemini'
import { ask, BADGE_TEXT, chooseBriefing, getBriefing, UPDATING_MAX_MS, ofThisNight, pendingOf, plantedReply, templateBriefing, type Answer, type Briefing } from './briefing'
import { addEntry, logFacts, measure, persist, readLog, settled, type Decision, type LogEntry } from './log'
import { buildSnapshot, questRefs, type Level, type Risk, type TargetingRow } from './snapshot'

/** The model is asked again at most this often by itself; Refresh asks at once. */
const AUTO_GAP_MS = 30_000
const STALE_MS = 180_000
const RETRY_MS = 20_000
/** When the pending proposals change, a fresh briefing is asked for at once, at most this often. */
const CHANGE_GAP_MS = 5_000

const STRIPE: Record<Level, string> = { safety: 'border-l-bad', warn: 'border-l-warn', info: 'border-l-sea' }
const LEVEL_TEXT: Record<Level, string> = { safety: 'text-bad', warn: 'text-warn', info: 'text-sea' }
const LEVEL_LABEL: Record<Level, string> = { safety: 'Safety', warn: 'Act', info: 'Info' }

/** The panel reads the night at most this often: in a follower tab the state changes several times a second. */
const VIEW_MS = 1000

/**
 * The live state, at most once every VIEW_MS. A follower tab re-reads the shared state on every write the
 * director makes (several a second) and re-renders /ops synchronously each time; the panel's numbers only
 * need a second's resolution, so it recomputes once a second instead of on every write.
 */
function useThrottled<T>(value: T, ms: number): T {
  const [view, setView] = useState(value)
  const last = useRef(0)
  useEffect(() => {
    const wait = last.current + ms - Date.now()
    const t = setTimeout(() => {
      last.current = Date.now()
      setView(value)
    }, Math.max(0, wait))
    return () => clearTimeout(t)
  }, [value, ms])
  return view
}

export default function OverwatchPanelThrottled({ state }: { state: LiveState }) {
  return <OverwatchPanel state={useThrottled(state, VIEW_MS)} />
}

const OverwatchPanel = memo(function OverwatchPanel({ state }: { state: LiveState }) {
  const [campaigns, refreshCampaigns] = usePolled(() => partner.opsCampaigns(), 3000)
  const [shared] = usePolled(() => partner.opsLocations(), 5000)
  const [targeting] = usePolled(() => partner.opsTargeting(), 5000)
  const snapshot = useMemo(() => buildSnapshot(state, campaigns, shared?.length, targeting), [state, campaigns, shared, targeting])
  // targeting counts per quest, by its ref (Q1..), for the decisions log
  const targetingByRef = useMemo(() => new Map((snapshot.targeting?.quests ?? []).map((t) => [t.quest, t])), [snapshot.targeting])
  const refOf = useMemo(() => questRefs(state), [state])
  const allActions = useMemo(() => buildActions(state, campaigns, snapshot.risks), [state, campaigns, snapshot.risks])

  // staff tasks handled here stay hidden while they last, and so do decided cards until the next state shows it
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const actions = allActions.filter((a) => !hidden.has(a.key))

  // when each suggestion first appeared, for the log
  const firstSeen = useRef(new Map<string, string>())
  useEffect(() => {
    for (const a of allActions) if (!firstSeen.current.has(a.key)) firstSeen.current.set(a.key, snapshot.clock)
  }, [allActions, snapshot.clock])

  const [stored, setLog] = useState<LogEntry[]>(readLog)
  // results freeze as quests end; derived here, written back to localStorage by the effect
  const view = useMemo(() => settled(stored, state), [stored, state])
  const log = view.entries
  useEffect(() => persist(view), [view])
  // a new run of the night (the demo loops) or a reset: suggestions start fresh
  const night = state.sim.night ?? 1
  const lastNight = useRef(night)
  useEffect(() => {
    if (night !== lastNight.current) firstSeen.current.clear()
    lastNight.current = night
  }, [night])

  // Quests approved outside Overwatch (the Needs approval card) are logged too, so every quest gets a measured
  // result. The expectation is the one from while it waited. Every crowd quest waits for a person: none approves itself.
  const waiting = useRef(new Map<string, { expect: Expect; seen: string }>())
  const mine = useRef(new Set<string>())
  useEffect(() => {
    for (const q of state.quests) {
      if (q.campaign_id) continue
      if (q.status === 'proposed') {
        // the latest expectation before approval, and when it was first suggested
        waiting.current.set(q.quest_id, { expect: expectQuest(state, q), seen: waiting.current.get(q.quest_id)?.seen ?? snapshot.clock })
        continue
      }
      if (q.status !== 'approved' || log.some((x) => x.quest_id === q.quest_id)) continue
      const before = waiting.current.get(q.quest_id)
      if (!before) continue
      if (mine.current.has(q.quest_id)) continue // approved through Overwatch: decide() logs it
      const e = before.expect
      const title = `Approve quest ${questRefs(state).get(q.quest_id) ?? ''}: ${e.from} → ${e.to}`
      setLog(
        addEntry({
          key: `quest:${q.quest_id}`, title, kind: 'approve_quest', suggested: before.seen, decided: snapshot.clock,
          decided_min: state.sim.clock, night: state.sim.night ?? 1, quest_id: q.quest_id, expect: e,
          decision: 'approved', by: 'Ops', note: 'on the Needs approval card',
        }),
      )
    }
  }, [state]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- briefing ----
  // with the run and festival minute it was written for: a reset or the night's loop makes it stale
  const [briefing, setBriefing] = useState<(Briefing & { night: number; clock_min: number; pending: string }) | null>(null)
  // the last briefing Gemini wrote that passed the checks: a failed or rate-limited refresh keeps it, with its time
  const [good, setGood] = useState<(Briefing & { night: number; clock_min: number; pending: string }) | null>(null)
  const [loading, setLoading] = useState(false)
  // (night: the run of the night, from above)
  const latest = useRef({ snapshot, actions, night })
  useEffect(() => {
    latest.current = { snapshot, actions, night }
  })
  const asked = useRef({ at: 0, sig: '' })
  const sig = [...actions.map((a) => a.key), ...snapshot.engine.holding.map((h) => `hold:${h.place}`)].join("|")

  // the last reply the checks rejected: never in the panel body; one muted line by "Test the checks", details in Grounded
  const [rejected, setRejected] = useState<(NonNullable<Briefing['rejected']> & { clock: string; night: number; clock_min: number }) | null>(null)
  const refresh = async (planted = false) => {
    if (loading) return
    setLoading(true)
    asked.current = { at: Date.now(), sig }
    try {
      const { snapshot: s, actions: list, night: n } = latest.current
      // "Updating…" is capped: the call is cut at UPDATING_MAX_MS, whatever the network does
      const cut = new Promise<Briefing>((done) =>
        setTimeout(() => done({ ...templateBriefing(s, list), source: 'template', note: FAILURE_TEXT.timeout, clock: s.clock, at: Date.now() }), UPDATING_MAX_MS),
      )
      const b = await Promise.race([getBriefing(s, list, { timeoutMs: UPDATING_MAX_MS - 1000, ...(planted ? plantedReply(s, list) : {}) }), cut])
      if (b.rejected) setRejected({ ...b.rejected, clock: b.clock, night: n, clock_min: s.clock_min })
      const stamped = { ...b, night: n, clock_min: s.clock_min, pending: pendingOf(list) }
      setBriefing(stamped)
      if (b.source === 'model') setGood(stamped)
    } finally {
      setLoading(false)
    }
  }
  // a briefing written for another run, or for a later minute than now (a reset), no longer applies
  // ...and so does one that recommends a card that has since been decided or closed
  const keys = new Set(actions.map((a) => a.key))
  const outdated =
    !!briefing &&
    (!ofThisNight(briefing, night, snapshot.clock_min) ||
      // written before the pending proposals changed (a new one appeared, or one was decided)
      briefing.pending !== pendingOf(actions) ||
      (briefing.source === 'model' && briefing.recommend.some((r) => !keys.has(r.key))))
  useEffect(() => {
    const since = Date.now() - asked.current.at
    const retry = briefing?.source === 'template' && since > RETRY_MS // the model was out: try again sooner
    if ((asked.current.sig !== sig && since > AUTO_GAP_MS) || since > STALE_MS || retry || (outdated && since > CHANGE_GAP_MS)) void refresh()
  }, [sig, snapshot.clock, outdated]) // eslint-disable-line react-hooks/exhaustive-deps

  // a rejection from another run, or from a later minute than now (a reset), is gone
  const lastRejected = ofThisNight(rejected, night, snapshot.clock_min) ? rejected : null
  // 'Updating…' only while a call is in flight, and the call is cut at UPDATING_MAX_MS
  const chosen = chooseBriefing({ last: briefing, good, loading, night, clockMin: snapshot.clock_min, pending: pendingOf(actions), keys })
  const badge = chosen.badge
  // The last good Gemini briefing while it fits the cards, stamped with its festival time; otherwise the
  // template, which never goes stale: it follows every tick.
  const shown: Briefing | null =
    chosen.show === 'good'
      ? good
      : chosen.show === 'template' && briefing
        ? { ...briefing, ...templateBriefing(snapshot, actions), source: 'template', clock: snapshot.clock, note: good ? 'the last Gemini briefing no longer matches the cards' : briefing.note }
        : null
  const why = new Map((shown?.recommend ?? []).map((r) => [r.key, r.why]))

  // ---- decisions ----
  const [busy, setBusy] = useState('')
  const record = (a: Action, decision: Decision, note?: string) =>
    setLog(
      addEntry({
        key: a.key, title: a.title, kind: a.kind, suggested: firstSeen.current.get(a.key) ?? snapshot.clock,
        decided: snapshot.clock, decided_min: state.sim.clock, night: state.sim.night ?? 1, decision, note, quest_id: a.quest_id,
        expect: decision === 'approved' && a.kind === 'approve_quest' ? a.expect : undefined,
      }),
    )

  const decide = async (a: Action, approve: boolean) => {
    setBusy(a.key)
    try {
      if (a.kind === 'staff_task') {
        record(a, approve ? (a.level === 'safety' ? 'flagged for the safety officer' : 'assigned to staff') : 'dismissed')
        setHidden((h) => new Set(h).add(a.key))
      } else if (a.kind === 'approve_quest' && a.quest_id) {
        setHidden((h) => new Set(h).add(a.key))
        if (approve) {
          mine.current.add(a.quest_id)
          const r = await opsApprove(a.quest_id)
          // already approved (a second click, or on the Needs approval card): nothing new to log
          const already = r.result === 'refused' && r.reason === 'not_proposed' && log.some((x) => x.quest_id === a.quest_id && x.decision === 'approved')
          if (!already) record(a, r.result === 'approved' ? 'approved' : 'refused', r.result === 'refused' ? `refused: ${r.reason}` : undefined)
        } else {
          await opsCloseQuest(a.quest_id, 'rejected by ops (Overwatch)')
          record(a, 'dismissed')
        }
      } else if (a.kind === 'end_quest' && a.quest_id) {
        if (approve) await opsCloseQuest(a.quest_id, 'ended by ops (Overwatch: destination filling)')
        else setHidden((h) => new Set(h).add(a.key))
        record(a, approve ? 'approved' : 'dismissed')
      } else if (a.kind === 'approve_campaign' && a.campaign_id) {
        const r = await partner.opsDecide(a.campaign_id, approve ? 'approve' : 'reject')
        record(a, r.result === 'ok' ? (approve ? 'approved' : 'dismissed') : 'refused')
        refreshCampaigns()
      }
    } catch {
      record(a, 'refused', 'the call failed')
    } finally {
      setBusy('')
    }
  }

  const [grounded, setGrounded] = useState(false)
  const [moreActions, setMoreActions] = useState(false)
  const [moreHolds, setMoreHolds] = useState(false)

  // ---- ask ----
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<(Answer & { q: string }) | null>(null)
  const [asking, setAsking] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const q = question.trim()
    if (!q || asking) return
    setAsking(true)
    try {
      setAnswer({ ...(await ask(q, snapshot, actions, logFacts(log, state))), q })
    } finally {
      setAsking(false)
    }
  }

  const risks = snapshot.risks
  const holding = snapshot.engine.holding
  // the newest measured result, one line in the collapsed decisions header
  const lastResult = useMemo(() => {
    for (const x of log) {
      if ((x.night ?? 1) !== (state.sim.night ?? 1)) continue
      const m = x.result ? { final: true, text: x.result } : measure(x, state)
      const hit = m?.text.match(/(\d+) of (\d+) expected arrived at ([^(]+?) \(/)
      if (hit) return `${m!.final ? 'Result' : 'So far'}: ${hit[1]} of ${hit[2]} expected arrived at ${hit[3]}`
    }
    return ''
  }, [log, state])
  return (
    <section aria-label="Overwatch" className="card p-4">
      <div className="flex items-center gap-2">
        <h2 className="whitespace-nowrap font-semibold">Overwatch briefing</h2>
        <span className="faint mr-auto truncate text-[11px]">{state.feed || state.sim.running ? 'AI assistant · simulated night' : 'AI assistant'}</span>
        <SourceBadge briefing={shown} badge={badge} />
        <button onClick={() => refresh()} disabled={loading} className="btn btn-line px-3 py-1 text-xs">
          Refresh
        </button>
      </div>

      <p className="mt-2 text-[15px] leading-snug">
        {shown ? (
          <>
            {/* a Gemini briefing is a snapshot: it says when, so its numbers are not read as live next to the table */}
            {shown.source === 'model' && <span className="faint">As of {shown.clock} · </span>}
            {shown.summary}
          </>
        ) : (
          <span className="text-white/50">Reading the situation…</span>
        )}
      </p>


      {actions.length > 0 && (
        <>
          <h3 className="eyebrow mt-3">Recommended · you approve</h3>
          <ul className="mt-1.5 space-y-2">
            {(moreActions ? actions : actions.slice(0, 1)).map((a) => (
              <ActionCard key={a.key} action={a} why={why.get(a.key)} whyAt={shown?.source === 'model' ? shown.clock : undefined} busy={busy === a.key} onDecide={(ok) => decide(a, ok)} />
            ))}
          </ul>
          {actions.length > 1 && (
            <button onClick={() => setMoreActions((v) => !v)} className="soft mt-1 text-xs underline">
              {moreActions ? 'Show less' : `+${actions.length - 1} more`}
            </button>
          )}
        </>
      )}

      {holding.length > 0 && (
        <div className="well soft mt-2 px-3 py-2 text-xs">
          {(moreHolds ? holding : holding.slice(0, 1)).map((h) => <p key={h.place} className="py-0.5">{h.short}</p>)}
          {holding.length > 1 && (
            <button onClick={() => setMoreHolds((v) => !v)} className="underline">
              {moreHolds ? 'Show less' : `+${holding.length - 1} more`}
            </button>
          )}
        </div>
      )}
      {actions.length === 0 && holding.length === 0 && <p className="mt-2 text-sm text-white/50">Nothing to approve right now.</p>}

      {risks.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer font-semibold uppercase tracking-wider text-white/50">
            Watching · {risks.length} rule{risks.length > 1 ? 's' : ''} triggered
          </summary>
          <ul className="mt-1 space-y-1">
            {risks.map((r) => <RiskRow key={r.key} risk={r} />)}
          </ul>
        </details>
      )}

      <details className="fold mt-3 border-t border-edge pt-2 text-xs">
        <summary className="soft py-1">
          <span className="font-semibold">Ask Overwatch · decisions · sources</span>
          {lastResult && <span className="faint truncate">{lastResult}</span>}
        </summary>
      <form onSubmit={submit} className="mt-2 flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder="Ask Overwatch, e.g. why this quest?"
          aria-label="Ask Overwatch"
          className="min-w-0 flex-1 rounded-full border px-3 py-2 text-sm"
        />
        <button disabled={asking || !question.trim()} className="btn btn-quiet px-4 py-2 text-sm">
          {asking ? '…' : 'Ask'}
        </button>
      </form>
      {answer && (
        <div className="mt-2 rounded-lg bg-white/5 p-3 text-sm">
          <p className="text-xs text-white/50">“{answer.q}”</p>
          <p className="mt-1 text-white/90">{answer.text}</p>
          {answer.source === 'template' && <p className="mt-1 text-[11px] text-white/40">Offline answer from the numbers on screen ({answer.note}).</p>}
        </div>
      )}

      <details className="mt-3 text-xs">
        <summary className="cursor-pointer">
          <span className="font-semibold uppercase tracking-wider text-white/50">Decisions · {log.length}</span>
          {lastResult && <span className="ml-2 text-white/70">{lastResult}</span>}
        </summary>
        {log.length === 0 && <p className="mt-1 text-white/50">No decisions yet.</p>}
        <ul className="mt-1 max-h-56 space-y-2 overflow-y-auto pr-1">
          {log.slice(0, 10).map((x) => (
            <LogRow key={x.id} entry={x} state={state} targeting={x.quest_id ? targetingByRef.get(refOf.get(x.quest_id) ?? '') : undefined} />
          ))}
        </ul>
      </details>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <button onClick={() => setGrounded(true)} className="underline">Grounded in these numbers</button>
        <button onClick={() => refresh(true)} disabled={loading} className="text-white/50 underline disabled:opacity-50" title="Sends a planted bad reply through the same checks as a real one">
          Test the checks (demo)
        </button>
      </div>
      {lastRejected?.planted && (
        <p className="mt-1 text-[11px] text-white/40">
          {lastRejected.clock}: the planted test reply was rejected ({lastRejected.problems.join('; ')}); the template briefing was shown.
        </p>
      )}
      </details>
      {grounded && (
        <div role="dialog" aria-label="Grounded in these numbers" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setGrounded(false)}>
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-edge bg-panel p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <h2 className="mr-auto font-semibold">Grounded in these numbers</h2>
              <button onClick={() => setGrounded(false)} className="rounded-lg border border-edge px-3 py-1 text-sm">Close</button>
            </div>
            <p className="mt-1 text-xs text-white/60">
              Everything Overwatch knows at {snapshot.clock}: this JSON goes to the model with every request. Counts only, no ids. The model may only
              use these numbers and recommend these actions; replies that do not are rejected.
              {lastRejected && !lastRejected.planted && ` Last rejected reply (${lastRejected.clock}): “${lastRejected.reply}”. Why: ${lastRejected.problems.join('; ')}.`}
            </p>
            <pre className="mt-2 flex-1 overflow-auto rounded-lg bg-night p-3 text-[11px] leading-snug text-white/80">
              {JSON.stringify({ FACTS: snapshot, ACTIONS: actions.map(({ ref, kind, title, reason, effect, cost }) => ({ ref, kind, title, reason, effect, cost })) }, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </section>
  )
})

function SourceBadge({ briefing, badge }: { briefing: Briefing | null; badge: 'gemini' | 'updating' | 'offline' | 'template' | null }) {
  if (!badge) return null
  const title =
    badge === 'gemini'
      ? 'Written by Gemini from the facts below at the festival time shown, checked before it is shown'
      : badge === 'updating'
        ? 'Gemini is writing a fresh briefing; until it arrives, the briefing comes from the numbers on screen'
        : `Template briefing, from the numbers on screen: ${briefing?.note ?? ''}`
  return (
    <span className="shrink-0 whitespace-nowrap rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/60" title={title}>
      {badge === 'gemini' && briefing ? `Gemini · as of ${briefing.clock}` : BADGE_TEXT[badge]}
    </span>
  )
}

function ActionCard({ action: a, why, whyAt, busy, onDecide }: { action: Action; why?: string; whyAt?: string; busy: boolean; onDecide: (approve: boolean) => void }) {
  const staff = a.kind === 'staff_task'
  return (
    <li className={`well border-l-4 p-3 text-sm ${STRIPE[a.level]}`}>
      <p className="font-semibold">
        <span className={`mr-2 text-[11px] font-bold uppercase ${LEVEL_TEXT[a.level]}`}>{LEVEL_LABEL[a.level]}</span>
        {a.title}
      </p>
      <p className="mt-1 text-white/80">{a.headline}</p>
      <div className="mt-2 flex gap-2">
        <button onClick={() => onDecide(true)} disabled={busy} className="btn btn-quiet flex-1 py-1.5 text-sm">
          {staff ? (a.level === 'safety' ? 'Flag for the safety officer' : 'Assign to staff') : a.kind === 'end_quest' ? 'End quest' : 'Approve'}
        </button>
        <button onClick={() => onDecide(false)} disabled={busy} className="btn btn-line px-3 py-1.5 text-sm">
          Dismiss
        </button>
      </div>
      <details className="mt-1.5 text-xs text-white/60">
        <summary className="cursor-pointer text-white/50">Why, effect and cost</summary>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
          <dt className="text-white/40">Why</dt>
          <dd>{a.reason}</dd>
          <dt className="text-white/40">Effect</dt>
          <dd>{a.effect}</dd>
          <dt className="text-white/40">Cost</dt>
          <dd>{a.cost}</dd>
          {a.expect && (
            <>
              <dt className="text-white/40">Basis</dt>
              <dd className="text-white/50">{a.expect.model}</dd>
            </>
          )}
        </dl>
        {why && whyAt && <p className="mt-1">Overwatch at {whyAt}: {why}</p>}
      </details>
    </li>
  )
}

function RiskRow({ risk }: { risk: Risk }) {
  return (
    <li className="flex gap-2">
      <span className={`w-12 shrink-0 font-semibold uppercase ${LEVEL_TEXT[risk.level]}`}>{LEVEL_LABEL[risk.level]}</span>
      <span className="text-white/70">{risk.text}</span>
    </li>
  )
}

function LogRow({ entry: x, state, targeting: t }: { entry: LogEntry; state: LiveState; targeting?: TargetingRow }) {
  const earlier = (x.night ?? 1) !== (state.sim.night ?? 1)
  const m = x.result ? { final: true, text: x.result } : earlier ? null : measure(x, state)
  return (
    <li className={`border-l-2 border-edge pl-2 ${earlier ? 'opacity-60' : ''}`}>
      <p className="text-white/80">
        {earlier && <span className="mr-1 rounded bg-white/10 px-1 text-[10px] uppercase text-white/60">Previous run</span>}
        <span className="font-mono text-white/50">{x.suggested}</span> Overwatch suggested “{x.title}” ·{' '}
        <span className={x.decision === 'approved' || x.decision === 'assigned to staff' || x.decision === 'flagged for the safety officer' ? 'text-ok' : x.decision === 'refused' ? 'text-bad' : 'text-white/60'}>
          {x.decision} by {x.by}
        </span>{' '}
        <span className="font-mono text-white/50">{x.decided}</span>
        {x.note && <span className="text-white/50"> ({x.note})</span>}
      </p>
      {m && (
        <p className="mt-0.5 text-white/60">
          <span className={m.final ? 'font-semibold text-sea' : 'text-white/50'}>{m.final ? 'Result' : 'So far'}:</span> {m.text}
        </p>
      )}
      {t && !earlier && t.offered + t.held_out > 0 && (
        <p className="mt-0.5 text-white/50">
          Targeting (simulated fans): {t.offered} offered, {t.held_out} held out for comparison. Arrived: {t.arrived.offered} offered, {t.arrived.held_out} held out
          {t.arrived.lift_pts == null ? `; ${t.arrived.note ?? 'too few to say'}.` : ` (${t.arrived.lift_pts >= 0 ? '+' : ''}${t.arrived.lift_pts} pts).`}
          {Object.keys(t.why_offered).length > 0 && (
            <> Picked for: {Object.entries(t.why_offered).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} ${n}`).join(' · ')}.</>
          )}
        </p>
      )}
    </li>
  )
}
