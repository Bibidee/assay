import { checkDeltas, feeAllowance, readState, simulate, type AccountWatch, type DecodedMessage, type SimResult } from '@assay/transactions';
import type { Rpc } from '@assay/adapters';

/**
 * Financial assertions on a SIMULATION, not just "it did not error". Serializable (bigints as strings) so the same spec re-applies to
 * wallet-modified signed bytes before broadcast. Missing or inconsistent post-state fails closed.
 */
export interface SimSpec {
  watch: AccountWatch[];
  /** token-account bounds relative to the pre-state; omitted bound = unconstrained on that side */
  tokens: Array<{ label: string; exact?: string; min?: string; max?: string }>;
  /** SOL of the user: net delta must be >= -(maxDebitExFees) + minGain - allowance(fees, priority, rent of created accounts) */
  sol: { label: string; maxDebitExFees: string; minGain: string };
  /** system accounts that must gain exactly this many lamports (direct SOL recipient) */
  exactLamports?: Array<{ label: string; delta: string }>;
}
const B = (s?: string) => (s === undefined ? undefined : BigInt(s));

export function evaluateSim(spec: SimSpec, m: DecodedMessage, pre: SimResult['accounts'], post: SimResult['accounts']): string[] {
  const out: string[] = [];
  const bounds = [
    ...spec.tokens.map((t) => ({ label: t.label, kind: 'token' as const, exactDelta: B(t.exact), minDelta: B(t.min), maxDelta: B(t.max) })),
    ...(spec.exactLamports ?? []).map((t) => ({ label: t.label, kind: 'lamports' as const, exactDelta: BigInt(t.delta) })),
    { label: spec.sol.label, kind: 'lamports' as const, minDelta: BigInt(spec.sol.minGain) - BigInt(spec.sol.maxDebitExFees) - feeAllowance(m).total },
  ];
  for (const r of checkDeltas(pre, post, bounds)) if (!r.ok) out.push(`${r.label}: ${r.reason}`);
  return out;
}

/** Pre-state read + simulation of the exact wire bytes + financial assertions. */
export async function simulateWithAssertions(rpc: Rpc, wire: string, m: DecodedMessage, spec: SimSpec): Promise<{ ok: boolean; err: unknown; violations: string[]; unitsConsumed: number }> {
  const pre = await readState(rpc, spec.watch);
  const sim = await simulate(rpc, wire, spec.watch);
  if (!sim.ok) return { ok: false, err: sim.err, violations: [], unitsConsumed: sim.unitsConsumed };
  const violations = evaluateSim(spec, m, pre, sim.accounts);
  return { ok: violations.length === 0, err: null, violations, unitsConsumed: sim.unitsConsumed };
}
