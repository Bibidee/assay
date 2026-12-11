# Production Earn verification (deposit 0.5 USDC, partial withdrawal 0.25 USDC)
**Status: NOT independently verified yet — the signatures were not available to this session.**

The tester's reports (0.5 USDC deposit after an initial rejection; 0.25 USDC withdrawal finalized; 0.249998 USDC left redeemable) cannot be matched to anything in ASSAY's production database: `assay-prod` holds no Earn intents, no attempts and no receipts, only three mainnet sessions created by the maintainer's own load tests (2026-12-11 06:38–10:21 UTC), and Cloudflare analytics show no user traffic to `assay-api` after 10:30 UTC (only the 10-minute cron). Neither `RESIMULATION_FAILED` nor `submit.resim_failed` exists in the source of any commit. See `docs/PHANTOM_REVIEW.md`.

## How to verify (reproducible, independent of ASSAY code)
```
HELIUS_API_KEY=… npx tsx verify-chain.mts <wallet> <deposit-signature> <withdraw-signature>
```
It reads each transaction at `finalized` commitment straight from RPC and prints status, slot, block time, fee and fee payer, programs invoked, and the wallet's SOL and token balance changes. Expected: deposit = USDC −0.500000 and a share-token credit; withdrawal = USDC about +0.25 and a share debit; programs limited to System/Token/ATA/Compute Budget/Jupiter Lend. Paste the output below once run.

## Results
_(pending: wallet address and the two signatures)_

## Appendix: read-only verifier (not part of the product; save as verify-chain.mts)
```ts
/**
 * Independent chain verification of one or more signatures, straight from RPC (no ASSAY code path).
 *   HELIUS_API_KEY=... npx tsx scripts/verify-chain.mts <wallet> <signature> [signature...]
 * Prints status, slot, block time, fee, programs invoked, and the wallet's SOL + token balance changes. Writes nothing secret.
 */
const [wallet, ...sigs] = process.argv.slice(2);
if (!wallet || !sigs.length) { console.error('usage: verify-chain.mts <wallet> <signature>...'); process.exit(2); }
const key = process.env.HELIUS_API_KEY; if (!key) { console.error('HELIUS_API_KEY not set'); process.exit(2); }
const url = `https://mainnet.helius-rpc.com/?api-key=${key}`;
const rpc = async (method: string, params: unknown[]) => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); const j: any = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error)); return j.result; };
const fmt = (raw: bigint, d: number) => { const s = raw.toString().padStart(d + 1, '0'); return d ? `${s.slice(0, -d)}.${s.slice(-d)}` : s; };
for (const sig of sigs) {
  const st = (await rpc('getSignatureStatuses', [[sig], { searchTransactionHistory: true }])).value[0];
  const tx = await rpc('getTransaction', [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'finalized' }]);
  console.log(`\n== ${sig}`);
  if (!tx) { console.log('NOT FOUND at finalized commitment', JSON.stringify(st)); continue; }
  const keys: string[] = tx.transaction.message.accountKeys.map((k: any) => k.pubkey);
  const idx = keys.indexOf(wallet);
  console.log(`status: ${tx.meta.err ? 'FAILED ' + JSON.stringify(tx.meta.err) : 'success'} | confirmation: ${st?.confirmationStatus} | slot ${tx.slot} | blockTime ${tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : 'unknown'}`);
  console.log(`fee: ${fmt(BigInt(tx.meta.fee), 9)} SOL | fee payer: ${keys[0]}${keys[0] === wallet ? ' (the wallet)' : ' (NOT the wallet)'} | wallet is signer: ${idx >= 0 && tx.transaction.message.accountKeys[idx].signer}`);
  const progs = new Set<string>(); for (const i of tx.transaction.message.instructions) progs.add(i.programId); for (const g of tx.meta.innerInstructions ?? []) for (const i of g.instructions) progs.add(i.programId);
  console.log('programs invoked:', [...progs].join(', '));
  if (idx >= 0) console.log(`wallet SOL change: ${fmt(BigInt(tx.meta.postBalances[idx]) - BigInt(tx.meta.preBalances[idx]) < 0n ? -(BigInt(tx.meta.postBalances[idx]) - BigInt(tx.meta.preBalances[idx])) : BigInt(tx.meta.postBalances[idx]) - BigInt(tx.meta.preBalances[idx]), 9)} SOL (${BigInt(tx.meta.postBalances[idx]) < BigInt(tx.meta.preBalances[idx]) ? 'decrease' : 'increase'}, includes fee)`);
  const bal = new Map<string, { pre: bigint; post: bigint; d: number }>();
  for (const [side, arr] of [['pre', tx.meta.preTokenBalances], ['post', tx.meta.postTokenBalances]] as const) for (const b of arr ?? []) if (b.owner === wallet) { const e = bal.get(b.mint) ?? { pre: 0n, post: 0n, d: b.uiTokenAmount.decimals }; e[side] = BigInt(b.uiTokenAmount.amount); bal.set(b.mint, e); }
  for (const [mint, e] of bal) { const diff = e.post - e.pre; console.log(`token ${mint}: ${fmt(e.pre, e.d)} -> ${fmt(e.post, e.d)} (${diff < 0n ? '-' : '+'}${fmt(diff < 0n ? -diff : diff, e.d)})`); }
}
```
