import { describe, expect, it } from 'vitest';
import { ablate, evaluate, DEFAULT_HARD, DEFAULT_SOFT } from '@assay/decision';
import { validateAblation, validateDecision, validateEvaluate, validatePrepare, PREMIUM_FIELDS } from '../src/index.js';
import { NOW, baseEvidence, exampleQuote, payIntent } from '../../decision/test/fixtures.js';

const real = () => {
  const ev = { intent: payIntent, quote: exampleQuote(), evidence: baseEvidence(), policy: { ...DEFAULT_SOFT, maxConversionPremiumBps: 2000, maxQuoteGapBps: 2000 }, hard: DEFAULT_HARD, nowMs: NOW };
  const decision = evaluate(ev); const ab = ablate(ev);
  return { intent: { id: payIntent.id }, decision, ablation: { withoutCoinGecko: { status: ab.withoutProvider.status, degraded: ab.degraded, materialDifference: ab.materialDifference } }, gaps: [] as string[], attribution: 'Market data: CoinGecko' };
};

describe('API contracts against the REAL decision engine', () => {
  it('engine output satisfies the evaluate contract and exposes the premium field names the app reads', () => {
    const r = real();
    expect(validateEvaluate(r)).toEqual([]);
    expect(r.decision.premium).toBeDefined();
    for (const f of PREMIUM_FIELDS) expect(typeof (r.decision.premium as any)[f]).toBe('number');
  });
  it('the legacy mismatched names are rejected (would have caught the NaN% bug)', () => {
    const bad = { ...real().decision, premium: { grossBps: 1, expectedNetBps: 1, worstCaseNetBps: 1 } };
    expect(validateDecision(bad).length).toBeGreaterThan(0);
  });
  it('flat ablation shape is rejected (would have caught the ablation mapping bug)', () => {
    expect(validateAblation({ status: 'unknown' }).length).toBeGreaterThan(0);
  });
});

describe('preview fixtures conform to the production contracts', async () => {
  (globalThis as any).__ASSAY_TEST__ = true;
  const { DECISION, routes } = (await import('../../../apps/mobile/preview/mock-api.js')) as any;
  it('fixture decision, evaluate and prepare responses validate', () => {
    expect(validateDecision(DECISION)).toEqual([]);
    expect(validateEvaluate(routes['POST /v1/intents']({}))).toEqual([]);
    expect(validatePrepare(routes['POST /v1/intents/i1/prepare']({}))).toEqual([]);
  });
});
