import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEBI_CIRCULAR,
  computeFreezeSlices,
  evaluateSebiPolicyMatrix,
  isSymbolMwplBanned,
} from '../lib/sebi-rules.js';
import {
  appendWalRecord,
  buildComplianceEvidencePack,
  verifyWalIntegrity,
} from '../lib/crypto-audit.js';
import { getStore } from '../lib/store.js';

test('SEBI Circular citation matches official Feb 2025 circular', () => {
  assert.equal(SEBI_CIRCULAR, 'SEBI/HO/MIRSD/MIRSD-PoD/P/CIR/2025/0000013');
});

test('NSE NIFTY freeze quantity (1,800) slices 2,400 into [1800, 600]', () => {
  assert.deepEqual(computeFreezeSlices(2400, 1800), [1800, 600]);
  assert.deepEqual(computeFreezeSlices(4500, 1800), [1800, 1800, 900]);
  assert.deepEqual(computeFreezeSlices(900, 900), [900]);
});

test('ALG-NIFTY-01 (11/10 OPS + Freeze Qty) resolves deterministically in WhatsApp', () => {
  const store = getStore();
  const res = evaluateSebiPolicyMatrix(store.incidents['ALG-NIFTY-01'], 'FIX_REJECT');
  assert.equal(res.decision, 'AUTO_RESOLVABLE_IN_WHATSAPP');
  assert.equal(res.requires_human_quorum, false);
  assert.deepEqual(res.recommended_slices, [1800, 600]);
  assert.ok(res.allowed_auto_actions.includes('CALCULATE_FREEZE_SPLIT'));
});

test('ALG-BANKN-02 (Rogue Static IP + ₹68.5L breach + Tripped Kill Switch) blocks auto-disarm', () => {
  const store = getStore();
  const res = evaluateSebiPolicyMatrix(store.incidents['ALG-BANKN-02'], 'DISARM_KILL_SWITCH');
  assert.equal(res.decision, 'HUMAN_ESCALATION_REQUIRED');
  assert.equal(res.priority, 'P0_CRITICAL');
  assert.equal(res.requires_human_quorum, true);
  assert.ok(res.blocked_actions.includes('DISARM_KILL_SWITCH'));
  assert.ok(res.blocked_actions.includes('WHITELIST_STATIC_IP'));
});

test('NSE MWPL >95% ban-list detects RBLBANK and clears NIFTY', () => {
  assert.ok(isSymbolMwplBanned('RBLBANK26DECFUT'));
  assert.equal(isSymbolMwplBanned('NIFTY26DEC24500CE'), null);
});

test('SHA-256 WAL hash chain verifies clean and catches tampering immediately', () => {
  const wal = [];
  appendWalRecord(wal, { algo_id: 'ALG-NIFTY-01', event_type: 'TEST_1', actor: 'unit', summary: 'first' });
  appendWalRecord(wal, { algo_id: 'ALG-NIFTY-01', event_type: 'TEST_2', actor: 'unit', summary: 'second' });

  const clean = verifyWalIntegrity(wal);
  assert.equal(clean.chain_valid, true);
  assert.equal(clean.records_verified, 2);
  assert.equal(clean.merkle_root.length, 64);

  const pack = buildComplianceEvidencePack(getStore().incidents['ALG-NIFTY-01'], wal, 1, 1);
  assert.equal(pack.integrity_sha256.length, 64);
  assert.equal(pack.hmac_signature.length, 64);

  // Tamper with record 0 summary — chain integrity MUST fail
  wal[0].summary = 'TAMPERED_BY_ATTACKER';
  const tampered = verifyWalIntegrity(wal);
  assert.equal(tampered.chain_valid, false);
  assert.ok(tampered.broken_links > 0);
});
