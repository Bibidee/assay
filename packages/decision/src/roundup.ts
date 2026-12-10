import { absBig } from './fixed.js';

export interface RoundupInput {
  /** actual executed cost in reference currency base units (e.g. cents or micro-USD), from reconciled chain data */
  actualCostUnits: bigint;
  /** increment in the same units (e.g. 100 for $1.00 when units are cents) */
  incrementUnits: bigint;
  /** below this the suggestion accumulates non-bindingly */
  minActionableUnits: bigint;
}

/** Round-up to the next increment from the actual executed cost; exact multiples yield zero (no phantom roundup). */
export function computeRoundup(i: RoundupInput): { suggestionUnits: bigint; actionable: boolean } {
  if (i.incrementUnits <= 0n || i.actualCostUnits < 0n) throw new Error('invalid roundup input');
  const rem = i.actualCostUnits % i.incrementUnits;
  const s = rem === 0n ? 0n : i.incrementUnits - rem;
  return { suggestionUnits: absBig(s), actionable: s >= i.minActionableUnits && s > 0n };
}

/** Roundup events are keyed by verified source signature: the same signature can never be counted twice. */
export function addRoundupOnce(seen: Set<string>, network: string, signature: string): boolean {
  const k = `${network}:${signature}`;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
}
