# QUESTLINE: Design brief

**Last updated:** 2026-12-12 · **Version:** 0.2

Updated to match the build. Read this before adding or changing any screen, component or user-facing string.

This brief covers how QUESTLINE looks, reads and behaves. Behaviour rules live in [tap-contract.md](tap-contract.md), the engine in [ai-engine.md](ai-engine.md) and users in [personas.md](personas.md). If a rule here conflicts with a safety rule there, the safety rule wins.

Rules marked **(gap)** are not yet true in the code. See section 10. Only gap 3 (the display font) remains.

## 1. Product in one paragraph

QUESTLINE is a crowd-steering game for Beach, Please! × NIBIRU. A wristband tap is the only input a fan needs. When a zone gets crowded, an approved side quest offers a reward for going somewhere with room.

> The festival is the map. Your wristband is the controller. The crowd is the game, and the AI is the game master.

## 2. Design principles

1. **Wristband first.** The phone adds a richer view. It is never required to earn or claim anything.
2. **Glance, then act.** Fans are walking, at night, in noise, on weak signal. One decision per screen.
3. **A quest is an interrupt, never a gate.** Declining is as easy as accepting, with no guilt copy.
4. **The server decides.** The UI never shows a reward as earned before the destination tap is confirmed. Until then it says **pending**.
5. **Safety outranks fun.** An emergency message replaces quests on every screen.
6. **Calm by default.** Colour, glow and motion mean something is happening. Do not use them as decoration.
7. **Honest.** Demo credit is called demo credit. Simulated data is labelled simulated. The engine is rule-based, so do not claim a live LLM or real forecasting.

## 3. Surfaces

| | `/tap` (fan) | `/ops` (crowd manager) | `/led` (projector) |
| --- | --- | --- | --- |
| Viewed | Phone, one hand, outdoors | Laptop, seated, for long periods | From several metres away |
| Density | Low | High | Very low |
| Width | `max-w-md`, single column | Two columns from `xl` | Full screen, no scrolling |
| Smallest text | 14px (12px for metadata only) | 12px (10px for stat labels only) | 24px |
| Tone | Playful | Factual | Loud, short |
| Controls | Large, bottom-reachable | Compact, state always visible | None |

`/` is a plain index of the three screens. The standalone NIBIRU map (`nibiru-map.html`) is covered in section 9.

`/profile` (fan, optional) follows the `/tap` column. `/partner` (activation team) follows the `/ops` column in one or two columns.

## 4. Visual identity

The look is a beach festival at night: deep indigo, warm neon pink, sea teal.

### 4.1 Colour tokens

Defined in [src/index.css](../src/index.css). Use the Tailwind token names, not hex values.

| Token | Hex | Use | Do not use for |
| --- | --- | --- | --- |
| `night` | `#0b0a1a` | Page background; text on bright fills | |
| `panel` | `#15132b` | Cards and grouped content | |
| `edge` | `#2a2650` | Borders and dividers | Text, or the only cue that something is clickable |
| `hot` | `#ff3d8b` | Brand, quests, primary action, audience dots, routes | Errors |
| `sea` | `#2bb3c0` | Sea, links, impact and info, `quiet` flag, sim speed | Status of a queue |
| `ok` | `#34d399` | Healthy, approve, earned credit | |
| `warn` | `#fbbf24` | Busy, pending, offline, approval waiting, Hype stars, reward chip | |
| `bad` | `#f43f5e` | Over limit, emergency, kill switch, last minute of a countdown | Ordinary "No" or "Reject" |
| `sand` | `#f5d9a8` | Reserved, currently unused | |

Body text is `#f4f2ff`. Secondary text is `white/70`, tertiary `white/60`. `white/50` is the floor for anything that must be read.

In SVG use `var(--color-*)` through the `style` prop (`SiteMap` does). The map's building and path fills are the venue map palette (section 9) and stay as hex.

### 4.2 Status levels

One scale everywhere. The source is `zoneLevel()` and `LEVEL_COLOR` in [src/lib/zones.ts](../src/lib/zones.ts). Never re-type the thresholds in a component.

| Level | Colour | Condition |
| --- | --- | --- |
| `ok` | `ok` | Below both thresholds below |
| `busy` | `warn` | Wait ≥ 7 min or fill ≥ 60% |
| `bad` | `bad` | Wait ≥ 12 min, fill ≥ 80%, or `bottleneck` flag |

Colour is never the only signal. Pair it with a number, a word or an icon.

### 4.3 Contrast

Aim for WCAG AA: 4.5:1 for normal text, 3:1 for large text (24px, or 18.7px bold).

| Pair | Ratio | Verdict |
| --- | --- | --- |
| `night` on `ok` / `warn` / `sea` | 10.2 / 11.7 / 7.8 | Good |
| `night` on `hot` / `bad` | 5.9 / 5.3 | Good: use this for buttons and banners |
| `hot` text on `panel` | 5.4 | Good |
| White on `hot` / `bad` | about 3.3 | Large text only; avoid. Buttons, banners and the LED emergency screen use `night` text |

So: **text on a solid bright fill is `night`**.

### 4.4 Typography

| Role | Face | Use |
| --- | --- | --- |
| Display (`font-display`) | Archivo Black **(gap: not loaded)** | Wordmark, quest titles, join and LED headlines |
| Body | System UI stack | Everything else |
| Data (`font-mono` + `tabular-nums`) | System monospace | Clocks, countdowns, waits, stats, IDs |

- Display text is short. Never set a sentence in it.
- Eyebrow style: display, uppercase, `tracking-[0.3em]`, `hot`. Used for "NIBIRU · Costinești" (the site the data and zones come from).
- Every changing number uses `tabular-nums` so it does not jitter.
- Wordmark is `QUESTLINE`, all caps, one word.

### 4.5 Shape, depth and motion

| Element | Style |
| --- | --- |
| Panel | `rounded-2xl border border-edge bg-panel p-4` |
| Quest card, LED blocks | `rounded-3xl` or larger |
| Buttons | `rounded-lg` on ops, `rounded-2xl` on phone; `active:scale-95` on phone |
| Pills and chips | `rounded-full` |
| Tinted state box | State colour at 10–15% fill with a 50% or solid border |
| Glow | Quest card only |

Motion is limited to two signals: the dashed quest route (`.quest-route`) and the pulse on a bottleneck zone (`.flag-pulse`). Both stop under `prefers-reduced-motion: reduce`. Nothing flashes faster than 3 times a second.

## 5. Components

Reuse these before making new ones.

| Component | Rules |
| --- | --- |
| [QuestCard](../src/components/QuestCard.tsx) | The only way to show a quest. Order: title, countdown, body, reward, actions. Sizes `phone` and `led`. |
| [SiteMap](../src/components/SiteMap.tsx) | The only live zone map. Zones are circles at their real position, with the short name plus wait (bars) or fill % (stages, activations). `/tap` turns the map (`TAP_ROTATION` in `mapFrame.ts`) so it fills a tall phone screen with the main stage on top and a north arrow; `/ops` stays north-up. Zones are keyboard accessible buttons with a larger invisible hit area. Own dot is larger with a white ring. |
| [HypeStars](../src/components/HypeStars.tsx) | 0 to 5 stars in `warn`, with an `aria-label`. Cosmetic only. |
| [PartnerOfferCard](../src/components/PartnerOfferCard.tsx) | A partner offer on `/tap`. Labelled "Partner offer", in `sea`, under the map, never over a quest card or during an emergency. |
| [PartnerCampaigns](../src/components/PartnerCampaigns.tsx) | Ops review of partner briefs. Every campaign needs a click. |

Patterns:

- **Primary action:** solid fill (`hot` for fans, `ok` for approve, `bad` for emergency). **Secondary:** outline. One primary per group.
- **Fan actions:** "Accept quest" on the right, "No thanks" on the left, equal size.
- **Toasts:** bottom of screen, at most 3, about 3.5 s. Never the only record of a reward or an error.
- **Countdowns:** `m:ss` through `formatCountdown`; turns `bad` under 60 s.
- **Waits:** `~6 min` on phones, `6′` in the compact LED footer. Always rounded, never decimals.
- **Money:** `10 lei`, `+10 lei pending`.
- **Destructive ops actions** (reset, emergency): ask for confirmation and say what will happen.
- **Empty states:** one plain line ("No quests waiting.").
- **Offline:** show the state, the pending count and "Saved, will sync". Nothing looks lost.

## 6. Voice and copy

Short, friendly, concrete. A game tone for fans, a control-room tone for ops.

- Lead with the fact, then the offer: "Ursus Beer Station: ~18 min wait. Aryo Gaming is 1 min away: tap there within 5 min for 10 lei drink credit." (walking time is computed from the real coordinates)
- Always give the destination, walk time, deadline and reward.
- Say "wristband" or "band", "tap", "quest", "zone". Use the zone names from `zones.ts` exactly.
- Emergency copy is one calm instruction: what to do and where. No game words, no emoji other than ⚠.
- Ops copy states cause and number: "Aryo Gaming is full now", not "Oops!".
- No exclamation marks on ops. At most one per fan message.

**Language:** UI chrome is English for the demo. Quest copy exists in RO and EN and both are written with diacritics. Today the card shows both at once; a real release should show the fan's chosen language. Do not let a generated variant change a number, place or deadline.

**Never write copy that:**

- creates urgency to run, push or move toward the front of a stage;
- offers alcohol as a reward;
- shames a fan for declining;
- implies we know who or where the fan is beyond the last tap.

## 7. Safety, privacy and age

- Destination must be under 80% full; at most 1 interrupt per band per 3 minutes. The UI must not offer a way around these.
- No quests toward or inside no-quest zones such as the front of stage.
- No name, email, login or location trail. Partner views show aggregates only, never band IDs.
- Personal and squad features are opt-in and limited to festival hours.
- Some fans are 14–17: no alcohol rewards and no partner-targeted quests for minors.
- Emergency override replaces quest UI on `/led` and `/tap` and shows a banner on `/ops`. It uses `role="alert"`.

## 8. Accessibility and performance

- Touch targets at least 44 × 44px. Map zones have an invisible hit circle (`HIT_R`), over 44px across on phones; where circles overlap, a tap goes to the closest zone. Ursus Beer Station and Aryo Gaming are about 36px apart on a 375px phone and 42px at 440px, so each gets slightly less than 44px between them.
- Every action works with keyboard and screen reader: real `button` elements, visible focus, labelled controls. SVG map zones are `role="button"` with `tabIndex`, an `aria-label` and Enter/Space handling.
- `/tap` stays under 200 KB page weight, uses no map tiles, and works offline once loaded (the outbox covers taps; loading the page offline is not built).
- Target `tap()` response under 300 ms.

## 9. NIBIRU venue map

[scripts/map-template.html](../scripts/map-template.html) builds `nibiru-map.html`. It has its own palette: slightly lighter surfaces (`#12102a`, `#1b1838`), muted text `#a9a4d6`, and category colours for venues.

- Category colours (food, coffee, nightlife and so on) belong to this map only. Do not use them for live status.
- Edit the template and rebuild; never edit `nibiru-map.html` by hand.
- The data belongs to NIBIRU / OMNIS. It is for demo and prototype use; production use needs their agreement. Filter out `is_dummy` entries.

## 10. Known gaps

Suggested order of work.

| # | Gap | Status |
| --- | --- | --- |
| 1 | White text on `hot` and `bad` (join, accept, emergency buttons and banners) | **Done**: `text-night`, including the LED emergency screen |
| 2 | SVG map zones not keyboard accessible; small hit areas | **Done**: `role="button"`, `tabIndex`, key handler, larger hit circle |
| 3 | Archivo Black is named but never loaded, so devices fall back to different fonts | Open: self-host a subset `woff2`, or drop the name |
| 4 | No reduced-motion handling | **Done**: media query in `index.css` |
| 5 | `public/favicon.svg` is a purple bolt (`#863bff`), outside the palette | **Done**: `hot` star on `night` |
| 6 | Hex colours repeated; wait thresholds repeated in `LedPage` | **Done**: `LEVEL_COLOR`, `LEVEL_TEXT_CLASS` and `zoneLevel()` in `zones.ts`, CSS variables in `SiteMap` |
| 7 | `SiteMap` uses `#1b1838` where the app uses `panel` | **Done**: `var(--color-panel)` |
| 8 | Contract and code differ (zone ids, zone kinds, offer states) | **Done**: the app and database follow the tap contract spec; zone ids are real entity ids, kinds are `bar`/`stage`/`activation`, offer states are `shown`/`accepted`/`declined`/`completed`/`expired` |

## 11. Checklist for a new screen or feature

- [ ] Uses colour tokens, status levels and existing components
- [ ] Works on the surface's viewing distance and minimum text size
- [ ] Status is readable without colour
- [ ] Text contrast passes; targets are 44px or more
- [ ] Covers empty, offline, expired, full and emergency states
- [ ] Rewards show pending until confirmed
- [ ] Copy follows section 6, and RO quest copy is updated with EN
- [ ] No new personal data; safety rules in section 7 hold
