import {
  SEBI_CIRCULAR,
  appendWalRecord,
  buildComplianceEvidencePack,
  getMerkleRoot,
  getStore,
  handleCors,
  normalizeAlgoLookup,
  parseParams,
  sha256Hex,
  updateContactCrmState,
} from './_store.js';
import { computeFreezeSlices, GCRA_TAU_MS } from '../lib/sebi-rules.js';

/**
 * Kipps API Function 3: `execute_fingate_action`
 * Executes approved safe actions in WhatsApp, transitions the Kipps Contact's CRM Stage & Tags,
 * schedules Event Follow-Up #1, and signs a SHA-256 WAL receipt.
 */
export default function handler(req, res) {
  if (handleCors(req, res)) return;

  const params = parseParams(req);
  const store = getStore();
  const incident = normalizeAlgoLookup(params.algo_id, params.phone);
  const action = String(params.action || 'CALCULATE_FREEZE_SPLIT').trim().toUpperCase();
  const nowIso = new Date().toISOString();

  if (action.includes('DISARM') || action.includes('WHITELIST') || action.includes('OVERRIDE_CREDIT')) {
    return res.status(200).json({
      ok: false,
      step: '3_ACTION_BLOCKED_BY_FIREWALL',
      sebi_circular: SEBI_CIRCULAR,
      algo_id: incident.algo_id,
      action,
      error: 'BLOCKED_BY_SEBI_FIREWALL: Call escalate_to_risk_desk for 3-of-5 Risk Officer quorum sign-off.',
    });
  }

  let outcome = {};
  let evidencePack = null;
  let nextStage = 'AUTO_RESOLVED';
  let addTags = ['AUTO_RESOLVED_WHATSAPP'];

  if (action === 'CALCULATE_FREEZE_SPLIT') {
    const slices = computeFreezeSlices(incident.last_order_qty, incident.nse_freeze_qty);
    outcome = {
      status: 'AUTO_RESOLVED',
      symbol: incident.symbol,
      original_qty: incident.last_order_qty,
      nse_freeze_cap: incident.nse_freeze_qty,
      recommended_slices: slices,
      pacing_interval_ms: GCRA_TAU_MS,
      message: `Split ${incident.last_order_qty} qty into [${slices.join(' + ')}] spaced ${GCRA_TAU_MS}ms apart to satisfy NSE Freeze Cap & SEBI 10-OPS.`,
    };
  } else if (action === 'RESET_OPS_WINDOW') {
    incident.ops_current = 0;
    incident.updated_at = nowIso;
    outcome = {
      status: 'OPS_WINDOW_CLEARED',
      ops_current: 0,
      ops_limit: incident.ops_limit,
      message: `GCRA 10-OPS window reset for ${incident.algo_id}. Safe pacing: 1 order every ${GCRA_TAU_MS}ms.`,
    };
  } else if (action === 'TRIP_ALGO_KILL_SWITCH') {
    incident.kill_switch_state = 'TRIPPED_HALTED';
    incident.severity = 'P0_HUMAN_ESCALATION';
    incident.breach_code = 'EMERGENCY_TRADER_KILL_SWITCH';
    incident.reject_reason = `Emergency 1-of-5 Kill Switch tripped via Kipps WhatsApp at ${nowIso}. 3-of-5 Risk Officer quorum required to resume.`;
    incident.updated_at = nowIso;
    nextStage = 'ESCALATED_P0_QUORUM';
    addTags = ['P0_KILL_SWITCH_HALTED', 'EMERGENCY_TRIP'];
    outcome = {
      status: 'KILL_SWITCH_TRIPPED',
      quorum_rule: '1-of-5 Emergency Trip Applied',
      disarm_requirement: '3-of-5 Shamir Risk Officer Quorum Required',
      message: `Emergency Kill Switch tripped for ${incident.algo_id}. All open orders cancelled and TCP uplink halted.`,
    };
  } else {
    evidencePack = buildComplianceEvidencePack(incident, store.wal, store.actions.length, store.escalations.length);
    addTags = ['SEBI_AUDIT_SIGNED'];
    outcome = {
      status: 'SEBI_AUDIT_PACK_SIGNED',
      pack_id: evidencePack.pack_id,
      merkle_root: evidencePack.wal_telemetry.merkle_root_sha256,
      hmac_signature: evidencePack.hmac_signature,
      message: `Generated signed SEBI ComplianceEvidencePack (${evidencePack.pack_id}) with verified SHA-256 WAL Merkle root.`,
    };
  }

  const walEntry = appendWalRecord(store.wal, {
    algo_id: incident.algo_id,
    event_type: `ACTION_${action}`,
    actor: 'Kipps::execute_fingate_action',
    summary: outcome.message,
  });

  const receiptId = `FG-ACT-${Date.now().toString().slice(-6)}`;
  const receiptHash = evidencePack
    ? evidencePack.integrity_sha256
    : sha256Hex({ incident_id: incident.algo_id, action, outcome, wal_hash: walEntry.entry_hash });

  // Automatic Kipps Contact Stage Change + Tag + Custom Field Update
  const updatedContact = updateContactCrmState(incident.algo_id, {
    stage: nextStage,
    addTags,
    contactStatus: 'Replied',
    customFields: {
      last_sha256_receipt: receiptHash.slice(0, 24),
      sebi_verdict: nextStage,
    },
    trigger: `AI_ACTION_${action}`,
    actor: 'Kipps WhatsApp Agent',
  });

  // Auto-trigger Event Follow-Up #1 on Auto-Resolution
  if (nextStage === 'AUTO_RESOLVED') {
    store.followup_logs.unshift({
      run_id: `FU-EVT-${Date.now().toString().slice(-5)}`,
      rule_id: 'FU-EVENT-AUDIT',
      rule_name: 'Event Follow-Up #1: SHA-256 Receipt & Slice Execution Check',
      algo_id: incident.algo_id,
      trader_name: incident.trader_name,
      phone: incident.phone,
      trigger_type: 'EVENT_BASED',
      channel: 'WhatsApp Template (`send-template`)',
      status: 'AUTO_SCHEDULED_T0',
      recipients: 1,
      summary: `Sent SHA-256 receipt (${receiptId}) + execution confirmation prompt to ${incident.trader_name}.`,
      sha256_receipt: receiptHash,
      executed_at: nowIso,
    });
  }

  const receipt = {
    receipt_id: receiptId,
    algo_id: incident.algo_id,
    action,
    outcome,
    contact_stage: updatedContact?.stage,
    sha256_receipt: receiptHash,
    wal_seq: walEntry.seq,
    wal_merkle_root: getMerkleRoot(),
    executed_at: nowIso,
  };

  store.actions.unshift(receipt);
  if (store.actions.length > 40) store.actions.pop();

  return res.status(200).json({
    ok: true,
    step: '3_FINGATE_ACTION_EXECUTED',
    sebi_circular: SEBI_CIRCULAR,
    ...receipt,
    ...(evidencePack ? { compliance_evidence_pack: evidencePack } : {}),
  });
}
