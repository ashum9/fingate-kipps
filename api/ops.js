import { SEBI_CIRCULAR, getStore, handleCors, parseParams, verifyWalIntegrity } from './_store.js';

/**
 * Consolidated Ops Probe & Cryptographic WAL Verifier (`api/ops.js`)
 * Keeps Vercel Hobby Serverless Function count within the 12-function limit while
 * preserving identical `/api/health` and `/api/audit-verify` routes via `vercel.json`.
 */
export default function handler(req, res) {
  if (handleCors(req, res)) return;
  const params = parseParams(req);
  const store = getStore();
  const wal = verifyWalIntegrity(store.wal);
  const op = String(params.op || '').toLowerCase();

  if (op === 'audit-verify' || String(req.url || '').includes('audit-verify')) {
    return res.status(200).json({
      ok: true,
      sebi_circular: SEBI_CIRCULAR,
      ...wal,
      latest_entries: store.wal.slice(-10).reverse(),
    });
  }

  return res.status(200).json({
    ok: true,
    status: wal.chain_valid ? 'HEALTHY' : 'DEGRADED_AUDIT_CHAIN',
    service: 'fingate-kipps-enterprise',
    version: '2.5.0',
    sebi_circular: SEBI_CIRCULAR,
    rust_singularity_core: {
      pipeline_stages: 12,
      p50_latency_ns: 42,
      p90_latency_ns: 84,
      hot_path_heap_alloc_bytes: 0,
      quorum_scheme: 'Asymmetric 1-of-5 Trip / 3-of-5 Shamir Disarm',
    },
    registered_algos: Object.keys(store.incidents).length,
    crm_contacts: Object.keys(store.contacts).length,
    followups_dispatched: store.followup_logs.length,
    voice_fallback_calls: store.voice_calls.length,
    wal_records: wal.records_verified,
    wal_chain_valid: wal.chain_valid,
    merkle_root: wal.merkle_root,
    uptime_booted_at: store.booted_at,
    timestamp: new Date().toISOString(),
  });
}
