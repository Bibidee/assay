import bs58 from 'bs58';
import { reconcile, verifyPayment } from '@assay/transactions';
import type { Env } from './env.js';
import { flagOn, network } from './env.js';
import type { Session } from './auth.js';
import { clients } from './services.js';
import { HttpError, isAddress, now, randomHex, reqStr, reqUnits, rid } from './util.js';

type Cl = ReturnType<typeof clients>;

/** Merchant creates a locked-term request. No fee to create. Reference = random 32-byte key (unique per request, bound into the transfer). */
export async function createRequest(env: Env, c: Cl, s: Session, b: any) {
  if (!flagOn(env, 'PAY')) throw new HttpError(503, 'FLOW_DISABLED', 'Payments disabled');
  const mint = reqStr(b.mint, 'mint'); const recipient = b.recipient && isAddress(b.recipient) ? b.recipient : s.address;
  if (mint !== 'SOL' && !isAddress(mint)) throw new HttpError(400, 'BAD_MINT', 'Invalid mint');
  const units = reqUnits(b.units, 'units'); const ttl = Math.min(Math.max(Number(b.ttlSec ?? 900), 60), 86_400);
  const facts = mint === 'SOL' ? { decimals: 9 } : await c.rpc.mintFacts(mint);
  if (!facts) throw new HttpError(422, 'MINT_NOT_FOUND', 'Mint not found on this network');
  const reference = bs58.encode(crypto.getRandomValues(new Uint8Array(32)));
  const id = rid(); const publicId = randomHex(12); const t = now();
  await env.DB.prepare('INSERT INTO payment_requests (id,public_id,network,merchant,recipient,mint,decimals,units,reference,ref_currency,ref_amount,purpose,status,finality,expires_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, publicId, network(env), s.address, recipient, mint, facts.decimals, units, reference, b.refCurrency ?? null, b.refAmount ?? null, typeof b.purpose === 'string' ? b.purpose.slice(0, 120) : null, 'open', b.finality === 'finalized' ? 'finalized' : 'confirmed', t + ttl * 1000, t).run();
  return { id, publicId, reference, expiresAt: t + ttl * 1000, link: `${network(env) === 'devnet' ? 'assay-judge' : 'assay'}://pay/${publicId}` };
}

/** Public view: only what a payer needs. No merchant private data. */
export async function publicRequest(env: Env, publicId: string) {
  const r = await env.DB.prepare('SELECT public_id,network,recipient,mint,decimals,units,reference,ref_currency,ref_amount,purpose,status,expires_at FROM payment_requests WHERE public_id=? AND network=?').bind(publicId, network(env)).first<any>();
  if (!r) throw new HttpError(404, 'NOT_FOUND', 'Unknown payment request');
  const expired = r.expires_at < now() && r.status === 'open';
  return { publicId: r.public_id, network: r.network, recipient: r.recipient, mint: r.mint, decimals: r.decimals, units: r.units, reference: r.reference, referenceAmount: r.ref_amount ? { currency: r.ref_currency, amount: r.ref_amount, note: 'Reference only; settlement is in the mint above, not bank fiat.' } : undefined, purpose: r.purpose, status: expired ? 'expired' : r.status, expiresAt: r.expires_at };
}

/** Merchant status poll: locate signatures by unique reference, verify from chain data, never credit on client claims. */
export async function requestStatus(env: Env, c: Cl, s: Session, id: string) {
  const r = await env.DB.prepare('SELECT * FROM payment_requests WHERE id=? AND merchant=? AND network=?').bind(id, s.address, network(env)).first<any>();
  if (!r) throw new HttpError(404, 'NOT_FOUND', 'Unknown request');
  const sigs = await c.rpc.call<any[]>('getSignaturesForAddress', [r.reference, { limit: 10, commitment: 'confirmed' }]);
  if (r.status === 'paid' && sigs.filter((x) => !x.err).length <= 1) return { status: 'paid', signature: r.paid_signature };
  let exception: string | undefined; const paid: Array<{ signature: string; rec: any }> = [];
  for (const si of sigs) {
    if (si.err) { exception = 'TX_FAILED'; continue; }
    const rec = await reconcile(c.rpc, si.signature);
    const v = verifyPayment(rec, { network: network(env), recipient: r.recipient, mint: r.mint === 'SOL' ? 'SOL' : r.mint, units: BigInt(r.units), reference: r.reference, payer: '', expiresAtMs: r.expires_at }, r.finality);
    if (v.paid) { paid.push({ signature: si.signature, rec }); continue; }
    exception = v.exception ?? exception;
    if (v.exception && v.exception !== 'AWAITING_FINALITY') await recordException(env, id, si.signature, v.exception);
  }
  if (paid.length) {
    // Canonical settlement = the already-recorded one, else the earliest by slot. Any other verified payment to the same request is a DUPLICATE
    // PAYMENT: recorded explicitly as an exception, never silently overwriting the canonical one (and never hidden).
    const known = r.paid_signature ? paid.find((p) => p.signature === r.paid_signature) : undefined;
    const canon = known ?? [...paid].sort((x, y) => (x.rec.slot ?? Infinity) - (y.rec.slot ?? Infinity))[0]!;
    for (const p of paid) if (p.signature !== canon.signature) await recordException(env, id, p.signature, 'DUPLICATE_PAYMENT', `canonical settlement ${canon.signature}`);
    // Atomic: request status, the PUBLIC receipt projection and the matching group share change together or not at all.
    const solDelta = r.mint === 'SOL' ? canon.rec.lamportDeltas?.[r.recipient] : undefined;
    const settlement = JSON.stringify([...(solDelta !== undefined ? [{ owner: r.recipient, mint: 'SOL', delta: solDelta, decimals: 9 }] : []), ...canon.rec.tokenDeltas.filter((d: any) => r.mint !== 'SOL' && d.owner === r.recipient && d.mint === r.mint)].map((d: any) => ({ owner: d.owner, mint: d.mint, delta: d.delta.toString(), decimals: d.decimals })), (_: string, x: unknown) => (typeof x === 'bigint' ? x.toString() : x));
    await env.DB.batch([
      env.DB.prepare("UPDATE payment_requests SET status='paid', paid_signature=COALESCE(paid_signature, ?) WHERE id=? AND status IN ('open','expired','paid')").bind(canon.signature, id),
      env.DB.prepare("INSERT INTO public_receipts (id,network,signature,request_id,slot,finality,settlement,created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(network,signature) DO UPDATE SET slot=COALESCE(excluded.slot, public_receipts.slot), finality=CASE WHEN public_receipts.finality='finalized' OR excluded.finality='finalized' THEN 'finalized' WHEN public_receipts.finality='confirmed' OR excluded.finality='confirmed' THEN 'confirmed' ELSE excluded.finality END").bind(rid(), network(env), canon.signature, id, canon.rec.slot ?? null, canon.rec.status, settlement, now()),
      env.DB.prepare("UPDATE group_shares SET status='paid' WHERE request_id=?").bind(id),
    ]);
    return { status: 'paid', signature: r.paid_signature ?? canon.signature, finality: canon.rec.status, duplicates: paid.length - 1 || undefined };
  }
  if (r.status === 'paid') return { status: 'paid', signature: r.paid_signature };
  if (r.expires_at < now()) { await env.DB.prepare("UPDATE payment_requests SET status='expired' WHERE id=? AND status='open'").bind(id).run(); return { status: 'expired', exception }; }
  return { status: 'waiting', exception };
}
const recordException = (env: Env, requestId: string, signature: string, reason: string, detail?: string) =>
  env.DB.prepare('INSERT INTO exceptions (network,request_id,signature,reason,detail,created_at) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM exceptions WHERE request_id=? AND signature=? AND reason=?)').bind(network(env), requestId, signature, reason, detail ?? null, now(), requestId, signature, reason).run();

/** Public receipt: served ONLY from the filtered projection (recipient settlement deltas), never from payer-side reconciliation data. */
/**
 * Receipts verified before the filtered projection existed stay reachable. The projection is rebuilt ONLY for a request that is recorded as paid
 * by exactly this signature (payment verification already required the exact amount, recipient and reference), and contains the recipient side only.
 */
async function backfillLegacyReceipt(env: Env, signature: string) {
  const req = await env.DB.prepare("SELECT id,recipient,mint,decimals,units FROM payment_requests WHERE network=? AND paid_signature=? AND status='paid'").bind(network(env), signature).first<any>();
  if (!req) return null;
  const tx = await env.DB.prepare('SELECT slot,finality FROM tx_receipts WHERE network=? AND signature=?').bind(network(env), signature).first<any>();
  const settlement = JSON.stringify([{ owner: req.recipient, mint: req.mint, delta: String(req.units), decimals: req.decimals }]);
  await env.DB.prepare('INSERT OR IGNORE INTO public_receipts (id,network,signature,request_id,slot,finality,settlement,created_at) VALUES (?,?,?,?,?,?,?,?)').bind(rid(), network(env), signature, req.id, tx?.slot ?? null, tx?.finality ?? 'confirmed', settlement, Date.now()).run();
  return { network: network(env), signature, slot: tx?.slot ?? null, finality: tx?.finality ?? 'confirmed', settlement };
}

export async function publicReceipt(env: Env, signature: string) {
  let r = await env.DB.prepare('SELECT network,signature,slot,finality,settlement FROM public_receipts WHERE signature=? AND network=?').bind(signature, network(env)).first<any>();
  if (!r) r = await backfillLegacyReceipt(env, signature);
  if (!r) throw new HttpError(404, 'NOT_FOUND', 'No public receipt');
  return { network: r.network, signature: r.signature, slot: r.slot, finality: r.finality, deltas: JSON.parse(r.settlement), explorer: explorerUrl(r.network, r.signature), note: r.network === 'fork' ? 'Settled on a local fork (Surfpool). Not a mainnet transaction; no public explorer entry exists.' : 'Verified from chain data' };
}

/** Explorer link only where the transaction really exists: mainnet → mainnet, devnet → devnet cluster, fork → none. */
export function explorerUrl(net: string, signature: string): string | null {
  if (net === 'mainnet') return `https://explorer.solana.com/tx/${signature}`;
  if (net === 'devnet') return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
  return null;
}
