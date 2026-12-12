import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const supabaseConfigured =
  Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY) &&
  import.meta.env.VITE_USE_MOCK !== '1'

// sessionStorage key for the ops passcode, shared by the game and partner adapters
export const PASSCODE_KEY = 'questline:ops-passcode'

let client: SupabaseClient | null = null

// The anon key is public by design: Row Level Security decides what it may do (see supabase/migrations/0003).
export function getSupabase(): SupabaseClient {
  if (!client) {
    client = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 10 } },
    })
  }
  return client
}
