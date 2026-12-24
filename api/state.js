import {
  AUTOMATED_FOLLOWUP_RULES,
  CRM_STAGES,
  KIPPS_CAMPAIGN_TEMPLATES,
  RISK_OFFICER_ROSTER,
  SEBI_CIRCULAR,
  getStore,
  handleCors,
  verifyWalIntegrity,
} from './_store.js';
import { NSE_FREEZE_QTY_TABLE } from '../lib/sebi-rules.js';

export default function handler(req, res) {
  if (handleCors(req, res)) return;
  const store = getStore();
  const incidents = Object.values(store.incidents);
  const contacts = Object.values(store.contacts);
  const walIntegrity = verifyWalIntegrity(store.wal);

  const totalExposureInr = incidents.reduce((sum, i) => sum + i.gross_exposure_inr, 0);
  const totalCreditCapInr = incidents.reduce((sum, i) => sum + i.credit_limit_inr, 0);
  const haltedCount = incidents.filter((i) => i.kill_switch_state === 'TRIPPED_HALTED').length;

  return res.status(200).json({
    ok: true,
    service: 'FinGate × Kipps.AI Enterprise SEBI WhatsApp Risk & CRM Platform',
    version: '2.5.0',
    sebi_circular: SEBI_CIRCULAR,
    desk_summary: {
      registered_algos: incidents.length,
      crm_contacts: contacts.length,
      halted_algos: haltedCount,
      total_exposure_inr: totalExposureInr,
      total_credit_cap_inr: totalCreditCapInr,
      pending_escalations: store.escalations.filter((e) => !String(e.status).includes('APPROVED')).length,
      followups_dispatched: store.followup_logs.length,
      voice_fallback_calls: store.voice_calls.length,
    },
    wal_integrity: walIntegrity,
    crm_stages: CRM_STAGES,
    contacts,
    incidents,
    recent_actions: store.actions,
    escalations: store.escalations,
    followup_rules: AUTOMATED_FOLLOWUP_RULES,
    followup_logs: store.followup_logs,
    voice_calls: store.voice_calls,
    wal_recent: store.wal.slice(-16).reverse(),
    risk_officers: RISK_OFFICER_ROSTER,
    campaign_templates: Object.values(KIPPS_CAMPAIGN_TEMPLATES),
    mwpl_ban_list: store.mwpl_ban_list,
    freeze_table: NSE_FREEZE_QTY_TABLE,
    server_time: new Date().toISOString(),
  });
}
