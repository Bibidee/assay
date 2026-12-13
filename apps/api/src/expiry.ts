/**
 * Blockhash lifetime and RPC-lag handling. Nothing here signs, sends or changes a reviewed message: it only decides whether the SAME bytes can be
 * simulated again, whether a prepared message is still inside its validity window, and when the user must be asked to refresh and review.
 */
export const isBlockhashNotFound = (err: unknown): boolean => {
  if (err === 'BlockhashNotFound') return true;
  try { return JSON.stringify(err).includes('BlockhashNotFound'); } catch { return false; }
};

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Re-run a simulation of the identical bytes while the RPC pool has not yet seen the fresh blockhash (node lag). Any other outcome returns immediately. */
export async function retryOnBlockhashLag<T extends { err: unknown }>(run: () => Promise<T>, o: { tries?: number; delayMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<{ result: T; attempts: number }> {
  const tries = o.tries ?? 4, delay = o.delayMs ?? 400, sleep = o.sleep ?? realSleep;
  let result = await run(); let attempts = 1;
  while (isBlockhashNotFound(result.err) && attempts < tries) { await sleep(delay * attempts); result = await run(); attempts++; }
  return { result, attempts };
}

/** True once the node answering `isBlockhashValid` has the blockhash (confirmed). Best effort: an unreachable answer is "not yet", never an error. */
export async function blockhashVisible(rpc: { call: (m: any, p?: any[]) => Promise<any> }, blockhash: string, o: { tries?: number; delayMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<boolean> {
  const tries = o.tries ?? 3, delay = o.delayMs ?? 300, sleep = o.sleep ?? realSleep;
  for (let i = 0; i < tries; i++) {
    const r = (await rpc.call('isBlockhashValid', [blockhash, { commitment: 'confirmed' }]).catch(() => null)) as { value?: boolean } | null;
    if (r?.value === true) return true;
    if (i < tries - 1) await sleep(delay);
  }
  return false;
}

/**
 * May a signed message still be submitted? Inside the reviewed window: yes. After it: only when the reviewed terms do not depend on a quote that has
 * itself expired AND the blockhash is still valid on chain (a slow wallet approval must not waste a good signature). Otherwise the user refreshes and re-reviews.
 */
export function submitWindow(a: { expiresAt: number | null; nowMs: number; quoteExpiresAtMs?: number | null; blockhashValid: boolean | null }): 'ok' | 'expired' {
  if (!a.expiresAt || a.expiresAt >= a.nowMs) return 'ok';
  if (a.quoteExpiresAtMs != null && a.quoteExpiresAtMs < a.nowMs) return 'expired';
  return a.blockhashValid === true ? 'ok' : 'expired';
}
