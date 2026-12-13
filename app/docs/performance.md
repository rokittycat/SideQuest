# Map performance (fan app)

Measured on 2026-12-12 with a production build (unminified so that function names show), headless Chrome at 390 × 844 with the CPU throttled 4×, in Local mode. For each scenario the harness records long tasks, frame gaps and a CPU profile: idle, pan, pinch, opening a sheet, directions, a walk, and panning while walking. Other chats were building and testing on the same machine, so the whole-scenario totals are noisy. The per-function numbers below come from the CPU profiles.

## Fixed in the app

| What | Before | After |
| --- | --- | --- |
| Walking dot: `localStorage` writes (`sq:pos`) | every frame (626 in 10 s of walking) | about 1 a second, plus the end point |
| Walking dot: React renders per frame | dot, capsule, river layer, quest arrival | none (the dot's transform comes from a store subscription; the others subscribe to the one value they show) |
| Crowd heat field | 451 × 438 = 197,538 cells over the whole walk grid (town included); the mask was rebuilt every second by scanning 788k grid cells | about 208 × 177 ≈ 36,800 cells (the site plus 60 m, faded to 0 over the outer 40 m); mask built once per edition |
| Heat functions (crowd fill, `fieldToCanvas`, mask), idle | 45 ms CPU per second | 9 ms per second |
| Same, while walking | 28 ms per second | 3 ms per second |

The heat looks the same before and after, at the opening view, on the Main Stage and at the site edge. Nothing outside the cropped box had heat: the camping, bus stop, parking and station places have no crowd profile.

Code: `src/map/usePosition.ts` (`watch`, `usePositionValue`), `MeDot.tsx`, `heatField.ts`, `useCrowd.ts`. `routing.ts` reads the crowd at the field's own origin.

## Fixed in the renderer (MapRework, d52bc62)

Before d52bc62, panning ran at about 3 fps under 4× throttle (median frame 340 ms). The pin overlay called `project()` once per pin, `project()` read `clientWidth` and `clientHeight` each time, and pins were written between those reads, so every pin forced a layout on every pointer move. MapRework now caches the size and batches input to one update per frame. `project` no longer appears in the profile.

## Local demo host (Application, re-vendored at Alexa's 4415803)

Idle in Local mode, CPU throttled 4x, main-thread task time per second over 10 s, and the demo state in localStorage:

| | Before (vendored 8690638, ticking every 1000 ms) | After |
| --- | --- | --- |
| At 0:30 | 671 ms/s; state 108 KB + 77 KB; 36 offers | 151 ms/s; 107 KB + 75 KB; 0 offers |
| At 3:00 | 1000 ms/s (saturated); 286 KB + 111 KB; 77 offers | 573 ms/s; 255 KB + 125 KB; 0 offers |

What changed: Alexa's new layer no longer runs the simulated fans' offers in Local (the feed's fans tap
instead), so the offers list stays empty; `LocalHost.tsx` ticks once a second instead of her 500 ms and not
while the tab is hidden. (Since 13 Dec the demo director runs the night in one tab for the whole site, so the app no
longer ticks it; these numbers are from before that change.) What still grows is her quest list (closed quests stay in the state, 112 at 0:30 and
271 at 3:00), and every tick still serializes the whole state. It stops growing when the night ends
(30 festival minutes, about 4 real minutes at 1x in Local). Pruning it would change what `/ops` shows, so
it's Alexa's call (keep closed quests in memory only, or persist every few seconds).

## Still open

- **Local demo host**: see above; the remaining growth is in the vendored mock. (Earlier note:) Alexa's vendored mock, run every 1000 ms by `src/live/LocalHost.tsx`, was the largest cost in Local mode, which is the public default. Every tick it parses and stringifies the whole demo state through `localStorage` and runs the campaign logic (`launchOrPause`, `arrivals`). Its cost grows as the demo runs: about 1.5 minutes in, it took 4 s of CPU during a 3 s gesture. The vendored code stays unchanged. A fix would go in `LocalHost.tsx`, for example a slower tick or pausing when the tab is hidden, and that's the Application chat's call.
- **The renderer's per-frame `draw`** (map2d) reads `container.clientWidth` every frame, which forces a layout when the DOM is dirty. A `ResizeObserver` could cache the size. That's MapRework's call.
