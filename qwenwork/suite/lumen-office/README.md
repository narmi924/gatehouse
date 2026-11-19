# Lumen Office with Gatehouse

Five office agents for Lumen Studio, and the two that watch them.

| Skill | What it does |
|---|---|
| Sales desk | Answers price questions and sends quotes |
| Finance desk | Chases invoices, pays received supplier invoices, answers billing questions |
| Marketing desk | Writes posts and campaigns from published material |
| Ops desk | Keeps the files tidy and orders from suppliers |
| Support desk | Answers clients and suppliers about work in progress |
| Gatehouse watcher | Takes a second look at messages the gate let through, and can only make things stricter |
| Morning briefing | Writes Mei's 60-second briefing from the duty log at 7:30 |

Every office action goes through the Gatehouse connector, and each office skill also carries a hook that sends QwenWork's own file, command and browser steps to Gatehouse first. Held steps wait for Mei on her Gatehouse page. Set up the connectors first (see CONNECTORS.md).
