import { PublicKey } from '@solana/web3.js';
import { DEFAULT_SOFT, evaluated, prepared, propose, evaluate, DEFAULT_HARD, type Intent } from '@assay/decision';
import { composeEarn, createAtaIdempotent, decodeMessage, EARN_ALLOWED_PROGRAMS, lookupTablesFrom, simulate, validateMessage, PROGRAMS } from '@assay/transactions';
import type { Env } from './env.js';
import { flagOn, network } from './env.js';
import type { Session } from './auth.js';
import { clients, gatherEvidence, memo } from './services.js';
import { loadPolicy } from './intents.js';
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
  const op = b.operation === 'withdraw' ? 'earn-withdraw' : 'earn-deposit'; const asset = reqStr(b.asset, 'asset'); const amount = reqUnits(b.amountUnits, 'amountUnits');
  if (!isAddress(asset)) throw new HttpError(400, 'BAD_MINT', 'Invalid asset');
  await c.rpc.assertChain();
  const facts = await c.rpc.mintFacts(asset); if (!facts) throw new HttpError(422, 'MINT_NOT_FOUND', 'Asset not found');
  const mk = (await memo('earn:tokens', 60_000, () => c.jup.earnTokens())).markets.find((m: any) => m.assetAddress === asset);
  if (!mk) throw new HttpError(422, 'UNSUPPORTED_ASSET', 'No Jupiter Lend Earn market for this asset');
  const { evidence } = await gatherEvidence(env, c, [asset]);
  const intent: Intent = { id: rid(), revision: 1, operation: op, network: network(env), signer: s.address, input: { network: network(env), mint: asset, tokenProgram: facts.tokenProgram, decimals: facts.decimals }, amountUnits: amount, policyVersion: DEFAULT_SOFT.version, createdAtMs: now() };
  const policy = await loadPolicy(env, s);
  const acknowledged: string[] = Array.isArray(b.acknowledged) ? b.acknowledged.filter((x: unknown) => typeof x === 'string').slice(0, 20) : [];
  const decision = evaluate({ intent, evidence, policy, hard: { ...DEFAULT_HARD, allowedNetworks: [network(env)] }, nowMs: now(), acknowledged });
  // No concurrent Earn executions for one wallet: a live earn attempt in the last 2 minutes blocks a new prepare.
  const busy = await env.DB.prepare("SELECT a.signature, a.state FROM attempts a JOIN intents i ON i.id=a.intent_id AND i.revision=a.revision WHERE i.address=? AND i.network=? AND i.operation LIKE 'earn-%' AND a.state IN ('submitting','submitted','reported','unknown') AND a.updated_at>? LIMIT 1").bind(s.address, network(env), now() - 120_000).first<any>();
  if (busy) throw new HttpError(409, 'ATTEMPT_IN_FLIGHT', 'An Earn transaction from this wallet is still being confirmed. Check its status before starting another.', 'check-status');
  const spendable = op === 'earn-deposit' ? BigInt((await c.rpc.tokenBalances(s.address)).find((x) => x.mint === asset)?.amount ?? '0') : undefined;
  if (spendable !== undefined && spendable < BigInt(amount)) throw new HttpError(422, 'INSUFFICIENT_BALANCE', `Wallet holds ${spendable} units; deposit needs ${amount}. No auto-funding.`);
  // Deposits need independent evidence: unknown/insufficient evidence and unacknowledged review never prepare. Withdrawals (exits) are refused only on hard failures.
  if (decision.status === 'blocked') return { prepared: false, decision, reason: 'blocked' };
  if (op === 'earn-deposit' && decision.status !== 'eligible') return { prepared: false, decision, reason: decision.status === 'unknown' ? 'unknown' : 'ACKNOWLEDGEMENT_REQUIRED' };
  const ixs = op === 'earn-deposit' ? await c.jup.earnDepositInstructions({ asset, signer: s.address, amount }) : await c.jup.earnWithdrawInstructions({ asset, signer: s.address, amount });
  const bh = await c.rpc.call<any>('getLatestBlockhash', [{ commitment: 'confirmed' }]);
  const userPk = new PublicKey(s.address);
  // Jupiter Lend expects the user's share-token account to exist for deposits; create idempotently (user pays rent, disclosed).
  const pre = op === 'earn-deposit' ? [createAtaIdempotent(userPk, userPk, new PublicKey(mk.address))] : [];
  const compiled = composeEarn({ user: userPk, instructions: ixs.instructions, blockhash: bh.value.blockhash, extraPre: pre });
  const dec = decodeMessage(compiled.messageBytes, []);
  const viol = validateMessage(dec, { user: s.address, allowedPrograms: EARN_ALLOWED_PROGRAMS, mints: [asset, mk.address], maxSystemTransferLamports: 0n, maxRouteInstructions: 3, maxComputeUnitPriceMicroLamports: 5_000_000n });
  // Earn instructions may touch only approved programs; token-level moves by the lend program happen inside CPI and are verified by simulation + post-chain deltas.
  const hardViol = viol.filter((v) => !['TRANSFER_UNEXPECTED', 'ATA_MINT'].includes(v.code));
  if (hardViol.length) throw new HttpError(422, 'MESSAGE_REJECTED', `Earn message failed validation: ${hardViol.map((v) => v.code).join(', ')}`);
  const watch = [{ label: 'userAsset', address: (await import('@assay/transactions')).ata(new PublicKey(s.address), new PublicKey(asset)).toBase58() }];
  const sim = await simulate(c.rpc, compiled.wireBase64, watch);
  if (!sim.ok) throw new HttpError(422, 'SIMULATION_FAILED', `Simulation failed: ${JSON.stringify(sim.err)}`);
  const envl = prepared(evaluated(propose(intent, policy), evidence, undefined, decision, acknowledged), compiled.messageDigest, { op, asset, amount });
  const expiresAt = now() + 55_000;
  await env.DB.prepare('INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,message_digest,expires_at,phase,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(intent.id, 1, network(env), s.address, op, JSON.stringify(b), JSON.stringify({ intent, envelope: envl, decision }), envl.envelopeDigest, compiled.messageDigest, expiresAt, 'prepared', now()).run();
  return { prepared: true, intentId: intent.id, revision: 1, decision, transaction: compiled.wireBase64, messageDigest: compiled.messageDigest, expiresAt, program: PROGRAMS.jupiterLend, rateBps: Number(mk.totalRate), exit: op === 'earn-deposit' ? 'Withdraw anytime up to the market\'s currently available liquidity; availability is set by the protocol and can be limited.' : undefined, risks: ['Variable rate; may fall to zero', 'Smart-contract and protocol risk; not insured', 'Withdrawals depend on protocol liquidity at the time'] };
}
void lookupTablesFrom; void ({} as AddressLookupTableAccount);
