import { PublicKey } from '@solana/web3.js';
import { DEFAULT_SOFT, evaluated, prepared, propose, evaluate, DEFAULT_HARD, type Intent } from '@assay/decision';
import { composeEarn, createAtaIdempotent, decodeMessage, EARN_ALLOWED_PROGRAMS, lookupTablesFrom, simulate, validateMessage, PROGRAMS } from '@assay/transactions';
import type { Expectations, EarnEffects } from '@assay/transactions';
import { coreDigest, costBreakdown } from '@assay/transactions';
import { explainSimulation } from './simerr.js';
import { packExp } from './expect.js';
import type { Env } from './env.js';
import { flagOn, network } from './env.js';
import type { Session } from './auth.js';
import { clients, gatherEvidence, memo } from './services.js';
import { loadPolicy, resolveOutstandingEarn } from './intents.js';
import { simulateWithAssertions, type SimSpec } from './simcheck.js';
import { blockhashVisible, isBlockhashNotFound, retryOnBlockhashLag } from './expiry.js';
import { HttpError, isAddress, now, reqStr, reqUnits, rid } from './util.js';
import { AddressLookupTableAccount } from '@solana/web3.js';

type Cl = ReturnType<typeof clients>;

export async function markets(env: Env, c: Cl) {
  if (!flagOn(env, 'EARN')) return { enabled: false, reason: 'Earn is available on the mainnet build only', markets: [] };
  const r = await memo('earn:tokens', 60_000, () => c.jup.earnTokens());
  return { enabled: true, protocol: 'Jupiter Lend Earn', fetchedAtMs: r.meta.fetchedAtMs, rateNote: 'Variable protocol rates (basis points, annualized, set by the protocol — not guaranteed, not insured, not from CoinGecko). CoinGecko supplies the asset price context.', markets: r.markets.map((m: any) => ({ id: m.id, shareToken: m.address, symbol: m.symbol, asset: m.assetAddress, assetSymbol: m.asset?.symbol, decimals: m.decimals, supplyRateBps: Number(m.supplyRate), rewardsRateBps: Number(m.rewardsRate), totalRateBps: Number(m.totalRate), totalAssets: m.totalAssets, convertToAssets: m.convertToAssets, assetPriceUsd: m.asset?.price, assetCoingeckoId: m.asset?.coingeckoId })), attribution: 'Asset prices: CoinGecko' };
}

export async function positions(env: Env, c: Cl, address: string) {
  if (!isAddress(address)) throw new HttpError(400, 'BAD_ADDRESS', 'Invalid address');
  const r = await c.jup.earnPositions(address);
  return { fetchedAtMs: r.meta.fetchedAtMs, positions: r.positions.filter((p: any) => p.shares !== '0' && p.underlyingAssets !== '0').map((p: any) => ({ shareToken: p.token?.address, symbol: p.token?.symbol, asset: p.token?.assetAddress, shares: p.shares, underlyingAssets: p.underlyingAssets, underlyingBalance: p.underlyingBalance, allowance: p.allowance })), source: 'protocol-state' };
}

/** Deposit/withdraw through approved Jupiter Lend program instructions bound to the signer; exact message validated + simulated. */
export async function earnIntent(env: Env, c: Cl, s: Session, b: any) {
  if (!flagOn(env, 'EARN')) throw new HttpError(503, 'FLOW_DISABLED', 'Earn is not available on this network build');
  const action: 'deposit' | 'withdraw' | 'redeem' = b.operation === 'redeem' ? 'redeem' : b.operation === 'withdraw' ? 'withdraw' : 'deposit'; const op = action === 'deposit' ? 'earn-deposit' : 'earn-withdraw'; const asset = reqStr(b.asset, 'asset'); let amount = action === 'redeem' ? '1' : reqUnits(b.amountUnits, 'amountUnits');
  if (!isAddress(asset)) throw new HttpError(400, 'BAD_MINT', 'Invalid asset');
  await c.rpc.assertChain();
  const facts = await c.rpc.mintFacts(asset); if (!facts) throw new HttpError(422, 'MINT_NOT_FOUND', 'Asset not found');
  const mk = (await memo('earn:tokens', 60_000, () => c.jup.earnTokens())).markets.find((m: any) => m.assetAddress === asset);
  if (!mk) throw new HttpError(422, 'UNSUPPORTED_ASSET', 'No Jupiter Lend Earn market for this asset');
  // Exact share holdings come from a fresh RPC read: a full redemption burns exactly this many shares and must leave none.
  const shareHeld = BigInt((await c.rpc.tokenBalances(s.address)).find((x) => x.mint === mk.address)?.amount ?? '0');
  const perShare = BigInt(String(mk.convertToAssets ?? '0')); const unit = 10n ** BigInt(mk.decimals ?? facts.decimals);
  let shares: string | undefined;
  if (action === 'redeem') {
    if (shareHeld === 0n) throw new HttpError(422, 'NO_POSITION', 'This wallet holds no shares of this market');
    shares = shareHeld.toString(); amount = ((shareHeld * perShare) / unit || 1n).toString();
  }
  if (action === 'withdraw' && shareHeld === 0n) throw new HttpError(422, 'NO_POSITION', 'This wallet holds no shares of this market');
  const { evidence } = await gatherEvidence(env, c, [asset]);
  const intent: Intent = { id: rid(), revision: 1, operation: op, network: network(env), signer: s.address, input: { network: network(env), mint: asset, tokenProgram: facts.tokenProgram, decimals: facts.decimals }, amountUnits: amount, policyVersion: DEFAULT_SOFT.version, createdAtMs: now() };
  const policy = await loadPolicy(env, s);
  const acknowledged: string[] = Array.isArray(b.acknowledged) ? b.acknowledged.filter((x: unknown) => typeof x === 'string').slice(0, 20) : [];
  const decision = evaluate({ intent, evidence, policy, hard: { ...DEFAULT_HARD, allowedNetworks: [network(env)] }, nowMs: now(), acknowledged });
  // Durable Earn protection: any unresolved Earn attempt of this wallet blocks a new prepare until chain evidence (landed / failed / blockhash expired)
  // resolves it. A fixed time window never releases a financial reservation.
  if (!(await resolveOutstandingEarn(env, c, s.address))) throw new HttpError(409, 'ATTEMPT_IN_FLIGHT', 'An Earn transaction from this wallet is still unresolved on chain. Check its status before starting another.', 'check-status');
  const spendable = op === 'earn-deposit' ? BigInt((await c.rpc.tokenBalances(s.address)).find((x) => x.mint === asset)?.amount ?? '0') : undefined;
  if (spendable !== undefined && spendable < BigInt(amount)) throw new HttpError(422, 'INSUFFICIENT_BALANCE', `Wallet holds ${spendable} units; deposit needs ${amount}. No auto-funding.`);
  // Deposits need independent evidence: unknown/insufficient evidence and unacknowledged review never prepare. Withdrawals (exits) are refused only on hard failures.
  if (decision.status === 'blocked') return { prepared: false, decision, reason: 'blocked' };
  if (op === 'earn-deposit' && decision.status !== 'eligible') return { prepared: false, decision, reason: decision.status === 'unknown' ? 'unknown' : 'ACKNOWLEDGEMENT_REQUIRED' };
  const ixs = action === 'deposit' ? await c.jup.earnDepositInstructions({ asset, signer: s.address, amount }) : action === 'withdraw' ? await c.jup.earnWithdrawInstructions({ asset, signer: s.address, amount }) : await c.jup.earnRedeemInstructions({ asset, signer: s.address, shares: shares! });
  const bh = await c.rpc.call<any>('getLatestBlockhash', [{ commitment: 'confirmed' }]);
  await blockhashVisible(c.rpc, bh.value.blockhash);
  const userPk = new PublicKey(s.address);
  // Jupiter Lend expects the user's share-token account to exist for deposits; create idempotently (user pays rent, disclosed).
  const pre = op === 'earn-deposit' ? [createAtaIdempotent(userPk, userPk, new PublicKey(mk.address))] : [];
  const compiled = composeEarn({ user: userPk, instructions: ixs.instructions, blockhash: bh.value.blockhash, extraPre: pre });
  const dec = decodeMessage(compiled.messageBytes, []);
  const lend = { action, owner: s.address, asset, shareMint: mk.address, amount: BigInt(action === 'redeem' ? shares! : amount) };
  const exp = { user: s.address, allowedPrograms: EARN_ALLOWED_PROGRAMS, mints: [asset, mk.address], maxSystemTransferLamports: 0n, maxRouteInstructions: 3, maxComputeUnitPriceMicroLamports: 5_000_000n, lend } as Expectations;
  // Operation-specific validation: no broad exceptions. Every instruction is checked against the exact reviewed operation.
  const viol = validateMessage(dec, exp);
  if (viol.length) throw new HttpError(422, 'MESSAGE_REJECTED', `Earn message failed validation: ${viol.map((v) => v.code).join(', ')}`);
  const assetAta = (await import('@assay/transactions')).ata(userPk, new PublicKey(asset)).toBase58(); const shareAta = (await import('@assay/transactions')).ata(userPk, new PublicKey(mk.address)).toBase58();
  const watch = [{ label: 'userSol', address: s.address }, { label: 'userAsset', address: assetAta }, { label: 'userShare', address: shareAta }];
  // Financial assertions on the simulation: exact asset movement, share movement direction/amount, SOL only fees+rent.
  const tokens = action === 'deposit' ? [{ label: 'userAsset', exact: (-BigInt(amount)).toString() }, { label: 'userShare', min: '1' }]
    : action === 'withdraw' ? [{ label: 'userAsset', exact: amount }, { label: 'userShare', max: '-1' }]
    : [{ label: 'userAsset', min: '1' }, { label: 'userShare', exact: (-BigInt(shares!)).toString() }];
  const spec: SimSpec = { watch, tokens, sol: { label: 'userSol', maxDebitExFees: '0', minGain: '0' } };
  const sim = (await retryOnBlockhashLag(() => simulateWithAssertions(c.rpc, compiled.wireBase64, dec, spec))).result;
  if (isBlockhashNotFound(sim.err)) throw new HttpError(409, 'BLOCKHASH_EXPIRED', 'The network has not recognised this transaction\'s blockhash yet. Nothing was sent. Use Refresh and review to build a fresh message.', 'reprepare', { category: 'STALE_BLOCKHASH', exact: sim.err });
  if (sim.err) { const f = explainSimulation(sim.err, (i) => dec.instructions[i]?.program); throw new HttpError(422, 'SIMULATION_FAILED', f.message, f.userFixable ? 'check-balance' : 'retry', { category: f.category, exact: f.exact }); }
  if (!sim.ok) throw new HttpError(422, 'SIMULATED_EFFECTS_REJECTED', `The simulated financial effects are outside what you would approve: ${sim.violations.join('; ').slice(0, 220)}. Nothing was prepared.`);
  // Reviewed exchange-rate band (assets per share x1e9): market rate at review +-2%; unavailable market data means the band cannot be set, so refuse.
  if (perShare <= 0n) throw new HttpError(422, 'RATE_UNAVAILABLE', 'The protocol exchange rate is unavailable; nothing was prepared.');
  const centre = (perShare * 1_000_000_000n) / unit;
  const earn: EarnEffects = { action, shareMint: mk.address, shares, rateLo: ((centre * 98n) / 100n).toString(), rateHi: ((centre * 102n) / 100n + 1n).toString() };
  const costs = costBreakdown(dec, 0n);
  const effects = { earn, op, asset, amount, simSpec: spec, maxSolDebitLamports: costs.maxTotalLamports, costs };
  const envl = prepared(evaluated(propose(intent, policy), evidence, undefined, decision, acknowledged), compiled.messageDigest, effects);
  const expiresAt = now() + 55_000;
  await env.DB.prepare('INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,message_digest,expires_at,phase,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(intent.id, 1, network(env), s.address, op, JSON.stringify(b), JSON.stringify({ intent, envelope: envl, decision, expectedEffects: effects, blockhash: bh.value.blockhash, lastValidBlockHeight: bh.value.lastValidBlockHeight }), envl.envelopeDigest, compiled.messageDigest, expiresAt, 'prepared', now()).run();
  await env.DB.prepare('UPDATE intents SET core_digest=?, blockhash=?, expectations=? WHERE id=? AND revision=1').bind(coreDigest(dec), dec.recentBlockhash, packExp(exp), intent.id).run();
  return { prepared: true, intentId: intent.id, revision: 1, decision, transaction: compiled.wireBase64, messageDigest: compiled.messageDigest, expiresAt, program: PROGRAMS.jupiterLend, rateBps: Number(mk.totalRate), action, shares, exit: action === 'deposit' ? 'Withdraw anytime up to the market\'s currently available liquidity; availability is set by the protocol and can be limited.' : undefined, risks: ['Variable rate; may fall to zero', 'Smart-contract and protocol risk; not insured', 'Withdrawals depend on protocol liquidity at the time'] };
}
void lookupTablesFrom; void ({} as AddressLookupTableAccount);
