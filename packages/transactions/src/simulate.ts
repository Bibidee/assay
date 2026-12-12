import { Rpc } from '@assay/adapters';

type Obj = Record<string, any>;

/** Some RPCs ignore jsonParsed for simulated accounts and return base64. Decode the canonical SPL token account layout (amount at 64..72) so evidence is never silently dropped. */
function tokenAmountOf(a: Obj): bigint | undefined {
  const info = a.data?.parsed?.info;
  if (info?.tokenAmount?.amount != null) return BigInt(info.tokenAmount.amount);
  const d = a.data;
  if (Array.isArray(d) && typeof d[0] === 'string' && d[1] === 'base64' && (a.owner === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' || a.owner === 'TokenzQdBNbLqP5VEhdkAS6EUFBbwNW5fvrn5uu3rWw') && a.space !== 0) {
    const raw = Uint8Array.from(atob(d[0]), (c) => c.charCodeAt(0));
    if (raw.length >= 165) { let v = 0n; for (let i = 71; i >= 64; i--) v = (v << 8n) | BigInt(raw[i]!); return v; }
  }
  return undefined;
}

export interface AccountWatch { label: string; address: string }
export interface SimResult { ok: boolean; err: unknown; logs: string[]; unitsConsumed: number; accounts: Record<string, { lamports: bigint; tokenAmount?: bigint; owner?: string; mint?: string }>; }

/** Simulate the exact prepared transaction; returns post-state for watched accounts (jsonParsed). No signature verification (pre-signing). */
export async function simulate(rpc: Rpc, wireBase64: string, watch: AccountWatch[]): Promise<SimResult> {
  const r = await rpc.call<{ value: Obj }>('simulateTransaction', [wireBase64, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: false, commitment: 'confirmed', accounts: { encoding: 'jsonParsed', addresses: watch.map((w) => w.address) } }]);
  const v = r.value;
  const accounts: SimResult['accounts'] = {};
  (v.accounts as Array<Obj | null> | null)?.forEach((a, i) => {
    if (!a) return;
    const parsed = a.data?.parsed;
    const info = parsed?.info;
    accounts[watch[i]!.label] = { lamports: BigInt(a.lamports), tokenAmount: tokenAmountOf(a), owner: info?.owner, mint: info?.mint };
  });
  return { ok: v.err == null, err: v.err, logs: v.logs ?? [], unitsConsumed: v.unitsConsumed ?? 0, accounts };
}

/** Read current state of the same watched accounts (pre-state) for delta computation. */
export async function readState(rpc: Rpc, watch: AccountWatch[]): Promise<SimResult['accounts']> {
  const r = await rpc.call<{ value: Array<Obj | null> }>('getMultipleAccounts', [watch.map((w) => w.address), { encoding: 'jsonParsed', commitment: 'confirmed' }]);
  const out: SimResult['accounts'] = {};
  r.value.forEach((a, i) => {
    if (!a) return;
    const info = a.data?.parsed?.info;
    out[watch[i]!.label] = { lamports: BigInt(a.lamports), tokenAmount: tokenAmountOf(a), owner: info?.owner, mint: info?.mint };
  });
  return out;
}

export interface Bounds { label: string; kind: 'token' | 'lamports'; minDelta?: bigint; maxDelta?: bigint; exactDelta?: bigint }

/** Check pre→post deltas against hard bounds from the reviewed envelope. Missing account state = missing evidence → fail closed. */
export function checkDeltas(pre: SimResult['accounts'], post: SimResult['accounts'], bounds: Bounds[]): Array<{ label: string; ok: boolean; delta?: bigint; reason?: string }> {
  return bounds.map((b) => {
    const a = pre[b.label], z = post[b.label];
    const preV = b.kind === 'token' ? (a?.tokenAmount ?? 0n) : (a?.lamports ?? 0n);
    if (!z) return { label: b.label, ok: false, reason: 'post-state unavailable (fail closed)' };
    const postV = b.kind === 'token' ? z.tokenAmount : z.lamports;
    if (postV === undefined) return { label: b.label, ok: false, reason: 'post amount unavailable' };
    const delta = postV - preV;
    if (b.exactDelta !== undefined && delta !== b.exactDelta) return { label: b.label, ok: false, delta, reason: `delta ${delta} != exact ${b.exactDelta}` };
    if (b.minDelta !== undefined && delta < b.minDelta) return { label: b.label, ok: false, delta, reason: `delta ${delta} < min ${b.minDelta}` };
    if (b.maxDelta !== undefined && delta > b.maxDelta) return { label: b.label, ok: false, delta, reason: `delta ${delta} > max ${b.maxDelta}` };
    return { label: b.label, ok: true, delta };
  });
}
