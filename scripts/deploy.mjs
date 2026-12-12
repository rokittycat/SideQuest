#!/usr/bin/env node
// Deploy QUESTLINE to Vercel. Wraps the Vercel CLI (run through npx, nothing to install).
//
//   npm run deploy:setup     once: log in check, link/create the Vercel project, push the env vars
//   npm run deploy:env       re-push the Supabase variables and the host secrets after changing them
//   npm run deploy:preview   deploy a preview (not the public address)
//   npm run deploy           deploy to production, then smoke-test the live site
//   npm run deploy:check     only run the pre-flight checks and a local build
//
// Settings come from the environment or .env.local (never commit it):
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY   required: the app talks to your Supabase project
//   VERCEL_TOKEN        optional: for CI or no browser login (otherwise run `npx vercel login` once)
//   VERCEL_PROJECT      optional: name of an existing Vercel project to link (default: create "questline")
//   VERCEL_SCOPE        optional: team slug, if the project lives in a team
// Pass --mock to deploy the in-browser mock instead of Supabase (single browser only, for a UI-only preview).
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(ROOT)
for (const f of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(f)
  } catch {
    // file is optional
  }
}

const args = process.argv.slice(2)
const cmd = args.find((a) => !a.startsWith('--')) ?? 'prod'
const useMock = args.includes('--mock')
const ENV_VARS = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']
// server only, for api/host.js: no VITE_ prefix, so they never reach the browser
const SECRET_VARS = ['OPS_PASSCODE', 'HOST_SECRET']
const scopeArgs = process.env.VERCEL_SCOPE ? ['--scope', process.env.VERCEL_SCOPE] : []

const fail = (msg) => {
  console.error(`\n${msg}`)
  process.exit(1)
}
const step = (msg) => console.log(`\n▸ ${msg}`)

// The token is read from the VERCEL_TOKEN environment variable by the CLI itself, never put on the command line.
function vercel(cliArgs, { input, capture = false } = {}) {
  console.log(`$ vercel ${cliArgs.join(' ')}`)
  const r = spawnSync('npx', ['--yes', 'vercel@latest', ...cliArgs, ...scopeArgs], {
    cwd: ROOT,
    env: process.env,
    input,
    encoding: 'utf8',
    stdio: [input === undefined ? 'inherit' : 'pipe', capture ? 'pipe' : 'inherit', 'inherit'],
  })
  if (r.status !== 0) {
    const hint = cliArgs[0] === 'whoami' ? '\nNot logged in? Run `npx vercel login` once, or set VERCEL_TOKEN.' : ''
    fail(`vercel ${cliArgs[0]} failed.${hint}`)
  }
  return capture ? (r.stdout ?? '').trim() : ''
}

function preflight() {
  step('Pre-flight checks')
  if (!useMock) {
    const missing = ENV_VARS.filter((n) => !process.env[n])
    if (missing.length) {
      fail(
        `Missing ${missing.join(', ')}.\nWithout them the site would silently run on the in-browser mock.\n` +
          'Add them to .env.local (see .env.example), or pass --mock on purpose.',
      )
    }
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(process.env.VITE_SUPABASE_URL)) {
      console.warn('  ! VITE_SUPABASE_URL does not look like https://<ref>.supabase.co')
    }
  }
  for (const f of ['public/site-map.json', 'src/data/entities.json', 'src/data/scenario.json', 'vercel.json']) {
    if (!existsSync(join(ROOT, f))) fail(`${f} is missing. Run: npm run db:generate`)
  }
  step('Local build (same command Vercel runs)')
  const env = { ...process.env }
  if (useMock) {
    delete env.VITE_SUPABASE_URL
    delete env.VITE_SUPABASE_ANON_KEY
  }
  const r = spawnSync('npm', ['run', 'build'], { cwd: ROOT, env, stdio: 'inherit' })
  if (r.status !== 0) fail('The build failed. Fix it before deploying.')
}

function pushEnv() {
  if (useMock) return console.log('\n--mock: not pushing Supabase variables.')
  step('Pushing environment variables to Vercel (production and preview)')
  for (const name of ENV_VARS) {
    // The value goes in through stdin, not the command line.
    vercel(['env', 'add', name, '--environment', 'production,preview', '--force', '--no-sensitive'], {
      input: `${process.env[name]}\n`,
    })
  }
  for (const name of SECRET_VARS) {
    if (!process.env[name]) console.warn(`  ! ${name} is not set: the sim host will not run on Vercel`)
    else vercel(['env', 'add', name, '--environment', 'production,preview', '--force', '--sensitive'], { input: `${process.env[name]}\n` })
  }
}

async function smokeTest(url) {
  step(`Smoke test ${url}`)
  for (const path of ['/tap', '/site-map.json']) {
    try {
      const res = await fetch(url + path)
      console.log(`  ${res.ok ? '✓' : '✗'} ${path} → ${res.status}`)
      if (res.status === 401) {
        console.log('    This deployment is behind Vercel Authentication (normal for previews).')
        console.log('    Production is public once you attach the production domain, or turn protection off in Project Settings > Deployment Protection.')
      }
    } catch (e) {
      console.log(`  ✗ ${path} → ${e.message}`)
    }
  }
}

function deploy(prod) {
  preflight()
  if (!existsSync(join(ROOT, '.vercel', 'project.json'))) fail('Not linked to a Vercel project yet. Run: npm run deploy:setup')
  step(prod ? 'Deploying to production' : 'Deploying a preview')
  const url = vercel(['deploy', '--yes', ...(prod ? ['--prod'] : [])], { capture: true }).split('\n').pop()
  console.log(`\nDeployed: ${url}`)
  return url
}

switch (cmd) {
  case 'check':
    preflight()
    console.log('\nPre-flight checks passed.')
    break
  case 'setup': {
    preflight()
    step('Checking the Vercel login')
    vercel(['whoami'])
    step('Linking the Vercel project')
    vercel(['link', '--yes', ...(process.env.VERCEL_PROJECT ? ['--project', process.env.VERCEL_PROJECT] : [])])
    pushEnv()
    console.log('\nSetup done. Deploy with: npm run deploy')
    break
  }
  case 'env':
    if (!existsSync(join(ROOT, '.vercel', 'project.json'))) fail('Not linked yet. Run: npm run deploy:setup')
    pushEnv()
    console.log('\nVariables updated. They apply to the next deployment: run npm run deploy.')
    break
  case 'preview': {
    const url = deploy(false)
    await smokeTest(url)
    break
  }
  case 'prod': {
    const url = deploy(true)
    await smokeTest(url)
    console.log(`\nOpen:\n  ${url}/tap   phones\n  ${url}/ops   control room (runs the simulation)\n  ${url}/led   projector (shows the join QR code)`)
    break
  }
  default:
    fail('Usage: node scripts/deploy.mjs <setup|env|preview|prod|check> [--mock]')
}
