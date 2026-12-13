// Local mode must never reach the live Supabase project, even in a build where Supabase is configured.
// The vendored demo fans (engine/fans.ts) import lib/api and lib/partnerApi, which pick Supabase at build time;
// vite.config.ts points those two imports at liveApi.ts / livePartnerApi.ts, which follow the fan app's mode.
import { expect, it, vi } from 'vitest'

it('Local mode: the simulated crowd taps the in-browser night and calls no supabase.co', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
  vi.stubEnv('VITE_USE_MOCK', '')
  localStorage.setItem('sq:mode', 'local')
  const urls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (u: unknown) => { urls.push(String(u)); return new Response('{"message":"invalid ops passcode"}', { status: 403 }) }))
  vi.resetModules()

  expect((await import('@vendor/lib/supabase')).supabaseConfigured).toBe(true) // the build has Supabase
  const { mockBackend } = await import('@vendor/backend/mock')
  const { getState, update } = await import('@vendor/mock/store')
  const fans = await import('@vendor/engine/fans')
  await mockBackend.resetState()

  await fans.onlyRunCampaigns(0) // partner API: the campaigns of the run
  const q = getState().quests.find((x) => x.campaign_id) ?? getState().quests[0]
  const from = q?.from_entity ?? Object.keys(getState().entities)[0]
  update((d) => {
    d.quests.push({ ...(q ?? {}), quest_id: 'promo-q', campaign_id: 'promo-c', status: 'approved', from_entity: from, to_entity: from, expires_at: Date.now() + 600_000, partner: { ...(q?.partner ?? {}), promo_until: Date.now() + 600_000 } } as never)
  })
  const before = getState().audience.length
  fans.fanTaps(getState()) // lib/api: a demo fan taps at the promoted quest's source
  await vi.waitFor(() => expect(getState().audience.length).toBeGreaterThan(before))

  expect(urls.filter((u) => u.includes('supabase.co'))).toEqual([])
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
