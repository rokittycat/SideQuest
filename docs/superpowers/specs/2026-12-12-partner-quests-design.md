# QUESTLINE: Partner quests design

> Design as of 12 Dec; see the [README](../../../README.md) for what shipped.

**Last updated:** 2026-12-12

Replaces the partner offer cards of [2026-12-12-profile-partner-design.md](2026-12-12-profile-partner-design.md). Profiles and consent stay as they are.

## 1. Words

| Word | Meaning |
| --- | --- |
| Partner | A brand: any real entity in the NIBIRU data |
| Activation | The partner's own experience at the event, delivered as a quest |
| Partner quest | An activation that launches when conditions are right |
| Crowd quest | The existing quest with no partner |
| Attraction | A place crowd quests send people (the code keeps `kind = 'activation'`) |

## 2. Approaches

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| Partner quests use the game's quest, offer and tap flow | One quest system; `tap()` changes | **Chosen** |
| Keep offer cards beside quests | Less work, but an activation would not be a quest | Rejected |
| Everyone who taps gets partner quests | More reach, but minors get brand promotions | Rejected: opted-in adults only |

## 3. Partner and brief

- `/partner` opens with a dropdown of entity names, one per name (158 names, 175 entities; dummies excluded).
- Brief: stand (if the brand has several), EN and RO title and text, an optional EN and RO disclaimer in the partner's own words (up to 200 characters), interests, language, reward from the fixed list, total cap 50–1000.
- Every entity can submit. The platform does not filter brands or wording, and adds no disclaimer of its own. The only restriction is on profile targeting (section 5). What goes live is what ops approves. Legal responsibility for content is set in the terms of service between the event and each partner.

## 4. Lifecycle

Submit → checks → ops approves once → **ready** → launches and pauses by itself → ended by ops, or cap reached.

A ready quest is **launched** for a bar while all of these hold:

1. The bar is a bottleneck.
2. The stand is within 5 minutes' walk of it.
3. No game zone within 150 m of the stand is 80% full or more.
4. No emergency.

## 5. How fans see it

| Channel | When | Who sees it |
| --- | --- | --- |
| LED screens | While the quest is launched | Everyone on site. Shows the brand, "Partner quest", the activation and the partner's disclaimer |
| App pop-up | Launched, the phone is online, and the fan is eligible and near | Only eligible fans |

**Eligible:** 18 or over, partner offers on, interests overlap (no interests on the brief means any), language matches. **Near:** last tap within 15 minutes, at the crowded bar or within 150 m of it.

The pop-up does not need a new tap: the app sees it when it next refreshes (about every 4 s), and a tap at the bar shows it too. Offline phones get nothing until they reconnect, and nothing after the quest has paused. A band gets each partner quest once, at most one interrupt per 3 minutes; if several qualify, the one with the fewest accepts wins. The pop-up names the brand, says it is a partner quest and shows the disclaimer.

The LED screen is public and not targeted, so anyone can read it, including people under 18. Only eligible fans can accept or complete the quest.

## 6. Completion

An approved stand gets a tap point for this quest and appears on the `/tap` map for bands that accepted. A tap there within the quest window (`walk × 1.5 + 2` minutes) completes it. The tap point is not a game zone: it has no crowd numbers and never triggers quests.

## 7. What partners and ops see

| View | Content |
| --- | --- |
| Crowd patterns | Fill and wait of the game zones within 150 m of the stand: now, and the last 30 minutes as a line |
| Nearby targeted audience | Matching opted-in adults near now, rounded, "under 50" when small; includes a simulated audience, labelled |
| Results | Offered, accepted, declined, completed, shown the same way |

Zone totals only: no people, ids or positions. Crowd patterns need a short history per zone, which the database does not keep today. Ops sees the same, can end a ready or launched quest, and the kill switch ends all.

## 8. Removed

The alcohol word check, offer cards, `partner_alerts`, the delivery tick, simulated recipients and the 50-person audience check before submitting.

## 9. Also updated

`/partner`, `/ops`, `/tap`, `/led`, the mock, a new migration, [campaign-flow.md](../../campaign-flow.md), [tap-contract.md](../../tap-contract.md), and part 5 of [the rebuild set](../../rebuild/README.md).
