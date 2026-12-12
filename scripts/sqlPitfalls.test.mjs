// Run: node --test scripts/sqlPitfalls.test.mjs
// Catches, without a database, the two plpgsql mistakes that have broken migrations here before.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { sqlPitfalls } from './lib/sqlPitfalls.mjs'

const fn = (declare, body) =>
  `create function f() returns void language plpgsql as $$\ndeclare ${declare}\nbegin\n${body}\nend $$;`

test('a case expression in an if condition needs parentheses', () => {
  const bad = fn('n int;', "if n > case when n = 1 then 2 else 3 end then n := 0; end if;")
  assert.match(sqlPitfalls(bad).join(), /case.*parentheses/)
  const good = fn('n int;', "if n > (case when n = 1 then 2 else 3 end) then n := 0; end if;")
  assert.deepEqual(sqlPitfalls(good), [])
})

test('a table alias must not reuse a variable name', () => {
  for (const sql of ['select c.id into n from campaigns c;', 'update quests q set x = 1;', 'select 1 from a join quests as q on true;']) {
    assert.match(sqlPitfalls(fn('c campaigns; q quests; n int;', sql)).join(), /alias/, sql)
  }
  assert.deepEqual(sqlPitfalls(fn('c campaigns; n int;', 'select k.id into n from campaigns k; for c in select * from campaigns loop end loop;')), [])
})

test('the migrations and SQL tests are clean', () => {
  for (const dir of ['supabase/migrations', 'supabase/tests']) {
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql') && !x.startsWith('.'))) {
      assert.deepEqual(sqlPitfalls(readFileSync(`${dir}/${f}`, 'utf8')), [], `${dir}/${f}`)
    }
  }
})
