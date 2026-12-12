# Checkpoint walkthrough (NIBIRU fan app)

About 1 to 2 minutes on the iPhone, opened from the Home Screen. Rehearsed automatically
(headless Chrome, iPhone size): about 55 s of taps end to end, no errors. Add talking time on top.

## Where

**https://sidequest.davidpetrea.ro/nibiru/**. On the iPhone: open it in Safari, Share, Add to Home Screen,
then always open it from the Home Screen icon. After a new deploy, open and close the installed app
twice so it picks up the new build (the first launch still shows the previous one).

## Which mode

- **Local** unless Alexa's sim is running on her `/ops` tab. Local runs her in-browser engine on
  the phone itself, so it works with no network at all.
- Live is only worth it if `/ops` is open and the sim is running. The top bar says
  "Live · paused" when it isn't: then switch to Local.
- To switch: tap the chip at the top right ("Local · demo" / "Live"), then Mode.

## Before going on (1 minute, not shown)

1. Open the app from the Home Screen. Tap the top-right chip to open **Demo**.
2. **Reset**. Then **10×**.
3. Watch Ursus Beer Station (bottom-left of the site). When its pin gets the red **Packed**
   mark (a few seconds), tap **1×**.
4. Tap **Approve proposed quest** (it names "Side quest: Aryo Gaming"). Close the panel.
5. Make sure **Offline** is off.
6. For a **partner** mission (a free item) the wristband must be linked with partner offers on:
   use the first-run "Link your wristband" sheet (adult, partner offers on).

The status can drift between Packed and Busy at 1×. Either is fine for the story: it is busy, there's a wait.

## The walkthrough

1. **The map.** "Every place has a live status: word, shape and colour. Free, Busy, Packed.
   The heat is the simulated crowd."
2. Tap **Ursus Beer Station**. The sheet shows the status and "~9 min wait".
   "It's busy. The app already knows a better option." Point at **Better option: BAR 09 · Free · 1 min walk**.
3. Tap **Go**. The river flows to BAR 09 around the crowd. "Walking directions that avoid the crowd."
4. Tap the Ursus Beer Station pin again. **Hold "Tap wristband here"** (the ring fills).
   The **mission card** slides up: the queue here against the queue there, and the walk.
   "The festival moves people from where it's packed to where there's room. Partners pay for it with
   something real: a free sample, merch, a ride pass or the fast lane."
5. **Start mission.** The river goes to the mission place; the capsule under the top bar counts down.
6. **Walk me there.** The dot walks the river ("Walking · 1 min", **Skip** if short on time).
7. On arrival it **checks in by itself** → **MISSION PASSED** (with "~N min saved"), then the reward
   screen: "Show this screen at {place}", with a live clock so staff know it isn't a screenshot. Tap **Done**.
   The **Missions** tab now lists it under Done.
8. **Offline.** Top-right chip → **Offline** on → close. Tap Ursus, hold to tap:
   "Saved on your phone" and the chip says **Offline · 1 waiting to sync**.
   "A festival field has no signal. Taps are never lost."
9. Chip → Offline off. Within a few seconds the chip goes back to "Local · demo" and the tap's reply
   arrives. Done.

In Live mode, use airplane mode instead of the Offline switch in step 8.

## If something goes wrong

- A mission card doesn't come in step 4: open Demo, **Approve** again (a new quest may be proposed), tap again.
  Or Demo → **Try a mission**: it runs the festival fast until a partner mission is live at a real queue,
  puts your dot there and taps (up to 45 s).
- A second offer within 30 s (3 min in Live) doesn't pop up by design: it waits in the Missions tab.
- Tapped too fast: "Too many taps. Wait a few seconds." Wait 10 s.
- Anything stuck: Demo → **Reset**, then redo "Before going on" (1 minute).
- Phone dead: the same URL in Chrome on the Note 20. Last resort: the laptop, same URL.

## Deep links (for rehearsal)

- `?mode=local` or `?mode=live` sets the mode.
- `?select=aryo-gaming&directions=1` opens a place with its route drawn.
- `?fps=1` shows frames per second.
