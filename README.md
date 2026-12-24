# FinGate Enterprise × Kipps.AI — SEBI Pre-Trade Risk & WhatsApp Escalation Platform

> **Kipps.AI Developer Hackathon · Season 2 ("Build for New Age India, WhatsApp + Kipps")**
> **Track 2: Support — Resolution + Escalation**
> **Live Enterprise Console:** [`https://fingate-kipps.vercel.app`](https://fingate-kipps.vercel.app)
> **Core Rust Engine:** [`github.com/ashum9/fingateai`](https://github.com/ashum9/fingateai) (`42 ns` p50 · `0 B` heap allocs · 12-stage Singularity pipeline)

---

## Executive Summary

Under **SEBI Circular `SEBI/HO/MIRSD/MIRSD-PoD/P/CIR/2025/0000013`** (*Safer Participation of Retail Investors in Algorithmic Trading*, Feb 4, 2025), Indian algo traders, prop desks, and mid-tier brokers must enforce strict deterministic pre-trade controls:
- **SEBI 10-OPS GCRA Rate Cap** (`tau = 100ms`, 11th order in any 1,000ms window deterministically blocked)
- **SEBI Static IP Binding** (orders from unregistered IPs immediately halted)
- **NSE / BSE F&O Freeze Quantity Slicing** (`NIFTY: 1800`, `BANKNIFTY: 900`, `FINNIFTY: 1800`, `SENSEX: 1000`, etc.)
- **NSE MWPL >95% F&O Ban-List Enforcement** (fresh positions blocked; square-off only)
- **NSE LPP ±3% Execution Range & Gross Intraday Credit Caps**
- **Asymmetric Per-Algo Kill Switch** (`1-of-5` instant emergency trip / `3-of-5` Shamir Risk Officer quorum disarm)

During live NSE/BSE market hours (`09:15–15:30 IST`), Indian broker risk desks coordinate over **WhatsApp**. Slow manual L1 triage during an order rejection or stuck hedge costs traders lakhs — yet giving a probabilistic LLM unrestricted authority to disarm a kill switch or whitelist a rogue IP violates SEBI compliance.

**FinGate × Kipps.AI** bridges this gap by pairing a **Kipps WhatsApp AI Agent** with a **deterministic 6-check SEBI firewall**, **zero-repetition Kipps Live Agent Inbox escalation**, **3-of-5 Shamir Risk Officer quorum signing**, **proactive Kipps WhatsApp Campaigns**, and a **SHA-256 hash-chained WAL + Merkle root cryptographic audit ledger**.

---

## Detailed System Architecture

### 1. End-to-End Platform & Escalation Topology

```mermaid
flowchart TD
    Trader["WhatsApp Trader / Prop Desk\n(Text, Voice Notes, Reject Screenshots)"]
    Kipps["Kipps.AI WhatsApp AI Agent\nFinGate Risk Concierge\n(GPT-5 Mini · Temp 0.2 · SEBI KB)"]
    Campaigns["Kipps Contacts & Campaigns\n(NSE_ALGO_TRADER · 08:55 IST Pre-Open\n& MWPL Ban Alerts)"]

    subgraph Backend["FinGate Enterprise Serverless Layer (Vercel · fingate-kipps.vercel.app)"]
        S1["Step 1: POST /api/lookup-incident\n8 Multi-Desk Algos + Live WAL Merkle Root"]
        S2["Step 2: POST /api/evaluate-policy\nDeterministic 6-Check SEBI 2025/0000013 Matrix\n(Static IP · 10-OPS · Freeze Cap · MWPL · Credit · LPP)"]
        S3["Step 3A: POST /api/execute-action\nFreeze Split · GCRA Reset · 1-of-5 Trip · Audit Pack"]
        S4["Step 3B: POST /api/escalate-desk\nZero-Repetition P0/P1 Compliance Packet"]
        S5["Step 5: POST /api/approve-escalation\nAsymmetric 3-of-5 Shamir Risk Officer Quorum"]
        WAL["SHA-256 Hash-Chained WAL + Binary Merkle Tree\nGET /api/audit-verify · HMAC ComplianceEvidencePack"]
    end

    Inbox["Kipps Live Agents / Inbox\n& FinGate Ops Console"]
    RustCore["FinGate Bare-Metal Rust Engine\n(github.com/ashum9/fingateai)\n42 ns p50 · 0 B Heap · 12-Stage Singularity"]

    Trader <-->|"WhatsApp Thread"| Kipps
    Campaigns -->|"08:55 IST Proactive Alert"| Trader
    Kipps -->|"API Function 1"| S1
    S1 --> S2
    Kipps -->|"API Function 2"| S2

    S2 -->|"AUTO_RESOLVABLE_IN_WHATSAPP"| S3
    S2 -->|"HUMAN_ESCALATION_REQUIRED\n(LLM Hard-Blocked)"| S4

    S3 -->|"SHA-256 Receipt + Fix"| Kipps
    S4 -->|"Full Verified Context\n(No Repetition)"| Inbox
    Inbox -->|"3-of-5 Risk Officer Sign-Off"| S5

    S2 --> WAL
    S3 --> WAL
    S4 --> WAL
    S5 --> WAL
    WAL -.->|"Mirrors Rust Pre-Trade Risk & WAL"| RustCore
```

### 2. Mandatory Multi-Step Workflow Sequence (Zero LLM Risk Discretion)

```mermaid
sequenceDiagram
    autonumber
    participant T as Trader (WhatsApp)
    participant K as Kipps WhatsApp AI Agent
    participant F as FinGate SEBI Policy API
    participant W as SHA-256 Merkle WAL
    participant H as Kipps Live Agent / Risk Desk

    T->>K: "My NIFTY order on ALG-NIFTY-01 failed" / "Disarm ALG-BANKN-02"
    K->>F: POST /api/lookup-incident (algo_id / phone)
    F-->>K: Live telemetry (IP, 10-OPS, Exposure, Freeze Cap, Merkle Root)

    K->>F: POST /api/evaluate-policy (algo_id, request_type)
    F->>W: Append POLICY_EVALUATED hash-chained entry

    alt Safe Deterministic Fix (AUTO_RESOLVABLE_IN_WHATSAPP)
        F-->>K: Decision: AUTO_RESOLVABLE_IN_WHATSAPP
        K->>F: POST /api/execute-action (CALCULATE_FREEZE_SPLIT / EXPORT_SEBI_AUDIT_PACK)
        F->>W: Append ACTION record + recompute Merkle Root
        F-->>K: Slices [1800 + 600] @ 100ms + Signed SHA-256 Receipt
        K-->>T: WhatsApp resolution + SHA-256 Receipt ID
    else Regulated Override (HUMAN_ESCALATION_REQUIRED)
        F-->>K: Decision: HUMAN_ESCALATION_REQUIRED (Rogue IP / >₹50L / Kill Switch Disarm)
        K->>F: POST /api/escalate-desk (P0_CRITICAL + verified context_summary)
        F->>W: Append ESCALATION_CREATED entry
        F-->>H: Route ESC-FG-* packet to Kipps Inbox (zero repetition)
        K-->>T: Escalated to SEBI Risk Officer with Ticket ID & SLA (<2 min)
        H->>F: POST /api/approve-escalation (3-of-5 Risk Officer Quorum Shares)
        F->>W: Append QUORUM_DISARM + Re-Arm Kill Switch
    end
```

### 3. Four Architectural Pillars

1. **WhatsApp Orchestration Layer (Kipps.AI):**
   - **WhatsApp AI Agent (`FinGate Risk Concierge`)** running `GPT-5 Mini` at `Temperature = 0.2` with Voice Notes and Image Understanding enabled, grounded in `kipps-config/sebi_knowledge_base.md`.
   - Enforces a strict 3-to-4-step tool chain across 4 live **Kipps API Functions** (`lookup_algo_incident`, `evaluate_sebi_policy`, `execute_fingate_action`, `escalate_to_risk_desk`).
   - Proactive **Kipps Campaign Triggers** (`NSE_ALGO_TRADER` contact segment) for the `08:55 IST` SEBI Pre-Open Mandatory Logout & MWPL >95% Ban-List broadcast.

2. **Deterministic 6-Check SEBI Policy Firewall (`lib/sebi-rules.js`):**
   - Zero LLM discretion on compliance verdicts. Evaluates every request against 6 hard rules:
     1. **Static IP Verification** (`request_ip === static_ip_bound`)
     2. **SEBI 10-OPS GCRA Rate Window** (`ops_current <= 10`, `tau = 100ms`)
     3. **12-Symbol NSE/BSE Freeze Quantity Table** (`NIFTY`, `BANKNIFTY`, `FINNIFTY`, `MIDCPNIFTY`, `SENSEX`, `BANKEX`, etc.)
     4. **NSE MWPL >95% F&O Ban-List** (`RBLBANK`, `HINDCOPPER`, `BANDHANBNK`, `CHAMBLFERT`)
     5. **Gross Intraday Exposure Credit Cap** (desk cap & ₹50L escalation threshold)
     6. **NSE LPP ±3% Execution Range Collar**

3. **Asymmetric Safety & 3-of-5 Shamir Quorum (`api/escalate-desk.js`, `api/approve-escalation.js`):**
   - **1-of-5 Emergency Trip** is permitted directly in WhatsApp so a trader can halt a runaway algo immediately.
   - **Disarming a Kill Switch, Whitelisting a Rogue IP, or Overriding Exposure >₹50L** is hard-blocked at the API layer (`execute-action.js` rejects it even if prompted) and escalated to **Kipps Live Agents / Inbox** + a **5-Member Risk Officer Quorum** requiring `3/5` distinct officer sign-offs on the FinGate Ops Console.

4. **Cryptographic Auditability (`lib/crypto-audit.js`):**
   - Pure-Node `crypto` **SHA-256 hash-chained Write-Ahead Log (WAL)** where every policy evaluation, action, escalation, campaign, and quorum sign-off links `prev_hash → entry_hash`.
   - Computes a live **binary Merkle Tree root** (`GET /api/audit-verify` walks every link to confirm `broken_links === 0`) and exports HMAC-signed **SEBI `ComplianceEvidencePack`** JSON dossiers.

---

## FinGate Enterprise Console Screenshots

### 1. Command Desk — Multi-Desk Telemetry, Exposure Scrubber & SEBI Policy Profile
![FinGate Command Desk](docs/assets/dashboard-command-desk.png)

### 2. Live WhatsApp Agent Simulator — 4-Step Auto-Resolution & Real HTTP JSON Trace
![FinGate WhatsApp Agent Simulator](docs/assets/dashboard-whatsapp-sim.png)

### 3. Quorum Escalation Desk — Kipps Live Agent Inbox Handoff & 3-of-5 Risk Officer Approval
![FinGate Quorum Escalations](docs/assets/dashboard-quorum-escalations.png)

---

## Hackathon Rubric Coverage ("Every submission must show")

| Requirement | FinGate × Kipps.AI Implementation | Live API |
| --- | --- | --- |
| **1. Contact created / updated in Kipps (tags + custom fields)** | Syncs trader contacts with tags (`NSE_ALGO_TRADER`, `SEBI_10_OPS_BREACH`, `P0_KILL_SWITCH_HALTED`, `VOICE_FALLBACK_TRIGGERED`) & custom fields (`algo_id`, `bound_static_ip`, `gross_exposure_inr`, `sebi_verdict`, `last_sha256_receipt`). Mirrors official `POST https://backend.kipps.ai/api/v1/contacts/contacts/` (supports real Bearer token via `X-Kipps-Token` or `KIPPS_API_TOKEN` env var). | `POST /api/contacts-sync` |
| **2. At least 1 AI Action** | 4-step deterministic SEBI WhatsApp pipeline (`lookup_algo_incident` → `evaluate_sebi_policy` → `execute_fingate_action` / `escalate_to_risk_desk`). | `POST /api/lookup-incident`, `/api/evaluate-policy`, `/api/execute-action`, `/api/escalate-desk` |
| **3. Contact Stage Change** | Live 6-stage CRM pipeline with full audit timeline: `INCIDENT_LOGGED` → `AI_TRIAGED` → `AUTO_RESOLVED` / `ESCALATED_P0_QUORUM` → `VOICE_CALLBACK_DISPATCHED` → `QUORUM_CLEARED`. | Automatic across all actions + `POST /api/contacts-sync` |
| **4. At least 2 Automated Follow-Ups (time- or event-based)** | **4 rules:** (1) *Event T+0s* SHA-256 Receipt & Slice Check; (2) *Time T+15m* Unresolved P0 Quorum SLA Nudge; (3) *Time 08:55 IST* Daily SEBI Pre-Open Mandatory Logout; (4) *Event/Time T+120s* Voice Callback. Mirrors `/integrations/whatsapp-agent/send-template/` & `/campaign/leads/`. | `POST /api/followups` + `POST /api/trigger-campaign` |
| **5. BONUS: Voice Fallback** | Automatically places an outbound **Kipps Voicebot Agent** callback when a P0 trader does not reply on WhatsApp within 120s **or** when Meta WhatsApp blocks delivery (`#131037` Display Name Approval pending). Mirrors `POST https://backend.kipps.ai/api/v1/contacts/contacts/from-call/`. | `POST /api/voice-fallback` |

---

## 12 Live Enterprise API Endpoints (`https://fingate-kipps.vercel.app`)

| Method | Endpoint | Role |
| --- | --- | --- |
| `POST` | `/api/lookup-incident` | **Kipps API Function 1** — Live Algo-ID / phone lookup across 8 registered desks + WAL Merkle root |
| `POST` | `/api/evaluate-policy` | **Kipps API Function 2** — Deterministic 6-check SEBI firewall (`AUTO_RESOLVABLE` vs `HUMAN_ESCALATION_REQUIRED`) |
| `POST` | `/api/execute-action` | **Kipps API Function 3** — Safe automated fixes (`CALCULATE_FREEZE_SPLIT`, `RESET_OPS_WINDOW`, `TRIP_ALGO_KILL_SWITCH`, `EXPORT_SEBI_AUDIT_PACK`) |
| `POST` | `/api/escalate-desk` | **Kipps API Function 4** — Zero-repetition P0/P1 compliance packet for Kipps Live Agent Inbox |
| `POST` | `/api/approve-escalation` | **Ops Step 5** — 3-of-5 Shamir Risk Officer quorum signing (single share or instant 3/5 completion) |
| `POST` | `/api/contacts-sync` | **Kipps Contacts CRM** — Create/update contacts, tags, custom fields & stage changes (mirrors `/api/v1/contacts/contacts/`) |
| `POST` | `/api/followups` | **Automated Follow-Ups** — Event-based & time-based WhatsApp follow-ups (mirrors `/integrations/whatsapp-agent/send-template/`) |
| `POST` | `/api/voice-fallback` | **Bonus Voice Fallback** — Outbound Kipps Voicebot call for no-reply P0 traders & Meta `#131037` mitigation (mirrors `/contacts/from-call/`) |
| `POST` | `/api/trigger-campaign` | **Kipps Campaign Trigger** — Dispatches `PRE_OPEN_LOGOUT`, `MWPL_BAN_BROADCAST`, or `POST_INCIDENT_RECAPTURE` |
| `POST` | `/api/policy-simulate` | **Live Sandbox** — Evaluates arbitrary order inputs against all 6 deterministic SEBI guardrails |
| `GET` | `/api/audit-verify` | **Cryptographic Audit** — Walks the entire SHA-256 WAL hash chain and verifies `broken_links === 0` |
| `GET` | `/api/health` | **Platform Telemetry** — Rust Singularity metrics (`42 ns` p50), WAL integrity status, and registered algo count |

---

## Repository Structure

```text
fingate-kipps/
├── lib/
│   ├── sebi-rules.js                  # 6-check SEBI 2025/0000013 policy matrix, 12-symbol freeze table, MWPL ban-list
│   ├── crypto-audit.js                # Pure-Node SHA-256 hash-chained WAL, Merkle tree root, HMAC ComplianceEvidencePack
│   └── store.js                       # 8 multi-desk Algo-IDs, 5-member Risk Officer quorum roster, 3 Kipps Campaigns
├── api/
│   ├── lookup-incident.js             # Kipps Function 1: POST /api/lookup-incident
│   ├── evaluate-policy.js             # Kipps Function 2: POST /api/evaluate-policy
│   ├── execute-action.js              # Kipps Function 3: POST /api/execute-action
│   ├── escalate-desk.js               # Kipps Function 4: POST /api/escalate-desk
│   ├── approve-escalation.js          # Step 5: POST /api/approve-escalation
│   ├── trigger-campaign.js            # Kipps Campaigns: POST /api/trigger-campaign
│   ├── policy-simulate.js             # Sandbox API: POST /api/policy-simulate
│   ├── audit-verify.js                # Cryptographic verifier: GET /api/audit-verify
│   ├── health.js                      # Enterprise health probe: GET /api/health
│   └── state.js                       # Consolidated multi-desk telemetry: GET /api/state
├── public/
│   ├── index.html                     # 7-module Apple Pro Dark Titanium Enterprise Terminal
│   ├── styles.css                     # Translucent titanium materials, specular borders, spring UI controls
│   ├── app.js                         # Critically-damped spring physics, scrubber, 8-algo fleet, live WhatsApp sim
│   └── logo.png                       # Custom brushed-titanium FinGate emblem
├── kipps-config/
│   ├── kipps_system_prompt.txt        # Production system prompt for Kipps WhatsApp AI Agent
│   ├── sebi_knowledge_base.md         # SEBI Circular 2025/0000013 Knowledge Base document
│   ├── kipps_tool_definitions.json    # Exact 4-function schema for Kipps Dashboard
│   ├── openapi-kipps-tools.json       # OpenAPI 3.1 specification for all 9 endpoints
│   └── n8n_whatsapp_workflow.json     # Importable n8n automation blueprint (08:55 IST cron + P0 webhook)
├── docs/assets/                       # Architecture & live Kipps/FinGate console screenshots
├── tests/
│   └── sebi-engine.test.mjs           # Automated unit & WAL tamper-detection suite (`npm test`)
└── package.json
```

---

## Seeded Multi-Desk Demo Scenarios

- **`ALG-NIFTY-01`** (*Rohan Mehta — Index Options Desk A*): `11/10 OPS + NIFTY Freeze Qty (2,400 > 1,800)` → **Auto-Resolved in WhatsApp** (`[1800 + 600]` @ `100ms` + SHA-256 SEBI Audit Pack).
- **`ALG-BANKN-02`** (*Priya Nair — BankNifty StatArb Desk*): `Rogue Static IP (182.74.219.91 != 49.205.18.14) + ₹68.5L Exposure + Tripped Kill Switch` → **Hard-Blocked & Escalated to Kipps Inbox (`P0_CRITICAL`)** → resolved via **3-of-5 Risk Officer Quorum**.
- **`ALG-PROP-09`** (*Vikram Singhania — Equity Futures Desk*): `RBLBANK NSE MWPL >95% F&O Ban` → Square-off only guidance + signed Compliance Evidence Pack.
- Plus 5 additional registered multi-desk algos (`ALG-FINN-04`, `ALG-SENSEX-05`, `ALG-MIDCP-06`, `ALG-OPT-07`, `ALG-ARB-08`) monitoring **`₹2.29 Cr`** total exposure.

---

## Local Verification Tests

```bash
npm test
```
Runs `tests/sebi-engine.test.mjs` (`6/6` tests passing): verifies official SEBI Circular citation, NIFTY/BANKNIFTY freeze slicing, `ALG-NIFTY-01` auto-resolution, `ALG-BANKN-02` P0 auto-disarm blocking, NSE MWPL >95% ban detection, and SHA-256 WAL hash-chain tamper detection.

---

## Kipps.AI Dashboard Configuration (Live Setup Proof)

### Kipps WhatsApp AI Agent (`FinGate Risk Concierge`) — Knowledge Base, System Prompt & Model (`GPT-5 Mini`, Temp `0.2`)
![Kipps WhatsApp AI Agent Configuration](docs/assets/kipps-agent-config.jpg)

### 4 Wired Kipps API Functions (`lookup_algo_incident`, `evaluate_sebi_policy`, `execute_fingate_action`, `escalate_to_risk_desk`)
![Kipps API Functions Setup](docs/assets/kipps-api-functions.jpg)
