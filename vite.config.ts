import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, type Plugin } from 'vite'

// Overwatch's language model, for `npm run dev` and `vite preview` only. Production does the same in
// nginx (app/deploy/overwatch-nginx.md). The key comes from GEMINI_API_KEY in the server's
// environment and never reaches the browser; without it the call answers 503 and Overwatch
// shows its template briefing.
const OVERWATCH_MODEL = process.env.OVERWATCH_MODEL || 'gemini-3.5-flash-lite'
const MAX_BODY = 32 * 1024

function overwatchProxy(): Plugin {
  const recent: number[] = []
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const reply = (status: number, body: string) => {
      res.statusCode = status
      res.setHeader('content-type', 'application/json')
      res.end(body)
    }
    if (req.method !== 'POST') return reply(405, '{"error":"POST only"}')
    const key = process.env.GEMINI_API_KEY
    if (!key) return reply(503, '{"error":"GEMINI_API_KEY is not set"}')
    const now = Date.now()
    while (recent.length && now - recent[0] > 60_000) recent.shift()
    if (recent.length >= 20) return reply(429, '{"error":"rate limited"}')
    recent.push(now)
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req) {
      size += (chunk as Buffer).length
      if (size > MAX_BODY) return reply(413, '{"error":"body too large"}')
      chunks.push(chunk as Buffer)
    }
    try {
      const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${OVERWATCH_MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: Buffer.concat(chunks),
      })
      reply(upstream.status, await upstream.text())
    } catch {
      reply(502, '{"error":"upstream not reachable"}')
    }
  }
  // a block body: a function returned from configureServer would run as a late middleware hook
  const mount = (server: { middlewares: { use: (path: string, fn: (req: IncomingMessage, res: ServerResponse) => void) => unknown } }) => {
    server.middlewares.use('/api/overwatch', (req, res) => void handle(req, res))
  }
  return { name: 'overwatch-proxy', configureServer: mount, configurePreviewServer: mount }
}

// https://vite.dev/config/
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), tailwindcss(), overwatchProxy()],
  // Only this app's page: app/ and map/ have their own, with path aliases this config does not know.
  optimizeDeps: { entries: ['index.html'] },
  // the sim host bundle (dist-host) needs no favicon or map files
  build: { copyPublicDir: !isSsrBuild },
}))
