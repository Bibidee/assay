import type { Intent, Reason, ReasonCode } from './types.js';

/**
 * The complete checklist behind a decision, so a summary can say "9 passed, 1 failed, 2 unknown, 3 not applicable" instead of counting a generic
 * OK reason. Outcomes are derived ONLY from the reasons evaluate() produced; an applicable check with no failing/unknown reason passed, and a check
 * that does not apply to this operation is `na` (never counted as passed).
 */
export type CheckOutcome = 'pass' | 'fail' | 'unknown' | 'na';
export interface Check { id: string; label: string; kind: 'hard' | 'soft'; outcome: CheckOutcome; message?: string; observed?: string; threshold?: string }
export interface CheckSummary { pass: number; fail: number; unknown: number; na: number; total: number }

interface Def { id: string; label: string; kind: 'hard' | 'soft'; codes: ReasonCode[]; applies: (c: Ctx) => boolean }
interface Ctx { intent: Intent; marketAware: boolean; needsQuote: boolean; hasNonSolAsset: boolean; hasNonCanonicalAsset: boolean; hasOutput: boolean; isPayAny: boolean }

const DEFS: Def[] = [
  { id: 'network', label: 'Network enabled in this build', kind: 'hard', codes: ['NETWORK_NOT_ALLOWED'], applies: () => true },
  { id: 'mint-identity', label: 'Mint, decimals and token program verified on-chain', kind: 'hard', codes: ['MINT_MISMATCH', 'DECIMALS_MISMATCH', 'TOKEN_PROGRAM_MISMATCH'], applies: (c) => c.hasNonSolAsset },
  { id: 'token-extensions', label: 'No unsupported Token-2022 extensions', kind: 'hard', codes: ['UNSUPPORTED_EXTENSION'], applies: (c) => c.hasNonSolAsset },
  { id: 'freeze-authority', label: 'No freeze authority (your policy)', kind: 'soft', codes: ['FREEZE_AUTHORITY'], applies: (c) => c.hasNonCanonicalAsset },
  { id: 'mint-authority', label: 'No mint authority (your policy)', kind: 'soft', codes: ['MINT_AUTHORITY'], applies: (c) => c.hasNonCanonicalAsset },
  { id: 'quote-present', label: 'Executable quote obtained', kind: 'hard', codes: ['QUOTE_MISSING'], applies: (c) => c.needsQuote },
  { id: 'quote-fresh', label: 'Quote fresh and for the reviewed mints', kind: 'hard', codes: ['QUOTE_EXPIRED', 'QUOTE_MINT_MISMATCH'], applies: (c) => c.needsQuote },
  { id: 'route-programs', label: 'Route uses only approved programs', kind: 'hard', codes: ['ROUTE_PROGRAM_NOT_ALLOWED'], applies: (c) => c.needsQuote },
  { id: 'min-out-covers', label: 'Guaranteed minimum covers the settlement', kind: 'hard', codes: ['MIN_OUT_BELOW_SETTLEMENT'], applies: (c) => c.isPayAny },
  { id: 'price-evidence', label: 'Independent CoinGecko price available and fresh', kind: 'soft', codes: ['PRICE_UNAVAILABLE', 'PRICE_STALE'], applies: (c) => c.marketAware },
  { id: 'liquidity', label: 'Pool liquidity above your floor', kind: 'soft', codes: ['LIQUIDITY_UNAVAILABLE', 'LIQUIDITY_LOW'], applies: (c) => c.marketAware && c.hasNonCanonicalAsset },
  { id: 'activity', label: '24h activity above your floor', kind: 'soft', codes: ['ACTIVITY_LOW'], applies: (c) => c.marketAware && c.hasNonCanonicalAsset },
  { id: 'pool-age', label: 'Pool older than your minimum', kind: 'soft', codes: ['POOL_YOUNG'], applies: (c) => c.marketAware && c.hasNonCanonicalAsset },
  { id: 'concentration', label: 'Top-10 holder share within your limit', kind: 'soft', codes: ['CONCENTRATION_UNAVAILABLE', 'CONCENTRATION_HIGH'], applies: (c) => c.marketAware && c.hasNonCanonicalAsset },
  { id: 'quote-gap', label: 'Quote within your limit of the reference value', kind: 'soft', codes: ['QUOTE_GAP_HIGH', 'MARKET_EVIDENCE_REQUIRED'], applies: (c) => c.marketAware && c.needsQuote },
  { id: 'conversion-premium', label: 'Conversion premium within your limit', kind: 'soft', codes: ['PREMIUM_EXCEEDS_POLICY', 'PREMIUM_UNKNOWN'], applies: (c) => c.isPayAny },
];

export function buildChecks(intent: Intent, reasons: Reason[]): { checks: Check[]; summary: CheckSummary } {
  const nonSol = [intent.input, intent.output].filter((a): a is NonNullable<typeof a> => !!a && a.mint !== 'SOL');
  const CANON = new Set(['So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);
  const ctx: Ctx = {
    intent, marketAware: intent.operation === 'swap' || intent.operation === 'pay-any-token' || intent.operation === 'earn-deposit', needsQuote: intent.operation === 'swap' || intent.operation === 'pay-any-token',
    hasNonSolAsset: nonSol.length > 0, hasNonCanonicalAsset: nonSol.some((a) => !CANON.has(a.mint)), hasOutput: !!intent.output, isPayAny: intent.operation === 'pay-any-token',
  };
  const rank: Record<string, number> = { pass: 0, unknown: 1, fail: 2 };
  const checks: Check[] = DEFS.map((d) => {
    if (!d.applies(ctx)) return { id: d.id, label: d.label, kind: d.kind, outcome: 'na' as const };
    const hits = reasons.filter((r) => d.codes.includes(r.code) && r.outcome !== 'pass');
    if (!hits.length) return { id: d.id, label: d.label, kind: d.kind, outcome: 'pass' as const };
    const worst = hits.reduce((a, b) => (rank[b.outcome]! > rank[a.outcome]! ? b : a));
    return { id: d.id, label: d.label, kind: d.kind, outcome: worst.outcome as CheckOutcome, message: worst.message, observed: worst.observed, threshold: worst.threshold };
  });
  const n = (o: CheckOutcome) => checks.filter((c) => c.outcome === o).length;
  return { checks, summary: { pass: n('pass'), fail: n('fail'), unknown: n('unknown'), na: n('na'), total: checks.length } };
}
