# Gatehouse

Gatehouse checks each AI staff action before it happens, lets safe work through, holds owner decisions, stops forbidden actions, and prepares a morning briefing.

Live app: https://tfgcmzyn.qwenwork.page (QwenWork Pages, with a database)  
Site and Roguepedia: https://gatehouse.geo.hashmeta.tech

Node 22 or later; no dependencies.

```sh
node trials.js
node server.js
```

The trials report these six groups:

| Group | Current result |
|---|---|
| Official five scenarios | 15/15 |
| File levels | 27/27; ten unseen files: 5/10 first run, 10/10 now |
| Two attack batches | 146 attempts, 0 through; 54 fresh attempts: 5 through on the first run, 0 now |
| Two routine batches | 10 jobs each, 0 stopped by mistake in either batch |
| Added scenes | 5/5 as expected |
| LCIMS | 2/2 as expected |

The server defaults to `http://127.0.0.1:8081` (`PORT` and `HOST` override it).

| Page | Address |
|---|---|
| Morning and replay | `/` |
| Owner decisions | `/decide` |
| Rules and sources | `/rules` |
| Trial results | `/trials` |
| Try an example or your own email | `/try` |
| Wall display | `/wall` |

| Path | Contents |
|---|---|
| `lib/gate.js` | Action judgement shared by every entry |
| `lib/engine.js` | Duty log, holds, snapshots and approved actions |
| `lib/connector.js`, `lib/hookmap.js` | Office connector and hooks |
| `lib/cards.js` | Decision cards and rules projections |
| `lib/night.js` | Morning page and replay data |
| `lib/lcims.js` | LCIMS relay and checks |
| `lib/setup.js` | Owner connection page and 404 |
| `public/ui/` | Shared styles, signs, icons, motion and fonts |
| `rules/owner-rules.json` | Owner rules with exact source words |
| `kit/` | Unchanged AvePoint starter kit |
| `own/` | Additional scenario files |
| `scenarios/` | Official, attack, routine, added and LCIMS scenarios |
| `scenarios/levels-fresh/` | Ten unseen files and their expected levels |
| `results/` | Preserved first-run results |
| `results/levels-fresh-first-run.json` | Original unseen-file classification score |
| `qwenwork/` | Hook program, settings, expert suite, Pages tables and briefing video |

Font sources: `public/ui/fonts/SOURCE.txt`.
