// Run: node --test scripts/dbUpdate.test.mjs
// `db push --include-seed` skips a seed it has loaded before, even after the file changed, so
// db:update must run the seed itself. The Supabase CLI is replaced by a stub that records its calls.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'

test('db:update pushes migrations and then runs the seed', { skip: process.platform === 'win32' }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'stub-'))
  const log = join(bin, 'calls.log')
  writeFileSync(join(bin, 'npx'), `#!/bin/sh\necho "$@" >> "${log}"\n`)
  chmodSync(join(bin, 'npx'), 0o755)
  const r = spawnSync(process.execPath, ['scripts/db.mjs', 'update'], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, SUPABASE_PROJECT_REF: 'x', SUPABASE_DB_PASSWORD: 'x' },
  })
  assert.equal(r.status, 0, r.stderr)
  const calls = readFileSync(log, 'utf8').trim().split('\n')
  const push = calls.findIndex((c) => c.includes('db push'))
  const seed = calls.findIndex((c) => c.includes('db query') && c.includes('--file supabase/seed.sql') && c.includes('--remote'))
  assert.ok(push >= 0 && seed > push, calls.join('\n'))
})
