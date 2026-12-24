import {
  SEBI_CIRCULAR,
  appendWalRecord,
  checkKippsProfile,
  getMerkleRoot,
  getStore,
  handleCors,
  parseParams,
  sha256Hex,
  updateContactCrmState,
  upsertKippsContact,
} from './_store.js';

/**
 * Kipps Contacts CRM Sync Endpoint (`POST /api/contacts-sync`)
 *  - Creates a brand-new trader contact OR updates an existing contact's stage, tags, and custom fields.
 *  - Mirrors exact `POST https://backend.kipps.ai/api/v1/contacts/contacts/` OpenAPI 3.0.3 schema.
 *  - Supports live Kipps Bearer token via `X-Kipps-Token` header, `kipps_token` param, or `KIPPS_API_TOKEN` env var.
 */
export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  const params = parseParams(req);
  const store = getStore();
  const token = req.headers['x-kipps-token'] || params.kipps_token || null;

  // Optional live connection check against `GET https://backend.kipps.ai/tenant/user-profile/`
  if (params.action === 'TEST_CONNECTION') {
    const profile = await checkKippsProfile(token);
    return res.status(200).json({ ok: true, action: 'TEST_CONNECTION', kipps_upstream: profile });
  }

  const nowIso = new Date().toISOString();
  const algoId = String(params.algo_id || '').trim().toUpperCase() || `ALG-NEW-${Date.now().toString().slice(-3)}`;
  const existing = store.contacts[algoId];

  let contact;
  let operation;

  if (existing) {
    operation = 'CONTACT_UPDATED';
    const rawTags = Array.isArray(params.tags)
      ? params.tags
      : String(params.tags || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);

    contact = updateContactCrmState(algoId, {
      stage: params.stage || null,
      addTags: rawTags,
      customFields: params.custom_fields || {},
      leadStatus: params.lead_status || null,
      contactStatus: params.contact_status || null,
      trigger: params.trigger || 'CRM_MANUAL_OR_AI_UPDATE',
      actor: 'Kipps Contacts CRM Sync',
    });
  } else {
    operation = 'CONTACT_CREATED';
    const fullName = String(params.name || `${params.first_name || 'Arjun'} ${params.last_name || 'Verma'}`).trim();
    const parts = fullName.split(/\s+/);
    const first_name = params.first_name || parts[0] || 'Arjun';
    const last_name = params.last_name || parts.slice(1).join(' ') || 'Verma';
    const phone = String(params.phone || '+919820998877').trim();
    const national_number = phone.replace(/^\+?91/, '');
    const stage = String(params.stage || 'INCIDENT_LOGGED').toUpperCase();
    const tags = Array.isArray(params.tags) && params.tags.length
      ? params.tags
      : String(params.tags || 'NSE_ALGO_TRADER,NEW_ONBOARDING')
          .split(',')
          .map((t) => t.trim().toUpperCase())
          .filter(Boolean);
    const symbol = String(params.symbol || 'NIFTY26DEC24500CE').toUpperCase();
    const desk = String(params.desk || 'Institutional Options Desk');

    // Also register corresponding algo incident so AI actions & WhatsApp Simulator work on it immediately!
    store.incidents[algoId] = {
      algo_id: algoId,
      client_id: `IND-NEW-${Date.now().toString().slice(-4)}`,
      desk,
      trader_name: fullName,
      phone,
      exchange: 'NSE_FO',
      symbol,
      last_order_qty: Number(params.qty || 2400),
      nse_freeze_qty: 1800,
      static_ip_bound: String(params.static_ip || '103.21.124.99'),
      request_ip: String(params.static_ip || '103.21.124.99'),
      ops_current: 11,
      ops_limit: 10,
      gross_exposure_inr: Number(params.exposure_inr || 1650000),
      credit_limit_inr: 3000000,
      price_deviation_pct: 0.35,
      kill_switch_state: 'ARMED_NORMAL',
      breach_code: 'SEBI_10_OPS_AND_FREEZE_QTY',
      reject_reason: `Onboarded via Kipps CRM — ${symbol} 10-OPS & Freeze-Qty shield active.`,
      mwpl_banned: false,
      severity: 'P2_AUTO_RESOLVABLE',
      updated_at: nowIso,
    };

    contact = {
      contact_id: `KPC-${Date.now().toString().slice(-4)}`,
      algo_id: algoId,
      first_name,
      last_name,
      full_name: fullName,
      email: String(params.email || `${first_name.toLowerCase()}.${last_name.toLowerCase()}@fingate-desk.in`),
      phone,
      country_code: '+91',
      national_number,
      desk,
      stage,
      lead_status: String(params.lead_status || 'Warm'),
      contact_status: 'Contacted',
      tags,
      custom_fields: {
        algo_id: algoId,
        exchange: 'NSE_FO',
        symbol,
        bound_static_ip: store.incidents[algoId].static_ip_bound,
        gross_exposure_inr: store.incidents[algoId].gross_exposure_inr,
        sebi_verdict: 'AUTO_RESOLVABLE_IN_WHATSAPP',
        last_sha256_receipt: 'ONBOARDED',
        ...(params.custom_fields || {}),
      },
      whatsapp_replied: true,
      voice_fallback_calls: 0,
      stage_history: [
        {
          from_stage: 'NEW_LEAD',
          to_stage: stage,
          trigger: 'KIPPS_CONTACT_CREATED',
          actor: 'FinGate × Kipps CRM',
          at: nowIso,
        },
      ],
      kipps_sync_mode: token ? 'LIVE_KIPPS_API' : 'SANDBOX_MIRROR',
      updated_at: nowIso,
    };
    store.contacts[algoId] = contact;
  }

  const kippsUpstream = await upsertKippsContact(contact, token);
  contact.kipps_sync_mode = kippsUpstream.mode;

  const walEntry = appendWalRecord(store.wal, {
    algo_id: algoId,
    event_type: operation,
    actor: `KippsContacts(${kippsUpstream.mode})`,
    summary: `${operation} ${contact.full_name} (${contact.phone}) · Stage=${contact.stage} · Tags=[${contact.tags.join(', ')}]`,
  });

  return res.status(200).json({
    ok: true,
    operation,
    sebi_circular: SEBI_CIRCULAR,
    contact,
    kipps_upstream: kippsUpstream,
    sha256_receipt: sha256Hex({ operation, contact_id: contact.contact_id, stage: contact.stage, wal_hash: walEntry.entry_hash }),
    wal_merkle_root: getMerkleRoot(),
  });
}
