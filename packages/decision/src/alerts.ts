import { digestOf } from './sha256.js';

export type AlertMetric = 'price_usd' | 'pct_move' | 'liquidity_usd' | 'top10_holder_bps' | 'quote_premium_bps';
export type Direction = 'above' | 'below';

export interface WatchRule {
  id: string;
  network: 'mainnet' | 'devnet';
  mint: string;
  metric: AlertMetric;
  direction: Direction;
  /** threshold as a scaled E18 decimal string (or bps for *_bps metrics) */
  threshold: string;
  cooldownMs: number;
  enabled: boolean;
}

export interface RuleState {
  /** last valid observed value (decimal string) */
  lastValue?: string;
  lastObservedAtMs?: number;
  /** armed = condition has been on the non-triggering side since last fire */
  armed: boolean;
  lastFiredAtMs?: number;
}

export interface AlertEvent { id: string; dedupeKey: string; ruleId: string; value: string; prevValue: string; observedAtMs: number }

/**
 * Deterministic crossing detection: fires only when a previous valid observation was on the
 * non-triggering side and the current valid observation is on the triggering side (an observed crossing),
 * not while the condition merely remains true. Re-arms when the value returns to the safe side. Cooldown enforced.
 */
export function evaluateCrossing(rule: WatchRule, state: RuleState, value: bigint, observedAtMs: number): { event?: AlertEvent; next: RuleState } {
  const thr = BigInt(rule.threshold);
  const triggered = rule.direction === 'above' ? value >= thr : value <= thr;
  const prev = state.lastValue !== undefined ? BigInt(state.lastValue) : undefined;
  const prevTriggered = prev === undefined ? undefined : rule.direction === 'above' ? prev >= thr : prev <= thr;
  let armed = state.armed;
  const next: RuleState = { ...state, lastValue: value.toString(), lastObservedAtMs: observedAtMs };
  if (!rule.enabled) return { next };
  if (!triggered) { next.armed = true; return { next }; }
  // triggered now
  const crossed = prevTriggered === false; // requires a prior valid observation on the other side
  const cooled = state.lastFiredAtMs === undefined || observedAtMs - state.lastFiredAtMs >= rule.cooldownMs;
  if (crossed && armed && cooled) {
    const dedupeKey = digestOf({ r: rule.id, t: rule.threshold, at: observedAtMs, v: value.toString() }).slice(0, 32);
    next.armed = false;
    next.lastFiredAtMs = observedAtMs;
    return { event: { id: dedupeKey, dedupeKey, ruleId: rule.id, value: value.toString(), prevValue: state.lastValue!, observedAtMs }, next };
  }
  next.armed = armed;
  return { next };
}
