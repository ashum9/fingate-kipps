import {
  AUTOMATED_FOLLOWUP_RULES,
  SEBI_CIRCULAR,
  appendWalRecord,
  getMerkleRoot,
  getStore,
  handleCors,
  normalizeAlgoLookup,
  parseParams,
  sendKippsWhatsAppTemplate,
  sha256Hex,
  updateContactCrmState,
  upsertKippsCampaignLead,
} from './_store.js';

/**
 * Automated Time- & Event-Based Follow-Up Engine (`POST /api/followups`)
 * Executes Kipps follow-ups (WhatsApp Template + Campaign Lead updates) and records SHA-256 receipts.
 */
export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  const params = parseParams(req);
  const store = getStore();
  const token = req.headers['x-kipps-token'] || params.kipps_token || null;

  if (req.method === 'GET' && !params.rule_id) {
    return res.status(200).json({
      ok: true,
      rules: AUTOMATED_FOLLOWUP_RULES,
      history: store.followup_logs,
    });
  }

  const ruleId = String(params.rule_id || 'FU-EVENT-AUDIT').toUpperCase();
  const rule = AUTOMATED_FOLLOWUP_RULES.find((r) => r.id === ruleId) || AUTOMATED_FOLLOWUP_RULES[0];
  const incident = normalizeAlgoLookup(params.algo_id, params.phone);
  const nowIso = new Date().toISOString();

  const kippsTemplateRes = await sendKippsWhatsAppTemplate(
    {
      to: incident.phone,
      template_name: rule.template_name,
      parameters: {
        algo_id: incident.algo_id,
        trader_name: incident.trader_name,
        symbol: incident.symbol,
      },
    },
    token,
  );

  const kippsLeadRes = await upsertKippsCampaignLead(
    {
      phone_number: incident.phone,
      status: 'Contacted',
      lead_status: incident.kill_switch_state === 'TRIPPED_HALTED' ? 'Hot' : 'Warm',
    },
    token,
  );

  updateContactCrmState(incident.algo_id, {
    addTags: [rule.target_tag, 'FOLLOWUP_DELIVERED'],
    contactStatus: 'Contacted',
    customFields: { last_followup_rule: rule.id, last_followup_at: nowIso },
    trigger: `AUTOMATED_FOLLOWUP_${rule.id}`,
    actor: `Kipps::${rule.trigger_type}`,
  });

  const runId = `FU-RUN-${Date.now().toString().slice(-6)}`;
  const receiptHash = sha256Hex({ runId, rule_id: rule.id, algo_id: incident.algo_id, nowIso });

  const walEntry = appendWalRecord(store.wal, {
    algo_id: incident.algo_id,
    event_type: `FOLLOWUP_${rule.trigger_type}`,
    actor: `KippsFollowUp(${rule.id})`,
    summary: `Executed "${rule.name}" for ${incident.trader_name} (${incident.phone})`,
  });

  const entry = {
    run_id: runId,
    rule_id: rule.id,
    rule_name: rule.name,
    algo_id: incident.algo_id,
    trader_name: incident.trader_name,
    phone: incident.phone,
    trigger_type: rule.trigger_type,
    channel: rule.channel,
    status: 'DELIVERED',
    recipients: rule.id === 'FU-TIME-PREOPEN' ? Object.keys(store.contacts).length : 1,
    summary: rule.message_preview,
    sha256_receipt: receiptHash,
    wal_seq: walEntry.seq,
    executed_at: nowIso,
  };

  store.followup_logs.unshift(entry);
  if (store.followup_logs.length > 30) store.followup_logs.pop();

  store.actions.unshift({
    receipt_id: runId,
    algo_id: incident.algo_id,
    action: `FOLLOWUP_${rule.id}`,
    outcome: { status: 'FOLLOWUP_SENT', message: `${rule.name} dispatched to ${incident.trader_name}.` },
    sha256_receipt: receiptHash,
    executed_at: nowIso,
  });

  return res.status(200).json({
    ok: true,
    step: 'AUTOMATED_FOLLOWUP_EXECUTED',
    sebi_circular: SEBI_CIRCULAR,
    followup: entry,
    kipps_template_sync: kippsTemplateRes,
    kipps_lead_sync: kippsLeadRes,
    wal_merkle_root: getMerkleRoot(),
  });
}
