import { describe, expect, it } from 'vitest';
import { evaluate, DEFAULT_SOFT } from '../src/index.js';
import { NOW, baseEvidence, exampleQuote, payIntent } from './fixtures.js';

describe('decision checklist counts every check, distinguishes unknown, and never counts n/a as passed', () => {
  it('a passing decision reports many passed checks, not one generic OK', () => {
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: baseEvidence(), policy: DEFAULT_SOFT, nowMs: NOW });
    expect(d.checks!.length).toBeGreaterThan(5);
    const s = d.checkSummary!;
    expect(s.pass + s.fail + s.unknown + s.na).toBe(s.total);
    expect(s.pass).toBeGreaterThan(3);
    expect(d.checks!.every((c) => c.outcome !== 'unknown' && c.outcome !== 'fail')).toBe(d.status === 'eligible');
  });
  it('missing independent evidence yields unknown checks and a non-eligible verdict', () => {
    const ev = baseEvidence(); ev.prices = []; ev.liquidity = []; ev.holders = [];
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: ev, policy: DEFAULT_SOFT, nowMs: NOW });
    expect(d.status).not.toBe('eligible');
    expect(d.checkSummary!.unknown).toBeGreaterThan(0);
    expect(d.checks!.find((c) => c.id === 'price-evidence')!.outcome).toBe('unknown');
  });
  it('checks that do not apply to the operation are n/a (e.g. conversion premium on a plain swap)', () => {
    const d = evaluate({ intent: { ...payIntent, operation: 'swap' }, quote: exampleQuote(), evidence: baseEvidence(), policy: DEFAULT_SOFT, nowMs: NOW });
    expect(d.checks!.find((c) => c.id === 'conversion-premium')!.outcome).toBe('na');
  });
});
