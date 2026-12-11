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
  if (r.status === 'paid') return { status: 'paid', signature: r.paid_signature };
  const sigs = await c.rpc.call<any[]>('getSignaturesForAddress', [r.reference, { limit: 10, commitment: 'confirmed' }]);
  let exception: string | undefined;
  for (const si of sigs) {
    if (si.err) { exception = 'TX_FAILED'; continue; }
    const rec = await reconcile(c.rpc, si.signature);
    const v = verifyPayment(rec, { network: network(env), recipient: r.recipient, mint: r.mint === 'SOL' ? 'SOL' : r.mint, units: BigInt(r.units), reference: r.reference, payer: '', expiresAtMs: r.expires_at }, r.finality);
    if (v.paid) {
      // Atomic: request status, receipt and the matching group share change together or not at all.
      await env.DB.batch([
        env.DB.prepare("UPDATE payment_requests SET status='paid', paid_signature=? WHERE id=? AND status IN ('open','expired')").bind(si.signature, id),
        env.DB.prepare('INSERT INTO tx_receipts (id,network,signature,slot,finality,fee_lamports,deltas,request_id,public,created_at) VALUES (?,?,?,?,?,?,?,?,1,?) ON CONFLICT(network,signature) DO UPDATE SET public=1, request_id=excluded.request_id, finality=CASE WHEN tx_receipts.finality=\'finalized\' THEN \'finalized\' ELSE excluded.finality END').bind(rid(), network(env), si.signature, rec.slot ?? null, rec.status, rec.feeLamports?.toString() ?? null, JSON.stringify(rec.tokenDeltas.filter((d) => d.owner === r.recipient), (_, x) => (typeof x === 'bigint' ? x.toString() : x)), id, now()),
        env.DB.prepare("UPDATE group_shares SET status='paid' WHERE request_id=?").bind(id),
      ]);
      return { status: 'paid', signature: si.signature, finality: rec.status };
    }
    exception = v.exception ?? exception;
    if (v.exception && v.exception !== 'AWAITING_FINALITY') await env.DB.prepare('INSERT INTO exceptions (network,request_id,signature,reason,created_at) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM exceptions WHERE request_id=? AND signature=? AND reason=?)').bind(network(env), id, si.signature, v.exception, now(), id, si.signature, v.exception).run();
  }
  if (r.expires_at < now()) { await env.DB.prepare("UPDATE payment_requests SET status='expired' WHERE id=? AND status='open'").bind(id).run(); return { status: 'expired', exception }; }
  return { status: 'waiting', exception };
}

export async function publicReceipt(env: Env, signature: string) {
  const r = await env.DB.prepare('SELECT network,signature,slot,finality,fee_lamports,deltas,created_at FROM tx_receipts WHERE signature=? AND network=? AND public=1').bind(signature, network(env)).first<any>();
  if (!r) throw new HttpError(404, 'NOT_FOUND', 'No public receipt');
  return { network: r.network, signature: r.signature, slot: r.slot, finality: r.finality, feeLamports: r.fee_lamports, deltas: JSON.parse(r.deltas), explorer: explorerUrl(r.network, r.signature), note: r.network === 'fork' ? 'Settled on a local fork (Surfpool). Not a mainnet transaction; no public explorer entry exists.' : 'Verified from chain data' };
}

/** Explorer link only where the transaction really exists: mainnet → mainnet, devnet → devnet cluster, fork → none. */
export function explorerUrl(net: string, signature: string): string | null {
  if (net === 'mainnet') return `https://explorer.solana.com/tx/${signature}`;
  if (net === 'devnet') return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
  return null;
}
