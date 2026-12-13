import { addRoundupOnce, computeRoundup, splitUnits } from '@assay/decision';
import type { Env } from './env.js';
import { network } from './env.js';
import type { Session } from './auth.js';
import { clients } from './services.js';
import { createRequest, requestStatus } from './requests.js';
import { quote, USDC_MAINNET as USDC_MINT } from './fx.js';
import { parseRate } from './fx-core.js';
import { HttpError, isAddress, now, reqStr, reqUnits, rid } from './util.js';

type Cl = ReturnType<typeof clients>;

/**
 * Split a bill: the organiser collects `totalUnits` of one asset. Each member gets its own locked-term payment request
 * (exact settlement verification, unique reference). Shares are exact integers (remainders distributed deterministically).
 */
export async function createGroup(env: Env, c: Cl, s: Session, b: any) {
  const title = reqStr(b.title, 'title', 80);
  // Fiat-denominated bill: the total is fixed ONCE from CoinGecko evidence (and must match what the organiser reviewed); every share is then an exact integer slice of that locked total.
  let mint = b.mint; let totalText = b.totalUnits; let lock: { rate: string; observedAt: number; note: string; currency: string } | undefined; let fiatCur: string | null = null; let fiatAmt: string | null = null;
  if (b.fiat) {
    const judge = network(env) !== 'mainnet'; mint = judge ? 'SOL' : USDC_MINT;
    const q = await quote(env, c, b.fiat.currency, b.fiat.amount);
    if (q.status !== 'ok') throw new HttpError(503, q.status === 'stale' ? 'RATE_STALE' : 'RATE_UNAVAILABLE', q.reason);
    if (typeof b.expectUnits !== 'string') throw new HttpError(400, 'EXPECT_UNITS_REQUIRED', 'Confirm the reviewed settlement total (expectUnits)');
    const got = BigInt(q.settlementUnits), exp = BigInt(b.expectUnits);
    // Strict equality: any difference from the reviewed total requires fresh approval.
    if (got !== exp) throw new HttpError(409, 'RATE_MOVED', 'The exchange rate moved since you reviewed it. Review the new total and confirm again.', undefined, { quote: q });
    totalText = q.settlementUnits; lock = { rate: q.rate, observedAt: q.rateObservedAt, note: q.note, currency: q.currency }; fiatCur = q.currency; fiatAmt = q.fiatAmount;
  }
  mint = reqStr(mint, 'mint'); const total = BigInt(reqUnits(totalText, 'totalUnits'));
  const members: { label?: string; weight: bigint }[] = (Array.isArray(b.members) ? b.members : []).slice(0, 20).map((x: any) => ({ label: typeof x?.label === 'string' ? x.label.slice(0, 40) : undefined, weight: BigInt(Number.isInteger(x?.weight) && x.weight > 0 ? x.weight : 1) }));
  if (members.length < 2) throw new HttpError(400, 'GROUP_TOO_SMALL', 'A group needs at least two participants');
  const shares = splitUnits(total, members.map((m) => m.weight));
  if (shares.some((u) => u <= 0n)) throw new HttpError(400, 'SHARE_TOO_SMALL', 'Amount is too small to split between this many people');
  const gid = rid(); const t = now();
  await env.DB.prepare('INSERT INTO groups (id,network,owner,title,mint,total_units,created_at,ref_currency,ref_amount,fx_rate) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(gid, network(env), s.address, title, mint, total.toString(), t, fiatCur, fiatAmt, lock ? parseRate(lock.rate).toString() : null).run();
  const out: any[] = [];
  for (let i = 0; i < members.length; i++) {
    const req = await createRequest(env, c, s, { mint, units: shares[i]!.toString(), recipient: s.address, purpose: `${title} — ${members[i]!.label ?? `share ${i + 1}`}`, ttlSec: 86_400, ...(lock ? { fiat: { currency: lock.currency } } : {}) }, lock);
    const sid = rid();
    await env.DB.prepare('INSERT INTO group_shares (id,group_id,member,units,request_id,status) VALUES (?,?,?,?,?,?)').bind(sid, gid, members[i]!.label ?? `share ${i + 1}`, shares[i]!.toString(), req.id, 'open').run();
    out.push({ shareId: sid, label: members[i]!.label ?? `share ${i + 1}`, units: shares[i]!.toString(), requestId: req.id, link: req.link, expiresAt: req.expiresAt });
  }
  return { id: gid, title, mint, totalUnits: total.toString(), fiat: fiatCur ? { currency: fiatCur, amount: fiatAmt, rate: lock!.rate, rateObservedAt: lock!.observedAt, note: lock!.note } : undefined, shares: out, check: shares.reduce((a, x) => a + x, 0n) === total };
}

export async function getGroup(env: Env, c: Cl, s: Session, id: string) {
  const g = await env.DB.prepare('SELECT * FROM groups WHERE id=? AND owner=? AND network=?').bind(id, s.address, network(env)).first<any>();
  if (!g) throw new HttpError(404, 'NOT_FOUND', 'Unknown group');
  // Synchronise: verify every still-open share against the chain (bounded; each check uses the same exact verifier as the merchant terminal).
  const open = (await env.DB.prepare("SELECT gs.request_id FROM group_shares gs JOIN payment_requests pr ON pr.id=gs.request_id WHERE gs.group_id=? AND pr.status='open'").bind(id).all<any>()).results;
  for (const o of open.slice(0, 20)) await requestStatus(env, c, s, o.request_id).catch(() => {});
  const rows = (await env.DB.prepare('SELECT gs.id,gs.member,gs.units,gs.request_id,pr.status,pr.paid_signature,pr.expires_at FROM group_shares gs LEFT JOIN payment_requests pr ON pr.id=gs.request_id WHERE gs.group_id=?').bind(id).all<any>()).results;
  const paid = rows.filter((r) => r.status === 'paid').reduce((a, r) => a + BigInt(r.units), 0n);
  return { id, title: g.title, mint: g.mint, totalUnits: g.total_units, fiat: g.ref_currency ? { currency: g.ref_currency, amount: g.ref_amount } : undefined, paidUnits: paid.toString(), shares: rows.map((r) => ({ shareId: r.id, label: r.member, units: r.units, requestId: r.request_id, status: r.status === 'open' && r.expires_at < now() ? 'expired' : r.status ?? 'open', signature: r.paid_signature ?? undefined })), note: 'A share shows paid only after the payment request was verified from chain data (exact amount, recipient and reference).' };
}

/**
 * Round-up suggestions are derived ONLY from a chain-verified attempt of this wallet (called by statusOf after reconciliation found
 * no deviation, or explicitly by the client for an already-verified signature). They are suggestions: ASSAY never moves savings by itself.
 */
export async function recordRoundupFor(env: Env, s: Session, signature: string, incrementUnits?: number) {
  const a = await env.DB.prepare("SELECT a.state, i.operation, i.envelope FROM attempts a JOIN intents i ON i.id=a.intent_id AND i.revision=a.revision JOIN tx_receipts t ON t.network=a.network AND t.signature=a.signature AND t.verified=1 AND t.address=i.address WHERE a.signature=? AND a.network=? AND i.address=? AND a.state IN ('confirmed','finalized')").bind(signature, network(env), s.address).first<any>();
  if (!a) throw new HttpError(409, 'NOT_VERIFIED', 'Round-up needs a confirmed, verified transaction of this wallet');
  const intent = JSON.parse(a.envelope).intent;
  // Only dollar-pegged 6-decimal settlements (USDC) have an exact dollar cost without a price snapshot.
  const settle = intent.operation === 'pay-any-token' ? intent.output?.mint : intent.input.mint;
  if (!['pay-direct', 'pay-any-token'].includes(intent.operation) || settle !== USDC) return { recorded: false, reason: 'ONLY_USDC_PAYMENTS' };
  const inc = BigInt(Number.isInteger(incrementUnits) && incrementUnits! >= 10_000 ? incrementUnits! : 1_000_000);
  const r = computeRoundup({ actualCostUnits: BigInt(intent.amountUnits), incrementUnits: inc, minActionableUnits: 10_000n });
  if (r.suggestionUnits === 0n) return { recorded: false, reason: 'EXACT_MULTIPLE' };
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO roundup_events (source_key,address,network,suggestion_units,created_at) VALUES (?,?,?,?,?)').bind(`${network(env)}:${signature}`, s.address, network(env), r.suggestionUnits.toString(), now()).run();
  return { recorded: !!ins.meta.changes, duplicate: !ins.meta.changes, suggestionUnits: r.suggestionUnits.toString(), actionable: r.actionable };
}
export const recordRoundup = (env: Env, _c: Cl, s: Session, b: any) => recordRoundupFor(env, s, reqStr(b.signature, 'signature', 100), b.incrementUnits);
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

export async function roundupSummary(env: Env, s: Session) {
  const rows = (await env.DB.prepare('SELECT suggestion_units FROM roundup_events WHERE address=? AND network=? AND batch_id IS NULL').bind(s.address, network(env)).all<any>()).results;
  const total = rows.reduce((a, r) => a + BigInt(r.suggestion_units), 0n);
  return { pendingCount: rows.length, pendingUnits: total.toString(), decimals: 6, mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', note: 'Suggestions only. Saving requires you to review and sign an Earn deposit.' };
}
void isAddress;
