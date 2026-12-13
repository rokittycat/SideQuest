# Real decisions from simulated night 501 (beach-please)

Replay of the tuned planner on one simulated held-out night. Not field data.

First flags (before any queue exists):
- bp-bar-669x725: flag at 02:46, wait now 0.0 min, forecast peak 13.9 min
- bp-bar-678x700: flag at 02:46, wait now 0.0 min, forecast peak 12.8 min
- bp-bar-896x683: flag at 02:53, wait now 0.0 min, forecast peak 12.8 min
- bp-bar-889x820: flag at 02:56, wait now 2.3 min, forecast peak 13.4 min
- bp-bar-889x881: flag at 02:56, wait now 2.0 min, forecast peak 14.6 min
- bp-bar-859x940: flag at 02:57, wait now 3.9 min, forecast peak 13.7 min

1. 03:11 (21 min after the set ended): Bar · VIP platform, east (bp-bar-678x700) has been flagged since 02:46, when the forecast was 12.8 min against a 12.4-min threshold while the wait was 0.0 min. Now the wait is 9.4 min. The planner offers up to 37 people a stop at the Space Theatre (5.9 min walk, 35% full) with a partner item worth about 15 lei, to tap within 11 min and come back when the queue is short.
2. 03:11 (21 min after the set ended): Bar · VIP platform (bp-bar-669x725) has been flagged since 02:46, when the forecast was 13.9 min against a 12.4-min threshold while the wait was 0.0 min. Now the wait is 8.9 min. The planner offers up to 31 people a stop at the Space Theatre (5.9 min walk, 35% full) with a partner item worth about 15 lei, to tap within 11 min and come back when the queue is short.
3. 03:12 (22 min after the set ended): Bar · Zipline (bp-bar-889x881) has been flagged since 02:56, when the forecast was 14.6 min against a 12.4-min threshold while the wait was 2.0 min. Now the wait is 10.0 min. The planner offers up to 33 people a stop at the Funfair (5.3 min walk, 51% full) with a partner item worth about 15 lei, to tap within 10 min and come back when the queue is short.
4. 03:13 (23 min after the set ended): Bar · Zipline (bp-bar-889x881) has been flagged since 02:56, when the forecast was 14.6 min against a 12.4-min threshold while the wait was 2.0 min. Now the wait is 6.2 min. The planner offers up to 45 people a stop at the Space Theatre (2.9 min walk, 41% full) with a partner item worth about 15 lei, to tap within 7 min and come back when the queue is short.
5. 03:14 (24 min after the set ended): Bar · NIBIRU Arena, north-west (bp-bar-859x940) has been flagged since 02:57, when the forecast was 13.7 min against a 12.4-min threshold while the wait was 3.9 min. Now the wait is 9.3 min. The planner offers up to 19 people a stop at the Funfair (5.8 min walk, 52% full) with a partner item worth about 15 lei, to tap within 11 min and come back when the queue is short.
6. 03:15 (25 min after the set ended): Bar · VIP platform (bp-bar-669x725) has been flagged since 02:46, when the forecast was 13.9 min against a 12.4-min threshold while the wait was 0.0 min. Now the wait is 11.3 min. The planner offers up to 30 people a stop at Hype Play (7.0 min walk, 63% full) with a partner item worth about 15 lei, to tap within 13 min and come back when the queue is short.

Note: the planner treats a VIP bar like any other bar. A VIP-only bar should only ever send VIP guests, because they are the ones in that queue.
