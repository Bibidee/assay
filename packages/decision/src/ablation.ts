import { evaluate, type EvaluateInput } from './evaluate.js';
import type { Decision, EvidenceSet } from './types.js';

/** Removes every CoinGecko-sourced observation, leaving only chain facts and the executable quote. */
export function withoutCoinGecko(e: EvidenceSet): EvidenceSet {
  const keep = <T extends { source: string }>(a: T[]) => a.filter((x) => x.source !== 'coingecko');
  return { prices: keep(e.prices), liquidity: keep(e.liquidity), holders: keep(e.holders), security: keep(e.security), mintFacts: e.mintFacts };
}

export interface Ablation {
  withProvider: Decision;
  withoutProvider: Decision;
  /** capabilities that degrade to unknown/blocked rather than being fabricated or silently replaced by the quote */
  degraded: string[];
  materialDifference: boolean;
}

export function ablate(input: EvaluateInput): Ablation {
  const withProvider = evaluate(input);
  const withoutProvider = evaluate({ ...input, evidence: withoutCoinGecko(input.evidence) });
  const had = new Set(withProvider.reasons.map((r) => r.code + ':' + r.outcome));
  const degraded = withoutProvider.reasons.filter((r) => r.outcome === 'unknown' && !had.has(r.code + ':unknown')).map((r) => r.code);
  return { withProvider, withoutProvider, degraded, materialDifference: withProvider.status !== withoutProvider.status || withProvider.premium !== undefined && withoutProvider.premium === undefined };
}
