import {
  KIPPS_CAMPAIGN_TEMPLATES,
  SEBI_CIRCULAR,
  appendWalRecord,
  getMerkleRoot,
  getStore,
  handleCors,
  parseParams,
  sha256Hex,
} from './_store.js';

/**
 * Kipps Campaign Trigger Endpoint
 * Supports all 3 proactive SEBI WhatsApp Campaigns targeting segmented Kipps Contacts.
 */
export default function handler(req, res) {
  if (handleCors(req, res)) return;

  const params = parseParams(req);
  const store = getStore();
  const templateId = String(params.template_id || 'PRE_OPEN_LOGOUT').toUpperCase();
  const template = KIPPS_CAMPAIGN_TEMPLATES[templateId] || KIPPS_CAMPAIGN_TEMPLATES.PRE_OPEN_LOGOUT;
  const segment = String(params.segment || template.segment);
  const nowIso = new Date().toISOString();

  const targets = Object.values(store.incidents).map((i) => ({
    algo_id: i.algo_id,
    trader_name: i.trader_name,
    desk: i.desk,
    phone: i.phone,
  }));

  const campaignId = `CMP-KIPPS-${Date.now().toString().slice(-6)}`;
  const digest = sha256Hex({ campaignId, template_id: template.id, segment, targets, nowIso });

  const walEntry = appendWalRecord(store.wal, {
    algo_id: 'ALL_TRADERS',
    event_type: 'KIPPS_CAMPAIGN_DISPATCHED',
    actor: `Kipps::Campaign(${template.id})`,
    summary: `Dispatched "${template.name}" to ${targets.length} WhatsApp contacts in segment ${segment}`,
  });

  const record = {
    receipt_id: campaignId,
    algo_id: 'ALL_TRADERS',
    action: `CAMPAIGN_${template.id}`,
    outcome: {
      status: 'CAMPAIGN_DISPATCHED',
      template_id: template.id,
      campaign_name: template.name,
      segment,
      recipients_count: targets.length,
      recipients: targets,
      whatsapp_body: template.whatsapp_preview,
      mwpl_banned_symbols: store.mwpl_ban_list.filter((m) => m.status === 'BAN_ACTIVE').map((m) => m.symbol),
      message: `Dispatched "${template.name}" to ${targets.length} tagged WhatsApp contacts (${segment}).`,
    },
    sha256_receipt: digest,
    wal_seq: walEntry.seq,
    wal_merkle_root: getMerkleRoot(),
    executed_at: nowIso,
  };

  store.actions.unshift(record);
  if (store.actions.length > 40) store.actions.pop();

  return res.status(200).json({
    ok: true,
    step: 'CAMPAIGN_TRIGGER',
    sebi_circular: SEBI_CIRCULAR,
    ...record,
  });
}
