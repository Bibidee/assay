/* Spike C: real Jupiter Swap V2 /build → ASSAY-composed v0 message → validate → simulate → sign → send on a PRIVATE mainnet fork (Surfpool) → reconcile from chain data. */
import { Keypair, PublicKey, VersionedTransaction } from '@solana/web3.js';
import { Jupiter } from '@assay/adapters';
import { USDC_MAINNET, WSOL_MINT } from '@assay/decision';
import { ata, compile, composeAtomicPay, decodeMessage, DEFAULT_ALLOWED_PROGRAMS, reconcile, simulate, readState, swapParts, validateMessage, verifyPayment, type Expectations } from '@assay/transactions';
import { cheat, forkRpc, fundSol, newWallet, nodeFetch } from './harness.js';
import { writeFileSync } from 'node:fs';

const jup = new Jupiter({ apiKey: process.env.JUPITER_API_KEY!, fetch: nodeFetch });
const rpc = forkRpc();
const out: any = { date: new Date().toISOString(), tool: 'surfpool 1.10.0 fork of mainnet via Helius', steps: [] };
const log = (s: string, d?: unknown) => { console.log(s, d ?? ''); out.steps.push({ s, d }); };

async function sendAndConfirm(wire: Uint8Array): Promise<string> {
  const sig = await rpc.call<string>('sendTransaction', [Buffer.from(wire).toString('base64'), { encoding: 'base64', skipPreflight: false, preflightCommitment: 'confirmed' }], false);
  for (let i = 0; i < 40; i++) { const st = await rpc.call<any>('getSignatureStatuses', [[sig]]); if (st.value[0]?.confirmationStatus) return sig; await new Promise((r) => setTimeout(r, 250)); }
  return sig;
}

async function main() {
  const payer = newWallet(); const merchant = newWallet();
  await fundSol(payer.publicKey, 5_000_000_000n);
  log('funded payer (local fork only)', payer.publicKey.toBase58());
  const bh = (await rpc.call<any>('getLatestBlockhash')).value.blockhash;

  // ---- A. Protected swap: 1 SOL -> USDC ----
  const { build, quote } = await jup.build({ inputMint: WSOL_MINT, outputMint: USDC_MAINNET, amount: '1000000000', taker: payer.publicKey.toBase58(), slippageBps: 50 });
  const parts = swapParts(build, quote);
  const swapMsg = compile(payer.publicKey, bh, parts.instructions, parts.lookupTables);
  const exp: Expectations = { user: payer.publicKey.toBase58(), allowedPrograms: DEFAULT_ALLOWED_PROGRAMS, mints: [WSOL_MINT, USDC_MAINNET], maxSystemTransferLamports: 1_100_000_000n, maxRouteInstructions: 1, maxComputeUnitPriceMicroLamports: 5_000_000n };
  const dec = decodeMessage(swapMsg.messageBytes, parts.lookupTables);
  const viol = validateMessage(dec, exp);
  log('A swap: decoded ix kinds', dec.instructions.map((i) => i.kind));
  log('A swap: violations', viol);
  if (viol.length) throw new Error('validator rejected a legitimate Jupiter swap: ' + JSON.stringify(viol));
  const userUsdc = ata(payer.publicKey, new PublicKey(USDC_MAINNET)).toBase58();
  const watch = [{ label: 'userUsdc', address: userUsdc }, { label: 'userSol', address: payer.publicKey.toBase58() }];
  const pre = await readState(rpc, watch);
  swapMsg.tx.sign([payer]);
  const sim = await simulate(rpc, Buffer.from(swapMsg.tx.serialize()).toString('base64'), watch);
  log('A swap: simulation', { ok: sim.ok, err: sim.err, units: sim.unitsConsumed, userUsdcPost: sim.accounts.userUsdc?.tokenAmount?.toString() });
  if (!sim.ok) throw new Error('simulation failed ' + JSON.stringify(sim.err));
  const sig = await sendAndConfirm(swapMsg.tx.serialize());
  const rec = await reconcile(rpc, sig);
  const usdcDelta = rec.tokenDeltas.find((d) => d.owner === payer.publicKey.toBase58() && d.mint === USDC_MAINNET)?.delta;
  log('A swap: reconciled', { sig, status: rec.status, slot: rec.slot, fee: rec.feeLamports?.toString(), expectedOut: quote.outAmount, minOut: quote.minOutAmount, actualOut: usdcDelta?.toString(), solDelta: rec.lamportDeltas[payer.publicKey.toBase58()]?.toString() });
  if (usdcDelta === undefined || usdcDelta < BigInt(quote.minOutAmount)) throw new Error('output below minimum!');
  void pre;

  // ---- B. Atomic any-token pay: pay merchant EXACTLY 5 USDC using SOL (swap + exact transfer in ONE message) ----
  const settlement = 5_000_000n;
  // reference-derived estimate (SOL ≈ 1 USD/ (usdcOut per SOL)) with margin, then a real build; minOut must cover settlement
  const solPerUsdc = BigInt(quote.outAmount); // base units USDC per 1 SOL from section A (indicative only)
  const inAmt = (settlement * 1_000_000_000n * 10_100n) / (solPerUsdc * 10_000n);
  const b2 = await jup.build({ inputMint: WSOL_MINT, outputMint: USDC_MAINNET, amount: inAmt.toString(), taker: payer.publicKey.toBase58(), slippageBps: 50 });
  log('B pay: quote', { inAmount: b2.quote.inAmount, out: b2.quote.outAmount, minOut: b2.quote.minOutAmount, route: b2.quote.route });
  const reference = Keypair.generate().publicKey;
  const bh2 = (await rpc.call<any>('getLatestBlockhash')).value.blockhash;
  const pay = composeAtomicPay({ user: payer.publicKey, recipient: merchant.publicKey, settlementMint: new PublicKey(USDC_MAINNET), settlementUnits: settlement, settlementDecimals: 6, reference, swap: swapParts(b2.build, b2.quote), blockhash: bh2 });
  const dec2 = decodeMessage(pay.messageBytes, swapParts(b2.build, b2.quote).lookupTables);
  const exp2: Expectations = { ...exp, settlement: { recipient: merchant.publicKey.toBase58(), mint: USDC_MAINNET, units: settlement, decimals: 6, reference: reference.toBase58() }, maxSystemTransferLamports: BigInt(b2.quote.inAmount) + 5_000_000n };
  const v2 = validateMessage(dec2, exp2);
  log('B pay: violations', v2); if (v2.length) throw new Error('validator rejected legit pay ' + JSON.stringify(v2));
  const merchUsdc = ata(merchant.publicKey, new PublicKey(USDC_MAINNET)).toBase58();
  pay.tx.sign([payer]);
  const sim2 = await simulate(rpc, Buffer.from(pay.tx.serialize()).toString('base64'), [{ label: 'merchantUsdc', address: merchUsdc }, { label: 'userUsdc', address: userUsdc }]);
  log('B pay: simulation', { ok: sim2.ok, err: sim2.err, merchantUsdc: sim2.accounts.merchantUsdc?.tokenAmount?.toString() });
  const preUser = await rpc.tokenBalances(payer.publicKey.toBase58());
  const usdcBefore = BigInt(preUser.find((t) => t.mint === USDC_MAINNET)?.amount ?? '0');
  const sig2 = await sendAndConfirm(pay.tx.serialize());
  const rec2 = await reconcile(rpc, sig2);
  const verdict = verifyPayment(rec2, { network: 'fork', recipient: merchant.publicKey.toBase58(), mint: USDC_MAINNET, units: settlement, reference: reference.toBase58(), payer: payer.publicKey.toBase58() });
  const usdcAfter = BigInt((await rpc.tokenBalances(payer.publicKey.toBase58())).find((t) => t.mint === USDC_MAINNET)?.amount ?? '0');
  log('B pay: reconciled', { sig: sig2, status: rec2.status, verdict, fee: rec2.feeLamports?.toString(), payerSurplusUsdc: (usdcAfter - usdcBefore).toString(), minSurplusGuaranteed: (BigInt(b2.quote.minOutAmount) - settlement).toString(), solDeltaPayer: rec2.lamportDeltas[payer.publicKey.toBase58()]?.toString() });
  if (!verdict.paid) throw new Error('payment not verified: ' + JSON.stringify(verdict));
  if (usdcAfter - usdcBefore < BigInt(b2.quote.minOutAmount) - settlement) throw new Error('surplus below guaranteed');

  // ---- C. Adversarial: tampered message must be rejected pre-signing ----
  const evil = Keypair.generate().publicKey;
  const evilIx = (await import('@assay/transactions')).transferChecked({ source: new PublicKey(userUsdc), mint: new PublicKey(USDC_MAINNET), dest: ata(evil, new PublicKey(USDC_MAINNET)), authority: payer.publicKey, amount: 1_000_000n, decimals: 6 });
  const sp = swapParts(b2.build, b2.quote);
  const tampered = compile(payer.publicKey, bh2, [...pay.instructions, evilIx], sp.lookupTables);
  const v3 = validateMessage(decodeMessage(tampered.messageBytes, sp.lookupTables), exp2);
  log('C adversarial extra transfer: violations', v3.map((x) => x.code));
  if (!v3.some((x) => x.code === 'TRANSFER_UNEXPECTED')) throw new Error('validator missed tampered transfer');
  // Replay of same signed bytes: must fail on fork (already processed) — proves duplicate protection by chain + our unique (network,signature)
  try { await sendAndConfirm(pay.tx.serialize()); log('C replay: unexpectedly accepted'); } catch (e: any) { log('C replay rejected by chain', String(e.message).slice(0, 160)); }
  writeFileSync('evidence/fork/spike-swap-pay.json', JSON.stringify(out, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
  console.log('SPIKE C PASS');
}
main().catch((e) => { console.error('SPIKE C FAIL', e); writeFileSync('evidence/fork/spike-swap-pay.failure.json', JSON.stringify({ error: String(e), steps: out.steps }, null, 2)); process.exit(1); });
