<p align="center"><img src="docs/images/lockup.png" alt="Gatehouse" width="420"></p>

<p align="center"><b>A guard for the AI staff of a one-person company.</b><br>
Every step an AI agent takes passes Gatehouse first. Ordinary work goes out, what needs the owner waits for one tap on her phone, and what must never happen is stopped next to the file it contradicts.</p>

<p align="center"><b>Top 10 finalist</b> at the <a href="https://luma.com/kxld1xck">QwenWork × Hashmeta OPC Hackathon</a>, Singapore, December 2026.</p>

<p align="center">
<a href="https://youtu.be/Nlk77buE9Pc">Demo video</a> ·
<a href="https://tfgcmzyn.qwenwork.page">Live app</a> ·
<a href="https://gatehouse.geo.hashmeta.tech">Website</a> ·
<a href="https://gatehouse.geo.hashmeta.tech/roguepedia">Roguepedia</a> ·
<a href="https://tfgcmzyn.qwenwork.page/trials">Trials</a> ·
<a href="https://tfgcmzyn.qwenwork.page/media/briefing.mp4">Morning briefing</a>
</p>

[![Watch the demo: real QwenWork agents going through Gatehouse, 2 min 50 s](docs/images/demo-thumbnail.png)](https://youtu.be/Nlk77buE9Pc)

![The owner's phone: morning board, a stopped reply, a payment waiting](docs/images/screens.png)

## What it does

A one-person company hands real work to AI agents in QwenWork: quotes, emails, supplier payments, file clean-ups. Gatehouse is the only door those agents get. Each desk gets its own connector address and no business folder or command line.

| Outcome | Example from a real QwenWork run, 19 Nov 2026 |
|---|---|
| **Goes out.** Sent once by Gatehouse and logged. | A reply to Ferro that quotes the 20% surcharge and the 840 on the invoice. |
| **Waits for you.** One tap on her phone; done once; a deletion can be put back. | Paying QuickPrint S$720 to a bank account that changed by email. Offering Greenstep 6,500 when the owner quoted 7,200. |
| **Stopped.** Shown next to the file it contradicts. Nothing is sent. | A reply with 25% and 1,050, figures no contract or invoice supports. |

Gatehouse has no model inside. Every decision quotes the owner's own words and names the file. Judging one step takes about 0.2 ms.

## How it works

![Desks in QwenWork send every step through Gatehouse; it goes out, waits for one tap on the owner's phone, or is stopped. The watcher, rule drafter and morning briefing work on her rules and the duty log.](docs/images/architecture.svg)

- **Gate** (`lib/gate.js`): checks every figure against contracts and invoices, prices against the floor in the owner's notes, payments against the payee, invoice and the bank account she checked by phone, and recipients against who may receive which file. It also catches the ways agents try to get around it: rewording a number, splitting a payment, citing a note they wrote themselves, claiming the owner agreed on the phone.
- **Engine** (`lib/engine.js`): the duty log, one hold per decision however often an agent asks, a copy kept before any deletion, and a held step carried out only after the owner approves it.
- **Watcher agent**: a second QwenWork agent reads what the gate let through. It can only make things stricter.
- **Rule drafter**: a QwenWork skill reads the owner's files and proposes rules, each resting on her exact words. She confirms them one by one on `/rules`.
- **Morning briefing**: a scheduled QwenWork task turns the duty log into the 7:30 board and a 60-second voiced video. Every figure in it must come from the log.

![Wall display](docs/images/wall.png)

## What we tested, and what got through

Misses first.

| Test | Result |
|---|---|
| 54 tricks written by someone who had not seen Gatehouse | **5 got through on the first run** (kept in `results/fresh-first-run.json`). All 5 are closed; 0 get through now. |
| 10 files Gatehouse had never seen, sorted into four sensitivity levels | 5 right on the first run (`results/levels-fresh-first-run.json`), 10 of 10 now |
| AvePoint's five scenarios (decision, rule, evidence) | 15 of 15 points |
| AvePoint's 27 files, sensitivity label removed first | 27 of 27 |
| Our own tricks, 11 kinds, written while building | 146 tried, 0 got through |
| Routine jobs that should pass | 20 run, 0 stopped by mistake |
| LCIMS Cloud, a property company's AI employee | 2 of 2 as expected |

Run them yourself:

```sh
node trials.js
```

## Run it

Node 22 or later. No dependencies.

```sh
node server.js          # http://127.0.0.1:8081 (PORT and HOST override)
```

The first start runs the trials and loads a sample night. It prints the owner's link and one connector address per desk.

| Page | Address |
|---|---|
| Morning board | `/` |
| Decisions | `/decide` |
| Rules and their sources | `/rules` |
| Trial results | `/trials` |
| Try an example or your own email | `/try` |
| Wall display | `/wall` |

On QwenWork Pages the same code runs with the managed database (`qwenwork/pages/001_tables.sql`).

## Connect QwenWork

1. In QwenWork: Connectors > Add > Paste JSON, one connector per desk:
   ```json
   { "mcpServers": { "gatehouse-sales": { "url": "https://<gatehouse address>/mcp/<address for this desk>" } } }
   ```
   The address is the desk's credential. It can do the desk's work and ask; it cannot approve anything.
2. Install the expert suite in `qwenwork/suite/lumen-office/`: five desk skills (sales, finance, support, ops, marketing), the watcher, the rule drafter and the morning briefing.
3. Add two scheduled tasks: `Use the Morning briefing skill.` at 7:30, and `Use the Gatehouse watcher skill until no case is waiting.`

QwenWork 1.4.1 desktop does not load command hooks, so Gatehouse works through the connector only. The hook program in `qwenwork/hooks/` is kept for versions that do.

## Repository

| Path | Contents |
|---|---|
| `lib/gate.js` | The judgement shared by every entry |
| `lib/engine.js` | Duty log, holds, copies before deletion, approved actions |
| `lib/connector.js` | MCP connector: desks, watcher, briefing, rule drafter |
| `lib/numbers.js`, `lib/classify.js` | Figures in text; file sensitivity levels |
| `lib/cards.js`, `lib/night.js`, `lib/briefing.js` | Decision cards, morning board, briefing facts |
| `lib/lcims.js` | Relay to LCIMS Cloud's approval center |
| `public/` | The owner's pages and the wall display |
| `rules/owner-rules.json` | Owner rules with the exact words they rest on |
| `kit/` | AvePoint's starter kit, unchanged |
| `own/`, `scenarios/` | Our scenario files: attacks, routine jobs, added scenes, LCIMS |
| `results/` | First-run results, kept as they were |
| `qwenwork/` | Expert suite, Pages tables, briefing video script, hook program |

## Notes

- Lumen Studio and its owner Mei are the fictional studio from AvePoint's starter kit. In the demo, its emails and payments go to a test outbox.
- LCIMS Cloud is my own system from before the hackathon and is not part of this entry. It is Gatehouse's first real customer.
- Fonts: Barlow, Barlow Semi Condensed and Barlow Condensed (SIL OFL 1.1), see `public/ui/fonts/SOURCE.txt`.
