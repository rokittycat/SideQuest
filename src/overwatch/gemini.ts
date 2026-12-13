// The only way Overwatch reaches the language model: POST /api/overwatch on the same origin.
// The server (nginx in production, the Vite dev server locally) adds the API key and forwards the
// body to Gemini's generateContent. The key never reaches the browser.

export const ENDPOINT = '/api/overwatch'
export const TIMEOUT_MS = 6000

export type ModelFailure = 'timeout' | 'unavailable' | 'rate_limited' | 'error' | 'invalid'

export class ModelError extends Error {
  readonly reason: ModelFailure
  constructor(reason: ModelFailure, detail = '') {
    super(detail || reason)
    this.reason = reason
  }
}

export interface ModelRequest {
  system: string
  prompt: string
  schema: object
  maxTokens?: number
}

/** Calls the model and returns its JSON reply, parsed. Throws ModelError on anything else. */
export async function callModel(req: ModelRequest, opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<unknown> {
  const doFetch = opts.fetchImpl ?? fetch
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? TIMEOUT_MS)
  let res: Response
  try {
    res = await doFetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      signal: ctrl.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: req.maxTokens ?? 700,
          responseMimeType: 'application/json',
          responseSchema: req.schema,
        },
      }),
    })
  } catch (e) {
    clearTimeout(timer)
    throw new ModelError(ctrl.signal.aborted ? 'timeout' : 'unavailable', String(e))
  }
  // the timer keeps running through the body read: a reply that stalls half-way is cut too
  if (!res.ok) clearTimeout(timer)
  if (res.status === 429) throw new ModelError('rate_limited')
  if (res.status === 503 || res.status === 404 || res.status === 502) throw new ModelError('unavailable', `HTTP ${res.status}`)
  if (!res.ok) throw new ModelError('error', `HTTP ${res.status}`)
  let text: string | undefined
  try {
    const stalled = new Promise<never>((_, reject) => ctrl.signal.addEventListener('abort', () => reject(new Error('aborted'))))
    const body = (await Promise.race([res.json(), stalled])) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('')
    return JSON.parse(text ?? '')
  } catch {
    throw new ModelError(ctrl.signal.aborted ? 'timeout' : 'invalid', ctrl.signal.aborted ? 'reply stalled' : 'reply is not JSON')
  } finally {
    clearTimeout(timer)
  }
}

export const FAILURE_TEXT: Record<ModelFailure, string> = {
  timeout: 'the model took longer than the time allowed',
  unavailable: 'the model is not reachable',
  rate_limited: 'the model is rate-limited',
  error: 'the model returned an error',
  invalid: 'the reply did not pass the checks',
}
