import { Rpc } from '@assay/adapters';

type Obj = Record<string, any>;

export interface Reconciliation {
  status: 'not_found' | 'failed' | 'confirmed' | 'finalized';
  signature: string; slot?: number; blockTime?: number | null; feeLamports?: bigint;
  err?: unknown;
  /** net token delta per (owner, mint) from pre/post token balances */
  tokenDeltas: Array<{ owner: string; mint: string; delta: bigint; decimals: number }>;
  /** net lamport delta by account key */
  lamportDeltas: Record<string, bigint>;
  /** post-transaction token balances per (owner, mint): lets verifiers prove a position is fully closed */
  postBalances: Array<{ owner: string; mint: string; amount: bigint }>;
  accountKeys: string[];
  referencesPresent: string[];
  messageDigestSource: 'rpc';
}

/** Independent verification from chain data (never from client claims, quotes or simulation). */
export async function reconcile(rpc: Rpc, signature: string): Promise<Reconciliation> {
  const base: Reconciliation = { status: 'not_found', signature, tokenDeltas: [], lamportDeltas: {}, postBalances: [], accountKeys: [], referencesPresent: [], messageDigestSource: 'rpc' };
  const st = await rpc.call<{ value: Array<Obj | null> }>('getSignatureStatuses', [[signature], { searchTransactionHistory: true }]);
  const s = st.value[0];
  if (!s) return base;
  const tx = await rpc.call<Obj | null>('getTransaction', [signature, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]);
  if (!tx) return { ...base, status: s.err ? 'failed' : 'not_found' };
  const meta = tx.meta ?? {};
  const msg = tx.transaction.message;
  const keys: string[] = [...msg.accountKeys, ...(meta.loadedAddresses?.writable ?? []), ...(meta.loadedAddresses?.readonly ?? [])];
  const lamportDeltas: Record<string, bigint> = {};
  (meta.preBalances ?? []).forEach((pre: number, i: number) => { lamportDeltas[keys[i]!] = BigInt(meta.postBalances[i]) - BigInt(pre); });
  const agg = new Map<string, { owner: string; mint: string; delta: bigint; decimals: number }>();
  const add = (b: Obj, sign: 1n | -1n) => { const k = `${b.owner}|${b.mint}`; const cur = agg.get(k) ?? { owner: b.owner, mint: b.mint, delta: 0n, decimals: b.uiTokenAmount.decimals }; cur.delta += sign * BigInt(b.uiTokenAmount.amount); agg.set(k, cur); };
  (meta.preTokenBalances ?? []).forEach((b: Obj) => add(b, -1n));
  (meta.postTokenBalances ?? []).forEach((b: Obj) => add(b, 1n));
  const failed = meta.err != null;
  const status: Reconciliation['status'] = failed ? 'failed' : s.confirmationStatus === 'finalized' ? 'finalized' : 'confirmed';
  return { status, signature, slot: tx.slot, blockTime: tx.blockTime, feeLamports: BigInt(meta.fee ?? 0), err: meta.err ?? undefined, tokenDeltas: [...agg.values()].filter((d) => d.delta !== 0n), lamportDeltas, postBalances: (meta.postTokenBalances ?? []).filter((b: Obj) => b.owner).map((b: Obj) => ({ owner: b.owner, mint: b.mint, amount: BigInt(b.uiTokenAmount.amount) })), accountKeys: keys, referencesPresent: keys, messageDigestSource: 'rpc' };
}

export interface PaymentExpectation { network: string; recipient: string; mint: string; units: bigint; reference?: string; payer: string; /** request expiry (epoch ms); a settlement whose block time is later is never "paid" */ expiresAtMs?: number }

/**
 * A payment is PAID only if: chain status ok (confirmed/finalized per merchant threshold), the recipient's net delta in the settlement mint
 * equals EXACTLY the agreed units, and the unique reference key is part of the transaction. Everything else is an exception, never "paid".
 */
export function verifyPayment(r: Reconciliation, exp: PaymentExpectation, threshold: 'confirmed' | 'finalized' = 'confirmed'): { paid: boolean; exception?: string; actualUnits?: bigint } {
  if (r.status === 'not_found') return { paid: false, exception: 'NOT_FOUND' };
  if (r.status === 'failed') return { paid: false, exception: 'TX_FAILED' };
  if (threshold === 'finalized' && r.status !== 'finalized') return { paid: false, exception: 'AWAITING_FINALITY' };
  if (exp.expiresAtMs !== undefined) {
    if (r.blockTime == null) return { paid: false, exception: 'BLOCK_TIME_UNKNOWN' };
    if (r.blockTime * 1000 > exp.expiresAtMs) return { paid: false, exception: 'PAID_AFTER_EXPIRY' };
  }
  // Native SOL settles through the same verifier: exact recipient lamport delta, reference present, finality honoured.
  const d = exp.mint === 'SOL' ? (r.lamportDeltas[exp.recipient] !== undefined ? { delta: r.lamportDeltas[exp.recipient]! } : undefined) : r.tokenDeltas.find((x) => x.owner === exp.recipient && x.mint === exp.mint);
  if (!d) return { paid: false, exception: 'NO_RECIPIENT_DELTA' };
  if (d.delta < exp.units) return { paid: false, exception: 'UNDERPAYMENT', actualUnits: d.delta };
  if (d.delta > exp.units) return { paid: false, exception: 'OVERPAYMENT_OR_EXTRA_TRANSFER', actualUnits: d.delta };
  if (exp.reference && !r.accountKeys.includes(exp.reference)) return { paid: false, exception: 'REFERENCE_MISSING', actualUnits: d.delta };
  return { paid: true, actualUnits: d.delta };
}
