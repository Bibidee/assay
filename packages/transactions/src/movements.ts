import type { Intent } from '@assay/decision';
import type { Reconciliation } from './reconcile.js';

const abs = (a: bigint) => (a < 0n ? -a : a);
/** Earn bounds fixed at review time: exact share mint, exact share count for a full exit, and an exchange-rate band derived from the market at review. */
export interface EarnEffects { action: 'deposit' | 'withdraw' | 'redeem'; shareMint: string; shares?: string; /** assets per share x 1e9 */ rateLo: string; rateHi: string }
export interface ReviewedEffects { maxInUnits?: string; minOutUnits?: string; maxSolDebitLamports?: string; earn?: EarnEffects }
const RENT_TOKEN_ACCOUNT = 2_039_280n;

/**
 * Compare ACTUAL asset movements (from chain data) with what the user reviewed. Returns a human-readable deviation, or undefined when
 * the movements are consistent. Confirmation alone is never enough. Missing data is a deviation, never a pass.
 */
export function verifyMovements(intent: Intent, eff: ReviewedEffects | undefined, r: Reconciliation, user: string, mapMint: (m: string) => string = (m) => m): string | undefined {
  const tok = (mint: string) => r.tokenDeltas.filter((d) => d.owner === user && d.mint === mint).reduce((a, d) => a + d.delta, 0n);
  const sol = r.lamportDeltas[user];
  const inMint = mapMint(intent.input.mint); const amount = BigInt(intent.amountUnits);
  switch (intent.operation) {
    case 'earn-deposit': case 'earn-withdraw': {
      const e = eff?.earn; if (!e) return 'reviewed Earn bounds are missing';
      const assetDelta = tok(inMint); const shareDelta = tok(e.shareMint);
      // Nothing else may move for the owner: every other mint is unchanged.
      for (const d of r.tokenDeltas) if (d.owner === user && d.mint !== inMint && d.mint !== e.shareMint && d.delta !== 0n) return `unexpected movement of token ${d.mint}`;
      if (sol !== undefined) { const rent = e.action === 'deposit' ? RENT_TOKEN_ACCOUNT : RENT_TOKEN_ACCOUNT; if (-sol > (r.feeLamports ?? 0n) + rent) return `SOL debit ${-sol} exceeds fee plus one account rent`; }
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
        const cap = BigInt(eff.maxSolDebitLamports ?? '0');
        if (-sol > cap) return `SOL debit ${-sol} exceeds reviewed maximum ${cap}`;
      } else if (-tok(inMint) > BigInt(eff.maxInUnits)) return `input debit ${-tok(inMint)} exceeds reviewed maximum ${eff.maxInUnits}`;
      if (intent.operation === 'swap' && eff.minOutUnits && intent.output) {
        const got = intent.output.mint === 'SOL' ? (sol === undefined ? undefined : sol + (r.feeLamports ?? 0n)) : tok(mapMint(intent.output.mint));
        if (got === undefined) return 'output could not be determined from chain data';
        if (got < BigInt(eff.minOutUnits)) return `output ${got} below reviewed minimum ${eff.minOutUnits}`;
      }
      return undefined;
    }
    case 'pay-direct': case 'transfer-raw': {
      if (intent.input.mint === 'SOL') { if (sol === undefined) return 'SOL movement could not be determined'; if (-sol > amount + (r.feeLamports ?? 0n) + 3_000_000n) return `SOL debit ${-sol} exceeds the amount ${amount}`; return undefined; }
      if (-tok(inMint) !== amount) return `payer debit ${-tok(inMint)} differs from reviewed ${amount}`;
      return undefined;
    }
  }
  return undefined;
}
