#!/usr/bin/env node
// Applies every migration and the seed to an in-memory Postgres (PGlite), then runs the SQL tests.
// No psql, Docker or Supabase project needed.
//
//   npm run test:db                        all of supabase/tests/*.test.sql
//   npm run test:db -- supabase/tests/x.sql   only the files named
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const db = new PGlite()
const list = (dir, end) =>
  readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(end) && !f.startsWith('.')).sort().map((f) => join(ROOT, dir, f))

async function run(file) {
  // psql commands such as \echo are not SQL
  const sql = readFileSync(file, 'utf8').replace(/^\\.*$/gm, '')
  const name = relative(ROOT, file)
  try {
    await db.exec(sql)
  } catch (e) {
    const line = e.position ? sql.slice(0, Number(e.position)).split('\n').length : null
    console.error(`FAIL ${name}${line ? `:${line}` : ''} - ${e.message}${e.where ? `\n  in ${e.where}` : ''}`)
    process.exit(1)
  }
  return name
}

// the roles Supabase provides
await db.exec('create role anon nologin; create role authenticated nologin; grant usage on schema public to anon, authenticated;')
for (const file of list('supabase/migrations', '.sql')) await run(file)
await run(join(ROOT, 'supabase/seed.sql'))
const tests = process.argv.slice(2).length ? process.argv.slice(2).map((f) => resolve(f)) : list('supabase/tests', '.test.sql')
for (const file of tests) console.log(`PASS ${await run(file)}`)
