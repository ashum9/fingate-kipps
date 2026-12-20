# FinGate SEBI Circular 2025/0000013 — Broker Risk Support Knowledge Base

## 1. Regulatory Framework
FinGate enforces **SEBI Circular SEBI/HO/MIRSD/MIRSD-PoD/P/CIR/2025/0000013** (Safer Participation of Retail Investors in Algorithmic Trading, Feb 4, 2025) across Indian equity and NSE F&O trading desks.

## 2. Automated Pre-Trade Risk Guardrails
- **10-OPS Rate Limit (GCRA):** Every retail Algo-ID is capped at **10 orders per second** (100ms token spacing). The 11th order in any 1,000ms window is deterministically rejected with `SEBI: 10 OPS Rate Limit Breached`.
- **Static IP Binding:** Every Algo-ID is bound to one broker-verified Static IPv4 address. Orders arriving from any unregistered IP trigger `STATIC_IP_ROGUE` rejection and mandatory human escalation.
- **NSE F&O Freeze Quantity Caps:** Single orders exceeding NSE exchange freeze limits (`NIFTY = 1,800 qty`, `BANKNIFTY = 900 qty`) are rejected. Auto-resolution splits the order into NSE-compliant slices spaced at `100ms`.
- **MWPL >95% F&O Ban-List:** When a stock enters NSE F&O ban (e.g., `RBLBANK`), fresh positions are strictly blocked; only square-off/closing orders are allowed.
- **Daily Pre-Open Mandatory Logout (09:00 IST):** All API algo sessions require fresh daily authentication before 09:15 IST market open.

## 3. Resolution vs. Human Escalation Matrix
### Auto-Resolvable in WhatsApp (via `execute_fingate_action`)
1. Explaining exact reject reason and computing NSE Freeze-Quantity slices (`CALCULATE_FREEZE_SPLIT`).
2. Cooling & resetting a 10-OPS GCRA throttle window (`RESET_OPS_WINDOW`).
3. Emergency **1-of-5 Per-Algo Kill Switch Trip** (`TRIP_ALGO_KILL_SWITCH`) — immediately halts the trader's Algo-ID and cancels open orders (`35=F`/`35=q`).
4. Generating a tamper-evident **SHA-256 SEBI Compliance Evidence Pack** (`EXPORT_SEBI_AUDIT_PACK`).

### Mandatory Human Escalation (via `escalate_to_risk_desk` → Kipps Live Agent Inbox)
1. **Disarming / Unhalting** any tripped Kill Switch (requires asymmetric **3-of-5 Risk Officer Quorum**).
2. **Changing or whitelisting a Static IP** after a `STATIC_IP_ROGUE` mismatch.
3. **Gross Credit / Exposure Limit Overrides** above ₹50 Lakhs.
4. **MWPL Exchange Ban Overrides** (never permitted automatically).
