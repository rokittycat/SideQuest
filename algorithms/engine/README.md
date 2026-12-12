# algorithms/engine: quest planner v2 (TypeScript)

A drop-in replacement for `propose()` in `src/engine/engine.ts`. It is a port of `V2Policy` from `algorithms/sim/policy.py`, which is the version tuned in the simulator. Nothing in `src/` has been changed: wiring it in is one small edit (below), to be done by whoever owns the engine.

| File | What |
|---|---|
| `planner.ts` | Pure core: `plan(obs, openQuests, profile, memory, params)`. No React, Supabase or `src/` imports |
| `profiles.ts` | `nibiru` (the app's demo night) and `beach-please` (worst case: ~100k at the Main Stage when Future ends) |
| `tuned.ts` | Parameters chosen by `algorithms/sim/tune.py` |
| `adapter.ts` | `LiveState` → planner → engine.ts `Proposal[]` + quests to close; writes the forecast and flag for bars into the draft |
| `parity.test.ts` | Replays decisions recorded from the Python policy (`data/parity-fixtures.json`) and diffs them |

## Verified

- **Parity with the tuned Python policy:** 320 minute-steps across both events, 0 mismatches. Flags, quests closed, and quests created (destination, kind, reward, cap, window) all match exactly. Run: `npx tsx algorithms/engine/parity.test.ts`. The fixtures are recorded with the tuned parameters in `tuned.ts` and the walk matrix that has the 2026 SW Main Stage. Last checked with Node 24 (type stripping), not `tsc`.
- **Syntax:** all files parse (Node 24 type stripping).
- **Not verified here:** `tsc` type-checking against `src/` (no `node_modules` on this machine). Run `npm run build` after wiring it in.

## Wiring (mock mode: `src/mock/simulation.ts`)

```ts
import { createV2State, proposeV2, registerCreated } from '../../algorithms/engine/adapter'
const v2 = createV2State('nibiru')            // or 'beach-please'

// in step(), replace:  const { proposals, alerts } = propose(d, now)
const { proposals, alerts, close } = proposeV2(d, now, v2)
for (const c of close) {
  const q = d.quests.find((x) => x.quest_id === c.quest_id)
  if (q) closeQuest(d, q, 'closed_by_ops', c.reason)
}
// ...after creating each quest from a proposal:
registerCreated(v2, quest.quest_id, quest.from_zone, quest.to_zone, d.sim.clock)
```

Supabase mode (`src/backend/supabase.ts`) is the same, with `rpc('ops_close_quest', …)` for each `close` entry. `tsconfig.app.json` only `include`s `src`, but Vite and `tsc` follow imports, so importing from `../../algorithms/engine` works. Moving the folder under `src/` is a one-line change if preferred.

## What changes on screen

- **Quests are small and frequent, not one 600-person quest.** For example, "move 24 people → Beer Garden, 10 lei, low risk". At or below `auto_low` people a quest auto-approves (the plan's low tier). Bigger ones still need the one click on `/ops`.
- **Two kinds of quest.** *Substitute* ("Skip the queue: Beer Garden is 3 min away") and *come back later* ("go to Hype Play, the bar will be quieter when you're back"). The forecast decides which. Rewards come from {0, 5, 10, 15} lei, and 0 means information only.
- **Quests close themselves** when the queue is back to normal or a clearly better destination appears.
- **The bars' `forecast_wait_10` and `flag` come from the planner** (peak forecast within 10 min, with hysteresis), not the script.

## Contract gaps found while porting (worth fixing after the demo)

1. **Quest life is global** (`game_config.quest_duration_s = 600`). The planner wants short quests (a few minutes), so the adapter closes them itself through `ops_close_quest`. A per-quest `expires_at` in `sim_write_state` proposals would be cleaner.
2. **No offer pacing in `tap()`.** It offers to every eligible tap until the cap. The planner compensates with small caps and short lives. A `max_offers_per_min` column would let it pace properly.
3. **The quest-triggering reader must sit at the queue entrance.** A POS tap comes after the wait (see `../04-sensing-and-forecasting.md`).
4. **`nibiru-arena` capacity is 1,500 in `supabase/zones.config.json`; the official figure is 30,000.**
5. **The confidence shown on `/ops`** is still a margin-over-threshold ramp. The proper version is the share of a forecast ensemble crossing `T_on` (doc 04).
