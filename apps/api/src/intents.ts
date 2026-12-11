import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { ablate, authorized, DEFAULT_HARD, DEFAULT_SOFT, digestOf, evaluate, evaluated, parseScaled, prepared, propose, sha256Hex as sha256HexPure, TOKEN_PROGRAM, USDC_MAINNET, WSOL_MINT, type Intent, type Quote, type SoftPolicy } from '@assay/decision';
import { coreDigest, matchSigned, type SignedMatch, ata, composeAtomicPay, composeDirectSol, composeDirectSpl, composeEarn, decodeMessage, DEFAULT_ALLOWED_PROGRAMS, EARN_ALLOWED_PROGRAMS, lookupTablesFrom, planAnyTokenPay, reconcile, readState, verifyMovements, simulate, swapParts, validateMessage, verifyPayment, compile, type Expectations } from '@assay/transactions';
import type { Env } from './env.js';
import { packExp, tablesOf, unpackExp } from './expect.js';
import { flagOn, network } from './env.js';
import type { Session } from './auth.js';
import { clients, gatherEvidence } from './services.js';
import { recordRoundupFor } from './groups.js';
import { HttpError, isAddress, now, reqStr, reqUnits, rid } from './util.js';

type Cl = ReturnType<typeof clients>;
/** Atomic pay adds a settlement transfer, ATA creation and a reference to the swap: cap the route's accounts so the message stays within the 1232-byte limit. */
const ATOMIC_PAY_MAX_ACCOUNTS = 40;
const MAX_TX_BYTES = 1232;
const SOL_RESERVE = 5_000_000n; // lamports kept for fees/rent (disclosed)

export async function loadPolicy(env: Env, s: Session): Promise<SoftPolicy> {
  const row = await env.DB.prepare('SELECT body FROM policies WHERE address=? AND network=? ORDER BY version DESC LIMIT 1').bind(s.address, s.network).first<{ body: string }>();
  return row ? { ...DEFAULT_SOFT, ...JSON.parse(row.body) } : DEFAULT_SOFT;
}

const assetOf = async (c: Cl, net: Intent['network'], mint: string) => {
  if (mint === 'SOL') return { network: net, mint: 'SOL', tokenProgram: '11111111111111111111111111111111', decimals: 9 };
  const f = await c.rpc.mintFacts(mint);
  if (!f) throw new HttpError(422, 'MINT_NOT_FOUND', 'That mint does not exist on this network');
  return { network: net, mint, tokenProgram: f.tokenProgram, decimals: f.decimals };
};

export async function createIntent(env: Env, c: Cl, s: Session, b: any) {
  const op = reqStr(b.operation, 'operation') as Intent['operation'];
  if (!['swap', 'pay-direct', 'pay-any-token', 'transfer-raw', 'earn-deposit', 'earn-withdraw'].includes(op)) throw new HttpError(400, 'BAD_OPERATION', 'Unsupported operation');
  if ((op === 'swap' || op === 'pay-any-token') && !flagOn(env, 'SWAP')) throw new HttpError(503, 'FLOW_DISABLED', 'Swaps are not available on this network build', 'use-direct-transfer');
  if (op.startsWith('earn') && !flagOn(env, 'EARN')) throw new HttpError(503, 'FLOW_DISABLED', 'Earn is not available on this network build');
  await c.rpc.assertChain();
  const net = network(env);
  const inMint = reqStr(b.inputMint, 'inputMint'); const outMint = b.outputMint ? reqStr(b.outputMint, 'outputMint') : undefined;
  for (const m of [inMint, outMint]) if (m && m !== 'SOL' && !isAddress(m)) throw new HttpError(400, 'BAD_MINT', 'Invalid mint address');
  const recipient = b.recipient ? reqStr(b.recipient, 'recipient') : undefined;
  if (recipient && !isAddress(recipient)) throw new HttpError(400, 'BAD_ADDRESS', 'Invalid recipient');
  if ((op === 'pay-direct' || op === 'pay-any-token' || op === 'transfer-raw') && !recipient) throw new HttpError(400, 'RECIPIENT_REQUIRED', 'recipient required');
  const reference = b.reference ? reqStr(b.reference, 'reference') : undefined;
  if (reference && !isAddress(reference)) throw new HttpError(400, 'BAD_REFERENCE', 'Invalid reference');
  const intent: Intent = { id: b.id && typeof b.id === 'string' ? b.id : rid(), revision: 1, operation: op, network: net, signer: s.address, recipient, input: await assetOf(c, net, inMint), output: outMint ? await assetOf(c, net, outMint) : undefined, amountUnits: reqUnits(b.amountUnits, 'amountUnits'), reference, policyVersion: DEFAULT_SOFT.version, createdAtMs: now() };
  const policy = { ...(await loadPolicy(env, s)), ...(typeof b.slippageBps === 'number' ? { slippageBps: Math.min(Math.max(Math.trunc(b.slippageBps), 1), 1000) } : {}), ...(typeof b.maxPremiumBps === 'number' ? { maxConversionPremiumBps: Math.min(Math.max(Math.trunc(b.maxPremiumBps), 0), 5000) } : {}) };
  const idem = typeof b.idempotencyKey === 'string' ? b.idempotencyKey.slice(0, 80) : null;
  if (idem) { const ex = await env.DB.prepare('SELECT id,revision,body FROM intents WHERE address=? AND network=? AND idempotency_key=?').bind(s.address, net, idem).first<any>(); if (ex) { if (ex.body !== JSON.stringify(canon(b))) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key reused with a different request'); return JSON.parse((await env.DB.prepare('SELECT envelope FROM intents WHERE id=? AND revision=?').bind(ex.id, ex.revision).first<any>()).envelope); } }
  await assertRequestPayable(env, intent);
  return evaluateIntent(env, c, s, intent, policy, b, idem);
}
const canon = (b: any) => ({ operation: b.operation, inputMint: b.inputMint, outputMint: b.outputMint, amountUnits: b.amountUnits, recipient: b.recipient, reference: b.reference, slippageBps: b.slippageBps, maxPremiumBps: b.maxPremiumBps });

export async function evaluateIntent(env: Env, c: Cl, s: Session, intent: Intent, policy: SoftPolicy, raw: any, idem: string | null, acknowledged: string[] = []) {
  const t = now();
  const mints = [intent.input.mint, ...(intent.output ? [intent.output.mint] : [])];
  const { evidence, gaps } = await gatherEvidence(env, c, mints, { holders: true });
  let quote: Quote | undefined; let build: any; let search: any;
  if (intent.operation === 'swap') {
    try { const r = await c.jup.build({ inputMint: m(intent.input.mint), outputMint: m(intent.output!.mint), amount: intent.amountUnits, taker: s.address, slippageBps: policy.slippageBps }); quote = r.quote; build = r.build; } catch (e) { gaps.push('jupiter:no-route'); }
  } else if (intent.operation === 'pay-any-token') {
    const out = intent.output!; const pin = evidence.prices.find((p) => p.mint === m(intent.input.mint)); const pout = evidence.prices.find((p) => p.mint === out.mint);
    if (!pin || !pout) gaps.push('coingecko:price-required-for-input-estimate');
    else {
      const bal = intent.input.mint === 'SOL' ? (await c.rpc.solBalance(s.address)) - SOL_RESERVE : BigInt((await c.rpc.tokenBalances(s.address)).find((x) => x.mint === intent.input.mint)?.amount ?? '0');
      search = await planAnyTokenPay({ settlementUnits: BigInt(intent.amountUnits), settlementDecimals: out.decimals, settlementPriceE18: BigInt(pout.priceE18), inDecimals: intent.input.decimals, inPriceE18: BigInt(pin.priceE18), spendableInUnits: bal < 0n ? 0n : bal, fetchBuild: (n) => c.jup.build({ inputMint: m(intent.input.mint), outputMint: out.mint, amount: n.toString(), taker: s.address, slippageBps: policy.slippageBps, maxAccounts: ATOMIC_PAY_MAX_ACCOUNTS }) });
      if (search.ok) { quote = search.chosen.quote; build = search.chosen.build; } else gaps.push(`plan:${search.reason}`);
    }
  }
  const hard = { ...DEFAULT_HARD, allowedNetworks: [network(env)] as any, allowedRoutePrograms: DEFAULT_ALLOWED_PROGRAMS, blockedTokenExtensions: DEFAULT_HARD.blockedTokenExtensions };
  // Route programs: Jupiter's top-level program only; venue programs are CPI'd.
  const ev = { intent, quote, evidence, policy, hard, nowMs: t, acknowledged };
  const decision = evaluate(ev);
  const ab = ablate(ev);
  const env0 = evaluated(propose(intent, policy), evidence, quote, decision, acknowledged);
  const out = { intent, envelope: env0, decision, ablation: { withoutCoinGecko: { status: ab.withoutProvider.status, degraded: ab.degraded, materialDifference: ab.materialDifference } }, quote, gaps, search: search?.attempts, attribution: 'Market data: CoinGecko' };
  await env.DB.prepare('INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,expires_at,phase,idempotency_key,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(intent.id, intent.revision, intent.network, s.address, intent.operation, JSON.stringify(canon(raw)), JSON.stringify({ ...out, build: undefined }), env0.envelopeDigest, quote?.expiresAtMs ?? null, 'evaluated', idem, t).run();
  // The Jupiter build (instructions) is kept server-side only inside this isolate's prepare step re-fetch; prepare refetches for freshness.
  void build;
  return { ...out };
}
const m = (x: string) => (x === 'SOL' ? WSOL_MINT : x);

/** Prepare: rebuild with a FRESH quote + blockhash, compose message, validate every instruction, simulate the exact bytes, bind digest. */
export async function prepareIntent(env: Env, c: Cl, s: Session, id: string, acknowledged: string[], reviewedDigest?: string) {
  const row = await env.DB.prepare('SELECT * FROM intents WHERE id=? AND address=? AND network=? ORDER BY revision DESC LIMIT 1').bind(id, s.address, network(env)).first<any>();
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Unknown intent');
  // The user must have reviewed the CURRENT persisted revision; the server (not the client) is authoritative.
  if (!reviewedDigest || reviewedDigest !== row.envelope_digest) {
    throw new HttpError(409, 'STALE_REVIEW', 'The terms you reviewed are not the current terms. Review the latest revision.', 'review-latest');
  }
  await assertNoLiveAttempt(env, c, id);
  const prev = JSON.parse(row.envelope);
  const intent: Intent = prev.intent;
  await assertRequestPayable(env, intent); const policy: SoftPolicy = { ...DEFAULT_SOFT, ...(await loadPolicy(env, s)), ...(prev.envelope?.policySnapshot ?? {}) };
  const t = now();
  // Re-evaluate with fresh evidence+quote (a new revision if anything changed).
  const rev = { ...intent, revision: row.revision + 1, createdAtMs: t };
  const rePolicy = policyFromEnvelope(prev, policy);
  const ev = await evaluateIntentWithBuild(env, c, s, rev, rePolicy, acknowledged);
  const view = { ...ev.out, ablation: ev.ablation };
  /** Persist a refreshed evaluation as its own revision so the user's next approval binds to exactly what they saw. */
  const persistRefreshed = async () => {
    await env.DB.prepare('INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,expires_at,phase,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(intent.id, rev.revision, rev.network, s.address, intent.operation, row.body, JSON.stringify({ ...ev.out, ablation: ev.ablation, policySnapshot: rePolicy }), ev.envelopeObj.envelopeDigest, ev.quote?.expiresAtMs ?? null, 'evaluated', t).run();
  await env.DB.prepare("UPDATE intents SET phase='superseded' WHERE id=? AND revision<? AND phase IN ('prepared','evaluated')").bind(intent.id, rev.revision).run();
  };
  if (ev.decision.status === 'blocked' || ev.decision.status === 'unknown') return { ...view, prepared: false, reason: ev.decision.status };
  // Only 'eligible' may be prepared. A 'review' that still stands after the supplied acknowledgements needs (more) user approval.
  if (ev.decision.status !== 'eligible') return { ...view, prepared: false, reason: 'ACKNOWLEDGEMENT_REQUIRED' };
  const change = materialChange(prev, ev);
  if (change.length) { await persistRefreshed(); return { ...view, prepared: false, reason: 'REVIEW_CHANGED', changes: change, revision: rev.revision, reviewDigest: ev.envelopeObj.envelopeDigest }; }
  const rpc = c.rpc; await rpc.assertChain();
  const bh = await rpc.call<any>('getLatestBlockhash', [{ commitment: 'confirmed' }]);
  const user = new PublicKey(s.address);
  const mints = [m(intent.input.mint), ...(intent.output ? [m(intent.output.mint)] : [])];
  let compiled: ReturnType<typeof compile>; let exp: Expectations; let tables: any[] = []; const watch: { label: string; address: string }[] = [{ label: 'userSol', address: s.address }];
  const base = { user: s.address, allowedPrograms: DEFAULT_ALLOWED_PROGRAMS, mints, maxRouteInstructions: 1, maxComputeUnitPriceMicroLamports: 5_000_000n };
  if (intent.operation === 'pay-direct' || intent.operation === 'transfer-raw') {
    if (intent.input.mint === 'SOL') { compiled = composeDirectSol({ user, recipient: new PublicKey(intent.recipient!), lamports: BigInt(intent.amountUnits), reference: intent.reference ? new PublicKey(intent.reference) : undefined, blockhash: bh.value.blockhash }); exp = { ...base, mints: [], maxSystemTransferLamports: 0n, directSol: { recipient: intent.recipient!, lamports: BigInt(intent.amountUnits) } }; }
    else {
      const tp = new PublicKey(intent.input.tokenProgram); const mint = new PublicKey(intent.input.mint);
      const cc = composeDirectSpl({ user, recipient: new PublicKey(intent.recipient!), mint, units: BigInt(intent.amountUnits), decimals: intent.input.decimals, reference: intent.reference ? new PublicKey(intent.reference) : undefined, blockhash: bh.value.blockhash, tokenProgram: tp }); compiled = cc;
      exp = { ...base, mints: [intent.input.mint], maxSystemTransferLamports: 0n, settlement: { recipient: intent.recipient!, mint: intent.input.mint, units: BigInt(intent.amountUnits), decimals: intent.input.decimals, reference: intent.reference } };
      watch.push({ label: 'userToken', address: cc.userAta.toBase58() }, { label: 'recipientToken', address: cc.recipientAta.toBase58() });
    }
  } else if (intent.operation === 'swap' || intent.operation === 'pay-any-token') {
    const q = ev.quote!; const b = ev.build!;
    const parts = swapParts(b, q); tables = parts.lookupTables;
    if (intent.operation === 'swap') { compiled = compile(user, bh.value.blockhash, parts.instructions, parts.lookupTables); exp = { ...base, maxSystemTransferLamports: BigInt(q.inAmount) + 3_000_000n }; watch.push({ label: 'userOut', address: ata(user, new PublicKey(m(intent.output!.mint))).toBase58() }); }
    else {
      const out = intent.output!;
      const cc = composeAtomicPay({ user, recipient: new PublicKey(intent.recipient!), settlementMint: new PublicKey(out.mint), settlementUnits: BigInt(intent.amountUnits), settlementDecimals: out.decimals, reference: intent.reference ? new PublicKey(intent.reference) : undefined, swap: parts, blockhash: bh.value.blockhash }); compiled = cc;
      exp = { ...base, maxSystemTransferLamports: BigInt(q.inAmount) + 3_000_000n, settlement: { recipient: intent.recipient!, mint: out.mint, units: BigInt(intent.amountUnits), decimals: out.decimals, reference: intent.reference } };
      watch.push({ label: 'userOut', address: cc.userSettlementAta.toBase58() }, { label: 'recipientToken', address: cc.recipientAta.toBase58() });
    }
  } else throw new HttpError(501, 'NOT_IMPLEMENTED', 'This operation is prepared through /v1/earn/intents');
  if (Math.ceil(compiled.wireBase64.length * 3 / 4) > MAX_TX_BYTES) throw new HttpError(422, 'TX_TOO_LARGE', 'This route does not fit in one transaction. Try a smaller amount or a different token; nothing was sent.', 'retry-smaller');
  const decoded = decodeMessage(compiled.messageBytes, tables);
  const violations = validateMessage(decoded, exp);
  if (violations.length) { await audit(env, 'prepare.rejected', { id, violations }); throw new HttpError(422, 'MESSAGE_REJECTED', `Prepared message failed safety validation: ${violations.map((v) => v.code).join(', ')}`); }
  const sim = await simulate(rpc, compiled.wireBase64, watch);
  if (!sim.ok) throw new HttpError(422, 'SIMULATION_FAILED', `Simulation of the exact message failed: ${JSON.stringify(sim.err)}`, 'check-balance');
  const effects = { maxSolDebitLamports: (exp.maxSystemTransferLamports + 10_000_000n).toString(), settlement: exp.settlement ? { recipient: exp.settlement.recipient, mint: exp.settlement.mint, units: exp.settlement.units.toString() } : undefined, directSol: exp.directSol ? { recipient: exp.directSol.recipient, lamports: exp.directSol.lamports.toString() } : undefined, maxInUnits: ev.quote?.inAmount, minOutUnits: ev.quote?.minOutAmount, unitsConsumed: sim.unitsConsumed, instructions: decoded.instructions.map((i) => i.kind) };
  const envl = prepared(ev.envelopeObj, compiled.messageDigest, effects);
  const expiresAt = Math.min(ev.quote?.expiresAtMs ?? Infinity, t + 55_000);
  await env.DB.prepare('INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,message_digest,expires_at,phase,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(intent.id, rev.revision, rev.network, s.address, intent.operation, row.body, JSON.stringify({ ...ev.out, envelope: envl, expectedEffects: effects, policySnapshot: rePolicy, blockhash: bh.value.blockhash, lastValidBlockHeight: bh.value.lastValidBlockHeight }), envl.envelopeDigest, compiled.messageDigest, expiresAt === Infinity ? null : expiresAt, 'prepared', t).run();
  await env.DB.prepare('UPDATE intents SET core_digest=?, blockhash=?, expectations=? WHERE id=? AND revision=?').bind(coreDigest(decoded), decoded.recentBlockhash, packExp(exp), intent.id, rev.revision).run();
  await env.DB.prepare("UPDATE intents SET phase='superseded' WHERE id=? AND revision<? AND phase IN ('prepared','evaluated')").bind(intent.id, rev.revision).run();
  return { ...view, prepared: true, revision: rev.revision, envelope: envl, expectedEffects: effects, transaction: compiled.wireBase64, messageDigest: compiled.messageDigest, expiresAt, lastValidBlockHeight: bh.value.lastValidBlockHeight };
}

/** The insert was ignored: either this intent already has a live attempt (idempotent replay) or ANOTHER intent holds the payment reference. */
async function assertReferenceFree(env: Env, intentId: string, ref: string | null) {
  if (!ref) return;
  const own = await env.DB.prepare(`SELECT 1 x FROM attempts WHERE intent_id=? AND state IN (${LIVE.map(() => '?').join(',')}) LIMIT 1`).bind(intentId, ...LIVE).first();
  if (!own) throw new HttpError(409, 'REFERENCE_IN_USE', 'This payment request already has a payment in progress or completed from another intent. Nothing was sent.');
}

/** A merchant request can only be paid while it is open, unexpired (with room to land) and with matching recipient/asset/amount. */
async function assertRequestPayable(env: Env, intent: Intent) {
  if (!intent.reference || !(intent.operation === 'pay-direct' || intent.operation === 'pay-any-token')) return;
  const r = await env.DB.prepare('SELECT status,expires_at,recipient,mint,units FROM payment_requests WHERE network=? AND reference=?').bind(network(env), intent.reference).first<any>();
  if (!r) return;
  const mint = intent.operation === 'pay-direct' ? intent.input.mint : intent.output!.mint;
  if (r.status !== 'open') throw new HttpError(409, 'REQUEST_NOT_OPEN', `This payment request is ${r.status}.`);
  if (r.expires_at < now() + 90_000) throw new HttpError(409, 'REQUEST_EXPIRED', 'This payment request has expired or is about to; ask the merchant for a new one.');
  if (r.recipient !== intent.recipient || r.mint !== mint || r.units !== intent.amountUnits) throw new HttpError(422, 'REQUEST_MISMATCH', 'Recipient, asset or amount differs from the merchant request.');
}

const LIVE = ['submitting', 'submitted', 'reported', 'unknown', 'processed', 'confirmed', 'finalized'];
/** Duplicate-execution guard across revisions: an intent with a live attempt cannot be prepared again until that attempt is provably dead. */
async function assertNoLiveAttempt(env: Env, c: Cl, id: string) {
  const a = await env.DB.prepare(`SELECT a.id, a.signature, a.state, i.envelope FROM attempts a JOIN intents i ON i.id=a.intent_id AND i.revision=a.revision WHERE a.intent_id=? AND a.state IN (${LIVE.map(() => '?').join(',')}) LIMIT 1`).bind(id, ...LIVE).first<any>();
  if (!a) return;
  if (a.state === 'unknown' || a.state === 'submitting' || a.state === 'reported' || a.state === 'submitted') {
    // Release only when the signature is absent from chain AND its blockhash can no longer land.
    const last = JSON.parse(a.envelope).lastValidBlockHeight as number | undefined;
    if (a.signature && last) {
      const [st, h] = await Promise.all([c.rpc.call<any>('getSignatureStatuses', [[a.signature], { searchTransactionHistory: true }]).catch(() => null), c.rpc.call<number>('getBlockHeight', [{ commitment: 'confirmed' }]).catch(() => null)]);
      if (st && st.value?.[0] == null && h != null && h > last) { await env.DB.prepare("UPDATE attempts SET state='expired', updated_at=? WHERE id=?").bind(now(), a.id).run(); return; }
    }
  }
  throw new HttpError(409, 'ATTEMPT_IN_FLIGHT', `This intent already has a ${a.state} submission${a.signature ? ` (${a.signature.slice(0, 8)}…)` : ''}. Check its status instead of preparing again.`, 'check-status');
}

/** Differences the user must re-approve: status, quote bounds, premium, reason set. */
function materialChange(prev: any, ev: any): string[] {
  const out: string[] = [];
  const before = prev.decision; const after = ev.decision;
  if (before.status !== after.status) out.push(`status ${before.status} → ${after.status}`);
  const codes = (d: any) => d.reasons.filter((r: any) => r.kind !== 'info').map((r: any) => r.code).sort().join(',');
  if (codes(before) !== codes(after)) out.push('risk reasons changed');
  const pq = prev.quote; const nq = ev.quote;
  if (!!pq !== !!nq) out.push('quote availability changed');
  else if (pq && nq) {
    const worse = (a: string, b: string, bps: bigint) => { const x = BigInt(a), y = BigInt(b); return x > 0n && (x - y) * 10_000n / x > bps; };
    if (worse(pq.minOutAmount, nq.minOutAmount, 50n)) out.push('minimum received dropped by more than 0.5%');
    if (BigInt(nq.inAmount) > BigInt(pq.inAmount) + BigInt(pq.inAmount) / 200n) out.push('input required rose by more than 0.5%');
  }
  const pb = before.premium?.expectedPremiumBps, nb = after.premium?.expectedPremiumBps;
  if (typeof pb === 'number' && typeof nb === 'number' && nb - pb > 25) out.push(`premium rose ${pb} → ${nb} bps`);
  return out;
}

function policyFromEnvelope(prev: any, fallback: SoftPolicy): SoftPolicy { return prev.policySnapshot ?? fallback; }

async function evaluateIntentWithBuild(env: Env, c: Cl, s: Session, intent: Intent, policy: SoftPolicy, acknowledged: string[]) {
  const t = now();
  const mints = [intent.input.mint, ...(intent.output ? [intent.output.mint] : [])];
  const { evidence, gaps } = await gatherEvidence(env, c, mints, { holders: true });
  let quote: Quote | undefined; let build: any;
  if (intent.operation === 'swap') { try { const r = await c.jup.build({ inputMint: m(intent.input.mint), outputMint: m(intent.output!.mint), amount: intent.amountUnits, taker: s.address, slippageBps: policy.slippageBps }); quote = r.quote; build = r.build; } catch { gaps.push('jupiter:no-route'); } }
  else if (intent.operation === 'pay-any-token') {
    const out = intent.output!; const pin = evidence.prices.find((p) => p.mint === m(intent.input.mint)); const pout = evidence.prices.find((p) => p.mint === out.mint);
    if (pin && pout) {
      const bal = intent.input.mint === 'SOL' ? (await c.rpc.solBalance(s.address)) - SOL_RESERVE : BigInt((await c.rpc.tokenBalances(s.address)).find((x) => x.mint === intent.input.mint)?.amount ?? '0');
      const search = await planAnyTokenPay({ settlementUnits: BigInt(intent.amountUnits), settlementDecimals: out.decimals, settlementPriceE18: BigInt(pout.priceE18), inDecimals: intent.input.decimals, inPriceE18: BigInt(pin.priceE18), spendableInUnits: bal < 0n ? 0n : bal, fetchBuild: (n) => c.jup.build({ inputMint: m(intent.input.mint), outputMint: out.mint, amount: n.toString(), taker: s.address, slippageBps: policy.slippageBps, maxAccounts: ATOMIC_PAY_MAX_ACCOUNTS }) });
      if (search.ok) { quote = search.chosen!.quote; build = search.chosen!.build; } else gaps.push(`plan:${search.reason}`);
    } else gaps.push('coingecko:price-required');
  }
  const hard = { ...DEFAULT_HARD, allowedNetworks: [network(env)] as any, allowedRoutePrograms: DEFAULT_ALLOWED_PROGRAMS };
  const decision = evaluate({ intent, quote, evidence, policy, hard, nowMs: t, acknowledged });
  const envelopeObj = evaluated(propose(intent, policy), evidence, quote, decision, acknowledged);
  const ab = ablate({ intent, quote, evidence, policy, hard, nowMs: t, acknowledged });
  const ablation = { withoutCoinGecko: { status: ab.withoutProvider.status, degraded: ab.degraded, materialDifference: ab.materialDifference } };
  return { decision, quote, build, envelopeObj, ablation, out: { intent, envelope: envelopeObj, decision, quote, gaps, attribution: 'Market data: CoinGecko' } };
}

async function audit(env: Env, kind: string, detail: unknown) { await env.DB.prepare('INSERT INTO audit_events (kind,detail,created_at) VALUES (?,?,?)').bind(kind, JSON.stringify(detail).slice(0, 2000), now()).run(); }

// ---------------- submission ----------------

/** Verify signature + message integrity, reserve ONE attempt atomically BEFORE sending, send once, persist signature. */
export async function submitSigned(env: Env, c: Cl, s: Session, b: any) {
  const id = reqStr(b.intentId, 'intentId'); const revision = Number(b.revision); const signed = reqStr(b.signedTransaction, 'signedTransaction', 20_000);
  const row = await env.DB.prepare('SELECT * FROM intents WHERE id=? AND revision=? AND address=? AND network=?').bind(id, revision, s.address, network(env)).first<any>();
  if (!row || row.phase !== 'prepared') throw new HttpError(409, 'NOT_PREPARED', 'Intent revision is not in the prepared state');
  if (row.expires_at && row.expires_at < now()) throw new HttpError(409, 'EXPIRED', 'Prepared message expired; review again', 'reprepare');
  const tx = VersionedTransaction.deserialize(Uint8Array.from(atob(signed), (x) => x.charCodeAt(0)));
  const signedBytes = tx.message.serialize();
  const match = await acceptSigned(c, row, signedBytes);
  if (!match.ok) { await audit(env, 'submit.rejected', { id, code: match.code, reviewed: match.reviewedDigest, signed: match.signedDigest }); throw new HttpError(422, match.code === 'MESSAGE_SUBSTITUTED' || !match.code ? 'MESSAGE_CHANGED' : match.code, `${match.message} Nothing was sent.`, match.code === 'BLOCKHASH_CHANGED' ? 'reprepare' : undefined); }
  const digest = match.signedDigest;
  const payerSig = tx.signatures[0]; if (!payerSig || payerSig.every((x) => x === 0)) throw new HttpError(422, 'NOT_SIGNED', 'Transaction has no user signature');
  const sig = bs58.encode(payerSig);
  const key = await crypto.subtle.importKey('raw', bs58.decode(s.address) as unknown as BufferSource, { name: 'Ed25519' }, false, ['verify']);
  if (!(await crypto.subtle.verify('Ed25519', key, payerSig as unknown as BufferSource, tx.message.serialize() as unknown as BufferSource))) throw new HttpError(422, 'BAD_SIGNATURE', 'Signature invalid for the authorizing wallet');
  if (!match.exact) {
    // The wallet changed the bytes (read-only guards / fee tuning): the exact bytes that will be broadcast are simulated first. Identical-byte retries only for transient errors.
    const sim = await simulateSigned(c, signed);
    if (!sim.ok) { await audit(env, 'submit.resim_failed', { id, err: JSON.stringify(sim.err).slice(0, 200), signed: digest }); throw new HttpError(422, 'RESIMULATION_FAILED', `Simulation of the wallet-modified transaction failed: ${JSON.stringify(sim.err).slice(0, 160)}. Nothing was sent.`, 'reprepare'); }
  }
  const aid = rid(); const t = now();
  const ref = (JSON.parse(row.envelope).intent?.reference as string | undefined) ?? null;
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO attempts (id,intent_id,revision,network,signature,state,created_at,updated_at,reference) VALUES (?,?,?,?,?,?,?,?,?)').bind(aid, id, revision, network(env), sig, 'submitting', t, t, ref).run();
  if (!ins.meta.changes) { await assertReferenceFree(env, id, ref); const ex = await env.DB.prepare(`SELECT signature,state FROM attempts WHERE intent_id=? AND state IN (${LIVE.map(() => '?').join(',')})`).bind(id, ...LIVE).first<any>(); return { signature: ex?.signature ?? sig, state: ex?.state ?? 'submitting', duplicate: true }; }
  await env.DB.prepare('UPDATE attempts SET signed_digest=?, wallet_modified=? WHERE id=?').bind(digest, match.exact ? 0 : 1, aid).run();
  try {
    await sendIdentical(c, signed);
    await env.DB.prepare("UPDATE attempts SET state='submitted', updated_at=? WHERE id=?").bind(now(), aid).run();
    return { signature: sig, state: 'submitted', duplicate: false };
  } catch (e) {
    // Do NOT create a replacement while the outcome could be unknown: check chain first.
    const st = await c.rpc.call<any>('getSignatureStatuses', [[sig], { searchTransactionHistory: true }]).catch(() => null);
    const landed = st?.value?.[0];
    await env.DB.prepare('UPDATE attempts SET state=?, updated_at=? WHERE id=?').bind(landed ? 'submitted' : 'unknown', now(), aid).run();
    if (landed) return { signature: sig, state: 'submitted', duplicate: false };
    throw new HttpError(502, 'SUBMIT_UNKNOWN', `Submission outcome unknown (${(e as Error).message.slice(0, 120)}). Do not retry; check status.`, 'check-status');
  }
}

/** Which transient errors justify re-sending/re-simulating the IDENTICAL bytes. Never a different transaction or blockhash. */
export const isTransient = (e: unknown) => /BlockhashNotFound|Blockhash not found|429|too many requests|timed? ?out|ECONNRESET|fetch failed|502|503|504/i.test(typeof e === 'string' ? e : (e as Error)?.message ?? JSON.stringify(e));
async function simulateSigned(c: Cl, wire: string): Promise<{ ok: boolean; err: unknown }> {
  let last: { ok: boolean; err: unknown } = { ok: false, err: 'not simulated' };
  for (let i = 0; i < 3; i++) {
    try { const r = await simulate(c.rpc, wire, []); last = { ok: r.ok, err: r.err }; if (r.ok || !isTransient(r.err)) return last; } catch (e) { last = { ok: false, err: (e as Error).message }; if (!isTransient(e)) return last; }
    await new Promise((r) => setTimeout(r, 300 * (i + 1)));
  }
  return last;
}
async function sendIdentical(c: Cl, signed: string): Promise<void> {
  let err: unknown;
  for (let i = 0; i < 3; i++) {
    try { await c.rpc.call('sendTransaction', [signed, { encoding: 'base64', skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 0 }], false); return; } catch (e) { err = e; if (!isTransient(e)) throw e; await new Promise((r) => setTimeout(r, 400 * (i + 1))); }
  }
  throw err;
}
/** Accept exact reviewed bytes, or a wallet-modified message only when its financial core, blockhash and fee payer are unchanged and every addition is a bounded read-only guard. */
async function acceptSigned(c: Cl, row: any, signedBytes: Uint8Array): Promise<SignedMatch> {
  const reviewed = { messageDigest: row.message_digest as string, coreDigest: (row.core_digest ?? '') as string, recentBlockhash: (row.blockhash ?? '') as string, feePayer: row.address as string };
  const digest = sha256HexPure(signedBytes);
  if (digest === reviewed.messageDigest) return { ok: true, exact: true, reviewedDigest: digest, signedDigest: digest };
  if (!reviewed.coreDigest || !row.expectations) return { ok: false, exact: false, reviewedDigest: reviewed.messageDigest, signedDigest: digest, code: 'MESSAGE_CHANGED', message: 'The signed message differs from the message you reviewed.' };
  const exp = unpackExp(row.expectations);
  let tables; try { tables = await tablesOf(c.rpc, signedBytes); } catch { return { ok: false, exact: false, reviewedDigest: reviewed.messageDigest, signedDigest: digest, code: 'UNRESOLVED_LOOKUP', message: 'Lookup tables of the signed message could not be resolved.' }; }
  return matchSigned(reviewed, signedBytes, tables, (m) => validateMessage(m, { ...exp, allowWalletGuards: true }));
}

/** Wallet sign-and-send path: the wallet reports a signature; we record it and verify the ACTUAL on-chain message independently. */
export async function reportSignature(env: Env, c: Cl, s: Session, b: any) {
  const id = reqStr(b.intentId, 'intentId'); const revision = Number(b.revision); const sig = reqStr(b.signature, 'signature', 100);
  const row = await env.DB.prepare('SELECT * FROM intents WHERE id=? AND revision=? AND address=? AND network=?').bind(id, revision, s.address, network(env)).first<any>();
  if (!row || row.phase !== 'prepared') throw new HttpError(409, 'NOT_PREPARED', 'Intent revision is not prepared');
  const t = now();
  const ref = (JSON.parse(row.envelope).intent?.reference as string | undefined) ?? null;
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO attempts (id,intent_id,revision,network,signature,state,created_at,updated_at,reference) VALUES (?,?,?,?,?,?,?,?,?)').bind(rid(), id, revision, network(env), sig, 'reported', t, t, ref).run();
  if (!ins.meta.changes) { await assertReferenceFree(env, id, ref); const ex = await env.DB.prepare(`SELECT signature,state FROM attempts WHERE intent_id=? AND state IN (${LIVE.map(() => '?').join(',')})`).bind(id, ...LIVE).first<any>(); return { signature: ex?.signature, state: ex?.state, duplicate: true }; }
  return { signature: sig, state: 'reported', duplicate: false };
}

/** On-chain message (the bytes the network actually executed), independent of anything the client claims. */
async function onChainMessage(c: Cl, signature: string): Promise<{ digest: string; feePayer: string; bytes: Uint8Array; blockTime?: number } | null> {
  const tx = await c.rpc.call<any>('getTransaction', [signature, { encoding: 'base64', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]).catch(() => null);
  const raw = tx?.transaction?.[0]; if (typeof raw !== 'string') return null;
  const vt = VersionedTransaction.deserialize(Uint8Array.from(atob(raw), (x) => x.charCodeAt(0)));
  const bytes = vt.message.serialize();
  return { digest: sha256HexPure(bytes), feePayer: vt.message.staticAccountKeys[0]!.toBase58(), bytes, blockTime: typeof tx.blockTime === 'number' ? tx.blockTime : undefined };
}
const FIN_RANK = (f: string) => (f === 'finalized' ? 3 : f === 'confirmed' ? 2 : f === 'processed' ? 1 : 0);

/** Independent chain verification: the executed message must equal the reviewed message, and actual asset movements must match what was reviewed. */
export async function statusOf(env: Env, c: Cl, s: Session, id: string) {
  const a = await env.DB.prepare('SELECT a.*, i.message_digest, i.core_digest, i.blockhash, i.expectations, i.address, i.envelope, i.operation, i.body FROM attempts a JOIN intents i ON i.id=a.intent_id AND i.revision=a.revision WHERE a.intent_id=? AND i.address=? AND a.network=? ORDER BY a.revision DESC LIMIT 1').bind(id, s.address, network(env)).first<any>();
  if (!a || !a.signature) throw new HttpError(404, 'NO_ATTEMPT', 'No submission for this intent');
  const r = await reconcile(c.rpc, a.signature);
  const env0 = JSON.parse(a.envelope); const intent: Intent = env0.intent;
  let verdict: any = undefined; let deviation: string | undefined; let status: string = r.status;
  if (r.status === 'confirmed' || r.status === 'finalized') {
    // 1. Is this really the reviewed transaction? (A reported signature may be unrelated.)
    const chain = await onChainMessage(c, a.signature);
    if (!chain) deviation = 'the executed message could not be retrieved to compare with the reviewed message';
    else if (a.signed_digest ? chain.digest !== a.signed_digest : chain.digest !== a.message_digest) {
      // A reported signature (no recorded signed digest) may still be the reviewed financial core with wallet-added read-only guards.
      const m2 = a.signed_digest ? null : await acceptSigned(c, a, chain.bytes).catch(() => null);
      if (!m2?.ok) deviation = 'the transaction on chain is not the message you reviewed';
    }
    if (!deviation && chain && chain.feePayer !== s.address) deviation = 'the transaction on chain was not paid for by your wallet';
    const mismatched = !!deviation;
    const ids = r.tokenDeltas.filter((d) => d.owner === s.address);
    void ids;
    if (!mismatched) {
      if (intent.operation === 'pay-direct' || intent.operation === 'pay-any-token') verdict = verifyPayment(r, { network: network(env), recipient: intent.recipient!, mint: intent.operation === 'pay-direct' ? intent.input.mint : intent.output!.mint, units: BigInt(intent.amountUnits), reference: intent.reference, payer: s.address });
      if (verdict && !verdict.paid) deviation = `payment not verified: ${verdict.exception}`;
      deviation = deviation ?? verifyMovements(intent, env0.expectedEffects, r, s.address, m);
    }
    const final = mismatched ? (a.state === 'reported' ? 'rejected' : a.state) : (FIN_RANK(a.state) > FIN_RANK(r.status) ? a.state : r.status);
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO tx_receipts (id,network,signature,slot,finality,fee_lamports,deltas,intent_id,created_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(rid(), network(env), a.signature, r.slot ?? null, r.status, r.feeLamports?.toString() ?? null, JSON.stringify(r.tokenDeltas.filter((d) => d.owner === s.address || d.owner === intent.recipient), (_, v) => (typeof v === 'bigint' ? v.toString() : v)), id, now()),
      // Authoritative verdict: verified is set only here, after digest + effect checks. Finality never regresses; a receipt owned by another wallet is never overwritten.
      env.DB.prepare(`UPDATE tx_receipts SET address=?, operation=?, verified=?, deviation=?, block_time=?, signed_digest=?, movements=?, slot=COALESCE(?,slot),
        finality=CASE WHEN finality='finalized' THEN 'finalized' WHEN ?='finalized' THEN 'finalized' ELSE ? END
        WHERE network=? AND signature=? AND (address IS NULL OR address=?) AND (verified=0 OR ?=1)`).bind(s.address, intent.operation, deviation ? 0 : 1, deviation ?? null, chain?.blockTime ?? null, chain?.digest ?? null, JSON.stringify(r.tokenDeltas.filter((d) => d.owner === s.address).map((d) => ({ mint: d.mint, delta: d.delta.toString(), decimals: d.decimals })) ), r.slot ?? null, r.status, r.status, network(env), a.signature, s.address, deviation ? 0 : 1),
      env.DB.prepare('UPDATE attempts SET state=?, updated_at=? WHERE id=?').bind(final, now(), a.id),
    ]);
    if (mismatched && a.state === 'reported') status = 'rejected';
    if (deviation) { await audit(env, 'invariant.deviation', { id, deviation }); await env.DB.prepare('INSERT INTO exceptions (network,request_id,signature,reason,detail,created_at) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM exceptions WHERE signature=? AND reason=?)').bind(network(env), id, a.signature, 'INTENT_DEVIATION', deviation.slice(0, 300), now(), a.signature, 'INTENT_DEVIATION').run(); }
    else await recordRoundupFor(env, s, a.signature).catch(() => {});
  } else if (r.status === 'failed') await env.DB.prepare("UPDATE attempts SET state='failed', updated_at=? WHERE id=?").bind(now(), a.id).run();
  return { signature: a.signature, network: network(env), status, slot: r.slot, feeLamports: r.feeLamports?.toString(), tokenDeltas: r.tokenDeltas.filter((d) => d.owner === s.address || d.owner === intent.recipient).map((d) => ({ ...d, delta: d.delta.toString() })), verdict: verdict ? { ...verdict, actualUnits: verdict.actualUnits?.toString() } : undefined, deviation, verified: (r.status === 'confirmed' || r.status === 'finalized') && !deviation, reviewedDigest: a.message_digest, signedDigest: a.signed_digest ?? undefined, walletModified: !!a.wallet_modified, source: 'rpc-chain-data' };
}
void parseScaled; void digestOf; void TOKEN_PROGRAM; void USDC_MAINNET; void lookupTablesFrom; void authorized; void readState; void composeEarn; void EARN_ALLOWED_PROGRAMS;

/** Verified settlements of the signed-in wallet only (the persisted verdict, not chain confirmation). Unverified/deviating transactions are never listed. */
export async function activity(env: Env, s: Session) {
  const rows = (await env.DB.prepare('SELECT signature,operation,finality,fee_lamports,block_time,slot,movements FROM tx_receipts WHERE network=? AND address=? AND verified=1 ORDER BY COALESCE(block_time, created_at) DESC LIMIT 50').bind(network(env), s.address).all<any>()).results;
  return { records: rows.map((r) => ({ signature: r.signature, operation: r.operation, finality: r.finality, feeLamports: r.fee_lamports, blockTime: r.block_time, slot: r.slot, movements: r.movements ? JSON.parse(r.movements) : [] })), source: 'persisted-verified-receipts' };
}
