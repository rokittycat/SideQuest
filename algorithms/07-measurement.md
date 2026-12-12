# 07 · Measuring impact (P5)

Today the impact card reports `queue_min_saved = people_moved × (wait_B − wait_gaming)`, and compares the actual Bar B wait with the scripted no-quest curve. In real life there is no scripted curve, and comparing with our own forecast measures forecast error as much as impact. Partners (activation persona) explicitly want "lift against a holdout".

## Three levels of evidence

| Level | Method | Answers | Trust |
|---|---|---|---|
| Band | **Randomised holdout**: 10–15% of eligible bands get no offer (logged at decision time) | Do offered people wait less, and spend/visit more at the destination? | High (causal) |
| Zone | **Switchback**: alternate "quests on / off" for a zone in 15–20 min blocks on comparable nights, randomised | Does the queue at the source actually drop? (captures spillovers that band-level misses) | High, but slow |
| Zone, quick | Actual vs forecast-without-quest, using a forecast **frozen at decision time** | A demo-grade impact estimate | Low: biased by forecast error |

Band-level metrics for treated vs holdout:
- realised wait (paired join → POS taps)
- visits to the destination within 20 min (activation footfall lift)
- total spend, and whether they bought at all (did we lose sales?)

Variance reduction: **CUPED** with each band's pre-period activity (taps in the previous hour) as covariate. It typically cuts the needed sample by 30–50%.

## Honest "minutes saved"

```
saved = Σ_moved (W_source_at_offer − W_destination_at_arrival − walk)
      + Σ_stayers (W_source_without − W_source_with)    # needs switchback or a model
```

The second term (everyone left in the queue benefits too) is usually larger than the first. It can only be credibly claimed with zone-level evidence.

## For activation partners (aggregates only)

Footfall per 10 min against the expected level, lift against the holdout, and a forecast-vs-actual card. Never band IDs. Minimum cell size of k ≥ 20 before showing any breakdown.
