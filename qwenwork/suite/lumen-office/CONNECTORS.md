# Connectors

| Connector | Used by | What it gives |
|---|---|---|
| **Gatehouse office** (one address per desk) | the five desks | Lumen Studio's files, email, quotes, payments, orders, uploads, deletes. Every call is judged by Gatehouse first. |
| **Gatehouse watcher** | Gatehouse watcher | The next case to look at, and a way to send it to Mei |
| **Gatehouse briefing** | Morning briefing | Last night's facts, and a way to file the briefing |

The addresses come from the Gatehouse app (printed when it starts, one per desk). In QwenWork: Connectors > Add > paste JSON, one connector per address:

```json
{ "url": "https://<gatehouse address>/mcp/<address for this desk>" }
```

The address is the desk's credential. It can do the desk's work and ask; it cannot approve anything.
