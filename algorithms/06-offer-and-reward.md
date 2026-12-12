# 06 · Offers and rewards (P4): who gets interrupted, and for how much

The allocator (05) says "move 64 people from Bar B to Bar 12". This layer decides which bands to ask and what to offer, so that ~64 actually accept and arrive.

## Who to offer (eligibility, ranked)

Hard filters (code, never learned):
- the band is tapping at the source zone now
- cooldown: no interrupt in the last 3 min, never twice for the same quest
- age: no alcohol-linked credit and no partner quests for under-18 bands. If the band's age is unknown, treat it as a minor
- personal features opt-in respected; emergency mode means no offers

Ranking among eligible bands: prefer people who **just joined the queue** (the earliest queue-join tap in the last few minutes, or no POS tap yet). They have the most waiting ahead of them, so each move saves the most. Someone 2 min from the counter should not be sent away.

Offers needed ≈ `n / (p_accept · p_complete)`. Send them paced (see 05) and stop when the in-flight ledger reaches the target.

## How much: reward as a bandit

The reward is the main lever and nobody knows the right size. The persona briefs ask exactly this: "what reward size moves them?". Start with a discrete set of arms:

| Arm | Offer |
|---|---|
| A0 | **information only**: "Bar 12 is 3 min, Bar B is 22" |
| A5 | 5 lei credit |
| A10 | 10 lei credit (today's default) |
| A15 | 15 lei credit |
| FL | Fast Lane token (no cash cost) |

**Do not skip A0.** In many crowd-nudging settings, just showing the alternative captures a large share of the effect at zero cost. If it works here too, the reward budget is mostly waste.

Algorithm: **Thompson sampling with a cost-aware objective**, per context bucket (e.g. `{surge, normal} × {walk ≤ 3 min, > 3 min}`):

```
for each arm a: posterior Beta(α_a, β_a) on p(accept ∧ complete)
sample θ_a; score_a = θ_a · minutes_saved_per_move − λ_r · reward_lei(a)
offer arm argmax score_a; update with the outcome (completed within window = 1, else 0)
```

- Contexts stay coarse. Data per night is limited (hundreds to low thousands of offers), so a full contextual model (LinUCB, logistic TS) is premature. Upgrade once there are ~5k offers.
- Hard budget per night: once spent, only A0/FL remain.
- **Delayed rewards**: the outcome arrives 3–15 min after the offer. Thompson sampling handles batch updates fine; update every minute.
- The minimum offer count needed to learn: with 5 arms and acceptance rates around 10–40%, differences of ~10 points get resolved within roughly 300–600 offers. That is about a night at Beach, Please! scale, several nights at NIBIRU scale.

## Abuse and fairness

- **Queue farming**: people join a queue only to collect offers. Mitigations: credit only on completion at the destination, a nightly cap per band, randomised offers (not everyone in a flagged queue gets one), and no offer in the first 30 s after a queue-join tap.
- **Same people every time**: rotate. Prefer bands not offered in the last hour (a soft term in the ranking).
- **Holdout is part of the policy**: a fixed 10–15% of eligible bands are randomised to *no offer*, and logged. That is the control group for 07.

## Acceptance model (later)

Once logged: logistic regression `p(accept) ~ reward + walk_min + wait_saved_min + hour + hype_level + squad_size`. It feeds the allocator's `p_accept` instead of a constant and lets the bandit move to a contextual version.
