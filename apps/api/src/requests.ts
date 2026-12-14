import bs58 from 'bs58';
import { reconcile, verifyPayment } from '@assay/transactions';
import type { Env } from './env.js';
import { flagOn, network } from './env.js';
import type { Session } from './auth.js';
import { clients } from './services.js';
import { quote, USDC_MAINNET } from './fx.js';
import { formatScaled } from '@assay/decision';
import { parseRate, usdcUnitsToFiatText, JUDGE_MAPPING_NOTE } from './fx-core.js';
import { resolveName } from './seeker.js';
import { HttpError, isAddress, now, randomHex, reqStr, reqUnits, rid } from './util.js';

type Cl = ReturnType<typeof clients>;

/** Merchant creates a locked-term request. No fee to create. Reference = random 32-byte key (unique per request, bound into the transfer). */
/** Control and bidirectional-override characters can disguise the real text of a payment purpose; they are removed and whitespace is collapsed. */
export const cleanText = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim();

export async function createRequest(env: Env, c: Cl, s: Session, b: any, lock?: { rate: string; observedAt: number; note: string; currency: string }) {
  if (!flagOn(env, 'PAY')) throw new HttpError(503, 'FLOW_DISABLED', 'Payments disabled');
  const mint = reqStr(b.mint, 'mint');
  // Recipient: a raw address, or a .skr name that is resolved HERE, compared with the address the merchant confirmed, and then bound into the locked request.
  let recipient = s.address; let recipientName: string | null = null; let resolvedAt: number | null = null;
  if (typeof b.recipientName === 'string' && b.recipientName.trim()) {
    const r = await resolveName(env, b.recipientName);
    if (r.status !== 'resolved') throw new HttpError(422, 'RECIPIENT_UNRESOLVED', r.reason);
    if (typeof b.expectRecipient !== 'string' || b.expectRecipient !== r.address) throw new HttpError(409, 'RECIPIENT_CHANGED', `The name now resolves to ${r.address}. Review and confirm the address again.`);
    recipient = r.address; recipientName = r.name; resolvedAt = Date.now();
  } else if (b.recipient && isAddress(b.recipient)) recipient = b.recipient;
  if (mint !== 'SOL' && !isAddress(mint)) throw new HttpError(400, 'BAD_MINT', 'Invalid mint');
  // Fiat-denominated request: the settlement amount is derived HERE from CoinGecko evidence (never trusted from the client) and must match what the merchant reviewed.
  let units: string; let refCurrency: string | null = null; let refAmount: string | null = null; let fx: { rate: string; observedAt: number; source: string; note: string } | null = null;
  if (b.fiat) {
    const judge = network(env) !== 'mainnet';
    if (judge ? mint !== 'SOL' : mint !== USDC_MAINNET) throw new HttpError(400, 'FIAT_NEEDS_SETTLEMENT_ASSET', judge ? 'Judge build settles fiat-denominated test requests in devnet SOL' : 'Fiat-denominated requests settle in USDC');
    const q = lock ? null : await quote(env, c, b.fiat.currency, b.fiat.amount);
    if (!lock && q && q.status !== 'ok') throw new HttpError(503, q.status === 'stale' ? 'RATE_STALE' : 'RATE_UNAVAILABLE', q.reason);
    if (q && q.status === 'ok') {
      if (typeof b.expectUnits !== 'string') throw new HttpError(400, 'EXPECT_UNITS_REQUIRED', 'Confirm the reviewed settlement amount (expectUnits)');
      const got = BigInt(q.settlementUnits), exp = BigInt(b.expectUnits);
      // Strict equality: any difference from the reviewed amount requires fresh merchant approval.
      if (got !== exp) throw new HttpError(409, 'RATE_MOVED', 'The exchange rate moved since you reviewed it. Review the new settlement amount and confirm again.', undefined, { quote: q });
      units = q.settlementUnits; refCurrency = q.currency; refAmount = q.fiatAmount; fx = { rate: q.rate, observedAt: q.rateObservedAt, source: q.source, note: q.note };
    } else { units = reqUnits(b.units, 'units'); refCurrency = lock!.currency; refAmount = null; fx = { rate: lock!.rate, observedAt: lock!.observedAt, source: 'CoinGecko /simple/price (usd-coin)', note: lock!.note }; }
  } else units = reqUnits(b.units, 'units');
  const ttl = Math.min(Math.max(Number(b.ttlSec ?? 900), 60), 86_400);
  const facts = mint === 'SOL' ? { decimals: 9 } : await c.rpc.mintFacts(mint);
  if (!facts) throw new HttpError(422, 'MINT_NOT_FOUND', 'Mint not found on this network');
  const reference = bs58.encode(crypto.getRandomValues(new Uint8Array(32)));
  const id = rid(); const publicId = randomHex(12); const t = now();
  await env.DB.prepare('INSERT INTO payment_requests (id,public_id,network,merchant,recipient,mint,decimals,units,reference,ref_currency,ref_amount,purpose,status,finality,expires_at,created_at,fx_rate,fx_source,fx_observed_at,fx_note,recipient_name,recipient_resolved_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, publicId, network(env), s.address, recipient, mint, facts.decimals, units, reference, refCurrency, refAmount, typeof b.purpose === 'string' ? cleanText(b.purpose).slice(0, 120) || null : null, 'open', b.finality === 'finalized' ? 'finalized' : 'confirmed', t + ttl * 1000, t, fx ? parseRate(fx.rate).toString() : null, fx?.source ?? null, fx?.observedAt ?? null, fx?.note ?? null, recipientName, resolvedAt).run();
  return { id, publicId, reference, units, recipient, recipientName, expiresAt: t + ttl * 1000, fiat: refCurrency ? { currency: refCurrency, amount: refAmount, rate: fx?.rate, rateObservedAt: fx?.observedAt, note: fx?.note } : undefined, link: `${network(env) === 'devnet' ? 'assay-judge' : 'assay'}://pay/${publicId}` };
}

/** Original fiat denomination + the locked rate evidence. For shares of a split bill (no per-share fiat amount) the equivalent is derived from the locked rate. */
export function fiatView(r: any) {
  const eq = r.ref_amount ? r.ref_amount : r.fx_rate ? usdcUnitsToFiatText(BigInt(r.units), BigInt(r.fx_rate)) : null;
  return { currency: r.ref_currency, amount: eq, exact: !!r.ref_amount, rate: r.fx_rate ? { fiatPerUsdc: formatScaled(BigInt(r.fx_rate), 18, 10), observedAt: r.fx_observed_at, source: r.fx_source } : undefined, note: r.fx_note ?? 'Reference only; settlement is in the mint above, not bank fiat.', settlesIn: 'on-chain token (not a bank deposit)' };
}

/** Public view: only what a payer needs. No merchant private data. */
export async function publicRequest(env: Env, publicId: string) {
  const r = await env.DB.prepare('SELECT public_id,network,recipient,mint,decimals,units,reference,ref_currency,ref_amount,purpose,status,expires_at,fx_rate,fx_source,fx_observed_at,fx_note,recipient_name FROM payment_requests WHERE public_id=? AND network=?').bind(publicId, network(env)).first<any>();
  if (!r) throw new HttpError(404, 'NOT_FOUND', 'Unknown payment request');
  const expired = r.expires_at < now() && r.status === 'open';
  return { publicId: r.public_id, network: r.network, recipient: r.recipient, mint: r.mint, decimals: r.decimals, units: r.units, reference: r.reference, referenceAmount: r.ref_currency ? fiatView(r) : undefined, recipientName: r.recipient_name ?? undefined, purpose: r.purpose, status: expired ? 'expired' : r.status, expiresAt: r.expires_at };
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
  let pr: any = null; try { pr = await env.DB.prepare("SELECT ref_currency,ref_amount,units,fx_rate,fx_source,fx_observed_at,fx_note FROM payment_requests WHERE network=? AND paid_signature=? AND status='paid'").bind(network(env), signature).first<any>(); } catch { /* receipt still served without fiat context */ }
  return { fiat: pr?.ref_currency ? fiatView(pr) : undefined, network: r.network, signature: r.signature, slot: r.slot, finality: r.finality, deltas: JSON.parse(r.settlement), explorer: explorerUrl(r.network, r.signature), note: r.network === 'fork' ? 'Settled on a local fork (Surfpool). Not a mainnet transaction; no public explorer entry exists.' : 'Verified from chain data' };
}

/** Explorer link only where the transaction really exists: mainnet → mainnet, devnet → devnet cluster, fork → none. */
export function explorerUrl(net: string, signature: string): string | null {
  if (net === 'mainnet') return `https://explorer.solana.com/tx/${signature}`;
  if (net === 'devnet') return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
  return null;
}

/**
 * Judge-only (devnet) one-phone checkout test. Creates an ordinary locked request whose recipient is a freshly generated address NOBODY controls
 * (random bytes, key never exists), so a reviewer can pay it from their own wallet and watch independent verification. It is refused on mainnet,
 * the amount is small and bounded, and it is never marked paid except by the same exact chain verification as any other request.
 */
export async function createJudgeTestRequest(env: Env, c: Cl, s: Session, b: any) {
  if (network(env) === 'mainnet') throw new HttpError(403, 'JUDGE_ONLY', 'The test request generator exists on the devnet judge build only');
  const sol = Number(b?.sol ?? 0.01); if (!Number.isFinite(sol) || sol < 0.002 || sol > 0.05) throw new HttpError(400, 'BAD_AMOUNT', 'Test amount must be between 0.002 and 0.05 SOL');
  const lamports = BigInt(Math.round(sol * 1e9)).toString();
  const recipient = bs58.encode(crypto.getRandomValues(new Uint8Array(32)));
  const r = await createRequest(env, c, s, { mint: 'SOL', units: lamports, recipient, purpose: 'JUDGE TEST (devnet, no monetary value)' });
  return { ...r, judgeTest: true, note: 'Devnet test request. The recipient is a throw-away address nobody controls; the devnet SOL is not recoverable and has no monetary value.' };
}
