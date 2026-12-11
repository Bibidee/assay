import type { Intent } from '@assay/decision';
import type { Reconciliation } from './reconcile.js';

const abs = (a: bigint) => (a < 0n ? -a : a);
export interface ReviewedEffects { maxInUnits?: string; minOutUnits?: string; maxSolDebitLamports?: string }

/**
 * Compare ACTUAL asset movements (from chain data) with what the user reviewed. Returns a human-readable deviation, or undefined when
 * the movements are consistent. Confirmation alone is never enough. Missing data is a deviation, never a pass.
 */
export function verifyMovements(intent: Intent, eff: ReviewedEffects | undefined, r: Reconciliation, user: string, mapMint: (m: string) => string = (m) => m): string | undefined {
  const tok = (mint: string) => r.tokenDeltas.filter((d) => d.owner === user && d.mint === mint).reduce((a, d) => a + d.delta, 0n);
  const sol = r.lamportDeltas[user];
  const inMint = mapMint(intent.input.mint); const amount = BigInt(intent.amountUnits);
  switch (intent.operation) {
    case 'earn-deposit': {
      const debit = tok(inMint);
      if (debit !== -amount) return `deposit moved ${debit} of the asset instead of -${amount}`;
      const shares = r.tokenDeltas.filter((d) => d.owner === user && d.mint !== inMint && d.delta > 0n);
      if (!shares.length) return 'no share token was credited';
      return undefined;
    }
    case 'earn-withdraw': {
      const credit = tok(inMint); const tol = amount / 1000n > 1n ? amount / 1000n : 1n;
      if (credit <= 0n || abs(credit - amount) > tol) return `withdrawal returned ${credit} of the asset instead of about ${amount}`;
      if (!r.tokenDeltas.some((d) => d.owner === user && d.mint !== inMint && d.delta < 0n)) return 'no share token was debited';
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
