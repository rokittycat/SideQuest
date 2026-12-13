# The demo director: one tab runs the night

In mock mode (no Supabase, and the fan app's Local mode), the demo's state lives in `localStorage` on one origin, shared by every open tab.

Two tabs that both read, change and write the same key overwrite each other. Chrome syncs `localStorage` between tabs late. So exactly one tab writes: the **demo director**.

## How it works

- **Election.** Every screen calls `demo.join()` once (`src/main.tsx`; the fan app's `LocalHost`). That requests the Web Lock `questline-director-v1`.
  - The tab that holds the lock is the director.
  - The others wait in the lock's queue. When the director's tab closes, the browser hands the lock to the next tab at once.
  - There are no heartbeats and no leases to go stale.
- **Commands.** Every write is a command:
  - taps, accepts and declines, ops approvals and closures, the emergency message;
  - every partner call;
  - START and STOP, speed, pace, Hold, Skip, Restart and Reset.

  A follower tab posts it on the BroadcastChannel `questline-rpc-v1`. The director runs it and replies. Screens don't notice: `lib/api.ts` and `lib/partnerApi.ts` return the same promises as before.
- **Reads.** Followers read the state from `localStorage`. They re-read it whenever the director says it changed.
- **The night.** Only the director runs it (`src/mock/night.ts`), from a worker-driven tick so it keeps time when the tab is hidden. It does what `/admin` and `/ops` used to do:
  - advances the scripted crowd;
  - works out the numbers and decides quests;
  - runs the partner tick;
  - makes the demo fans tap;
  - switches the run's campaigns.
- **Loop.** After the last festival minute the night shows its end for 5 s, then starts again at the first minute.
  - Kept: profiles, consent, campaigns, the tap log (so a late replay is still recognised) and each real fan's earned rewards.
  - Cleared: quests, the demo fans' offers, alerts, history and impact.
- **Fallback.** Without `navigator.locks` every tab works alone, as before, so keep a single tab open:
  - a page on `http://` at a LAN address is not a secure context, so it has no locks;
  - tests run outside a browser.

Supabase mode doesn't use any of this: there, `/admin` feeds the night, and the host runs on the server or in an `/ops` tab.

## Driving the demo from a static page (`/demo/`)

Same origin, plain JavaScript, no bundle needed:

```js
const ch = new BroadcastChannel('questline-rpc-v1')
const send = (name, ...args) => ch.postMessage({ kind: 'req', id: crypto.randomUUID(), name, args })
ch.onmessage = (e) => {
  if (e.data.kind === 'status') render(e.data) // about once a second, from the director
  if (e.data.kind === 'res') console.log(e.data) // { kind:'res', id, ok, value | error }
}
send('demo.setPace', 0.5)
```

| Command | Args | What it does |
| --- | --- | --- |
| `demo.start` | | Runs the night, or continues it |
| `demo.stop` | | Stops it |
| `demo.setPace` | `0.5` or `1` (anything in (0, 1]) | Presenter pace, a share of 1×. The default is 0.5 |
| `demo.setSpeed` | `1` or `10` | Fast-forward, multiplied with the pace |
| `demo.hold` | `true` / `false` | Freezes the festival clock and the scripted crowd. Taps, approvals and offers keep working |
| `demo.skip` | none, or minutes | Without minutes: runs fast to the engine's next crowd quest (proposed or approved), at most to the end of the night. With minutes: that many festival minutes. Releases Hold and starts the night if needed |
| `demo.restart` | | Back to the first minute, running. Keeps profiles, consent and earned rewards |
| `demo.reset` | | Wipes everything (as `/admin` Reset does) and starts a clean night that runs. A first visit, or storage cleared while the demo runs, does the same by itself |
| `demo.status` | | Replies with the status object |

The status object (also broadcast as `{ kind: 'status', ... }`):

```
{ clock, start_clock, end_clock, running, held, pace, speed, night, director, skipping }
```

- `clock`: festival minutes since midnight.
- `night`: counts the loops, from 1.
- `director`: for example `director:/ops`.

**The end of the night.** Once a presenter drives a night (a pace, Hold, Skip, Restart, Reset or an ops approval), it stops on its last minute at the end: held, `status().over` is true, and the quest on screen stays. Restart night (`demo.restart`) is explicit, and Skip at the end does nothing. A night nobody drives (a judge who only opens a screen) still starts again by itself after 5 s.

To retry a command, send it again with the **same** `id`. The director remembers each id for 60 s and answers a repeat with the first result instead of running the command again, so a director that was only slow (a busy machine) never runs a command twice. A new director after a handover does not have that memory.

If nothing replies within about 3 s, no SideQuest tab is open to lead. Every Questline screen (`/ops`, `/led`, `/admin`, `/partner`, `/tap`, `/profile`) and the fan app at `/nibiru/` can lead, so a page that embeds any of them in an iframe has a director.

## For the fan app (Local mode)

The fan app is one more candidate tab:

- call `backend.demo?.join()` once;
- stop calling `feedTick` and `hostTick` itself;
- read state with `getState()` and send calls through `backend` as before.

`feedTick` and `hostTick` stay on the backend for tests that step the night by hand.
