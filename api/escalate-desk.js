import {
  SEBI_CIRCULAR,
  appendWalRecord,
  getMerkleRoot,
  getStore,
  handleCors,
  normalizeAlgoLookup,
  parseParams,
  sha256Hex,
} from './_store.js';

/**
 * Kipps API Function 4: `escalate_to_risk_desk`
 * Creates a P0/P1 compliance handoff ticket for Kipps Live Agent / Inbox with zero-repetition context
 * and 3-of-5 Shamir Risk Officer quorum tracking.
 */
export default function handler(req, res) {
  if (handleCors(req, res)) return;

  const params = parseParams(req);
  const store = getStore();
  const incident = normalizeAlgoLookup(params.algo_id, params.phone);
  const nowIso = new Date().toISOString();

  const priority = String(params.priority || 'P0_CRITICAL').toUpperCase();
  const reason = String(params.reason || incident.reject_reason);
  const contextSummary = String(
    params.context_summary ||
      `Trader ${incident.trader_name} (${incident.phone}) · ${incident.algo_id} (${incident.desk}) · ${incident.symbol} · Bound IP ${incident.static_ip_bound} vs Req IP ${incident.request_ip} · Exposure ₹${(incident.gross_exposure_inr / 100000).toFixed(2)}L / Cap ₹${(incident.credit_limit_inr / 100000).toFixed(2)}L · Kill Switch ${incident.kill_switch_state}`,
  );

  const ticketId = `ESC-FG-${Date.now().toString().slice(-6)}`;
  const handoffDigest = sha256Hex({ ticketId, algo_id: incident.algo_id, priority, reason, nowIso });

  const walEntry = appendWalRecord(store.wal, {
    algo_id: incident.algo_id,
    event_type: 'ESCALATION_CREATED',
    actor: 'Kipps::escalate_to_risk_desk',
    summary: `Created ${priority} ticket ${ticketId} for Kipps Live Agent Inbox handoff`,
  });

  const ticket = {
    ticket_id: ticketId,
    algo_id: incident.algo_id,
    trader_name: incident.trader_name,
    desk: incident.desk || 'NSE F&O Desk',
    priority,
    reason,
    context_summary: contextSummary,
    sebi_circular: SEBI_CIRCULAR,
    status: 'ASSIGNED_TO_RISK_OFFICER',
    quorum_required: 3,
    quorum_signatures: [],
    sha256_handoff_digest: handoffDigest,
    wal_seq: walEntry.seq,
    created_at: nowIso,
  };

  store.escalations.unshift(ticket);
  if (store.escalations.length > 30) store.escalations.pop();

  return res.status(200).json({
    ok: true,
    step: '4_HUMAN_ESCALATION_HANDOFF',
    handoff_target: 'Kipps Live Agents / Risk Officer Inbox',
    sla_target: priority === 'P0_CRITICAL' ? '< 2 minutes' : '< 10 minutes',
    wal_merkle_root: getMerkleRoot(),
    ...ticket,
  });
}
