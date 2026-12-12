// Vercel function: hosts the simulation while it runs. Supabase Cron calls it (supabase/host-cron.sql).
const NEEDED = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'OPS_PASSCODE', 'HOST_SECRET']

export default async function handler(req, res) {
  const missing = NEEDED.filter((n) => !process.env[n])
  if (missing.length) return res.status(500).json({ error: `missing ${missing.join(', ')}` })
  if (req.method !== 'POST' || req.headers['x-host-secret'] !== process.env.HOST_SECRET) {
    return res.status(401).json({ error: 'unauthorized' })
  }
  // built by `npm run host:build`: src/ uses imports plain Node cannot load
  const { runHost } = await import('../dist-host/host.js')
  return res.status(200).json({ result: await runHost(process.env, 280_000) })
}
