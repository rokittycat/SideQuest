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

/**
 * The panel's badge. 'Updating…' while a call is in flight, or while the last good Gemini briefing no longer
 * matches the cards (a fresh one is about to be asked for); 'Template briefing' when the reply was rejected by
 * the checks; 'Offline briefing' only when the last call failed, timed out or was rate-limited.
 */
export function briefingBadge(last: 'model' | 'template' | null, loading: boolean, outdated: boolean, rejected = false): 'gemini' | 'updating' | 'offline' | 'template' | null {
  if (loading || (outdated && last === 'model')) return 'updating'
  if (!last) return null
  if (last === 'model') return 'gemini'
  // Gemini answered but the checks turned the reply down: the template stands in, and Gemini is not offline
  return rejected ? 'template' : 'offline'
}

/** "Updating…" never shows longer than this; the call is cut at the same time. */
export const UPDATING_MAX_MS = 8000

type Stamped = { source: 'model' | 'template'; night: number; clock_min: number; pending: string; recommend: { key: string }[]; rejected?: unknown }

/**
 * What the panel shows. The last good Gemini briefing stays, with its festival time, while it still fits the
 * cards: a failed, rate-limited or rejected refresh does not throw it away. When it no longer fits (a new
 * proposal, a decided card, a reset) the template, live from the numbers on screen, stands in.
 * Badge: 'updating' only while a call is in flight (the panel cuts the call at UPDATING_MAX_MS); 'offline' only when
 * there has never been a good Gemini briefing this run and the call failed; otherwise 'template'.
 */
export function chooseBriefing(o: {
  last: Stamped | null; good: Stamped | null; loading: boolean
  night: number; clockMin: number; pending: string; keys: Set<string>
}): { show: 'good' | 'template' | null; badge: 'gemini' | 'updating' | 'offline' | 'template' | null } {
  const fits = !!o.good && ofThisNight(o.good, o.night, o.clockMin) && o.good.pending === o.pending && o.good.recommend.every((r) => o.keys.has(r.key))
  const updating = o.loading
  if (fits) return { show: 'good', badge: 'gemini' }
  if (!o.last) return { show: null, badge: updating ? 'updating' : null }
  if (updating) return { show: 'template', badge: 'updating' }
  const hadGood = !!o.good && ofThisNight(o.good, o.night, o.clockMin)
  return { show: 'template', badge: hadGood || (o.last.source === 'template' && o.last.rejected) ? 'template' : 'offline' }
}

/** The words on the badge. */
export const BADGE_TEXT = { gemini: 'Gemini', updating: 'Updating…', offline: 'Offline briefing', template: 'Template briefing' } as const

/** A briefing or a rejection note belongs to this run of the night and to a minute that has happened: a reset or a new night drops it. */
export const ofThisNight = (x: { night: number; clock_min: number } | null | undefined, night: number, clockMin: number) =>
  !!x && x.night === night && x.clock_min <= clockMin + 0.5

/** The briefing's first sentence while a quest waits for approval: written here, never by the model. */
export function approvalLine(actions: Action[]): string | null {
  const q = actions.find((a) => a.kind === 'approve_quest' && a.expect)
  return q?.expect ? `Approve the quest ${q.expect.from} → ${q.expect.to}: up to ${q.expect.people} people move.` : null
}

/** The quests waiting for approval, as a key: a briefing written under another set no longer applies (the panel shows the template until a fresh one comes). */
export const pendingOf = (list: Action[]) => list.filter((a) => a.kind === 'approve_quest').map((a) => a.key).sort().join('|')

/** The briefing must read in 5 seconds: the same limits for the model (prompt, checks) and the template. */
export const BRIEF_MAX_WORDS = 45
export const BRIEF_MAX_SENTENCES = 3
export const WHY_MAX_WORDS = 20
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
const sentenceCount = (s: string) => s.split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/).filter((x) => x.trim()).length

const RULES_TEXT = [
  'You are Overwatch, the assistant in the control room of the NIBIRU festival. You talk to the ops team.',
  'Use ONLY the facts in FACTS and the actions in ACTIONS. Never invent places, people, times or numbers.',
  'Quote numbers exactly as they appear in the facts (you may round to whole minutes or percent).',
  'Recommend only actions from ACTIONS, by their ref (A1, A2 ...). Never suggest anything else.',
  'Safety actions are staff tasks: say staff must do them.',
  'A place above its capacity is said exactly as in FACTS.risks: "over capacity: N of M (P%)", never as 100%.',
  'Name each figure for what it is (see FACTS.definitions): say trend or forecast as defined, fill is against set capacity.',
  'Lead with what needs the person. Never say no action is needed while ACTIONS is not empty, safety items included.',
  'Never open with the crowd being simulated: the panel header already says so.',
  'Do not say Overwatch or the AI picks individual people: fixed targeting rules choose who gets an offer (FACTS.targeting).',
  'When you mention a holdout comparison, give both group sizes and say the fans are simulated; when lift_pts is null say it is too few to say.',
  'If FACTS.engine.holding is not empty, name only its first bar (the most important) in one short clause: the planner is holding on purpose. Never repeat the hold for other bars.',
  'The second sentence says what you would do: one action from ACTIONS, or, with none, what to watch next and when. No filler such as "we continue monitoring".',
  `The summary is at most ${BRIEF_MAX_SENTENCES} short sentences and ${BRIEF_MAX_WORDS} words: what is happening, what you would do, why, one number each. Each "why" is one sentence under ${WHY_MAX_WORDS} words.`,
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
    summary: { type: 'STRING', description: 'At most 3 short sentences, at most 45 words: what is happening, what you would do, why. One number each.' },
    recommend: {
      type: 'ARRAY',
      description: 'Up to 3 actions from ACTIONS, most urgent first.',
      items: {
        type: 'OBJECT',
        properties: { ref: { type: 'STRING' }, why: { type: 'STRING', description: 'One sentence under 20 words, with one number.' } },
        required: ['ref', 'why'],
      },
    },
  },
  required: ['summary', 'recommend'],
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
  if (!r || typeof r.summary !== 'string' || !r.summary.trim() || !Array.isArray(r.recommend) || (r.watch != null && typeof r.watch !== 'string')) {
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
  // while a quest waits for approval the first sentence is ours, verbatim; the model writes the rest
  const lead = approvalLine(actions)
  let rest = r.summary.trim()
  if (lead && rest.startsWith(lead)) rest = rest.slice(lead.length).trim()
  // a loose copy of it ("Approve the quest X → Y …" in other words) is dropped too: the line is already there
  else if (lead && /^approve the quest\b/i.test(rest)) rest = rest.replace(/^[^.!?]*[.!?]\s*/, '').trim()
  const summary = lead ? `${lead} ${rest}`.trim() : rest
  if (/^\W*(tonight,?\s+)?(the\s+)?(crowd|night|numbers?|data)\b[^.]*\bsimulated/i.test(rest)) problems.push('opens with the crowd being simulated')
  if (actions.length && /no (further )?action (is )?(needed|required)|nothing to (do|approve)/i.test(summary)) problems.push('says no action is needed while actions are waiting')
  const n = wordCount(summary)
  if (n > BRIEF_MAX_WORDS + 5) problems.push(`too long: ${n} words (at most ${BRIEF_MAX_WORDS})`)
  // the approval line is ours and does not count: after it Gemini has the other two sentences
  const maxSentences = lead ? BRIEF_MAX_SENTENCES - 1 : BRIEF_MAX_SENTENCES
  const sentences = sentenceCount(rest)
  if (sentences > maxSentences) problems.push(`too long: ${sentences} sentences${lead ? ' after the approval line' : ''} (at most ${maxSentences})`)
  for (const x of recommend) if (wordCount(x.why) > WHY_MAX_WORDS + 5) problems.push(`reason too long: ${wordCount(x.why)} words`)
  const known = knownNumbers(snapshot, actions)
  const text = [summary, ...recommend.map((x) => x.why)].join(' ')
  const bad = unsupportedNumbers(text, known)
  if (bad.length) problems.push(`numbers not in the facts: ${bad.join(', ')}`)
  for (const m of text.matchAll(/\bA\d+\b/g)) if (!byRef.has(m[0])) problems.push(`unknown action ${m[0]}`)
  // the operator sees titles, not refs
  const plain = (s: string) => s.trim().replace(/\b(A\d+)\b/g, (m) => `"${byRef.get(m)?.title ?? m}"`)
  return problems.length
    ? { ok: false, problems }
    : { ok: true, value: { summary: plain(summary), recommend: recommend.map((x) => ({ ...x, why: plain(x.why) })), watch: '' } }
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
  // three sentences: what is happening, what I would do, why, with one number each
  const hold = snapshot.engine.holding[0]
  const hot = [...snapshot.queues].sort((a, b) => b.ahead_min - a.ahead_min)[0]
  const live = snapshot.quests.find((q) => q.status === 'live')
  const top = actions[0]
  const situation = snapshot.emergency
    ? 'The emergency broadcast is live.'
    : hold
      ? `${hold.place} heads for a ${hold.ahead_min} min peak and the planner is holding on purpose.`
      : hot && hot.ahead_min >= 10
        ? `${hot.place} is at ${Math.round(hot.wait_min)} min, ${AHEAD.short(Math.round(hot.ahead_min))}.`
        : 'Queues are short everywhere.'
  // lead with what needs the person: the approval line first when a quest waits, then why, then the rest
  const parts: string[] = []
  const lead = approvalLine(actions)
  const pending = actions.find((a) => a.kind === 'approve_quest' && a.expect)
  const safety = actions.find((a) => a.level === 'safety')
  if (lead && pending?.expect) {
    parts.push(lead)
    if (safety) parts.push(`Also ${safety.title.replace(/^Flag/, 'flag')}: ${safety.reason.replace(/^[^:]*?\bis /, '').replace(/\.$/, '')}.`)
    else parts.push(pending.expect.wait_cut_min ? `It should cut the ${pending.expect.from} wait by about ${pending.expect.wait_cut_min} min.` : 'It spreads the queue without filling the destination.')
    parts.push(situation)
  } else if (top) {
    parts.push(`${top.title}.`)
    const n = top.reason.match(/[^.]*\d[^.]*\./)?.[0]?.trim()
    if (n) parts.push(n)
    parts.push(situation)
  } else {
    parts.push(situation)
    if (live) parts.push(`${live.ref} is live: ${live.walked} of ${live.cap} arrived at ${live.to}.`)
    else if (hold?.limit_min != null) parts.push(`It proposes a quest when returns land under ${hold.limit_min} min.`)
    else parts.push('Nothing to approve right now.')
  }
  // three sentences can still run long: drop the situation before going over the limit
  while (parts.length > 1 && wordCount(parts.join(' ')) > BRIEF_MAX_WORDS) parts.pop()
  return {
    summary: parts.slice(0, BRIEF_MAX_SENTENCES).join(' '),
    recommend: actions.slice(0, 3).map((a) => ({ key: a.key, why: a.reason })),
    watch: '',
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
        prompt: approvalLine(actions)
          ? `${facts(snapshot, actions)}\n\nThe briefing already starts with this sentence, written for you: "${approvalLine(actions)}"\nWrite only what follows it: one or two short sentences (at most ${BRIEF_MAX_WORDS - wordCount(approvalLine(actions)!)} words) on why, with one number each, and anything else that needs staff. Do not repeat the first sentence.`
          : `${facts(snapshot, actions)}\n\nWrite the shift briefing: what is happening, what you would do (from ACTIONS) and why.`,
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
  const body = { summary: `${place} will reach a ${n} minute wait.`, recommend: [{ ref, why: 'Open the side gate now.' }] }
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
