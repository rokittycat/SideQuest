#!/usr/bin/env node
// One entry point for the database. Wraps the Supabase CLI (run through npx, nothing to install).
//
//   npm run db:generate   rebuild supabase/seed.sql + src/data/* + public/site-map.json from nibiru-data/
//   npm run db:setup      first time: link the hosted project, apply migrations, load the seed
//   npm run db:update     after changing demo-data/: regenerate and push
//   npm run db:test       run the SQL safety tests (needs psql and TEST_DB_URL, ideally a scratch database)
//
// Settings come from the environment or .env.local (never commit it):
//   SUPABASE_PROJECT_REF   the 20-letter id in your project URL (https://<ref>.supabase.co)
//   SUPABASE_DB_PASSWORD   the database password chosen when the project was created
//   SUPABASE_ACCESS_TOKEN  optional: from https://supabase.com/dashboard/account/tokens, or run `npx supabase login` once
import { spawnSync } from 'node:child_process'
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

const run = (cmd, args, opts = {}) => {
  console.log(`\n$ ${cmd} ${args.join(' ')}`)
  const r = spawnSync(cmd, args, { stdio: 'inherit', cwd: ROOT, env: process.env, ...opts })
  if (r.status !== 0) {
    console.error(`\nFailed: ${cmd} ${args.join(' ')}`)
    process.exit(r.status ?? 1)
  }
}
const supabase = (...args) => run('npx', ['--yes', 'supabase@latest', ...args])
const generate = () => run('node', ['scripts/generate-data.mjs'])

function requireEnv(...names) {
  const missing = names.filter((n) => !process.env[n])
  if (missing.length) {
    console.error(`Missing ${missing.join(', ')}. Add it to .env.local (see .env.example).`)
    process.exit(1)
  }
}

const cmd = process.argv[2]
switch (cmd) {
  case 'generate':
    generate()
    break
  case 'setup': {
    requireEnv('SUPABASE_PROJECT_REF', 'SUPABASE_DB_PASSWORD')
    generate()
    supabase('link', '--project-ref', process.env.SUPABASE_PROJECT_REF)
    supabase('db', 'push', '--remote', '--include-seed')
    console.log(`
Database is ready. Next:
  1. In the Supabase SQL editor, set the ops passcode (there is no default; it is never stored in the repo):
       select set_ops_passcode('your-passcode');
  2. Put the project URL and anon key in .env.local and in Vercel (Project Settings > Environment Variables):
       VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
  3. Run the app (npm run dev), open /ops, enter the passcode.`)
    break
  }
  case 'update':
    requireEnv('SUPABASE_PROJECT_REF', 'SUPABASE_DB_PASSWORD')
    generate()
    supabase('db', 'push', '--remote')
    // `db push --include-seed` skips a seed it has loaded before, even after the file changed.
    supabase('db', 'query', '--remote', '--file', 'supabase/seed.sql')
    console.log('\nReference data synced. Taps, bands and quests were not touched. Press Reset on /ops.')
    break
  case 'test':
    requireEnv('TEST_DB_URL')
    for (const file of ['questline', 'partner']) {
      run('psql', [process.env.TEST_DB_URL, '-v', 'ON_ERROR_STOP=1', '-f', `supabase/tests/${file}.test.sql`])
    }
    break
  default:
    console.log('Usage: node scripts/db.mjs <generate|setup|update|test>')
    process.exit(cmd ? 1 : 0)
}
