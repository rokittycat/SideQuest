// Overwatch on /ops: the snapshot, the recommended actions with Approve and Dismiss, the briefing,
// "Ask Overwatch" and the decisions log with measured results.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { opsApprove, opsCloseQuest } from '../lib/api'
import { partner, usePolled } from '../lib/partnerApi'
import type { LiveState } from '../lib/types'
import { buildActions, type Action } from './actions'
import { ask, getBriefing, templateBriefing, type Answer, type Briefing } from './briefing'
import { addEntry, logFacts, measure, readLog, settle, type Decision, type LogEntry } from './log'
import { buildSnapshot, type Level, type Risk } from './snapshot'

/** The model is asked again at most this often by itself; Refresh asks at once. */
const AUTO_GAP_MS = 30_000
const STALE_MS = 180_000
const RETRY_MS = 20_000

const STRIPE: Record<Level, string> = { safety: 'border-l-bad', warn: 'border-l-warn', info: 'border-l-sea' }
const LEVEL_TEXT: Record<Level, string> = { safety: 'text-bad', warn: 'text-warn', info: 'text-sea' }
const LEVEL_LABEL: Record<Level, string> = { safety: 'Safety', warn: 'Act', info: 'Info' }

export default function OverwatchPanel({ state }: { state: LiveState }) {
  const [campaigns, refreshCampaigns] = usePolled(() => partner.opsCampaigns(), 3000)
  const snapshot = useMemo(() => buildSnapshot(state, campaigns), [state, campaigns])
  const allActions = useMemo(() => buildActions(state, campaigns, snapshot.risks), [state, campaigns, snapshot.risks])

  // staff tasks handled here stay hidden while they last
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const actions = allActions.filter((a) => !hidden.has(a.key))

  // when each suggestion first appeared, for the log
  const firstSeen = useRef(new Map<string, string>())
  useEffect(() => {
    for (const a of allActions) if (!firstSeen.current.has(a.key)) firstSeen.current.set(a.key, snapshot.clock)
  }, [allActions, snapshot.clock])

  const [log, setLog] = useState<LogEntry[]>(readLog)
  useEffect(() => {
    const next = settle(log, state)
    if (next) {
      setLog(next)
      if (!next.length) firstSeen.current.clear()
    }
  }, [log, state])

  // ---- briefing ----
  const [briefing, setBriefing] = useState<Briefing | null>(null)
  const [loading, setLoading] = useState(false)
  const latest = useRef({ snapshot, actions })
  useEffect(() => {
    latest.current = { snapshot, actions }
  })
  const asked = useRef({ at: 0, sig: '' })
  const sig = actions.map((a) => a.key).join('|')

  const refresh = async () => {
    if (loading) return
    setLoading(true)
    asked.current = { at: Date.now(), sig }
    try {
      setBriefing(await getBriefing(latest.current.snapshot, latest.current.actions))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    const since = Date.now() - asked.current.at
    const retry = briefing?.source === 'template' && since > RETRY_MS // the model was out: try again sooner
    if ((asked.current.sig !== sig && since > AUTO_GAP_MS) || since > STALE_MS || retry) void refresh()
  }, [sig, snapshot.clock]) // eslint-disable-line react-hooks/exhaustive-deps

  // The template never goes stale: while the model is out it follows every tick.
  const shown: Briefing | null = briefing?.source === 'template' ? { ...briefing, ...templateBriefing(snapshot, actions), clock: snapshot.clock } : briefing
  const why = new Map((shown?.recommend ?? []).map((r) => [r.key, r.why]))

  // ---- decisions ----
  const [busy, setBusy] = useState('')
  const record = (a: Action, decision: Decision, note?: string) =>
    setLog(
      addEntry({
        key: a.key, title: a.title, kind: a.kind, suggested: firstSeen.current.get(a.key) ?? snapshot.clock,
        decided: snapshot.clock, decided_min: state.sim.clock, decision, note, quest_id: a.quest_id,
        expect: decision === 'approved' && a.kind === 'approve_quest' ? a.expect : undefined,
      }),
    )

  const decide = async (a: Action, approve: boolean) => {
    setBusy(a.key)
    try {
      if (a.kind === 'staff_task') {
        record(a, approve ? 'assigned to staff' : 'dismissed')
        setHidden((h) => new Set(h).add(a.key))
      } else if (a.kind === 'approve_quest' && a.quest_id) {
        if (approve) {
          const r = await opsApprove(a.quest_id)
          record(a, r.result === 'approved' ? 'approved' : 'refused', r.result === 'refused' ? `refused: ${r.reason}` : undefined)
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
  return (
    <section aria-label="Overwatch" className="rounded-2xl border border-edge bg-panel p-4">
      <div className="flex items-center gap-2">
        <h2 className="mr-auto font-semibold">Overwatch</h2>
        <SourceBadge briefing={shown} loading={loading} />
        <button onClick={refresh} disabled={loading} className="rounded-lg border border-edge px-2.5 py-1 text-xs disabled:opacity-50">
          Refresh
        </button>
      </div>

      <div className="mt-2 text-sm leading-relaxed">
        {shown ? (
          <>
            <p className="text-white/90">{shown.summary}</p>
            {shown.watch && <p className="mt-1 text-white/60">Next: {shown.watch}</p>}
          </>
        ) : (
          <p className="text-white/50">Reading the situation…</p>
        )}
      </div>

      <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-white/50">Recommended · you approve</h3>
      {actions.length === 0 && <p className="mt-2 text-sm text-white/50">Nothing to do right now.</p>}
      <ul className="mt-2 space-y-2">
        {actions.map((a) => (
          <ActionCard key={a.key} action={a} why={why.get(a.key)} whyAt={shown?.source === 'model' ? shown.clock : undefined} busy={busy === a.key} onDecide={(ok) => decide(a, ok)} />
        ))}
      </ul>

      {risks.length > 0 && (
        <>
          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-white/50">Watching · {risks.length} rule{risks.length > 1 ? 's' : ''} triggered</h3>
          <ul className="mt-1 space-y-1 text-xs">
            {risks.map((r) => <RiskRow key={r.key} risk={r} />)}
          </ul>
        </>
      )}

      <form onSubmit={submit} className="mt-4 flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder="Ask Overwatch, e.g. why Aryo Gaming?"
          aria-label="Ask Overwatch"
          className="min-w-0 flex-1 rounded-lg border border-edge bg-night px-3 py-2 text-sm"
        />
        <button disabled={asking || !question.trim()} className="rounded-lg border border-sea px-3 text-sm font-semibold text-sea disabled:opacity-50">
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

      <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-white/50">Decisions</h3>
      {log.length === 0 && <p className="mt-1 text-sm text-white/50">No decisions yet.</p>}
      <ul className="mt-1 max-h-56 space-y-2 overflow-y-auto pr-1 text-xs">
        {log.slice(0, 10).map((x) => <LogRow key={x.id} entry={x} state={state} />)}
      </ul>

      <details className="mt-4 text-xs">
        <summary className="cursor-pointer text-white/50">What Overwatch sees (the facts sent to the model)</summary>
        <pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-night p-2 text-[11px] leading-snug text-white/70">
          {JSON.stringify({ snapshot, actions: actions.map(({ ref, title, reason, effect, cost }) => ({ ref, title, reason, effect, cost })) }, null, 1)}
        </pre>
      </details>
    </section>
  )
}

function SourceBadge({ briefing, loading }: { briefing: Briefing | null; loading: boolean }) {
  if (loading && !briefing) return <span className="text-xs text-white/50">Thinking…</span>
  if (!briefing) return null
  return briefing.source === 'model' ? (
    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/70" title="Written by Gemini from the facts below, checked before it is shown">
      Gemini · as of {briefing.clock}
    </span>
  ) : (
    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/60" title={`Template briefing: ${briefing.note ?? ''}`}>
      Offline briefing
    </span>
  )
}

function ActionCard({ action: a, why, whyAt, busy, onDecide }: { action: Action; why?: string; whyAt?: string; busy: boolean; onDecide: (approve: boolean) => void }) {
  const staff = a.kind === 'staff_task'
  return (
    <li className={`rounded-lg border border-edge border-l-4 bg-night/40 p-3 text-sm ${STRIPE[a.level]}`}>
      <p className="font-semibold">
        <span className={`mr-2 text-[11px] font-bold uppercase ${LEVEL_TEXT[a.level]}`}>{LEVEL_LABEL[a.level]}</span>
        {a.title}
      </p>
      <p className="mt-1 text-white/80">{a.reason}</p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-xs text-white/60">
        <dt className="text-white/40">Effect</dt>
        <dd>{a.effect}</dd>
        <dt className="text-white/40">Cost</dt>
        <dd>{a.cost}</dd>
      </dl>
      {why && whyAt && <p className="mt-1 text-xs text-white/60">Overwatch at {whyAt}: {why}</p>}
      <div className="mt-2 flex gap-2">
        <button onClick={() => onDecide(true)} disabled={busy} className="flex-1 rounded-lg bg-ok py-1.5 text-sm font-bold text-night disabled:opacity-50">
          {staff ? 'Assign to staff' : a.kind === 'end_quest' ? 'End quest' : 'Approve'}
        </button>
        <button onClick={() => onDecide(false)} disabled={busy} className="rounded-lg border border-edge px-3 py-1.5 text-sm disabled:opacity-50">
          Dismiss
        </button>
      </div>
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

function LogRow({ entry: x, state }: { entry: LogEntry; state: LiveState }) {
  const m = x.result ? { final: true, text: x.result } : measure(x, state)
  return (
    <li className="border-l-2 border-edge pl-2">
      <p className="text-white/80">
        <span className="font-mono text-white/50">{x.suggested}</span> Overwatch suggested “{x.title}” ·{' '}
        <span className={x.decision === 'approved' || x.decision === 'assigned to staff' ? 'text-ok' : x.decision === 'refused' ? 'text-bad' : 'text-white/60'}>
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
    </li>
  )
}
