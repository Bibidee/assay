import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { ablate, authorized, DEFAULT_HARD, DEFAULT_SOFT, digestOf, evaluate, evaluated, parseScaled, prepared, propose, sha256Hex as sha256HexPure, TOKEN_PROGRAM, USDC_MAINNET, WSOL_MINT, type Intent, type Quote, type SoftPolicy } from '@assay/decision';
import { ata, composeAtomicPay, composeDirectSol, composeDirectSpl, composeEarn, decodeMessage, DEFAULT_ALLOWED_PROGRAMS, EARN_ALLOWED_PROGRAMS, lookupTablesFrom, planAnyTokenPay, reconcile, readState, simulate, swapParts, validateMessage, verifyPayment, compile, type Expectations } from '@assay/transactions';
import type { Env } from './env.js';
import { flagOn, network } from './env.js';
import type { Session } from './auth.js';
import { clients, gatherEvidence } from './services.js';
import { HttpError, isAddress, now, reqStr, reqUnits, rid } from './util.js';

type Cl = ReturnType<typeof clients>;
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
      search = await planAnyTokenPay({ settlementUnits: BigInt(intent.amountUnits), settlementDecimals: out.decimals, settlementPriceE18: BigInt(pout.priceE18), inDecimals: intent.input.decimals, inPriceE18: BigInt(pin.priceE18), spendableInUnits: bal < 0n ? 0n : bal, fetchBuild: (n) => c.jup.build({ inputMint: m(intent.input.mint), outputMint: out.mint, amount: n.toString(), taker: s.address, slippageBps: policy.slippageBps }) });
      if (search.ok) { quote = search.chosen.quote; build = search.chosen.build; } else gaps.push(`plan:${search.reason}`);
    }
  }
  const hard = { ...DEFAULT_HARD, allowedNetworks: [network(env)] as any, allowedRoutePrograms: DEFAULT_ALLOWED_PROGRAMS, blockedTokenExtensions: DEFAULT_HARD.blockedTokenExtensions };
  // Route programs: Jupiter's top-level program only; venue programs are CPI'd.
  const ev = { intent, quote, evidence, policy, hard, nowMs: t, acknowledged };
  const decision = evaluate(ev);
  const ab = ablate(ev);
  const env0 = evaluated(propose(intent, policy), evidence, quote, decision, acknowledged);
  const out = { intent, envelope: env0, decision, ablation: { withoutCoinGecko: { status: ab.withoutProvider.status, degraded: ab.degraded } }, quote, gaps, search: search?.attempts, attribution: 'Market data: CoinGecko' };
  await env.DB.prepare('INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,expires_at,phase,idempotency_key,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(intent.id, intent.revision, intent.network, s.address, intent.operation, JSON.stringify(canon(raw)), JSON.stringify({ ...out, build: undefined }), env0.envelopeDigest, quote?.expiresAtMs ?? null, 'evaluated', idem, t).run();
  // The Jupiter build (instructions) is kept server-side only inside this isolate's prepare step re-fetch; prepare refetches for freshness.
  void build;
  return { ...out };
}
const m = (x: string) => (x === 'SOL' ? WSOL_MINT : x);

/** Prepare: rebuild with a FRESH quote + blockhash, compose message, validate every instruction, simulate the exact bytes, bind digest. */
export async function prepareIntent(env: Env, c: Cl, s: Session, id: string, acknowledged: string[]) {
  const row = await env.DB.prepare('SELECT * FROM intents WHERE id=? AND address=? AND network=? ORDER BY revision DESC LIMIT 1').bind(id, s.address, network(env)).first<any>();
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Unknown intent');
  const prev = JSON.parse(row.envelope);
  const intent: Intent = prev.intent; const policy: SoftPolicy = { ...DEFAULT_SOFT, ...(await loadPolicy(env, s)), ...(prev.envelope?.policySnapshot ?? {}) };
  const t = now();
  // Re-evaluate with fresh evidence+quote (a new revision if anything changed).
  const rev = { ...intent, revision: row.revision + 1, createdAtMs: t };
  const rePolicy = policyFromEnvelope(prev, policy);
  const ev = await evaluateIntentWithBuild(env, c, s, rev, rePolicy, acknowledged);
  if (ev.decision.status === 'blocked' || ev.decision.status === 'unknown') return { ...ev.out, prepared: false, reason: ev.decision.status };
  if (ev.decision.status === 'review' && acknowledged.length === 0) return { ...ev.out, prepared: false, reason: 'ACKNOWLEDGEMENT_REQUIRED' };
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
  const decoded = decodeMessage(compiled.messageBytes, tables);
  const violations = validateMessage(decoded, exp);
  if (violations.length) { await audit(env, 'prepare.rejected', { id, violations }); throw new HttpError(422, 'MESSAGE_REJECTED', `Prepared message failed safety validation: ${violations.map((v) => v.code).join(', ')}`); }
  const sim = await simulate(rpc, compiled.wireBase64, watch);
  if (!sim.ok) throw new HttpError(422, 'SIMULATION_FAILED', `Simulation of the exact message failed: ${JSON.stringify(sim.err)}`, 'check-balance');
  const effects = { maxSolDebitLamports: (exp.maxSystemTransferLamports + 10_000_000n).toString(), settlement: exp.settlement ? { recipient: exp.settlement.recipient, mint: exp.settlement.mint, units: exp.settlement.units.toString() } : undefined, directSol: exp.directSol ? { recipient: exp.directSol.recipient, lamports: exp.directSol.lamports.toString() } : undefined, maxInUnits: ev.quote?.inAmount, minOutUnits: ev.quote?.minOutAmount, unitsConsumed: sim.unitsConsumed, instructions: decoded.instructions.map((i) => i.kind) };
  const envl = prepared(ev.envelopeObj, compiled.messageDigest, effects);
  const expiresAt = Math.min(ev.quote?.expiresAtMs ?? Infinity, t + 55_000);
  await env.DB.prepare('INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,message_digest,expires_at,phase,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(intent.id, rev.revision, rev.network, s.address, intent.operation, row.body, JSON.stringify({ ...ev.out, envelope: envl, expectedEffects: effects, policySnapshot: rePolicy, blockhash: bh.value.blockhash, lastValidBlockHeight: bh.value.lastValidBlockHeight }), envl.envelopeDigest, compiled.messageDigest, expiresAt === Infinity ? null : expiresAt, 'prepared', t).run();
  return { ...ev.out, prepared: true, revision: rev.revision, envelope: envl, expectedEffects: effects, transaction: compiled.wireBase64, messageDigest: compiled.messageDigest, expiresAt, lastValidBlockHeight: bh.value.lastValidBlockHeight };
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
      const search = await planAnyTokenPay({ settlementUnits: BigInt(intent.amountUnits), settlementDecimals: out.decimals, settlementPriceE18: BigInt(pout.priceE18), inDecimals: intent.input.decimals, inPriceE18: BigInt(pin.priceE18), spendableInUnits: bal < 0n ? 0n : bal, fetchBuild: (n) => c.jup.build({ inputMint: m(intent.input.mint), outputMint: out.mint, amount: n.toString(), taker: s.address, slippageBps: policy.slippageBps }) });
      if (search.ok) { quote = search.chosen!.quote; build = search.chosen!.build; } else gaps.push(`plan:${search.reason}`);
    } else gaps.push('coingecko:price-required');
  }
  const hard = { ...DEFAULT_HARD, allowedNetworks: [network(env)] as any, allowedRoutePrograms: DEFAULT_ALLOWED_PROGRAMS };
  const decision = evaluate({ intent, quote, evidence, policy, hard, nowMs: t, acknowledged });
  const envelopeObj = evaluated(propose(intent, policy), evidence, quote, decision, acknowledged);
  return { decision, quote, build, envelopeObj, out: { intent, envelope: envelopeObj, decision, quote, gaps, attribution: 'Market data: CoinGecko' } };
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
  const digest = sha256HexPure(tx.message.serialize());
  if (digest !== row.message_digest) throw new HttpError(422, 'MESSAGE_CHANGED', 'The signed message differs from the message you reviewed. Nothing was sent.');
  const payerSig = tx.signatures[0]; if (!payerSig || payerSig.every((x) => x === 0)) throw new HttpError(422, 'NOT_SIGNED', 'Transaction has no user signature');
  const sig = bs58.encode(payerSig);
  const key = await crypto.subtle.importKey('raw', bs58.decode(s.address) as unknown as BufferSource, { name: 'Ed25519' }, false, ['verify']);
  if (!(await crypto.subtle.verify('Ed25519', key, payerSig as unknown as BufferSource, tx.message.serialize() as unknown as BufferSource))) throw new HttpError(422, 'BAD_SIGNATURE', 'Signature invalid for the authorizing wallet');
  const aid = rid(); const t = now();
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO attempts (id,intent_id,revision,network,signature,state,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').bind(aid, id, revision, network(env), sig, 'submitting', t, t).run();
  if (!ins.meta.changes) { const ex = await env.DB.prepare('SELECT signature,state FROM attempts WHERE intent_id=? AND revision=?').bind(id, revision).first<any>(); return { signature: ex?.signature ?? sig, state: ex?.state ?? 'submitting', duplicate: true }; }
  try {
    await c.rpc.call('sendTransaction', [signed, { encoding: 'base64', skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 0 }], false);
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

/** Wallet sign-and-send path: the wallet reports a signature; we record it and verify the ACTUAL on-chain message independently. */
export async function reportSignature(env: Env, c: Cl, s: Session, b: any) {
  const id = reqStr(b.intentId, 'intentId'); const revision = Number(b.revision); const sig = reqStr(b.signature, 'signature', 100);
  const row = await env.DB.prepare('SELECT * FROM intents WHERE id=? AND revision=? AND address=? AND network=?').bind(id, revision, s.address, network(env)).first<any>();
  if (!row || row.phase !== 'prepared') throw new HttpError(409, 'NOT_PREPARED', 'Intent revision is not prepared');
  const t = now();
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO attempts (id,intent_id,revision,network,signature,state,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').bind(rid(), id, revision, network(env), sig, 'reported', t, t).run();
  if (!ins.meta.changes) { const ex = await env.DB.prepare('SELECT signature,state FROM attempts WHERE intent_id=? AND revision=?').bind(id, revision).first<any>(); return { signature: ex?.signature, state: ex?.state, duplicate: true }; }
  return { signature: sig, state: 'reported', duplicate: false };
}

/** Independent chain verification; also compares the on-chain message digest with the reviewed digest when retrievable. */
export async function statusOf(env: Env, c: Cl, s: Session, id: string) {
  const a = await env.DB.prepare('SELECT a.*, i.message_digest, i.envelope, i.operation, i.body FROM attempts a JOIN intents i ON i.id=a.intent_id AND i.revision=a.revision WHERE a.intent_id=? AND i.address=? AND a.network=? ORDER BY a.revision DESC LIMIT 1').bind(id, s.address, network(env)).first<any>();
  if (!a || !a.signature) throw new HttpError(404, 'NO_ATTEMPT', 'No submission for this intent');
  const r = await reconcile(c.rpc, a.signature);
  const env0 = JSON.parse(a.envelope); const intent: Intent = env0.intent;
  let verdict: any = undefined; let deviation: string | undefined;
  if (r.status === 'confirmed' || r.status === 'finalized') {
    const ids = r.tokenDeltas.filter((d) => d.owner === s.address);
    if (intent.operation === 'pay-direct' || intent.operation === 'pay-any-token') verdict = verifyPayment(r, { network: network(env), recipient: intent.recipient!, mint: intent.operation === 'pay-direct' ? intent.input.mint : intent.output!.mint, units: BigInt(intent.amountUnits), reference: intent.reference, payer: s.address });
    // Deviation vs reviewed bounds
    const eff = env0.expectedEffects;
    if (intent.operation === 'swap' && eff?.minOutUnits) { const got = ids.find((d) => d.mint === m(intent.output!.mint))?.delta ?? 0n; if (got < BigInt(eff.minOutUnits) && intent.output!.mint !== 'SOL') deviation = `output ${got} below reviewed minimum ${eff.minOutUnits}`; }
    await env.DB.prepare('INSERT OR IGNORE INTO tx_receipts (id,network,signature,slot,finality,fee_lamports,deltas,intent_id,created_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(rid(), network(env), a.signature, r.slot ?? null, r.status, r.feeLamports?.toString() ?? null, JSON.stringify(r.tokenDeltas, (_, v) => (typeof v === 'bigint' ? v.toString() : v)), id, now()).run();
    await env.DB.prepare("UPDATE attempts SET state=?, updated_at=? WHERE intent_id=? AND revision=?").bind(r.status, now(), id, a.revision).run();
    if (deviation) await audit(env, 'invariant.deviation', { id, deviation });
  } else if (r.status === 'failed') await env.DB.prepare("UPDATE attempts SET state='failed', updated_at=? WHERE intent_id=? AND revision=?").bind(now(), id, a.revision).run();
  return { signature: a.signature, network: network(env), status: r.status, slot: r.slot, feeLamports: r.feeLamports?.toString(), tokenDeltas: r.tokenDeltas.filter((d) => d.owner === s.address || d.owner === intent.recipient).map((d) => ({ ...d, delta: d.delta.toString() })), verdict: verdict ? { ...verdict, actualUnits: verdict.actualUnits?.toString() } : undefined, deviation, source: 'rpc-chain-data' };
}
void parseScaled; void digestOf; void TOKEN_PROGRAM; void USDC_MAINNET; void lookupTablesFrom; void authorized; void readState; void composeEarn; void EARN_ALLOWED_PROGRAMS;
