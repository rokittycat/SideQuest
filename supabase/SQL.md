# Writing SQL for this database

## Before you call a migration done

1. Write the test in `supabase/tests/` first and watch it fail.
2. `npm run test:db` applies every migration and the seed to an in-memory Postgres and runs the tests.
3. `npm test` checks all SQL for the first two mistakes below.
4. Read the output before committing. Do not chain `git commit` after a command without checking it passed.

## Mistakes that have happened here

| Mistake | Symptom | Do this instead |
| --- | --- | --- |
| `if x > case ... then ... end then` | `syntax error at end of input`: the `if` ends at the first `then` | Put the `case` in parentheses |
| A table alias with the same name as a variable (`declare c campaigns;` then `from campaigns c`) | `column reference "c.id" is ambiguous`, only when the line runs | Use another alias, such as `k` |
| Joining text to `jsonb` with `\|\|` in an assert message | `invalid input syntax for type json` | `format('...: %s', value)` |
| A test that assumes data a reset or the seed has changed | A failing assert far from the cause | Set up what the test needs inside the test |
| `delete` or `update` with no `where` in a function the app calls | `DELETE requires a WHERE clause`, only on real Supabase: the in-memory database allows it | Write `where true` |
| A new function left callable by the browser | Anyone with the public key can call it | `revoke execute ... from public, anon, authenticated`, then grant only what the app calls |

## Redefining a function

Never edit a migration that may be applied; add a new one. Copy the **latest** definition (search migrations from newest to oldest), not the first one, and change only what you need.
