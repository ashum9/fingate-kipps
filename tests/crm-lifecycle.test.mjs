import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTOMATED_FOLLOWUP_RULES,
  CRM_STAGES,
  getStore,
  updateContactCrmState,
} from '../lib/store.js';
import {
  registerKippsVoiceFallbackCall,
  sendKippsWhatsAppTemplate,
  upsertKippsContact,
} from '../lib/kipps-client.js';

test('CRM stage pipeline contains complete lifecycle stages', () => {
  assert.ok(CRM_STAGES.includes('INCIDENT_LOGGED'));
  assert.ok(CRM_STAGES.includes('AI_TRIAGED'));
  assert.ok(CRM_STAGES.includes('AUTO_RESOLVED'));
  assert.ok(CRM_STAGES.includes('ESCALATED_P0_QUORUM'));
  assert.ok(CRM_STAGES.includes('VOICE_CALLBACK_DISPATCHED'));
  assert.ok(CRM_STAGES.includes('QUORUM_CLEARED'));
});

test('Automated follow-ups include both event-based and time-based rules (>= 2 required)', () => {
  assert.ok(AUTOMATED_FOLLOWUP_RULES.length >= 2);
  assert.ok(AUTOMATED_FOLLOWUP_RULES.some((r) => r.trigger_type === 'EVENT_BASED'));
  assert.ok(AUTOMATED_FOLLOWUP_RULES.some((r) => r.trigger_type === 'TIME_BASED'));
  assert.ok(AUTOMATED_FOLLOWUP_RULES.some((r) => r.id === 'FU-VOICE-FALLBACK'));
});

test('Updating Kipps contact transitions stage, appends history, merges tags & custom fields', () => {
  const store = getStore();
  const initialHistoryLen = store.contacts['ALG-BANKN-02'].stage_history.length;

  const updated = updateContactCrmState('ALG-BANKN-02', {
    stage: 'VOICE_CALLBACK_DISPATCHED',
    addTags: ['VOICE_FALLBACK_TRIGGERED', 'META_131037_MITIGATED'],
    customFields: { last_voice_call_id: 'KIPPS-VOICE-TEST' },
    leadStatus: 'Hot',
    trigger: 'UNIT_TEST_VOICE_FALLBACK',
    actor: 'node:test',
  });

  assert.equal(updated.stage, 'VOICE_CALLBACK_DISPATCHED');
  assert.equal(updated.stage_history.length, initialHistoryLen + 1);
  assert.equal(updated.stage_history[0].to_stage, 'VOICE_CALLBACK_DISPATCHED');
  assert.ok(updated.tags.includes('VOICE_FALLBACK_TRIGGERED'));
  assert.equal(updated.custom_fields.last_voice_call_id, 'KIPPS-VOICE-TEST');
});

test('Kipps v1 REST client produces exact OpenAPI 3.0.3 mirror payloads with zero credits consumed', async () => {
  const contact = getStore().contacts['ALG-NIFTY-01'];

  const contactRes = await upsertKippsContact(contact, null);
  assert.equal(contactRes.mode, 'SANDBOX_MIRROR');
  assert.equal(contactRes.upstream_url, 'https://backend.kipps.ai/api/v1/contacts/contacts/');
  assert.equal(contactRes.payload.phone_number, contact.phone);
  assert.equal(contactRes.payload.custom_fields.crm_stage, contact.stage);

  const tmplRes = await sendKippsWhatsAppTemplate({ to: contact.phone, template_name: 'fingate_sebi_audit_confirm' }, null);
  assert.equal(tmplRes.upstream_url, 'https://backend.kipps.ai/integrations/whatsapp-agent/send-template/');
  assert.equal(tmplRes.payload.template_name, 'fingate_sebi_audit_confirm');

  const voiceRes = await registerKippsVoiceFallbackCall({ phone_call_id: 'CALL-1', caller_number: contact.phone }, null);
  assert.equal(voiceRes.upstream_url, 'https://backend.kipps.ai/api/v1/contacts/contacts/from-call/');
  assert.equal(voiceRes.payload.phone_call_id, 'CALL-1');
});
