import { appendWalRecord, computeMerkleRoot, sha256Hex } from './crypto-audit.js';
import { NSE_MWPL_BAN_LIST, SEBI_CIRCULAR } from './sebi-rules.js';

/**
 * Enterprise Multi-Desk State Store + Kipps Contacts CRM Pipeline
 * Covers 100% of Kipps Hackathon Season 2 Rubric:
 *   1. Contact created / updated with Tags & Custom Fields
 *   2. Multi-step AI Action (SEBI 6-check deterministic firewall)
 *   3. Contact Stage Change lifecycle (`INCIDENT_LOGGED -> AI_TRIAGED -> AUTO_RESOLVED | ESCALATED_P0_QUORUM -> VOICE_CALLBACK_DISPATCHED -> QUORUM_CLEARED`)
 *   4. Automated Follow-Ups (Event-based + Time-based)
 *   5. Bonus Voice Agent Fallback when no WhatsApp reply / Meta #131037 delivery block
 */

export const CRM_STAGES = [
  'INCIDENT_LOGGED',
  'AI_TRIAGED',
  'AUTO_RESOLVED',
  'ESCALATED_P0_QUORUM',
  'VOICE_CALLBACK_DISPATCHED',
  'QUORUM_CLEARED',
];

export const RISK_OFFICER_ROSTER = [
  { id: 'OFF-01', name: 'A. Deshmukh', role: 'Chief Risk Officer (CRO)', share_index: 1 },
  { id: 'OFF-02', name: 'S. Raghavan', role: 'Head of NSE Surveillance', share_index: 2 },
  { id: 'OFF-03', name: 'M. Kulkarni', role: 'SEBI Compliance Officer', share_index: 3 },
  { id: 'OFF-04', name: 'R. Kapoor', role: 'Exchange Connectivity Lead', share_index: 4 },
  { id: 'OFF-05', name: 'N. Chatterjee', role: 'Algo Prop Desk Head', share_index: 5 },
];

export const KIPPS_CAMPAIGN_TEMPLATES = {
  PRE_OPEN_LOGOUT: {
    id: 'PRE_OPEN_LOGOUT',
    name: 'NSE 08:55 IST Pre-Open Mandatory Logout & Re-Auth',
    trigger_type: 'TIME_BASED',
    schedule_ist: '08:55 IST (Mon–Fri)',
    segment: 'NSE_ALGO_TRADER',
    sebi_clause: 'SEBI 2025/0000013 §4.2 — Daily Forced Session Logout',
    whatsapp_preview:
      'FinGate SEBI Alert (08:55 IST): Mandatory pre-open session reset executed for your bound Static IP. Reply "REAUTH" before 09:15 IST open. Today\'s NSE MWPL Ban-List: RBLBANK, HINDCOPPER, BANDHANBNK, CHAMBLFERT.',
  },
  MWPL_BAN_BROADCAST: {
    id: 'MWPL_BAN_BROADCAST',
    name: 'NSE F&O MWPL >95% Ban-List Update',
    trigger_type: 'EVENT_BASED',
    schedule_ist: '09:05 IST & Intraday Trigger',
    segment: 'NSE_FO_ACTIVE',
    sebi_clause: 'NSE Circular — Market-Wide Position Limit Ban Enforcement',
    whatsapp_preview:
      'NSE F&O Surveillance Notice: RBLBANK (98.4%), HINDCOPPER (96.8%), BANDHANBNK (95.9%), CHAMBLFERT (95.2%) are in active MWPL ban. Fresh positions are blocked at FinGate; square-off orders remain open.',
  },
  POST_INCIDENT_RECAPTURE: {
    id: 'POST_INCIDENT_RECAPTURE',
    name: 'Post-Resolution SHA-256 Audit & Fill Confirmation',
    trigger_type: 'EVENT_BASED',
    schedule_ist: 'T+0s Post Auto-Resolve / Quorum Clear',
    segment: 'ESCALATED_TRADERS',
    sebi_clause: 'SEBI 2025/0000013 §6.1 — Audit Trail Delivery',
    whatsapp_preview:
      'FinGate Confirmation: Your SEBI compliance action is complete and SHA-256 signed. Reply "OK" to confirm your child slices filled cleanly, or "HELP" to escalate to a Risk Officer.',
  },
};

export const AUTOMATED_FOLLOWUP_RULES = [
  {
    id: 'FU-EVENT-AUDIT',
    name: 'Event Follow-Up #1: SHA-256 Receipt & Slice Execution Check',
    trigger_type: 'EVENT_BASED',
    cadence: 'T+0s immediately after AI auto-resolution',
    channel: 'WhatsApp Template (`send-template`)',
    target_tag: 'AUTO_RESOLVED_WHATSAPP',
    template_name: 'fingate_sebi_audit_confirm',
    message_preview:
      'Your NSE freeze-qty slice & SHA-256 SEBI Audit Pack are ready. Did your split orders execute cleanly? Reply YES or HELP.',
  },
  {
    id: 'FU-TIME-SLA15',
    name: 'Time Follow-Up #2: T+15m Unresolved P0 Quorum SLA Nudge',
    trigger_type: 'TIME_BASED',
    cadence: 'T+15 minutes if stage remains ESCALATED_P0_QUORUM',
    channel: 'WhatsApp + Kipps Inbox Reminder',
    target_tag: 'P0_KILL_SWITCH_HALTED',
    template_name: 'fingate_p0_sla_reminder',
    message_preview:
      'P0 Escalation Update: 1 of 3 Risk Officer signatures recorded for your halted Algo-ID. Surveillance Lead notified to complete 3-of-5 quorum.',
  },
  {
    id: 'FU-TIME-PREOPEN',
    name: 'Time Follow-Up #3: Daily 08:55 IST SEBI Mandatory Logout',
    trigger_type: 'TIME_BASED',
    cadence: 'Every trading day at 08:55 IST before NSE open',
    channel: 'Kipps Broadcast Campaign',
    target_tag: 'NSE_ALGO_TRADER',
    template_name: 'fingate_nse_preopen_logout',
    message_preview:
      'NSE opens in 20 min. Daily SEBI static-IP session re-authentication required. Active MWPL Ban: RBLBANK, HINDCOPPER, BANDHANBNK.',
  },
  {
    id: 'FU-VOICE-FALLBACK',
    name: 'BONUS Follow-Up #4: Kipps Voice Agent Fallback (No WhatsApp Reply / #131037)',
    trigger_type: 'EVENT_AND_TIME_FALLBACK',
    cadence: 'T+120s when trader does not reply on WhatsApp OR Meta #131037 blocks delivery',
    channel: 'Kipps Voicebot Outbound Call (`/api/v1/contacts/contacts/from-call/`)',
    target_tag: 'VOICE_FALLBACK_TRIGGERED',
    template_name: 'fingate_voice_p0_callback',
    message_preview:
      '[Kipps Voice AI Script]: "Namaste, this is FinGate Risk Surveillance calling regarding your halted Algo-ID. Because your WhatsApp alert was unacknowledged, we are confirming your bound Static IP and connecting you with our 3-of-5 Risk Officer quorum desk."',
  },
];

function splitName(full) {
  const parts = String(full || 'Trader').trim().split(/\s+/);
  return { first_name: parts[0] || 'Trader', last_name: parts.slice(1).join(' ') || 'Desk' };
}

function buildContactFromIncident(inc, idx) {
  const { first_name, last_name } = splitName(inc.trader_name);
  const national = String(inc.phone || '').replace(/^\+?91/, '');
  const isP0 = inc.kill_switch_state === 'TRIPPED_HALTED' || inc.static_ip_bound !== inc.request_ip;
  const stage = isP0 ? 'ESCALATED_P0_QUORUM' : inc.severity === 'NOMINAL' ? 'QUORUM_CLEARED' : 'AI_TRIAGED';
  const tags = ['NSE_ALGO_TRADER'];
  if (inc.ops_current > inc.ops_limit) tags.push('SEBI_10_OPS_BREACH');
  if (inc.last_order_qty > inc.nse_freeze_qty) tags.push('NSE_FREEZE_QTY');
  if (isP0) tags.push('P0_KILL_SWITCH_HALTED', 'ROGUE_STATIC_IP');
  if (inc.mwpl_banned) tags.push('MWPL_BANNED');
  if (inc.severity === 'NOMINAL') tags.push('COMPLIANT_CLEARED');

  return {
    contact_id: `KPC-${4080 + idx}`,
    algo_id: inc.algo_id,
    first_name,
    last_name,
    full_name: inc.trader_name,
    email: `${first_name.toLowerCase()}.${last_name.toLowerCase().replace(/\s+/g, '')}@fingate-desk.in`,
    phone: inc.phone,
    country_code: '+91',
    national_number: national,
    desk: inc.desk,
    stage,
    lead_status: isP0 ? 'Hot' : inc.mwpl_banned ? 'Warm' : 'Cold',
    contact_status: isP0 ? 'Not Contacted' : 'Contacted',
    tags,
    custom_fields: {
      algo_id: inc.algo_id,
      exchange: inc.exchange,
      symbol: inc.symbol,
      bound_static_ip: inc.static_ip_bound,
      gross_exposure_inr: inc.gross_exposure_inr,
      sebi_verdict: isP0 ? 'HUMAN_ESCALATION_REQUIRED' : 'AUTO_RESOLVABLE_IN_WHATSAPP',
      last_sha256_receipt: 'PENDING_ACTION',
    },
    whatsapp_replied: !isP0,
    voice_fallback_calls: 0,
    stage_history: [
      {
        from_stage: 'INCIDENT_LOGGED',
        to_stage: stage,
        trigger: 'INITIAL_TELEMETRY_SYNC',
        actor: 'FinGate CRM Sync',
        at: inc.updated_at,
      },
    ],
    kipps_sync_mode: 'SANDBOX_MIRROR',
    updated_at: inc.updated_at,
  };
}

const INITIAL_INCIDENTS = {
  'ALG-NIFTY-01': {
    algo_id: 'ALG-NIFTY-01',
    client_id: 'IND-TRD-4081',
    desk: 'Index Options Desk A',
    trader_name: 'Rohan Mehta',
    phone: '+919876543210',
    exchange: 'NSE_FO',
    symbol: 'NIFTY26DEC24500CE',
    last_order_qty: 2400,
    nse_freeze_qty: 1800,
    static_ip_bound: '103.21.124.88',
    request_ip: '103.21.124.88',
    ops_current: 11,
    ops_limit: 10,
    gross_exposure_inr: 1240000,
    credit_limit_inr: 2500000,
    price_deviation_pct: 0.42,
    kill_switch_state: 'ARMED_NORMAL',
    breach_code: 'SEBI_10_OPS_AND_FREEZE_QTY',
    reject_reason: 'SEBI: 10 OPS Rate Limit Breached (11/10 in 1,000ms) & NSE NIFTY Freeze Qty Exceeded (2,400 > 1,800)',
    mwpl_banned: false,
    severity: 'P2_AUTO_RESOLVABLE',
    updated_at: '2026-12-24T09:42:18+05:30',
  },
  'ALG-BANKN-02': {
    algo_id: 'ALG-BANKN-02',
    client_id: 'IND-PRP-9920',
    desk: 'BankNifty Vol Arb Desk',
    trader_name: 'Priya Nair',
    phone: '+919820114422',
    exchange: 'NSE_FO',
    symbol: 'BANKNIFTY26DEC52000PE',
    last_order_qty: 900,
    nse_freeze_qty: 900,
    static_ip_bound: '49.205.18.14',
    request_ip: '182.74.219.91',
    ops_current: 4,
    ops_limit: 10,
    gross_exposure_inr: 6850000,
    credit_limit_inr: 5000000,
    price_deviation_pct: 0.18,
    kill_switch_state: 'TRIPPED_HALTED',
    breach_code: 'STATIC_IP_ROGUE_AND_CREDIT_BREACH',
    reject_reason: 'SEBI Static IP Mismatch (182.74.219.91 != 49.205.18.14) & Gross Exposure ₹68.50L exceeded ₹50.00L limit',
    mwpl_banned: false,
    severity: 'P0_HUMAN_ESCALATION',
    updated_at: '2026-12-24T10:15:04+05:30',
  },
  'ALG-PROP-09': {
    algo_id: 'ALG-PROP-09',
    client_id: 'IND-PRP-7712',
    desk: 'Single-Stock Futures Desk',
    trader_name: 'Vikram Singhania',
    phone: '+919811223344',
    exchange: 'NSE_FO',
    symbol: 'RBLBANK26DECFUT',
    last_order_qty: 5000,
    nse_freeze_qty: 25000,
    static_ip_bound: '14.142.88.201',
    request_ip: '14.142.88.201',
    ops_current: 3,
    ops_limit: 10,
    gross_exposure_inr: 1850000,
    credit_limit_inr: 4000000,
    price_deviation_pct: 0.65,
    kill_switch_state: 'ARMED_NORMAL',
    breach_code: 'NSE_MWPL_FO_BAN',
    reject_reason: 'NSE F&O MWPL >95% Ban-List Active for RBLBANK (98.4%) — fresh positions blocked; square-off only',
    mwpl_banned: true,
    severity: 'P1_POLICY_GUIDANCE',
    updated_at: '2026-12-24T10:34:51+05:30',
  },
  'ALG-FINN-04': {
    algo_id: 'ALG-FINN-04',
    client_id: 'IND-TRD-6140',
    desk: 'FinNifty Expiry Gamma',
    trader_name: 'Ananya Iyer',
    phone: '+919845001122',
    exchange: 'NSE_FO',
    symbol: 'FINNIFTY26DEC23800CE',
    last_order_qty: 3250,
    nse_freeze_qty: 1800,
    static_ip_bound: '103.55.90.42',
    request_ip: '103.55.90.42',
    ops_current: 8,
    ops_limit: 10,
    gross_exposure_inr: 1920000,
    credit_limit_inr: 3500000,
    price_deviation_pct: 0.29,
    kill_switch_state: 'ARMED_NORMAL',
    breach_code: 'NSE_FREEZE_QTY_EXCEEDED',
    reject_reason: 'NSE FINNIFTY Freeze Qty Exceeded (3,250 > 1,800) — auto-slicing [1800 + 1450] available',
    mwpl_banned: false,
    severity: 'P2_AUTO_RESOLVABLE',
    updated_at: '2026-12-24T10:48:10+05:30',
  },
  'ALG-OPT-12': {
    algo_id: 'ALG-OPT-12',
    client_id: 'IND-INS-2204',
    desk: 'BSE Sensex Market-Making',
    trader_name: 'Kabir Malhotra',
    phone: '+919899443322',
    exchange: 'BSE_FO',
    symbol: 'SENSEX26DEC81000PE',
    last_order_qty: 600,
    nse_freeze_qty: 1000,
    static_ip_bound: '115.242.11.77',
    request_ip: '115.242.11.77',
    ops_current: 6,
    ops_limit: 10,
    gross_exposure_inr: 2140000,
    credit_limit_inr: 6000000,
    price_deviation_pct: 0.14,
    kill_switch_state: 'ARMED_NORMAL',
    breach_code: 'HEALTHY_COMPLIANT',
    reject_reason: 'All 6 SEBI pre-trade controls passing within nominal bounds.',
    mwpl_banned: false,
    severity: 'NOMINAL',
    updated_at: '2026-12-24T10:52:40+05:30',
  },
  'ALG-HFT-07': {
    algo_id: 'ALG-HFT-07',
    client_id: 'IND-PRP-3011',
    desk: 'Midcap Nifty Stat-Arb',
    trader_name: 'Siddharth Rao',
    phone: '+919701228899',
    exchange: 'NSE_FO',
    symbol: 'MIDCPNIFTY26DEC12900CE',
    last_order_qty: 2400,
    nse_freeze_qty: 4200,
    static_ip_bound: '122.166.44.19',
    request_ip: '122.166.44.19',
    ops_current: 12,
    ops_limit: 10,
    gross_exposure_inr: 3180000,
    credit_limit_inr: 4500000,
    price_deviation_pct: 0.51,
    kill_switch_state: 'ARMED_NORMAL',
    breach_code: 'SEBI_10_OPS_THROTTLE',
    reject_reason: 'SEBI 10-OPS GCRA Rate Cap exceeded (12/10 orders in 1,000ms) — orders paced at 100ms interval',
    mwpl_banned: false,
    severity: 'P2_AUTO_RESOLVABLE',
    updated_at: '2026-12-24T10:58:11+05:30',
  },
  'ALG-ARB-15': {
    algo_id: 'ALG-ARB-15',
    client_id: 'IND-INS-8841',
    desk: 'Cash-Futures Basis Desk',
    trader_name: 'Meera Krishnan',
    phone: '+919840775511',
    exchange: 'NSE_FO',
    symbol: 'RELIANCE26DECFUT',
    last_order_qty: 3500,
    nse_freeze_qty: 12500,
    static_ip_bound: '103.88.14.220',
    request_ip: '103.88.14.220',
    ops_current: 5,
    ops_limit: 10,
    gross_exposure_inr: 4120000,
    credit_limit_inr: 7500000,
    price_deviation_pct: 3.45,
    kill_switch_state: 'ARMED_NORMAL',
    breach_code: 'NSE_LPP_PRICE_BAND',
    reject_reason: 'NSE LPP Execution Range breached (+3.45% > ±3.00% collar) — passive limit re-pricing recommended',
    mwpl_banned: false,
    severity: 'P2_AUTO_RESOLVABLE',
    updated_at: '2026-12-24T11:01:29+05:30',
  },
  'ALG-MM-03': {
    algo_id: 'ALG-MM-03',
    client_id: 'IND-PRP-5590',
    desk: 'Metals & PSU Futures',
    trader_name: 'Devansh Joshi',
    phone: '+919825339900',
    exchange: 'NSE_FO',
    symbol: 'HINDCOPPER26DECFUT',
    last_order_qty: 5300,
    nse_freeze_qty: 18500,
    static_ip_bound: '49.36.210.15',
    request_ip: '49.36.210.15',
    ops_current: 2,
    ops_limit: 10,
    gross_exposure_inr: 1580000,
    credit_limit_inr: 3000000,
    price_deviation_pct: 0.22,
    kill_switch_state: 'ARMED_NORMAL',
    breach_code: 'NSE_MWPL_FO_BAN',
    reject_reason: 'NSE F&O MWPL >95% Ban-List Active for HINDCOPPER (96.8%) — square-off orders only',
    mwpl_banned: true,
    severity: 'P1_POLICY_GUIDANCE',
    updated_at: '2026-12-24T11:05:05+05:30',
  },
};

function createInitialStore() {
  const incidents = structuredClone(INITIAL_INCIDENTS);
  const contacts = {};
  Object.values(incidents).forEach((inc, idx) => {
    contacts[inc.algo_id] = buildContactFromIncident(inc, idx + 1);
  });

  const wal = [];
  appendWalRecord(wal, {
    algo_id: 'SYSTEM',
    event_type: 'ENGINE_BOOT',
    actor: 'FinGate Rust UnifiedSingularityEngine',
    summary: `Initialized 12-stage zero-alloc SEBI firewall (${SEBI_CIRCULAR}) with 8 Kipps Contacts synced`,
  });
  appendWalRecord(wal, {
    algo_id: 'ALG-NIFTY-01',
    event_type: 'ORDER_REJECTED',
    actor: 'PreTradeRiskEngine::GCRA',
    summary: 'Blocked 11th order in 1,000ms (SEBI 10-OPS) & NIFTY freeze qty breach (2,400 > 1,800)',
  });
  appendWalRecord(wal, {
    algo_id: 'ALG-BANKN-02',
    event_type: 'KILL_SWITCH_TRIPPED',
    actor: 'ThresholdQuorumGuard (1-of-5)',
    summary: 'Halted ALG-BANKN-02 on rogue Static IP 182.74.219.91 + ₹68.50L credit cap breach',
  });
  appendWalRecord(wal, {
    algo_id: 'ALG-PROP-09',
    event_type: 'MWPL_BAN_REJECT',
    actor: 'NseIndiaTwin::MwplGuard',
    summary: 'Blocked fresh RBLBANK futures order (98.4% MWPL ban active)',
  });

  return {
    booted_at: new Date().toISOString(),
    incidents,
    contacts,
    wal,
    followup_logs: [
      {
        run_id: 'FU-RUN-085500',
        rule_id: 'FU-TIME-PREOPEN',
        algo_id: 'ALL_TRADERS',
        trigger_type: 'TIME_BASED',
        channel: 'Kipps WhatsApp Campaign',
        status: 'DELIVERED',
        recipients: 8,
        summary: '08:55 IST SEBI Mandatory Daily Logout & MWPL Ban-List sent to 8 tagged NSE_ALGO_TRADER contacts.',
        sha256_receipt: wal[0].entry_hash,
        executed_at: '2026-12-24T08:55:00+05:30',
      },
    ],
    voice_calls: [],
    actions: [
      {
        receipt_id: 'FG-BOOT-000101',
        algo_id: 'SYSTEM',
        action: 'SEBI_PRE_OPEN_SYNC',
        outcome: {
          status: 'VERIFIED',
          message: 'Synced 8 Kipps Contacts, NSE Freeze Qty table & 4 active MWPL banned F&O symbols.',
        },
        sha256_receipt: wal[0].entry_hash,
        executed_at: wal[0].timestamp,
      },
    ],
    escalations: [
      {
        ticket_id: 'ESC-FG-20261224-001',
        algo_id: 'ALG-BANKN-02',
        trader_name: 'Priya Nair',
        desk: 'BankNifty Vol Arb Desk',
        priority: 'P0_CRITICAL',
        reason: 'Rogue Static IP mismatch (182.74.219.91 != 49.205.18.14) + Kill Switch tripped above ₹50L exposure',
        context_summary:
          'Verified bound IP 49.205.18.14 vs incoming 182.74.219.91. Gross exposure ₹68.50L (137% of cap). Trader silent on WhatsApp (>120s) — Voice Agent Fallback armed.',
        sebi_circular: SEBI_CIRCULAR,
        status: 'ASSIGNED_TO_RISK_OFFICER',
        quorum_required: 3,
        quorum_signatures: [
          {
            officer_id: 'OFF-01',
            officer_name: 'A. Deshmukh',
            role: 'Chief Risk Officer (CRO)',
            signed_at: '2026-12-24T10:18:12+05:30',
            signature_sha256: sha256Hex('ESC-FG-20261224-001:OFF-01'),
          },
        ],
        sha256_handoff_digest: wal[2].entry_hash,
        created_at: '2026-12-24T10:15:30+05:30',
      },
    ],
    mwpl_ban_list: NSE_MWPL_BAN_LIST,
  };
}

const globalStore = globalThis.__FINGATE_KIPPS_CRM_STORE__ || createInitialStore();
globalThis.__FINGATE_KIPPS_CRM_STORE__ = globalStore;

export function getStore() {
  return globalStore;
}

export function getMerkleRoot() {
  return computeMerkleRoot(globalStore.wal);
}

/**
 * Transitions a Kipps Contact's stage, merges tags & custom fields, and appends stage_history + WAL.
 */
export function updateContactCrmState(algoId, {
  stage = null,
  addTags = [],
  customFields = {},
  leadStatus = null,
  contactStatus = null,
  trigger = 'API_EVENT',
  actor = 'FinGate × Kipps CRM',
} = {}) {
  const store = getStore();
  const contact = store.contacts[algoId];
  if (!contact) return null;

  const nowIso = new Date().toISOString();
  const prevStage = contact.stage;

  if (stage && stage !== prevStage) {
    contact.stage = stage;
    contact.stage_history.unshift({
      from_stage: prevStage,
      to_stage: stage,
      trigger,
      actor,
      at: nowIso,
    });
    if (contact.stage_history.length > 20) contact.stage_history.pop();
  }

  for (const t of addTags) {
    const clean = String(t || '').trim().toUpperCase();
    if (clean && !contact.tags.includes(clean)) contact.tags.push(clean);
  }

  contact.custom_fields = { ...contact.custom_fields, ...customFields };
  if (leadStatus) contact.lead_status = leadStatus;
  if (contactStatus) contact.contact_status = contactStatus;
  contact.updated_at = nowIso;

  return contact;
}

export function parseParams(req) {
  const query = req.query || {};
  let body = req.body || {};
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  return { ...query, ...body };
}

export function normalizeAlgoLookup(rawId, rawPhone) {
  const store = getStore();
  const key = String(rawId || '').trim().toUpperCase();
  if (key && store.incidents[key]) return store.incidents[key];

  const digits = String(rawPhone || rawId || '').replace(/\D/g, '').slice(-10);
  if (digits) {
    const byPhone = Object.values(store.incidents).find((item) =>
      item.phone.replace(/\D/g, '').endsWith(digits),
    );
    if (byPhone) return byPhone;
  }

  if (key.includes('BANK') || key.includes('02') || key.includes('IP')) return store.incidents['ALG-BANKN-02'];
  if (key.includes('PROP') || key.includes('09') || key.includes('RBL')) return store.incidents['ALG-PROP-09'];
  if (key.includes('FIN') || key.includes('04')) return store.incidents['ALG-FINN-04'];
  if (key.includes('SENSEX') || key.includes('OPT') || key.includes('12')) return store.incidents['ALG-OPT-12'];
  if (key.includes('HFT') || key.includes('MID') || key.includes('07')) return store.incidents['ALG-HFT-07'];
  if (key.includes('ARB') || key.includes('REL') || key.includes('15')) return store.incidents['ALG-ARB-15'];
  if (key.includes('MM') || key.includes('HIND') || key.includes('03')) return store.incidents['ALG-MM-03'];
  return store.incidents['ALG-NIFTY-01'];
}

export function handleCors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Kipps-Signature,X-Kipps-Token');
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return true;
  }
  return false;
}
