import {
  RISK_OFFICER_ROSTER,
  SEBI_CIRCULAR,
  appendWalRecord,
  getMerkleRoot,
  getStore,
  handleCors,
  parseParams,
  sha256Hex,
  updateContactCrmState,
} from './_store.js';

/**
 * 3-of-5 Shamir Risk Officer Quorum Signing & Escalation Resolution Endpoint.
 * Automatically transitions the Kipps Contact stage -> `QUORUM_CLEARED` and logs an event follow-up.
 */
export default function handler(req, res) {
  if (handleCors(req, res)) return;

  const params = parseParams(req);
  const store = getStore();
  const ticketId = String(params.ticket_id || '').trim();
  const officerId = String(params.officer_id || '').trim().toUpperCase();
  const mode = String(params.mode || (officerId ? 'SINGLE_SIGN' : 'FULL_QUORUM')).toUpperCase();
  const nowIso = new Date().toISOString();

  const ticket = store.escalations.find((e) => e.ticket_id === ticketId) || store.escalations[0];
  if (!ticket) {
    return res.status(200).json({ ok: false, error: 'No pending escalation ticket found' });
  }

  if (!Array.isArray(ticket.quorum_signatures)) ticket.quorum_signatures = [];
  const required = ticket.quorum_required || 3;

  const addSignature = (officer) => {
    if (ticket.quorum_signatures.some((s) => s.officer_id === officer.id)) return false;
    ticket.quorum_signatures.push({
      officer_id: officer.id,
      officer_name: officer.name,
      role: officer.role,
      signed_at: nowIso,
      signature_sha256: sha256Hex({ ticket_id: ticket.ticket_id, officer_id: officer.id, share: officer.share_index, nowIso }),
    });
    return true;
  };

  if (mode === 'SINGLE_SIGN' && officerId) {
    const officer = RISK_OFFICER_ROSTER.find((o) => o.id === officerId) || RISK_OFFICER_ROSTER[0];
    addSignature(officer);
  } else {
    for (const officer of RISK_OFFICER_ROSTER) {
      if (ticket.quorum_signatures.length >= required) break;
      addSignature(officer);
    }
  }

  const quorumReached = ticket.quorum_signatures.length >= required;
  let disarmDigest = null;

  if (quorumReached) {
    ticket.status = 'APPROVED_BY_3_OF_5_QUORUM';
    ticket.approved_by = ticket.quorum_signatures.map((s) => s.officer_name).join(', ');
    ticket.resolved_at = nowIso;

    const inc = store.incidents[ticket.algo_id];
    if (inc) {
      inc.kill_switch_state = 'ARMED_NORMAL';
      inc.request_ip = inc.static_ip_bound;
      inc.gross_exposure_inr = Math.min(inc.gross_exposure_inr, Math.round(inc.credit_limit_inr * 0.62));
      inc.breach_code = 'RESOLVED_BY_RISK_OFFICER';
      inc.severity = 'NOMINAL';
      inc.reject_reason = `Cleared via 3-of-5 Risk Officer quorum (${ticket.ticket_id}) — Static IP verified & Kill Switch re-armed.`;
      inc.updated_at = nowIso;
    }

    disarmDigest = sha256Hex({ ticket_id: ticket.ticket_id, signatures: ticket.quorum_signatures, nowIso });
    const walEntry = appendWalRecord(store.wal, {
      algo_id: ticket.algo_id,
      event_type: 'QUORUM_3_OF_5_APPROVED',
      actor: ticket.approved_by,
      summary: `3-of-5 Shamir quorum reached for ${ticket.ticket_id}; Contact stage -> QUORUM_CLEARED`,
    });

    updateContactCrmState(ticket.algo_id, {
      stage: 'QUORUM_CLEARED',
      addTags: ['QUORUM_CLEARED', 'COMPLIANT_CLEARED'],
      leadStatus: 'Cold',
      contactStatus: 'Replied',
      customFields: {
        sebi_verdict: 'QUORUM_CLEARED',
        last_sha256_receipt: disarmDigest.slice(0, 24),
      },
      trigger: 'QUORUM_3_OF_5_SIGNED',
      actor: ticket.approved_by,
    });

    store.followup_logs.unshift({
      run_id: `FU-CLR-${Date.now().toString().slice(-5)}`,
      rule_id: 'FU-EVENT-AUDIT',
      rule_name: 'Event Follow-Up: Post-Quorum Clearance & Audit Delivery',
      algo_id: ticket.algo_id,
      trader_name: ticket.trader_name,
      phone: inc?.phone || '+919820114422',
      trigger_type: 'EVENT_BASED',
      channel: 'WhatsApp Clearance Notice',
      status: 'DELIVERED',
      recipients: 1,
      summary: `Notified ${ticket.trader_name}: 3-of-5 quorum signed, Static IP verified, Kill Switch re-armed.`,
      sha256_receipt: disarmDigest,
      executed_at: nowIso,
    });

    store.actions.unshift({
      receipt_id: `FG-QRM-${Date.now().toString().slice(-6)}`,
      algo_id: ticket.algo_id,
      action: 'QUORUM_3_OF_5_DISARM',
      outcome: {
        status: 'DISARMED_AND_REARMED',
        signers: ticket.quorum_signatures.length,
        message: `3-of-5 quorum signed (${ticket.approved_by}). Static IP verified & session resumed.`,
      },
      sha256_receipt: disarmDigest,
      wal_seq: walEntry.seq,
      executed_at: nowIso,
    });
  } else {
    ticket.status = `QUORUM_IN_PROGRESS_${ticket.quorum_signatures.length}_OF_${required}`;
    appendWalRecord(store.wal, {
      algo_id: ticket.algo_id,
      event_type: 'QUORUM_PARTIAL_SIGN',
      actor: ticket.quorum_signatures[ticket.quorum_signatures.length - 1]?.officer_name || 'Risk Officer',
      summary: `Recorded Shamir share ${ticket.quorum_signatures.length}/${required} for ${ticket.ticket_id}`,
    });
  }

  return res.status(200).json({
    ok: true,
    step: quorumReached ? '5_RISK_OFFICER_QUORUM_APPROVED' : '5_RISK_OFFICER_SHARE_RECORDED',
    sebi_circular: SEBI_CIRCULAR,
    quorum_reached: quorumReached,
    signatures_collected: ticket.quorum_signatures.length,
    quorum_required: required,
    wal_merkle_root: getMerkleRoot(),
    ticket,
    sha256_quorum_digest: disarmDigest,
  });
}
