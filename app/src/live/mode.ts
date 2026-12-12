// Live (Alexa's Supabase project) or Local (her in-browser mock, this tab is sim host).
import { useSyncExternalStore } from 'react'
import { mockBackend } from '@vendor/backend/mock'
import { supabaseBackend } from '@vendor/backend/supabase'
import { supabaseConfigured } from '@vendor/lib/supabase'
import type { Backend } from '@vendor/backend/types'

export type Mode = 'live' | 'local'
const MODE_KEY = 'sq:mode'

export function getMode(): Mode {
  const fromUrl = new URLSearchParams(location.search).get('mode')
  if (fromUrl === 'live' || fromUrl === 'local') localStorage.setItem(MODE_KEY, fromUrl)
  const saved = localStorage.getItem(MODE_KEY)
  if (saved === 'local') return 'local'
  if (saved === 'live' && supabaseConfigured) return 'live'
  // The public demo build opens in Local, where it shares the in-browser festival with the Ops page.
  if (import.meta.env.VITE_DEFAULT_MODE === 'local') return 'local'
  return supabaseConfigured ? 'live' : 'local'
}

export function setMode(m: Mode) {
  localStorage.setItem(MODE_KEY, m)
  location.reload()
}

export const mode: Mode = getMode()
export const backend: Backend = mode === 'live' ? supabaseBackend : mockBackend

// The demo panel's Offline switch: the app behaves as if it had no network.
let demoOffline = sessionStorage.getItem('sq:offline') === '1'
const listeners = new Set<() => void>()
function subscribe(l: () => void) {
  listeners.add(l)
  window.addEventListener('online', l)
  window.addEventListener('offline', l)
  return () => {
    listeners.delete(l)
    window.removeEventListener('online', l)
    window.removeEventListener('offline', l)
  }
}
export function setDemoOffline(v: boolean) {
  demoOffline = v
  sessionStorage.setItem('sq:offline', v ? '1' : '0')
  listeners.forEach((l) => l())
}
export function useDemoOffline(): [boolean, (v: boolean) => void] {
  return [useSyncExternalStore(subscribe, () => demoOffline), setDemoOffline]
}
/** Online for the app's purposes: the browser is online and the demo switch is off. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine && !demoOffline)
}
