/**
 * FinGate Deterministic SEBI Pre-Trade Risk & Policy Engine
 * Implements SEBI Circular SEBI/HO/MIRSD/MIRSD-PoD/P/CIR/2025/0000013 (Feb 4, 2025)
 * Mirrors the Rust `PreTradeRiskEngine` & `NseIndiaTwin` guardrails for Kipps.AI API orchestration.
 */

export const SEBI_CIRCULAR = 'SEBI/HO/MIRSD/MIRSD-PoD/P/CIR/2025/0000013';
export const SEBI_OPS_LIMIT = 10;
export const GCRA_TAU_MS = 100; // 10 orders/sec = 100ms emission interval

/**
 * Official NSE F&O / BSE Derivatives Freeze Quantity Table (lot-aligned caps)
 */
export const NSE_FREEZE_QTY_TABLE = {
  NIFTY: { freezeQty: 1800, lotSize: 75, exchange: 'NSE_FO', segment: 'IDXOPT' },
  BANKNIFTY: { freezeQty: 900, lotSize: 30, exchange: 'NSE_FO', segment: 'IDXOPT' },
  FINNIFTY: { freezeQty: 1800, lotSize: 65, exchange: 'NSE_FO', segment: 'IDXOPT' },
  MIDCPNIFTY: { freezeQty: 4200, lotSize: 120, exchange: 'NSE_FO', segment: 'IDXOPT' },
  SENSEX: { freezeQty: 1000, lotSize: 20, exchange: 'BSE_FO', segment: 'IDXOPT' },
  BANKEX: { freezeQty: 900, lotSize: 30, exchange: 'BSE_FO', segment: 'IDXOPT' },
  RBLBANK: { freezeQty: 25000, lotSize: 2500, exchange: 'NSE_FO', segment: 'STK_FUT' },
  HINDCOPPER: { freezeQty: 18500, lotSize: 2650, exchange: 'NSE_FO', segment: 'STK_FUT' },
  BANDHANBNK: { freezeQty: 28000, lotSize: 2800, exchange: 'NSE_FO', segment: 'STK_FUT' },
  RELIANCE: { freezeQty: 12500, lotSize: 250, exchange: 'NSE_FO', segment: 'STK_OPT' },
  HDFCBANK: { freezeQty: 16500, lotSize: 550, exchange: 'NSE_FO', segment: 'STK_OPT' },
  ICICIBANK: { freezeQty: 21000, lotSize: 700, exchange: 'NSE_FO', segment: 'STK_OPT' },
};

/**
 * Active NSE Market-Wide Position Limit (MWPL > 95%) Ban-List
 */
export const NSE_MWPL_BAN_LIST = [
  { symbol: 'RBLBANK', mwpl_pct: 98.4, status: 'BAN_ACTIVE', rule: 'Square-off only; fresh positions rejected' },
  { symbol: 'HINDCOPPER', mwpl_pct: 96.8, status: 'BAN_ACTIVE', rule: 'Square-off only; fresh positions rejected' },
  { symbol: 'BANDHANBNK', mwpl_pct: 95.9, status: 'BAN_ACTIVE', rule: 'Square-off only; fresh positions rejected' },
  { symbol: 'CHAMBLFERT', mwpl_pct: 95.2, status: 'BAN_ACTIVE', rule: 'Square-off only; fresh positions rejected' },
  { symbol: 'SAIL', mwpl_pct: 91.6, status: 'NEAR_BAN_WATCH', rule: 'Approaching 95% MWPL trigger' },
];

export function resolveUnderlying(symbol = '') {
  const upper = String(symbol).toUpperCase();
  const keys = Object.keys(NSE_FREEZE_QTY_TABLE).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (upper.startsWith(key) || upper.includes(key)) return key;
  }
  return 'NIFTY';
}

export function getInstrumentSpec(symbol = 'NIFTY') {
  const underlying = resolveUnderlying(symbol);
  return { underlying, ...NSE_FREEZE_QTY_TABLE[underlying] };
}

export function isSymbolMwplBanned(symbol = '') {
  const underlying = resolveUnderlying(symbol);
  const entry = NSE_MWPL_BAN_LIST.find((item) => item.symbol === underlying && item.status === 'BAN_ACTIVE');
  return entry || null;
}

/**
 * Computes deterministic NSE-compliant child order slices for Freeze-Qty breaches
 */
export function computeFreezeSlices(orderQty, freezeQty) {
  const qty = Math.max(0, Math.floor(Number(orderQty) || 0));
  const cap = Math.max(1, Math.floor(Number(freezeQty) || 1800));
  if (qty <= cap) return [qty];
  const slices = [];
  let rem = qty;
  while (rem > 0) {
    const chunk = Math.min(rem, cap);
    slices.push(chunk);
    rem -= chunk;
  }
  return slices;
}

/**
 * Runs all 6 deterministic SEBI pre-trade checks on an order/algo snapshot.
 * Zero LLM involvement — 100% deterministic policy matrix.
 */
export function evaluateSebiPolicyMatrix(incident, requestType = 'DIAGNOSE', extra = {}) {
  const reqUpper = String(requestType || 'DIAGNOSE').toUpperCase();
  const spec = getInstrumentSpec(incident.symbol);
  const freezeCap = incident.nse_freeze_qty || spec.freezeQty;
  const mwplHit = incident.mwpl_banned ? (isSymbolMwplBanned(incident.symbol) || { symbol: spec.underlying, mwpl_pct: 97.2 }) : isSymbolMwplBanned(incident.symbol);

  const staticIpValid = incident.static_ip_bound === incident.request_ip;
  const opsCompliant = Number(incident.ops_current) <= Number(incident.ops_limit || SEBI_OPS_LIMIT);
  const freezeCompliant = Number(incident.last_order_qty) <= Number(freezeCap);
  const creditCompliant = Number(incident.gross_exposure_inr) <= Number(incident.credit_limit_inr);
  const killSwitchArmed = incident.kill_switch_state !== 'TRIPPED_HALTED';
  const lppDevPct = Number(extra.price_deviation_pct ?? incident.price_deviation_pct ?? 0.35);
  const lppCompliant = Math.abs(lppDevPct) <= 3.0; // NSE LPP ±3% execution collar

  const checks = [
    {
      id: 'CHK_STATIC_IP',
      name: 'SEBI Static IP Binding',
      passed: staticIpValid,
      severity: staticIpValid ? 'PASS' : 'CRITICAL_P0',
      detail: staticIpValid
        ? `Matched bound IP ${incident.static_ip_bound}`
        : `Rogue IP ${incident.request_ip} != bound ${incident.static_ip_bound}`,
    },
    {
      id: 'CHK_10_OPS_GCRA',
      name: 'SEBI 10-OPS GCRA Rate Cap',
      passed: opsCompliant,
      severity: opsCompliant ? 'PASS' : 'AUTO_RESOLVABLE',
      detail: `${incident.ops_current}/${incident.ops_limit || SEBI_OPS_LIMIT} orders in 1,000ms (tau=${GCRA_TAU_MS}ms)`,
    },
    {
      id: 'CHK_NSE_FREEZE_QTY',
      name: 'NSE F&O Freeze Quantity',
      passed: freezeCompliant,
      severity: freezeCompliant ? 'PASS' : 'AUTO_RESOLVABLE',
      detail: freezeCompliant
        ? `${incident.last_order_qty} <= ${freezeCap} qty cap`
        : `${incident.last_order_qty} > ${freezeCap} cap — slice into [${computeFreezeSlices(incident.last_order_qty, freezeCap).join(' + ')}]`,
    },
    {
      id: 'CHK_MWPL_BAN',
      name: 'NSE MWPL >95% Ban-List',
      passed: !mwplHit,
      severity: !mwplHit ? 'PASS' : 'POLICY_GUIDANCE',
      detail: mwplHit
        ? `${mwplHit.symbol} in NSE F&O ban (${mwplHit.mwpl_pct}% MWPL) — square-off only`
        : `${spec.underlying} clear of MWPL ban-list`,
    },
    {
      id: 'CHK_GROSS_CREDIT',
      name: 'Gross Intraday Credit Cap',
      passed: creditCompliant,
      severity: creditCompliant ? 'PASS' : 'CRITICAL_P0',
      detail: `₹${(incident.gross_exposure_inr / 100000).toFixed(2)}L / ₹${(incident.credit_limit_inr / 100000).toFixed(2)}L limit`,
    },
    {
      id: 'CHK_LPP_BAND',
      name: 'NSE LPP Execution Range (±3%)',
      passed: lppCompliant,
      severity: lppCompliant ? 'PASS' : 'AUTO_RESOLVABLE',
      detail: `Price deviation ${lppDevPct.toFixed(2)}% vs ±3.00% NSE collar`,
    },
  ];

  const isDisarmRequest =
    reqUpper.includes('DISARM') || reqUpper.includes('UNFREEZE') || reqUpper.includes('RESUME');
  const isIpChangeRequest =
    reqUpper.includes('IP') || reqUpper.includes('WHITELIST');
  const isEmergencyTrip =
    !isDisarmRequest && (reqUpper.includes('TRIP') || reqUpper.includes('HALT') || reqUpper.includes('KILL'));

  let decision = 'AUTO_RESOLVABLE_IN_WHATSAPP';
  let priority = 'P2_STANDARD';
  let allowed_auto_actions = ['EXPORT_SEBI_AUDIT_PACK'];
  let blocked_actions = ['WHITELIST_STATIC_IP', 'DISARM_KILL_SWITCH', 'RAISE_CREDIT_LIMIT'];
  let explanation = 'All critical compliance gates are clear; issue can be resolved deterministically inside WhatsApp.';
  let requires_human_quorum = false;

  if (isEmergencyTrip) {
    decision = 'AUTO_RESOLVABLE_IN_WHATSAPP';
    priority = 'P1_URGENT';
    allowed_auto_actions = ['TRIP_ALGO_KILL_SWITCH', 'EXPORT_SEBI_AUDIT_PACK'];
    explanation = 'Asymmetric 1-of-5 safety rule: emergency Kill Switch trip is always permitted immediately via WhatsApp.';
  } else if (!staticIpValid || !creditCompliant || !killSwitchArmed || isDisarmRequest || isIpChangeRequest) {
    decision = 'HUMAN_ESCALATION_REQUIRED';
    priority = 'P0_CRITICAL';
    requires_human_quorum = true;
    allowed_auto_actions = ['TRIP_ALGO_KILL_SWITCH', 'EXPORT_SEBI_AUDIT_PACK'];
    explanation =
      'Deterministic SEBI firewall blocked automated override. Rogue Static IP, gross credit breach, or Kill Switch disarm requires 3-of-5 Risk Officer quorum in Kipps Live Agent Inbox.';
  } else {
    if (!freezeCompliant) allowed_auto_actions.unshift('CALCULATE_FREEZE_SPLIT');
    if (!opsCompliant) allowed_auto_actions.unshift('RESET_OPS_WINDOW');
    if (mwplHit) {
      priority = 'P1_POLICY_GUIDANCE';
      explanation = `${spec.underlying} is under NSE MWPL >95% ban. Fresh positions cannot be overridden; square-off orders are permitted.`;
    } else if (!freezeCompliant || !opsCompliant) {
      explanation = `Deterministic auto-resolution available: slice ${incident.last_order_qty} qty into [${computeFreezeSlices(incident.last_order_qty, freezeCap).join(' + ')}] spaced at ${GCRA_TAU_MS}ms (10-OPS GCRA).`;
    }
  }

  return {
    sebi_circular: SEBI_CIRCULAR,
    algo_id: incident.algo_id,
    decision,
    priority,
    requires_human_quorum,
    quorum_policy: '1-of-5 Emergency Trip · 3-of-5 Shamir Risk Officer Disarm',
    checks_passed: checks.filter((c) => c.passed).length,
    checks_total: checks.length,
    checks,
    recommended_slices: computeFreezeSlices(incident.last_order_qty, freezeCap),
    allowed_auto_actions,
    blocked_actions,
    explanation,
  };
}
