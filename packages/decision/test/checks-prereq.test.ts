import { describe, expect, it } from 'vitest';
import { evaluate, DEFAULT_SOFT } from '../src/index.js';
import { okMessage } from '../src/evaluate.js';
import { NOW, TOKEN_X, baseEvidence, exampleQuote, mintFacts, payIntent } from './fixtures.js';

const run = (over: { quote?: ReturnType<typeof exampleQuote> | null; ev?: (e: ReturnType<typeof baseEvidence>) => void } = {}) => {
  const ev = baseEvidence(); over.ev?.(ev);
  return evaluate({ intent: payIntent, quote: over.quote === null ? undefined : over.quote ?? exampleQuote(), evidence: ev, policy: DEFAULT_SOFT, nowMs: NOW });
};
const out = (d: ReturnType<typeof run>, id: string) => d.checks!.find((c) => c.id === id)!.outcome;

describe('a check passes only when its evidence was actually evaluated', () => {
  it('no executable quote: freshness, route programs, minimum-out, quote-gap and premium are unknown, never pass', () => {
    const d = run({ quote: null });
    expect(d.status).toBe('unknown');
    for (const id of ['quote-present', 'quote-fresh', 'route-programs', 'min-out-covers', 'quote-gap', 'conversion-premium']) expect(out(d, id), id).toBe('unknown');
    expect(d.checkSummary!.pass + d.checkSummary!.fail + d.checkSummary!.unknown + d.checkSummary!.na).toBe(d.checkSummary!.total);
  });
  it('missing liquidity: liquidity unknown; stale/missing price: price evidence and quote-gap are not passed', () => {
    const a = run({ ev: (e) => { e.liquidity = []; } });
    expect(out(a, 'liquidity')).toBe('unknown'); expect(a.status).not.toBe('eligible');
    const b = run({ ev: (e) => { e.prices = e.prices.filter((p) => p.mint !== TOKEN_X); } });
    expect(out(b, 'price-evidence')).toBe('unknown'); expect(out(b, 'quote-gap')).toBe('unknown'); expect(out(b, 'conversion-premium')).toBe('unknown');
  });
  it('stale price is a fail of price evidence, not a pass', () => {
    const d = run({ ev: (e) => { e.prices = e.prices.map((p) => (p.mint === TOKEN_X ? { ...p, fetchedAtMs: NOW - 3_600_000, expiresAtMs: NOW - 3_000_000 } : p)); } });
    expect(out(d, 'price-evidence')).not.toBe('pass'); expect(d.status).not.toBe('eligible');
  });
  it('missing holder data and missing activity or pool age are unknown and stop eligibility', () => {
    expect(out(run({ ev: (e) => { e.holders = []; } }), 'concentration')).toBe('unknown');
    const d = run({ ev: (e) => { const l = e.liquidity[0]!; delete (l as any).volume24hUsdE18; delete (l as any).poolCreatedAt; } });
    expect(out(d, 'activity')).toBe('unknown'); expect(out(d, 'pool-age')).toBe('unknown'); expect(d.status).not.toBe('eligible');
  });
  it('unsupported Token-2022 extension fails the hard check and blocks; unavailable on-chain facts are unknown', () => {
    const blocked = run({ ev: (e) => { e.mintFacts[TOKEN_X] = mintFacts(TOKEN_X, 6, { extensions: ['transferHook'] as any }); } });
    expect(out(blocked, 'token-extensions')).toBe('fail'); expect(blocked.status).toBe('blocked');
    const missing = run({ ev: (e) => { delete e.mintFacts[TOKEN_X]; } });
    expect(out(missing, 'mint-identity')).toBe('unknown'); expect(out(missing, 'token-extensions')).toBe('unknown'); expect(missing.status).toBe('unknown');
  });
  it('fully available evidence still passes every applicable check (nothing is demoted needlessly)', () => {
    const d = run();
    expect(d.checks!.filter((c) => c.outcome === 'unknown').map((c) => c.id)).toEqual([]);
    expect(d.checks!.filter((c) => c.outcome === 'pass').length).toBeGreaterThan(8);
  });
  it('the all-clear sentence never counts an unknown check as passed', () => {
    const m = okMessage([{ id: 'a', label: 'Quote fresh', outcome: 'pass' }, { id: 'pool-age', label: 'Pool age reported', outcome: 'unknown' }]);
    expect(m).toMatch(/^Available checks passed\. Could not be verified: Pool age reported/); expect(m).not.toMatch(/All applicable/);
    expect(okMessage([{ id: 'a', label: 'Quote fresh', outcome: 'pass' }])).toMatch(/^All applicable checks passed/);
    expect(okMessage([{ id: 'a', label: 'Quote fresh', outcome: 'unknown' }])).toMatch(/^No check could be completed/);
  });
});

import { verdictSentence } from '../src/index.js';
describe('verdict sentence follows the real counts', () => {
  it('never says every check passed when one is unknown (13 passed, 0 failed, 1 unknown)', () => {
    const t = verdictSentence('eligible', { pass: 13, fail: 0, unknown: 1 });
    expect(t).toBe('Available checks passed. One observation could not be verified.'); expect(t).not.toMatch(/Every applicable/);
    expect(verdictSentence('eligible', { pass: 14, fail: 0, unknown: 0 })).toMatch(/^Every applicable check passed/);
  });
  it('unknown required evidence is never an all-clear; blocked stays blocked', () => {
    expect(verdictSentence('unknown', { pass: 5, fail: 0, unknown: 3 })).toMatch(/missing/);
    expect(verdictSentence('blocked', { pass: 5, fail: 1, unknown: 0 })).toMatch(/safety rule failed/);
    expect(verdictSentence('review', { pass: 5, fail: 1, unknown: 1 })).toMatch(/could not be verified/);
  });
  it('quote-dependent checks are unknown, and the verdict is not eligible, with no executable quote', () => {
    const d = run({ quote: null });
    expect(d.status).not.toBe('eligible');
    for (const id of ['quote-fresh', 'route-programs', 'min-out-covers', 'quote-gap']) expect(out(d, id)).toBe('unknown');
  });
});
