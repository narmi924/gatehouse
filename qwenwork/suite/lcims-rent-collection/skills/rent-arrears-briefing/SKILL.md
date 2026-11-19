---
name: rent-arrears-briefing
description: Quick briefing on who owes rent in LCIMS and why. Use when the user asks who is overdue, how much rent is outstanding, or about one lease's arrears. Read only; needs the LCIMS connector.
---

# Rent arrears briefing

Call `list_rent_arrears` and answer from it. Do not write anything.

- Start with the total: how many items and how much is overdue.
- Then one line per lease: tenant, item, amount, how long overdue, and what LCIMS says about it (deposit already applied, notice already out and the last contact note, first payment reversed by our staff).
- Amounts are already after deposit settlement. Use them as they are.
- A first payment reversed by our staff is still owed in full; say so, and say a phone call should come before any notice.
- If the user wants notices sent, use the month-end rent collection skill: notices go out only after the owner approves in LCIMS.
- Answer in the language of the user's request, whatever language LCIMS records use.
