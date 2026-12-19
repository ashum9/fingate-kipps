import { appendWalRecord, getStore, handleCors, normalizeAlgoLookup, parseParams } from './_store.js';
import { evaluateSebiPolicyMatrix } from '../lib/sebi-rules.js';

/**
 * Kipps API Function 2: `evaluate_sebi_policy`
 * Deterministic 6-check SEBI Circular 2025/0000013 Policy Matrix.
 */
export default function handler(req, res) {
  if (handleCors(req, res)) return;

  const params = parseParams(req);
  const store = getStore();
  const incident = normalizeAlgoLookup(params.algo_id, params.phone);
  const requestType = String(params.requested_action || params.request_type || 'DIAGNOSE');

  const evaluation = evaluateSebiPolicyMatrix(incident, requestType);

  appendWalRecord(store.wal, {
    algo_id: incident.algo_id,
    event_type: 'POLICY_EVALUATED',
    actor: 'Kipps::evaluate_sebi_policy',
    summary: `Decision=${evaluation.decision} (${evaluation.checks_passed}/${evaluation.checks_total} checks passed) for request=${requestType}`,
  });

  return res.status(200).json({
    ok: true,
    step: '2_DETERMINISTIC_SEBI_POLICY',
    ...evaluation,
  });
}
