<div align="center">
  <img src="public/logo.png" alt="FinGate Emblem" width="88" height="88" />
  <h1>FinGate Enterprise × Kipps.AI</h1>
  <p><strong>Deterministic SEBI 2025/0000013 Pre-Trade Risk Firewall, WhatsApp/Voice Escalation Engine &amp; CRM Platform</strong></p>

  <p>
    <a href="https://fingate-kipps.vercel.app"><img src="https://img.shields.io/badge/Live%20Console-fingate--kipps.vercel.app-6366f1?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Console" /></a>
    <a href="https://github.com/ashum9/fingateai"><img src="https://img.shields.io/badge/Core%20Rust%20Engine-42ns%20p50-10b981?style=for-the-badge&logo=rust&logoColor=white" alt="Core Rust Engine" /></a>
    <img src="https://img.shields.io/badge/SEBI%20Circular-2025%2F0000013-0f172a?style=for-the-badge" alt="SEBI Circular" />
    <img src="https://img.shields.io/badge/Tests-10%2F10%20Passing-30d158?style=for-the-badge" alt="Tests Passing" />
    <img src="https://img.shields.io/badge/Version-2.5.0-818cf8?style=for-the-badge" alt="Version 2.5.0" />
  </p>

  <p>
    <a href="#system-architecture">Architecture</a> ·
    <a href="#enterprise-console-screenshots">Screenshots</a> ·
    <a href="#live-api-reference-12-endpoints">API Reference</a> ·
    <a href="#kippsai-rest-v1-integration">Kipps Integration</a> ·
    <a href="#quickstart--verification">Quickstart</a>
  </p>
</div>

---

## Overview

Under **SEBI Circular `SEBI/HO/MIRSD/MIRSD-PoD/P/CIR/2025/0000013`** (*Safer Participation of Retail Investors in Algorithmic Trading*, Feb 4, 2025), Indian algo traders, prop desks, and mid-tier brokers must enforce strict, deterministic pre-trade controls:

| Control | Deterministic Rule |
| --- | --- |
| **10-OPS Rate Cap** | GCRA leaky bucket (`tau = 100 ms`) — 11th order in any 1,000 ms window blocked |
| **Static IP Binding** | Exact match required (`request_ip === static_ip_bound`); rogue IPs halted |
| **NSE / BSE Freeze Quantity** | 12-symbol lot-aligned cap table (`NIFTY: 1800`, `BANKNIFTY: 900`, `FINNIFTY: 1800`, `SENSEX: 1000`) |
| **MWPL >95% Ban-List** | Fresh positions blocked (`RBLBANK`, `HINDCOPPER`, `BANDHANBNK`, `CHAMBLFERT`); square-off only |
| **Gross Credit & LPP Collar** | Desk intraday exposure cap (₹50L P0 escalation threshold) + NSE `±3%` LPP execution band |
| **Asymmetric Kill Switch** | **1-of-5** instant emergency trip · **3-of-5** Shamir Risk Officer quorum required to disarm |

During live NSE/BSE market hours (`09:15–15:30 IST`), Indian broker desks coordinate on **WhatsApp** and **Voice**. Slow manual L1 triage during an order rejection costs traders lakhs — yet allowing a probabilistic LLM to unilaterally disarm a kill switch or whitelist a rogue IP violates SEBI compliance.

**FinGate Enterprise × Kipps.AI** combines:
- **Kipps WhatsApp AI Agent + Voicebot Fallback** grounded in SEBI `2025/0000013` compliance docs
- **Deterministic 6-Check Policy Firewall** (`lib/sebi-rules.js`) — zero LLM discretion on compliance overrides
- **Kipps Contacts CRM & 6-Stage Pipeline** (`lib/kipps-client.js`, `POST /api/contacts-sync`) mirroring official `backend.kipps.ai/api/v1/contacts/contacts/`
- **4 Automated Follow-Up Rules** (event-based + time-based WhatsApp templates & campaign broadcasts)
- **Asymmetric 3-of-5 Shamir Risk Officer Quorum** (`POST /api/approve-escalation`)
- **Tamper-Evident SHA-256 Hash-Chained WAL + Binary Merkle Root** (`lib/crypto-audit.js`, `GET /api/audit-verify`)

---

## System Architecture

### 1. End-to-End Platform Topology

```mermaid
flowchart TD
    Trader["Trader / Prop Desk\n(WhatsApp & Voice)"]
    KippsWA["Kipps.AI WhatsApp Agent\nFinGate Risk Concierge\n(GPT-5 Mini · Temp 0.2 · SEBI KB)"]
    KippsVoice["Kipps Voicebot Fallback\n(No Reply >120s or Meta #131037)"]
    CRM["Kipps Contacts CRM & Campaigns\n(Tags · Custom Fields · 6 Stages\n4 Automated Follow-Up Rules)"]

    subgraph Backend["FinGate Enterprise Serverless Platform (Vercel · fingate-kipps.vercel.app)"]
        S1["Step 1: POST /api/lookup-incident\n8 Multi-Desk Algos + Live Merkle Root"]
        S2["Step 2: POST /api/evaluate-policy\n6-Check Deterministic SEBI Firewall"]
        S3["Step 3A: POST /api/execute-action\nFreeze Split · GCRA Reset · 1-of-5 Trip · Audit Pack"]
        S4["Step 3B: POST /api/escalate-desk\nZero-Repetition P0/P1 Inbox Packet"]
        S5["Step 5: POST /api/approve-escalation\n3-of-5 Shamir Risk Officer Quorum"]
        SYNC["POST /api/contacts-sync\nPOST /api/followups\nPOST /api/voice-fallback"]
        WAL["SHA-256 Hash-Chained WAL + Merkle Tree\nGET /api/audit-verify · GET /api/health (api/ops.js)"]
    end

    Inbox["Kipps Live Agents / Inbox\n& FinGate Ops Console"]
    RustCore["FinGate Core Rust Engine\n(github.com/ashum9/fingateai)\n42 ns p50 · 0 B Heap · 12-Stage Singularity"]

    Trader <-->|"WhatsApp Thread"| KippsWA
    Trader <-->|"Outbound Bilingual Callback"| KippsVoice
    CRM -->|"08:55 IST / T+0s / T+15m"| Trader

    KippsWA -->|"Tool 1"| S1
    KippsWA -->|"Tool 2"| S2
    KippsVoice -->|"Same 4 Tools"| S1

    S2 -->|"AUTO_RESOLVABLE"| S3
    S2 -->|"HUMAN_ESCALATION_REQUIRED\n(Override Hard-Blocked)"| S4

    S3 -->|"SHA-256 Receipt"| KippsWA
    S4 -->|"Verified Context"| Inbox
    Inbox -->|"3-of-5 Signatures"| S5

    S3 --> SYNC
    S4 --> SYNC
    S5 --> SYNC
    SYNC <-->|"Live Bearer or Zero-Credit Mirror"| CRM

    S2 --> WAL
    S3 --> WAL
    S4 --> WAL
    S5 --> WAL
    SYNC --> WAL
    WAL -.->|"Mirrors Rust Pre-Trade Risk & WAL"| RustCore
```

### 2. CRM Contact Stage Lifecycle

```mermaid
stateDiagram-v2
    [*] --> INCIDENT_LOGGED : Algo breach / contact onboarded
    INCIDENT_LOGGED --> AI_TRIAGED : lookup_algo_incident + evaluate_sebi_policy
    AI_TRIAGED --> AUTO_RESOLVED : Freeze split / GCRA reset / Audit pack
    AI_TRIAGED --> ESCALATED_P0_QUORUM : Rogue IP / >₹50L / Disarm blocked
    ESCALATED_P0_QUORUM --> VOICE_CALLBACK_DISPATCHED : No WhatsApp reply >120s or Meta #131037
    VOICE_CALLBACK_DISPATCHED --> QUORUM_CLEARED : 3-of-5 Shamir Risk Officer sign-off
    ESCALATED_P0_QUORUM --> QUORUM_CLEARED : 3-of-5 Shamir Risk Officer sign-off
    AUTO_RESOLVED --> [*]
    QUORUM_CLEARED --> [*]
```

### 3. Multi-Step Deterministic Execution Sequence

```mermaid
sequenceDiagram
    autonumber
    participant T as Trader (WhatsApp / Voice)
    participant K as Kipps AI Agent
    participant F as FinGate SEBI Policy API
    participant C as Kipps Contacts CRM
    participant W as SHA-256 Merkle WAL
    participant H as Risk Officer Quorum Desk

    T->>K: "My NIFTY order on ALG-NIFTY-01 failed" / "Disarm ALG-BANKN-02"
    K->>F: POST /api/lookup-incident (algo_id / phone)
    F-->>K: Live telemetry (IP, 10-OPS, Exposure, Freeze Cap, Merkle Root)

    K->>F: POST /api/evaluate-policy (algo_id, requested_action)
    F->>W: Append POLICY_EVALUATED hash-chained entry

    alt Safe Deterministic Fix (AUTO_RESOLVABLE_IN_WHATSAPP)
        F-->>K: Decision: AUTO_RESOLVABLE_IN_WHATSAPP
        K->>F: POST /api/execute-action (CALCULATE_FREEZE_SPLIT / EXPORT_SEBI_AUDIT_PACK)
        F->>C: Stage -> AUTO_RESOLVED + Tag + T+0s Follow-Up #1
        F->>W: Append ACTION record + recompute Merkle Root
        F-->>K: Slices [1800 + 600] @ 100 ms + SHA-256 Receipt
        K-->>T: Verified resolution + receipt ID
    else Regulated Override (HUMAN_ESCALATION_REQUIRED)
        F-->>K: Decision: HUMAN_ESCALATION_REQUIRED (LLM hard-blocked)
        K->>F: POST /api/escalate-desk (P0_CRITICAL + verified context)
        F->>C: Stage -> ESCALATED_P0_QUORUM (Hot) + Arm T+120s Voice Fallback
        F->>W: Append ESCALATION_CREATED entry
        F-->>H: Route ESC-FG-* packet to Kipps Inbox (zero repetition)
        opt No WhatsApp Reply >120s or Meta #131037 Block
            F->>C: POST /api/voice-fallback -> /contacts/from-call/ (Stage -> VOICE_CALLBACK_DISPATCHED)
        end
        H->>F: POST /api/approve-escalation (3-of-5 Risk Officer Shares)
        F->>C: Stage -> QUORUM_CLEARED + Clearance Follow-Up
        F->>W: Append QUORUM_3_OF_5_APPROVED + Re-Arm Kill Switch
    end
```

---

## Enterprise Console Screenshots

### 1. Command Desk — Multi-Desk Telemetry, Exposure Scrubber & SEBI Policy Profile
![FinGate Command Desk](docs/assets/dashboard-command-desk.png)

### 2. Live WhatsApp Agent Simulator — 4-Step Auto-Resolution & Real HTTP JSON Trace
![FinGate WhatsApp Agent Simulator](docs/assets/dashboard-whatsapp-sim.png)

### 3. Quorum Escalation Desk — Kipps Live Agent Inbox Handoff & 3-of-5 Risk Officer Approval
![FinGate Quorum Escalations](docs/assets/dashboard-quorum-escalations.png)

---

## 10-Module Enterprise Terminal (`https://fingate-kipps.vercel.app`)

Built with an **Apple Pro Dark Titanium** design system (`backdrop-filter` translucent chrome, 1px specular catch-lights, `requestAnimationFrame` critically damped springs, 1:1 pointer scrubbing, rubber-band boundaries, and full `prefers-reduced-motion` / `prefers-reduced-transparency` support):

1. **Command Desk** — 4 KPI cards (`42 ns`, Exposure, `10-OPS`, WAL Merkle Chain), interactive scrubbing curve, rubber-band Exposure Limit ruler, live ledger, and clickable **8-Algo Fleet Monitor**.
2. **Contacts CRM** — 6-stage pipeline cards, Create/Update Contact form, live optional `X-Kipps-Token` auth tester, tags, custom fields, and per-contact stage history timeline.
3. **SEBI Policy Sandbox** — Interactive order simulator testing arbitrary NSE/BSE symbols, quantity, OPS rate, IP, exposure, and LPP deviation against all 6 deterministic rules.
4. **Quorum Escalations** — 5-member Shamir Risk Officer roster supporting individual officer signing (`1/3 → 2/3 → 3/3`) or full 3-of-5 approval.
5. **WhatsApp Agent Sim** — 4 preset multi-step flows + live free-text trader composer with real HTTP `POST` execution & JSON trace viewer.
6. **Auto Follow-Ups** — 4 event- & time-based rules (`FU-EVENT-AUDIT`, `FU-TIME-SLA15`, `FU-TIME-PREOPEN`, `FU-VOICE-FALLBACK`) with live dispatch receipts.
7. **Voice Fallback (Bonus)** — Bilingual en-IN / hi-IN outbound **Kipps Voicebot** fallback transcript & DTMF verification mitigating both `>120s` unacknowledged P0 alerts and **Meta `#131037`**.
8. **Kipps Campaigns** — 3 proactive SEBI campaign cards (`PRE_OPEN_LOGOUT`, `MWPL_BAN_BROADCAST`, `POST_INCIDENT_RECAPTURE`) with WhatsApp previews.
9. **Merkle WAL & Audit** — Live chained WAL records, one-click `Verify Hash Chain`, and downloadable HMAC-signed **SEBI `ComplianceEvidencePack`** `.json`.
10. **API & Kipps Spec** — 4-stage architecture diagram + all 12 live endpoints with one-click browser probe buttons.

---

## Live API Reference (12 Endpoints)

Base URL: **`https://fingate-kipps.vercel.app`** · CORS enabled (`X-Kipps-Token`, `X-Kipps-Signature`, `Authorization`) · Full OpenAPI 3.1 spec: [`kipps-config/openapi-kipps-tools.json`](kipps-config/openapi-kipps-tools.json)

| Method | Endpoint | Role |
| --- | --- | --- |
| `POST` | `/api/lookup-incident` | **Kipps Tool 1** — Live Algo-ID / phone lookup across 8 desks + WAL Merkle root |
| `POST` | `/api/evaluate-policy` | **Kipps Tool 2** — Deterministic 6-check SEBI firewall (`AUTO_RESOLVABLE` vs `HUMAN_ESCALATION_REQUIRED`) |
| `POST` | `/api/execute-action` | **Kipps Tool 3** — Safe fixes (`CALCULATE_FREEZE_SPLIT`, `RESET_OPS_WINDOW`, `TRIP_ALGO_KILL_SWITCH`, `EXPORT_SEBI_AUDIT_PACK`), auto-updates CRM stage & triggers Follow-Up #1 |
| `POST` | `/api/escalate-desk` | **Kipps Tool 4** — Zero-repetition P0/P1 handoff packet to Kipps Live Agent Inbox; arms T+120s Voice Fallback |
| `POST` | `/api/approve-escalation` | **Ops Step 5** — 3-of-5 Shamir Risk Officer quorum signing (single share or instant 3/5 completion) |
| `POST` | `/api/contacts-sync` | **Kipps Contacts CRM** — Create/update contacts, tags, custom fields & stage history (dual-mode live/mirror) |
| `POST` | `/api/followups` | **Automated Follow-Ups** — Event- & time-based WhatsApp templates + Kipps campaign lead sync |
| `POST` | `/api/voice-fallback` | **Voice Fallback** — Outbound Kipps Voicebot call for no-reply P0 traders & Meta `#131037` mitigation |
| `POST` | `/api/trigger-campaign` | **Kipps Campaigns** — Dispatches `PRE_OPEN_LOGOUT`, `MWPL_BAN_BROADCAST`, or `POST_INCIDENT_RECAPTURE` |
| `POST` | `/api/policy-simulate` | **Sandbox** — Evaluates arbitrary order inputs against all 6 deterministic SEBI checks |
| `GET` | `/api/audit-verify` | **Merkle WAL Verifier** — Rewritten via `vercel.json` to `api/ops.js?op=audit-verify`; walks full SHA-256 chain |
| `GET` | `/api/health` | **Health Probe** — Rewritten via `vercel.json` to `api/ops.js?op=health`; returns Rust core metrics & WAL status |

> **Deployment Note:** `/api/health` and `/api/audit-verify` are consolidated into `api/ops.js` via `vercel.json` rewrites so all 12 public routes stay within Vercel Hobby's 12 Serverless Function limit.

---

## Kipps.AI REST v1 Integration

[`lib/kipps-client.js`](lib/kipps-client.js) implements dual-mode pass-through against the official **Kipps OpenAPI 3.0.3** backend (`https://backend.kipps.ai`):

- **Zero-Credit Mirror Mode (default):** When no token is supplied, every request produces the exact upstream Kipps v1 schema payload locally without burning org credits.
- **Live Authenticated Mode:** Set `KIPPS_API_TOKEN` in Vercel Environment Variables (or pass the `X-Kipps-Token` header from the Contacts CRM tab) to dispatch live calls to:
  - `POST /api/v1/contacts/contacts/`
  - `POST /api/v1/contacts/tags/`
  - `POST /api/v1/contacts/custom-fields/`
  - `POST /api/v1/contacts/contacts/from-call/`
  - `POST /campaign/leads/`
  - `POST /integrations/whatsapp-agent/send-template/`
  - `GET  /tenant/user-profile/`

### Kipps.AI OpenAPI 3.0.3 & Onboarding Observations

Genuine schema/onboarding observations documented during integration with `https://backend.kipps.ai/api/schema/`:

1. `POST /api/auth/google/` and `POST /api/login/` declare `security: [{ ApiKey: [] }]` in the OpenAPI schema despite being unauthenticated token-issuance endpoints.
2. `securitySchemes.ApiKey` declares `in: header, name: Authorization` without specifying the required prefix (`Bearer <jwt>` vs `Token <key>` vs raw key).
3. No HMAC/signature verification header (e.g. `X-Kipps-Signature`) is documented for outbound API-function or campaign webhook calls.
4. `GET /api/schema/` returns `403 Forbidden` to Python's default `urllib` User-Agent while `curl` succeeds (`200 OK`).
5. `ContactCreateUpdateRequest` lacks a native CRM pipeline `stage` field, so multi-stage workflows must store stage inside `custom_fields.crm_stage`.
6. Fresh WhatsApp numbers encounter Meta `#131037` display-name review delays (24–72h); FinGate mitigates this directly via `/api/voice-fallback`.

---

## Kipps.AI Dashboard Configuration (Setup Proof)

### Kipps WhatsApp AI Agent (`FinGate Risk Concierge`) — Knowledge Base, System Prompt & Model (`GPT-5 Mini`, Temp `0.2`)
![Kipps WhatsApp AI Agent Configuration](docs/assets/kipps-agent-config.jpg)

### 4 Wired Kipps API Functions (`lookup_algo_incident`, `evaluate_sebi_policy`, `execute_fingate_action`, `escalate_to_risk_desk`)
![Kipps API Functions Setup](docs/assets/kipps-api-functions.jpg)

---

## Seeded Multi-Desk Demo Fleet (`₹2.29 Cr` Monitored)

| Algo-ID | Trader & Desk | Instrument | Scenario / Routing |
| --- | --- | --- | --- |
| `ALG-NIFTY-01` | Rohan Mehta · Index Options Desk A | `NIFTY26DEC24500CE` | `11/10 OPS` + Freeze Qty (`2,400 > 1,800`) → **Auto-Resolve** (`[1800 + 600]` @ 100 ms) |
| `ALG-BANKN-02` | Priya Nair · BankNifty Vol Arb Desk | `BANKNIFTY26DEC52000PE` | Rogue IP + `₹68.50L > ₹50L` + Halted Kill Switch → **P0 Quorum + Voice Fallback** |
| `ALG-PROP-09` | Vikram Singhania · Single-Stock Futures | `RBLBANK26DECFUT` | NSE MWPL `98.4%` Ban-List → **Policy Guidance** (square-off only) |
| `ALG-FINN-04` | Ananya Iyer · FinNifty Expiry Gamma | `FINNIFTY26DEC23800CE` | Freeze Qty (`3,250 > 1,800`) → **Auto-Resolve** (`[1800 + 1450]`) |
| `ALG-OPT-12` | Kabir Malhotra · BSE Sensex MM | `SENSEX26DEC81000PE` | Healthy / all 6 SEBI checks passing → **Nominal** |
| `ALG-HFT-07` | Siddharth Rao · Midcap Nifty Stat-Arb | `MIDCPNIFTY26DEC12900CE` | `12/10 OPS` GCRA rate cap → **Auto-Resolve** (100 ms pacing) |
| `ALG-ARB-15` | Meera Krishnan · Cash-Futures Basis | `RELIANCE26DECFUT` | LPP price band (`+3.45% > ±3.00%`) → **Auto-Resolve** (passive re-price) |
| `ALG-MM-03` | Devansh Joshi · Metals & PSU Futures | `HINDCOPPER26DECFUT` | NSE MWPL `96.8%` Ban-List → **Policy Guidance** (square-off only) |

---

## Repository Structure

```text
fingate-kipps/
├── lib/
│   ├── sebi-rules.js                  # 6-check SEBI 2025/0000013 policy matrix, 12-symbol freeze table, MWPL ban-list
│   ├── crypto-audit.js                # Pure-Node SHA-256 hash-chained WAL, Merkle tree root, HMAC ComplianceEvidencePack
│   ├── kipps-client.js                # Official Kipps OpenAPI 3.0.3 REST v1 client (dual-mode live / mirror)
│   └── store.js                       # 8 multi-desk Algos, CRM Contacts + 6-stage pipeline, 4 follow-up rules, 5-officer quorum
├── api/
│   ├── _store.js                      # Shared helper & client re-exports
│   ├── lookup-incident.js             # Kipps Tool 1: POST /api/lookup-incident
│   ├── evaluate-policy.js             # Kipps Tool 2: POST /api/evaluate-policy
│   ├── execute-action.js              # Kipps Tool 3: POST /api/execute-action
│   ├── escalate-desk.js               # Kipps Tool 4: POST /api/escalate-desk
│   ├── approve-escalation.js          # Step 5: POST /api/approve-escalation
│   ├── contacts-sync.js               # Kipps CRM: POST /api/contacts-sync
│   ├── followups.js                   # Follow-Ups: POST /api/followups
│   ├── voice-fallback.js              # Bonus Voice: POST /api/voice-fallback
│   ├── trigger-campaign.js            # Campaigns: POST /api/trigger-campaign
│   ├── policy-simulate.js             # Sandbox: POST /api/policy-simulate
│   ├── ops.js                         # Consolidated GET /api/health & GET /api/audit-verify
│   └── state.js                       # Full console telemetry: GET /api/state
├── public/
│   ├── index.html                     # 10-module Apple Pro Dark Titanium Enterprise Terminal
│   ├── styles.css                     # Translucent titanium chrome, specular borders, responsive grids
│   ├── app.js                         # Critically-damped springs, rubber-band scrubber, CRM/Follow-Ups/Voice/WhatsApp sims
│   └── logo.png                       # Custom brushed-titanium + crystalline indigo FinGate emblem
├── kipps-config/
│   ├── kipps_system_prompt.txt        # Production system prompt for Kipps WhatsApp / Voice Agent
│   ├── sebi_knowledge_base.md         # SEBI Circular 2025/0000013 Knowledge Base document
│   ├── kipps_tool_definitions.json    # Exact 4-function tool schema for Kipps Dashboard
│   ├── openapi-kipps-tools.json       # OpenAPI 3.1 specification for all 12 endpoints
│   └── n8n_whatsapp_workflow.json     # Importable n8n automation blueprint (08:55 IST cron + P0 webhook)
├── docs/assets/                       # Live FinGate console & Kipps dashboard screenshots
├── tests/
│   ├── sebi-engine.test.mjs           # SEBI rules, freeze slicing, P0 disarm guard & WAL tamper detection
│   └── crm-lifecycle.test.mjs         # CRM stages, follow-up rules, contact updates & Kipps v1 client payloads
├── vercel.json                        # Serverless rewrites (/api/health, /api/audit-verify) & CORS headers
└── package.json
```

---

## Quickstart & Verification

```bash
git clone https://github.com/ashum9/fingate-kipps.git
cd fingate-kipps
npm test
```

Runs **10 automated Node tests** (`tests/sebi-engine.test.mjs` + `tests/crm-lifecycle.test.mjs`, ~75 ms):
- Official SEBI Circular citation (`SEBI/HO/MIRSD/MIRSD-PoD/P/CIR/2025/0000013`)
- NSE NIFTY/BANKNIFTY freeze quantity slicing (`2,400 → [1800, 600]`)
- `ALG-NIFTY-01` auto-resolution & `ALG-BANKN-02` P0 auto-disarm hard-block
- NSE MWPL >95% ban-list detection (`RBLBANK`)
- SHA-256 WAL hash-chain integrity & tamper detection
- 6-stage CRM pipeline, event/time follow-up rules, contact tag/field merging & exact Kipps v1 REST mirror payloads

### Environment Variables (Optional)

| Variable | Default | Purpose |
| --- | --- | --- |
| `KIPPS_API_TOKEN` | *(unset — mirror mode)* | Bearer token for live pass-through sync to `https://backend.kipps.ai` |
| `KIPPS_BASE_URL` | `https://backend.kipps.ai` | Override upstream Kipps API host |
| `FINGATE_AUDIT_SECRET` | built-in dev secret | HMAC-SHA256 signing key for exported `ComplianceEvidencePack` dossiers |
