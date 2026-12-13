// Overwatch, step 3: words. The model only writes sentences about the snapshot and the actions it is
// given; it decides nothing. Every reply is checked (action refs must exist, numbers must appear in
// the facts) and anything slow, failing or unchecked is replaced by the deterministic template below.
import type { Action } from './actions'
import { FAILURE_TEXT, ModelError, callModel, type ModelFailure } from './gemini'
import { AHEAD, factNumbers, type Snapshot } from './snapshot'

export interface Briefing {
  summary: string
  recommend: { key: string; why: string }[]
  watch: string
  source: 'model' | 'template'
  /** Why the template is shown, when it is. */
  note?: string
  /** The model's reply that failed the checks, and why. Shown on the panel. */
  rejected?: { reply: string; problems: string[]; planted?: boolean }
  clock: string
  at: number
}

export interface Answer {
  text: string
  keys: string[]
  source: 'model' | 'template'
  note?: string
}

const RULES_TEXT = [
  'You are Overwatch, the assistant in the control room of the NIBIRU festival. You talk to the ops team.',
  'Use ONLY the facts in FACTS and the actions in ACTIONS. Never invent places, people, times or numbers.',
  'Quote numbers exactly as they appear in the facts (you may round to whole minutes or percent).',
  'Recommend only actions from ACTIONS, by their ref (A1, A2 ...). Never suggest anything else.',
  'Safety actions are staff tasks: say staff must do them.',
  'Name each figure for what it is (see FACTS.definitions): say trend or forecast as defined, fill is against set capacity, the crowd is simulated tonight.',
  'Do not say Overwatch or the AI picks individual people: fixed targeting rules choose who gets an offer (FACTS.targeting).',
  'When you mention a holdout comparison, give both group sizes and say the fans are simulated; when lift_pts is null say it is too few to say.',
  'If FACTS.engine.holding is not empty, start with it: say the planner is holding on purpose, quote its reason if given, and that the quest will be shown for approval when it is proposed.',
  'If the question cannot be answered from the facts, answer exactly: "I don\'t have that data."',
  'Write plain, concrete English for a busy operator: short sentences, no hype, no emojis, no markdown.',
].join('\n')

const facts = (snapshot: Snapshot, actions: Action[], extra?: object) =>
  JSON.stringify({
    FACTS: { ...snapshot, ...extra },
    ACTIONS: actions.map(({ ref, kind, title, reason, effect, cost }) => ({ ref, kind, title, reason, effect, cost })),
  })

const BRIEFING_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING', description: 'Two or three sentences: the most urgent issue first, with its numbers, then what is coming. Under 60 words.' },
    recommend: {
      type: 'ARRAY',
      description: 'Up to 3 actions from ACTIONS, most urgent first.',
      items: {
        type: 'OBJECT',
        properties: { ref: { type: 'STRING' }, why: { type: 'STRING', description: 'One sentence with the numbers behind it.' } },
        required: ['ref', 'why'],
      },
    },
    watch: { type: 'STRING', description: 'One complete sentence on what to watch in the next 10 minutes and why, or an empty string.' },
  },
  required: ['summary', 'recommend', 'watch'],
}

const ANSWER_SCHEMA = {
  type: 'OBJECT',
  properties: {
    answer: { type: 'STRING', description: 'The answer, under 70 words.' },
    refs: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Refs of the actions the answer mentions.' },
    has_data: { type: 'BOOLEAN' },
  },
  required: ['answer', 'refs', 'has_data'],
}

// Numbers the model may use although they are rules rather than readings: the 10 minute forecast,
// the 80% density cap, the 5 minute walk limit, the 17 minute bottleneck threshold, hours of the night.
const CONSTANTS = [10, 80, 5, 17, 15, 30, 60, 24]

/** Numbers in the text that no fact supports. Small counts (0 to 3) are always allowed. */
export function unsupportedNumbers(text: string, known: number[]): number[] {
  const bad: number[] = []
  for (const m of text.matchAll(/\d+(?:[.,]\d+)?/g)) {
    const n = Number(m[0].replace(/,(?=\d{3})/, '').replace(',', '.'))
    if (n <= 3) continue
    if (known.some((f) => Math.abs(n - f) <= Math.max(0.6, Math.abs(f) * 0.02))) continue
    bad.push(n)
  }
  return bad
}

function knownNumbers(snapshot: Snapshot, actions: Action[], extra?: object) {
  return [...factNumbers(snapshot), ...factNumbers(actions.map((a) => [a.title, a.reason, a.effect, a.cost])), ...factNumbers(extra), ...CONSTANTS]
}

export type Checked<T> = { ok: true; value: T } | { ok: false; problems: string[] }

export function checkBriefing(raw: unknown, snapshot: Snapshot, actions: Action[]): Checked<Omit<Briefing, 'source' | 'clock' | 'at'>> {
  const r = raw as { summary?: unknown; recommend?: unknown; watch?: unknown }
  const problems: string[] = []
  if (!r || typeof r.summary !== 'string' || !r.summary.trim() || !Array.isArray(r.recommend) || typeof r.watch !== 'string') {
    return { ok: false, problems: ['wrong shape'] }
  }
  const byRef = new Map(actions.map((a) => [a.ref, a]))
  const recommend: Briefing['recommend'] = []
  for (const item of r.recommend.slice(0, 3) as { ref?: unknown; why?: unknown }[]) {
    const a = typeof item?.ref === 'string' ? byRef.get(item.ref.trim()) : undefined
    if (!a) problems.push(`unknown action ${String(item?.ref)}`)
    else if (typeof item.why !== 'string') problems.push('missing reason')
    else recommend.push({ key: a.key, why: item.why.trim() })
  }
  const known = knownNumbers(snapshot, actions)
  const text = [r.summary, r.watch, ...recommend.map((x) => x.why)].join(' ')
  const bad = unsupportedNumbers(text, known)
  if (bad.length) problems.push(`numbers not in the facts: ${bad.join(', ')}`)
  for (const m of text.matchAll(/\bA\d+\b/g)) if (!byRef.has(m[0])) problems.push(`unknown action ${m[0]}`)
  // the operator sees titles, not refs
  const plain = (s: string) => s.trim().replace(/\b(A\d+)\b/g, (m) => `"${byRef.get(m)?.title ?? m}"`)
  return problems.length
    ? { ok: false, problems }
    : { ok: true, value: { summary: plain(r.summary), recommend: recommend.map((x) => ({ ...x, why: plain(x.why) })), watch: plain(r.watch) } }
}

export function checkAnswer(raw: unknown, snapshot: Snapshot, actions: Action[], extra?: object): Checked<Omit<Answer, 'source'>> {
  const r = raw as { answer?: unknown; refs?: unknown; has_data?: unknown }
  if (!r || typeof r.answer !== 'string' || !r.answer.trim() || !Array.isArray(r.refs)) return { ok: false, problems: ['wrong shape'] }
  if (r.has_data === false) return { ok: true, value: { text: "I don't have that data.", keys: [] } }
  const byRef = new Map(actions.map((a) => [a.ref, a]))
  const problems: string[] = []
  const keys: string[] = []
  for (const ref of r.refs) {
    const a = typeof ref === 'string' ? byRef.get(ref.trim()) : undefined
    if (a) keys.push(a.key)
    else problems.push(`unknown action ${String(ref)}`)
  }
  for (const m of r.answer.matchAll(/\bA\d+\b/g)) if (!byRef.has(m[0])) problems.push(`unknown action ${m[0]}`)
  const bad = unsupportedNumbers(r.answer, knownNumbers(snapshot, actions, extra))
  if (bad.length) problems.push(`numbers not in the facts: ${bad.join(', ')}`)
  // the operator sees titles, not refs
  const text = r.answer.trim().replace(/\b(A\d+)\b/g, (m) => `"${byRef.get(m)?.title ?? m}"`)
  return problems.length ? { ok: false, problems } : { ok: true, value: { text, keys } }
}

// ---------- deterministic fallbacks ----------

export function templateBriefing(snapshot: Snapshot, actions: Action[]): Omit<Briefing, 'source' | 'clock' | 'at' | 'note'> {
  const parts: string[] = []
  for (const h of snapshot.engine.holding) {
    parts.push(
      `Rush forecast at ${h.place}: ${h.wait_min} min now, peak ${h.ahead_min} min. Holding: ` +
        (h.reason ?? 'the planner has flagged it but sends nobody yet: it proposes a quest once sending people pays off (for a come-back-later quest, when they would return to a short queue).') +
        ' The quest will appear here when the planner proposes it.',
    )
  }
  const hot = [...snapshot.queues].sort((a, b) => b.ahead_min - a.ahead_min)[0]
  if (snapshot.emergency) parts.push(`Emergency broadcast is live: ${snapshot.emergency}`)
  if (hot) parts.push(`Longest queue: ${hot.place}, ${Math.round(hot.wait_min)} min now, ${AHEAD.short(Math.round(hot.ahead_min))} (${hot.trend}).`)
  const full = snapshot.zones.filter((z) => z.fill_pct >= 80)
  if (full.length) parts.push(`Full: ${full.slice(0, 3).map((z) => `${z.place} ${z.fill_pct}%`).join(', ')}.`)
  const live = snapshot.quests.filter((q) => q.status === 'live')
  if (live.length) parts.push(`Live quests: ${live.map((q) => `${q.ref} ${q.from} → ${q.to}, ${q.accepted}/${q.cap} accepted, ${q.walked} arrived`).join('; ')}.`)
  else if (!snapshot.quests.some((q) => q.status === 'waiting for approval')) parts.push('No crowd quest is running.')
  const next = snapshot.sets.find((s) => s.status !== 'ended')
  const quiet = snapshot.risks.find((r) => r.rule === 'quiet')
  return {
    summary: parts.join(' '),
    recommend: actions.slice(0, 3).map((a) => ({ key: a.key, why: a.reason })),
    watch: next
      ? `${next.title} at ${next.stage} ${next.status === 'on now' ? `ends in ${next.minutes} min (${next.ends})` : `starts in ${next.minutes} min (${next.starts})`}.`
      : quiet ? quiet.text : '',
  }
}

const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Without the model: answers from the snapshot for the places or quests the question names. */
export function templateAnswer(question: string, snapshot: Snapshot, actions: Action[]): Omit<Answer, 'source' | 'note'> {
  const q = words(question)
  const lines: string[] = []
  const keys: string[] = []
  for (const z of snapshot.zones) {
    const n = words(z.place)
    const short = n.split(/[\s/]+/)[0]
    if (!q.includes(n) && !(short.length >= 4 && q.includes(short))) continue
    const queue = snapshot.queues.find((x) => x.place === z.place)
    lines.push(
      `${z.place}: ${z.fill_pct}% full (${z.people} of ${z.capacity})` +
        (queue ? `, ${Math.round(queue.wait_min)} min wait, ${AHEAD.short(Math.round(queue.ahead_min))}` : '') + '.',
    )
    for (const a of actions) if (a.title.includes(z.place) && !keys.includes(a.key)) keys.push(a.key)
  }
  for (const quest of snapshot.quests) {
    if (!q.includes(words(quest.ref)) && !(/quest/.test(q) && lines.length === 0)) continue
    lines.push(`Quest ${quest.ref} (${quest.from} → ${quest.to}, started ${quest.started}): ${quest.status}, ${quest.accepted} of ${quest.cap} accepted, ${quest.walked} arrived.`)
  }
  if (!lines.length) return { text: "I don't have that data. Offline, I can answer about a named place or quest.", keys: [] }
  return { text: lines.slice(0, 4).join(' '), keys }
}

// ---------- the calls ----------

type Opts = { fetchImpl?: typeof fetch; timeoutMs?: number; planted?: boolean }

const failure = (e: unknown): ModelFailure => (e instanceof ModelError ? e.reason : 'error')

export async function getBriefing(snapshot: Snapshot, actions: Action[], opts: Opts = {}): Promise<Briefing> {
  const stamp = { clock: snapshot.clock, at: Date.now() }
  try {
    const raw = await callModel(
      {
        system: RULES_TEXT,
        prompt: `${facts(snapshot, actions)}\n\nWrite the shift briefing: what is happening, what you would do (from ACTIONS) and why.`,
        schema: BRIEFING_SCHEMA,
      },
      opts,
    )
    const checked = checkBriefing(raw, snapshot, actions)
    if (checked.ok) return { ...checked.value, source: 'model', ...stamp }
    console.warn('[overwatch] briefing rejected:', checked.problems.join('; '))
    const r = raw as { summary?: unknown; watch?: unknown; recommend?: { ref?: unknown; why?: unknown }[] }
    const reply = [r?.summary, ...(Array.isArray(r?.recommend) ? r.recommend.map((x) => `${String(x?.ref)}: ${String(x?.why)}`) : []), r?.watch]
      .filter((x) => typeof x === 'string' && x)
      .join(' · ')
    return {
      ...templateBriefing(snapshot, actions), source: 'template', note: FAILURE_TEXT.invalid, ...stamp,
      rejected: { reply: reply || JSON.stringify(raw).slice(0, 300), problems: checked.problems, planted: opts.planted },
    }
  } catch (e) {
    return { ...templateBriefing(snapshot, actions), source: 'template', note: FAILURE_TEXT[failure(e)], ...stamp }
  }
}

/**
 * For the demo button "Test the checks": a reply such as a careless model could write, with an action that
 * does not exist and a number that is in no fact. It goes through the same checks as a real reply.
 */
export function plantedReply(snapshot: Snapshot, actions: Action[]) {
  const known = knownNumbers(snapshot, actions)
  let n = 47
  while (unsupportedNumbers(String(n), known).length === 0) n++
  const place = [...snapshot.queues].sort((a, b) => b.ahead_min - a.ahead_min)[0]?.place ?? 'The main bar'
  const ref = `A${actions.length + 7}`
  const body = { summary: `${place} will reach a ${n} minute wait.`, recommend: [{ ref, why: 'Open the side gate now.' }], watch: '' }
  const fetchImpl: typeof fetch = async () =>
    new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }] }), { status: 200 })
  return { fetchImpl, planted: true }
}

export async function ask(question: string, snapshot: Snapshot, actions: Action[], log: object[], opts: Opts = {}): Promise<Answer> {
  const extra = { decisions_log: log }
  try {
    const raw = await callModel(
      {
        system: RULES_TEXT,
        prompt: `${facts(snapshot, actions, extra)}\n\nQuestion from ops: ${JSON.stringify(question.slice(0, 300))}`,
        schema: ANSWER_SCHEMA,
        maxTokens: 400,
      },
      opts,
    )
    const checked = checkAnswer(raw, snapshot, actions, extra)
    if (checked.ok) return { ...checked.value, source: 'model' }
    console.warn('[overwatch] answer rejected:', checked.problems.join('; '))
    return { ...templateAnswer(question, snapshot, actions), source: 'template', note: FAILURE_TEXT.invalid }
  } catch (e) {
    return { ...templateAnswer(question, snapshot, actions), source: 'template', note: FAILURE_TEXT[failure(e)] }
  }
}
