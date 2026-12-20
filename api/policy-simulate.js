import { handleCors, parseParams, sha256Hex } from './_store.js';
import { evaluateSebiPolicyMatrix, getInstrumentSpec } from '../lib/sebi-rules.js';

/**
 * Interactive Pre-Trade SEBI Risk Policy Sandbox API
 * Evaluates arbitrary custom orders against all 6 deterministic SEBI 2025/0000013 guardrails.
 */
export default function handler(req, res) {
  if (handleCors(req, res)) return;

  const params = parseParams(req);
  const symbol = String(params.symbol || 'NIFTY26DEC24500CE').toUpperCase();
  const spec = getInstrumentSpec(symbol);

  const syntheticIncident = {
    algo_id: String(params.algo_id || 'SIM-SANDBOX-01').toUpperCase(),
    symbol,
    exchange: spec.exchange,
    last_order_qty: Number(params.qty ?? 2400),
    nse_freeze_qty: spec.freezeQty,
    static_ip_bound: String(params.bound_ip || '103.21.124.88'),
    request_ip: String(params.request_ip || '103.21.124.88'),
    ops_current: Number(params.ops ?? 11),
    ops_limit: 10,
    gross_exposure_inr: Number(params.exposure_inr ?? 1800000),
    credit_limit_inr: Number(params.credit_limit_inr ?? 2500000),
    price_deviation_pct: Number(params.price_deviation_pct ?? 0.4),
    kill_switch_state: params.kill_switch_tripped ? 'TRIPPED_HALTED' : 'ARMED_NORMAL',
    mwpl_banned: false,
  };

  const requestType = String(params.request_type || 'NEW_ORDER');
  const evaluation = evaluateSebiPolicyMatrix(syntheticIncident, requestType, {
    price_deviation_pct: syntheticIncident.price_deviation_pct,
  });

  return res.status(200).json({
    ok: true,
    sandbox: true,
    instrument_spec: spec,
    simulated_input: syntheticIncident,
    evaluation,
    simulation_sha256: sha256Hex({ syntheticIncident, evaluation }),
    evaluated_at: new Date().toISOString(),
  });
}
