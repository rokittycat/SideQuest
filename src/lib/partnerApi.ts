// The partner counterpart of lib/api.ts: Supabase when configured, otherwise the in-browser mock.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabasePartner } from '../backend/partnerSupabase'
import type { PartnerBackend } from '../backend/partnerTypes'
import { mockPartner } from '../mock/partner'
import { supabaseConfigured } from './supabase'

export const partner: PartnerBackend = supabaseConfigured ? supabasePartner : mockPartner

/** Loads now and then every `ms`. `failed` is true while the last call did not succeed. */
export function usePolled<T>(load: () => Promise<T>, ms: number): [T | undefined, () => void, boolean] {
  const [data, setData] = useState<T>()
  const [failed, setFailed] = useState(false)
  const loader = useRef(load)
  const refresh = useCallback(() => {
    loader.current().then(
      (d) => {
        setData(() => d)
        setFailed(false)
      },
      () => setFailed(true),
    )
  }, [])
  useEffect(() => {
    loader.current = load
  })
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, ms)
    return () => clearInterval(timer)
  }, [refresh, ms])
  return [data, refresh, failed]
}
