#!/usr/bin/env node
// Reset the LIVE data and the simulation on the deployed database, keeping the static venue data.
//
//   npm run db:reset            asks you to type RESET, then calls ops_reset() on your Supabase project
//   npm run db:reset -- --yes   no question (for scripts)
//
// Wiped:   taps, bands, quests, quest offers, alerts, impact history, live zone numbers, the clock
//          (back to the start of the scripted night), speed, pause and any emergency message.
// Kept:    stands/partners (entities), events, locations, zones, the scenario, safety limits, the ops passcode.
//
// Settings (environment or .env.local; never commit it):
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY   the same ones the app uses
//   OPS_PASSCODE                                the ops passcode (asked for if missing and you are at a terminal)
// Prefer the SQL editor? Run:  select reset_live_data();
import { createInterface } from 'node:readline/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(join(dirname(fileURLToPath(import.meta.url)), '..'))
for (const f of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(f)
  } catch {
    // file is optional
  }
}

const fail = (msg) => {
  console.error(msg)
  process.exit(1)
}

const url = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '')
const anon = process.env.VITE_SUPABASE_ANON_KEY
if (!url || !anon) fail('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Add them to .env.local (see .env.example).')

const rl = process.stdin.isTTY ? createInterface({ input: process.stdin, output: process.stdout }) : null
let passcode = process.env.OPS_PASSCODE
if (!passcode) {
  if (!rl) fail('Set OPS_PASSCODE (environment or .env.local).')
  passcode = (await rl.question('Ops passcode (shown as you type): ')).trim()
}

if (!process.argv.includes('--yes')) {
  if (!rl) fail('Not a terminal: pass --yes to confirm.')
  console.log(`\nThis wipes taps, bands, quests, alerts and the simulation on ${url}.`)
  console.log('Stands, events, zones, the scenario and the passcode are kept.')
  if ((await rl.question('Type RESET to continue: ')).trim() !== 'RESET') fail('Cancelled.')
}
rl?.close()

async function rpc(fn, body) {
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) {
    const msg = (() => {
      try {
        return JSON.parse(text).message
      } catch {
        return text
      }
    })()
    if (/invalid ops passcode/.test(msg)) fail('Wrong ops passcode.')
    if (/not set/.test(msg)) fail("The ops passcode is not set. In the SQL editor: select set_ops_passcode('…');")
    if (/ops_reset/.test(msg) && /does not exist|Could not find/.test(msg)) fail('ops_reset() is missing: run npm run db:setup first.')
    fail(`${fn} failed (${res.status}): ${msg}`)
  }
  return text ? JSON.parse(text) : null
}

await rpc('ops_reset', { p_passcode: passcode })
const snap = await rpc('ops_snapshot', { p_passcode: passcode, p_band_id: null })
const mm = (c) => `${String(Math.floor(c / 60) % 24).padStart(2, '0')}:${String(Math.floor(c % 60)).padStart(2, '0')}`
console.log(`\nDone. Simulation clock ${mm(snap.sim.clock)}, speed ${snap.sim.speed}×, running: ${snap.sim.running}.`)
console.log(`Live data left: ${snap.quests.length} quests, ${snap.alerts.length} alerts, ${snap.audience.length} audience dots.`)
console.log('Open /ops: the host tab picks the reset up within a second. Phones start fresh bands on their next tap.')
