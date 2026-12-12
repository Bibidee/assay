import type { Intent } from '@assay/decision';
import type { Reconciliation } from './reconcile.js';

const abs = (a: bigint) => (a < 0n ? -a : a);
/** Earn bounds fixed at review time: exact share mint, exact share count for a full exit, and an exchange-rate band derived from the market at review. */
export interface EarnEffects { action: 'deposit' | 'withdraw' | 'redeem'; shareMint: string; shares?: string; /** assets per share x 1e9 */ rateLo: string; rateHi: string }
export interface ReviewedEffects {
  maxInUnits?: string; minOutUnits?: string; maxSolDebitLamports?: string; earn?: EarnEffects;
  /** Derived from the EXECUTED message by the verifier: signature + priority fee, and that plus rent of every account the message creates. */
  maxFeeLamports?: string; feeCapLamports?: string;
}
const RENT_TOKEN_ACCOUNT = 2_039_280n;

/**
 * Compare ACTUAL asset movements (from chain data) with what the user reviewed. Returns a human-readable deviation, or undefined when
 * the movements are consistent. Confirmation alone is never enough. Missing data is a deviation, never a pass.
 */
export function verifyMovements(intent: Intent, eff: ReviewedEffects | undefined, r: Reconciliation, user: string, mapMint: (m: string) => string = (m) => m): string | undefined {
  const tok = (mint: string) => r.tokenDeltas.filter((d) => d.owner === user && d.mint === mint).reduce((a, d) => a + d.delta, 0n);
  const sol = r.lamportDeltas[user];
  const inMint = mapMint(intent.input.mint); const amount = BigInt(intent.amountUnits);
  // Fee evidence is mandatory: missing = fail closed. Actual network + priority fee must be within what the executed message could cost.
  if (eff?.maxFeeLamports === undefined || eff.feeCapLamports === undefined) return 'fee bounds could not be derived from the executed message';
  if (r.feeLamports === undefined) return 'the network fee could not be determined';
  if (r.feeLamports > BigInt(eff.maxFeeLamports)) return `network fee ${r.feeLamports} exceeds the executed message's fee bound ${eff.maxFeeLamports}`;
  const feeCap = BigInt(eff.feeCapLamports);
  if ((intent.operation === 'earn-deposit' || intent.operation === 'earn-withdraw') && !eff.earn) return 'reviewed Earn bounds are missing';
  const allowed = new Set<string>([inMint]); if (intent.output) allowed.add(mapMint(intent.output.mint)); if (intent.operation === 'earn-deposit' || intent.operation === 'earn-withdraw') { if (eff.earn) allowed.add(eff.earn.shareMint); }
  if (intent.input.mint === 'SOL' || intent.output?.mint === 'SOL') allowed.add(mapMint('SOL'));
  for (const d of r.tokenDeltas) if (d.owner === user && !allowed.has(d.mint) && d.delta !== 0n) return `unexpected movement of token ${d.mint}`;
  switch (intent.operation) {
    case 'earn-deposit': case 'earn-withdraw': {
      const e = eff?.earn; if (!e) return 'reviewed Earn bounds are missing';
      const assetDelta = tok(inMint); const shareDelta = tok(e.shareMint);
      // Nothing else may move for the owner: every other mint is unchanged.
      for (const d of r.tokenDeltas) if (d.owner === user && d.mint !== inMint && d.mint !== e.shareMint && d.delta !== 0n) return `unexpected movement of token ${d.mint}`;
      if (sol === undefined) return 'SOL movement could not be determined'; if (-sol > feeCap) return `SOL debit ${-sol} exceeds fees plus rent of created accounts (${feeCap})`;
      let impliedAssets = 0n, impliedShares = 0n;
      if (e.action === 'deposit') {
        if (assetDelta !== -amount) return `deposit moved ${assetDelta} of the asset instead of -${amount}`;
        if (shareDelta <= 0n) return 'no shares of the reviewed share mint were credited';
        impliedAssets = amount; impliedShares = shareDelta;
      } else if (e.action === 'withdraw') {
        if (assetDelta !== amount) return `withdrawal returned ${assetDelta} of the asset instead of exactly ${amount}`;
        if (shareDelta >= 0n) return 'no shares of the reviewed share mint were burned';
        impliedAssets = amount; impliedShares = -shareDelta;
      } else {
        if (e.shares === undefined) return 'reviewed share count is missing';
        if (shareDelta !== -BigInt(e.shares)) return `redemption burned ${-shareDelta} shares instead of the reviewed ${e.shares}`;
        const left = r.postBalances.filter((b) => b.owner === user && b.mint === e.shareMint).reduce((a, b) => a + b.amount, 0n);
        if (left !== 0n) return `${left} shares remain after a full redemption`;
        if (assetDelta <= 0n) return 'redemption paid no assets';
        impliedAssets = assetDelta; impliedShares = -shareDelta;
      }
      const rate = (impliedAssets * 1_000_000_000n) / impliedShares;
      if (rate < BigInt(e.rateLo) || rate > BigInt(e.rateHi)) return `implied exchange rate ${rate} is outside the reviewed band ${e.rateLo}..${e.rateHi}`;
      return undefined;
    }
    case 'swap': case 'pay-any-token': {
      if (!eff?.maxInUnits) return 'reviewed bounds are missing';
      if (intent.input.mint === 'SOL') {
        if (sol === undefined) return 'SOL movement could not be determined';
        const cap = BigInt(eff.maxInUnits) + feeCap;
        if (-sol > cap) return `SOL debit ${-sol} exceeds reviewed maximum input plus fees ${cap}`;
      } else {
        if (-tok(inMint) > BigInt(eff.maxInUnits)) return `input debit ${-tok(inMint)} exceeds reviewed maximum ${eff.maxInUnits}`;
        if (sol !== undefined && -sol > feeCap) return `SOL debit ${-sol} exceeds fees plus rent (${feeCap})`;
      }
      if (intent.operation === 'pay-any-token' && intent.output && tok(mapMint(intent.output.mint)) < 0n) return 'the payer settlement-token balance decreased (pre-existing balance not protected)';
      if (intent.operation === 'swap' && eff.minOutUnits && intent.output) {
        const got = intent.output.mint === 'SOL' ? (sol === undefined ? undefined : sol + (r.feeLamports ?? 0n)) : tok(mapMint(intent.output.mint));
        if (got === undefined) return 'output could not be determined from chain data';
        if (got < BigInt(eff.minOutUnits)) return `output ${got} below reviewed minimum ${eff.minOutUnits}`;
      }
      return undefined;
    }
    case 'pay-direct': case 'transfer-raw': {
      if (intent.input.mint === 'SOL') { if (sol === undefined) return 'SOL movement could not be determined'; if (-sol > amount + feeCap) return `SOL debit ${-sol} exceeds the amount ${amount} plus fees`; if (-sol < amount) return `SOL debit ${-sol} is below the amount ${amount}`; return undefined; }
      if (sol !== undefined && -sol > feeCap) return `SOL debit ${-sol} exceeds fees plus rent (${feeCap})`;
      if (-tok(inMint) !== amount) return `payer debit ${-tok(inMint)} differs from reviewed ${amount}`;
      return undefined;
    }
  }
  return undefined;
}
