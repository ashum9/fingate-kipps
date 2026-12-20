import { SEBI_CIRCULAR, getStore, handleCors, verifyWalIntegrity } from './_store.js';

/**
 * Cryptographic SHA-256 WAL Hash-Chain & Merkle Root Verifier Endpoint
 */
export default function handler(req, res) {
  if (handleCors(req, res)) return;
  const store = getStore();
  const report = verifyWalIntegrity(store.wal);

  return res.status(200).json({
    ok: true,
    sebi_circular: SEBI_CIRCULAR,
    ...report,
    latest_entries: store.wal.slice(-10).reverse(),
  });
}
