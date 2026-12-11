import { describe, expect, it } from 'vitest';
import { ablate, authorized, computeRoundup, digestOf, evaluate, evaluateCrossing, evaluated, formatScaled, minOutFor, parseScaled, payPremium, prepared, propose, ratioBps, sha256Hex, splitUnits, toBaseUnits, valueOf, verifyEnvelope, withoutCoinGecko, addRoundupOnce, DEFAULT_SOFT, E18, USDC_MAINNET, type SoftPolicy } from '../src/index.js';
import { NOW, TOKEN_X, baseEvidence, exampleQuote, mintFacts, payIntent, px } from './fixtures.js';

describe('fixed-point', () => {
  it('parses long provider decimals and exponent form exactly', () => {
    expect(parseScaled('58.848404180805039270889446704')).toBe(58_848404180805039271n);
    expect(parseScaled('3.3469148948422694e-06')).toBe(3346914894842n);
    expect(parseScaled('0.1')).toBe(E18 / 10n);
    expect(() => parseScaled('abc')).toThrow();
    expect(() => parseScaled('')).toThrow();
  });
  it('formats and converts base units', () => {
    expect(formatScaled(1_500_000n, 6)).toBe('1.5');
    expect(toBaseUnits('12.345678', 6)).toBe(12_345_678n);
    expect(() => toBaseUnits('1.1234567', 6)).toThrow();
  });
  it('sha256 matches known vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('a'.repeat(1000))).toBe('41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
  });
  it('ratio refuses division by zero (unknown is never zero)', () => { expect(() => ratioBps(1n, 0n)).toThrow(); });
  it('split is exact and deterministic', () => {
    const s = splitUnits(100_000_001n, [1n, 1n, 1n]);
    expect(s.reduce((a, b) => a + b, 0n)).toBe(100_000_001n);
    expect(s).toEqual([33_333_334n, 33_333_334n, 33_333_333n]);
    const w = splitUnits(10n, [7n, 3n]);
    expect(w).toEqual([7n, 3n]);
  });
});

describe('spec §10 payment example (illustrative fixture, not a quote)', () => {
  const p = payPremium({ maxInUnits: 50_000_000n, inDecimals: 6, inPriceE18: parseScaled('1.08'), settlementUnits: 50_000_000n, outDecimals: 6, outPriceE18: E18, expectedOutUnits: 51_000_000n, minOutUnits: 50_250_000n });
  it('gross 8%, expected net 6%, worst-case 7.5%', () => {
    expect(formatScaled(BigInt(p.grossCommittedV18), 18)).toBe('54');
    expect(p.grossPremiumBps).toBe(800);
    expect(formatScaled(BigInt(p.expectedNetCostV18), 18)).toBe('53');
    expect(p.expectedPremiumBps).toBe(600);
    expect(formatScaled(BigInt(p.worstCaseNetCostV18), 18)).toBe('53.75');
    expect(p.worstCasePremiumBps).toBe(750);
    expect(p.expectedSurplusUnits).toBe('1000000');
    expect(p.minSurplusUnits).toBe('250000');
  });
  it('a 1% policy rejects the route even though settlement is feasible', () => {
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: baseEvidence(), policy: DEFAULT_SOFT, nowMs: NOW });
    expect(d.status).toBe('blocked');
    expect(d.reasons.some((r) => r.code === 'PREMIUM_EXCEEDS_POLICY')).toBe(true);
    expect(d.reasons.some((r) => r.kind === 'hard' && r.outcome === 'fail')).toBe(false);
  });
  it('relaxing the soft policy (not chain safety) changes the decision', () => {
    const relaxed: SoftPolicy = { ...DEFAULT_SOFT, maxConversionPremiumBps: 1000, maxQuoteGapBps: 1000 };
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: baseEvidence(), policy: relaxed, nowMs: NOW });
    expect(d.status).toBe('eligible');
  });
  it('rejects when minimum output cannot cover the exact settlement (hard)', () => {
    const d = evaluate({ intent: payIntent, quote: exampleQuote({ minOutAmount: '49000000' }), evidence: baseEvidence(), policy: { ...DEFAULT_SOFT, maxConversionPremiumBps: 5000, maxQuoteGapBps: 5000 }, nowMs: NOW });
    expect(d.status).toBe('blocked');
    expect(d.reasons.find((r) => r.code === 'MIN_OUT_BELOW_SETTLEMENT')?.kind).toBe('hard');
  });
});

describe('hard invariants cannot be overridden', () => {
  const relaxed: SoftPolicy = { ...DEFAULT_SOFT, maxConversionPremiumBps: 9000, maxQuoteGapBps: 9000, premiumMode: 'review' };
  it('expired quote is blocked even if everything else passes and the user acknowledged everything', () => {
    const d = evaluate({ intent: payIntent, quote: exampleQuote({ fetchedAtMs: NOW - 90_000, expiresAtMs: NOW - 1 }), evidence: baseEvidence(), policy: relaxed, nowMs: NOW, acknowledged: ['PREMIUM_EXCEEDS_POLICY', 'QUOTE_GAP_HIGH'] });
    expect(d.status).toBe('blocked');
    expect(d.reasons.some((r) => r.code === 'QUOTE_EXPIRED')).toBe(true);
  });
  it('spoofed symbol / wrong mint fixture: verified on-chain mint differs → blocked', () => {
    const ev = baseEvidence();
    ev.mintFacts[TOKEN_X] = mintFacts('OtherMint11111111111111111111111111111111111', 6);
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: ev, policy: relaxed, nowMs: NOW });
    expect(d.status).toBe('blocked');
    expect(d.reasons.some((r) => r.code === 'MINT_MISMATCH' && r.outcome === 'fail')).toBe(true);
  });
  it('unverified mint is unknown, not eligible', () => {
    const ev = baseEvidence(); delete ev.mintFacts[TOKEN_X];
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: ev, policy: relaxed, nowMs: NOW });
    expect(d.status).toBe('unknown');
  });
  it('decimals mismatch and blocked Token-2022 extensions are hard failures', () => {
    const ev = baseEvidence();
    ev.mintFacts[TOKEN_X] = mintFacts(TOKEN_X, 9, { extensions: ['transferHook'] });
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: ev, policy: relaxed, nowMs: NOW });
    expect(d.status).toBe('blocked');
    expect(d.reasons.map((r) => r.code)).toEqual(expect.arrayContaining(['DECIMALS_MISMATCH', 'UNSUPPORTED_EXTENSION']));
  });
  it('non-allowlisted route program is blocked', () => {
    const d = evaluate({ intent: payIntent, quote: exampleQuote({ routePrograms: ['EvilProg1111111111111111111111111111111111'] }), evidence: baseEvidence(), policy: relaxed, nowMs: NOW, hard: { allowedNetworks: ['mainnet'], allowedRoutePrograms: ['Good1'], blockedTokenExtensions: [], maxQuoteAgeMs: 120_000 } });
    expect(d.status).toBe('blocked');
  });
  it('mismatched quote mints are blocked', () => {
    const d = evaluate({ intent: payIntent, quote: exampleQuote({ outMint: 'Different1111111111111111111111111111111111111' }), evidence: baseEvidence(), policy: relaxed, nowMs: NOW });
    expect(d.status).toBe('blocked');
  });
});

describe('policy fixtures: identical valid quote + intent, different market evidence → different decision (labeled fixtures)', () => {
  const policy: SoftPolicy = { ...DEFAULT_SOFT, maxConversionPremiumBps: 2000, maxQuoteGapBps: 2000 };
  it('fresh price → eligible; stale price → review/unknown with the correct reason', () => {
    const fresh = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: baseEvidence(), policy, nowMs: NOW });
    const stale = baseEvidence(); stale.prices = [px(USDC_MAINNET, '1', 900_000), px(TOKEN_X, '1.08', 900_000)];
    const staleD = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: stale, policy, nowMs: NOW });
    expect(fresh.status).toBe('eligible');
    expect(staleD.status).not.toBe('eligible');
    expect(staleD.reasons.some((r) => r.code === 'PRICE_STALE')).toBe(true);
  });
  it('pool activity threshold crossed → review', () => {
    const quiet = baseEvidence(); quiet.liquidity[0]!.volume24hUsdE18 = (10n * E18).toString();
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: quiet, policy, nowMs: NOW });
    expect(d.status).toBe('review'); expect(d.needsAcknowledgement).toBe(true);
    expect(d.reasons.some((r) => r.code === 'ACTIVITY_LOW')).toBe(true);
    // user acknowledges the soft warning → eligible, hard rules untouched
    const ack = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: quiet, policy, nowMs: NOW, acknowledged: ['ACTIVITY_LOW'] });
    expect(ack.status).toBe('eligible');
  });
  it('young pool and concentration produce plain-language soft reasons with metric/threshold/time', () => {
    const e = baseEvidence();
    e.liquidity[0]!.poolCreatedAt = new Date(NOW - 600_000).toISOString();
    e.holders[0]!.top10PctBps = 9300;
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: e, policy, nowMs: NOW });
    const young = d.reasons.find((r) => r.code === 'POOL_YOUNG')!;
    expect(young.observed).toBe('600'); expect(young.threshold).toBe(String(policy.minPoolAgeSec));
    expect(d.reasons.find((r) => r.code === 'CONCENTRATION_HIGH')?.message).toContain('not fraud');
  });
});

describe('CoinGecko ablation (spec §21)', () => {
  const policy: SoftPolicy = { ...DEFAULT_SOFT, maxConversionPremiumBps: 2000, maxQuoteGapBps: 2000 };
  it('removing the provider degrades to unknown instead of being replaced by the quote', () => {
    const a = ablate({ intent: payIntent, quote: exampleQuote(), evidence: baseEvidence(), policy, nowMs: NOW });
    expect(a.withProvider.status).toBe('eligible');
    expect(a.withProvider.premium).toBeDefined();
    expect(a.withoutProvider.status).toBe('unknown');
    expect(a.withoutProvider.premium).toBeUndefined();
    expect(a.degraded).toEqual(expect.arrayContaining(['PRICE_UNAVAILABLE', 'LIQUIDITY_UNAVAILABLE', 'CONCENTRATION_UNAVAILABLE']));
    expect(a.materialDifference).toBe(true);
    // chain facts remain: mint identity failures still block without the provider
    const ev = withoutCoinGecko(baseEvidence()); expect(Object.keys(ev.mintFacts).length).toBe(2);
  });
});

describe('envelope', () => {
  const policy: SoftPolicy = { ...DEFAULT_SOFT, maxConversionPremiumBps: 2000, maxQuoteGapBps: 2000 };
  it('binds intent, evidence, quote, policy and message digest; tamper evident; message mutation needs new revision', () => {
    const ev = baseEvidence(); const q = exampleQuote();
    const d = evaluate({ intent: payIntent, quote: q, evidence: ev, policy, nowMs: NOW });
    const env = evaluated(propose(payIntent, policy), ev, q, d);
    expect(verifyEnvelope(env)).toBe(true);
    const prep = prepared(env, 'a'.repeat(64), { debit: 'x' });
    expect(verifyEnvelope(prep)).toBe(true);
    expect(() => authorized(prep, 'b'.repeat(64))).toThrow(/differs/);
    const auth = authorized(prep, 'a'.repeat(64));
    expect(auth.phase).toBe('authorized');
    expect(verifyEnvelope({ ...auth, messageDigest: 'c'.repeat(64) })).toBe(false);
  });
  it('refuses to prepare blocked/unknown/unacknowledged-review envelopes', () => {
    const ev = baseEvidence(); const q = exampleQuote();
    const blocked = evaluated(propose(payIntent, DEFAULT_SOFT), ev, q, evaluate({ intent: payIntent, quote: q, evidence: ev, policy: DEFAULT_SOFT, nowMs: NOW }));
    expect(() => prepared(blocked, 'a'.repeat(64), {})).toThrow();
  });
  it('digest is canonical regardless of key order', () => { expect(digestOf({ a: 1n, b: [1, 2] })).toBe(digestOf({ b: [1, 2], a: 1n })); });
});

describe('alerts (deterministic crossing, cooldown, re-arm)', () => {
  const rule = { id: 'r1', network: 'mainnet' as const, mint: TOKEN_X, metric: 'price_usd' as const, direction: 'above' as const, threshold: (2n * E18).toString(), cooldownMs: 3_600_000, enabled: true };
  it('fires once on an observed crossing, not while the condition stays true, re-arms after return', () => {
    let st = { armed: true } as any;
    let r = evaluateCrossing(rule, st, 1n * E18, 1000); st = r.next; expect(r.event).toBeUndefined();
    r = evaluateCrossing(rule, st, 25n * E18 / 10n, 2000); st = r.next; expect(r.event).toBeDefined();
    r = evaluateCrossing(rule, st, 3n * E18, 3000); st = r.next; expect(r.event).toBeUndefined();
    r = evaluateCrossing(rule, st, 1n * E18, 4000); st = r.next; expect(st.armed).toBe(true);
    r = evaluateCrossing(rule, st, 3n * E18, 5000); expect(r.event).toBeUndefined(); // cooldown
    r = evaluateCrossing(rule, r.next, 1n * E18, 5000 + 4_000_000);
    r = evaluateCrossing(rule, r.next, 3n * E18, 5000 + 4_100_000); expect(r.event).toBeDefined();
  });
  it('first observation already past the threshold does not fire (no prior valid observation)', () => {
    const r = evaluateCrossing(rule, { armed: true }, 5n * E18, 1000); expect(r.event).toBeUndefined();
  });
  it('disabled rules never fire', () => {
    const r = evaluateCrossing({ ...rule, enabled: false }, { armed: true, lastValue: '0' }, 5n * E18, 1000); expect(r.event).toBeUndefined();
  });
});

describe('roundups', () => {
  it('spec fixture: $12.40 cost with $1 increment → $0.60 suggestion', () => {
    expect(computeRoundup({ actualCostUnits: 1240n, incrementUnits: 100n, minActionableUnits: 10n })).toEqual({ suggestionUnits: 60n, actionable: true });
  });
  it('exact multiples create no phantom roundup; tiny ones accumulate non-bindingly', () => {
    expect(computeRoundup({ actualCostUnits: 1200n, incrementUnits: 100n, minActionableUnits: 10n }).suggestionUnits).toBe(0n);
    expect(computeRoundup({ actualCostUnits: 1295n, incrementUnits: 100n, minActionableUnits: 10n })).toEqual({ suggestionUnits: 5n, actionable: false });
  });
  it('same signature never counted twice; devnet/mainnet namespaces are separate', () => {
    const seen = new Set<string>();
    expect(addRoundupOnce(seen, 'mainnet', 'sig1')).toBe(true); expect(addRoundupOnce(seen, 'mainnet', 'sig1')).toBe(false); expect(addRoundupOnce(seen, 'devnet', 'sig1')).toBe(true);
  });
});

describe('misc', () => {
  it('minOut rounds down conservatively', () => { expect(minOutFor(1_000_001n, 50)).toBe(995_000n); });
  it('valueOf', () => { expect(valueOf(1_500_000n, 6, parseScaled('2'))).toBe(3n * E18); });
});

describe('regression: acknowledgements cannot override safety rules', () => {
  it('missing independent evidence stays unknown even if every reason code is acknowledged', () => {
    const e = baseEvidence(); e.prices = [px(USDC_MAINNET, '1')]; e.liquidity = []; e.holders = [];
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: e, policy: DEFAULT_SOFT, nowMs: NOW, acknowledged: ['PRICE_UNAVAILABLE', 'LIQUIDITY_UNAVAILABLE', 'CONCENTRATION_UNAVAILABLE', 'MARKET_EVIDENCE_REQUIRED', 'PREMIUM_UNKNOWN'] });
    expect(d.status).toBe('unknown');
  });
  it('block-mode premium cannot be acknowledged away', () => {
    const policy = { ...DEFAULT_SOFT, premiumMode: 'block' as const, maxConversionPremiumBps: 1 };
    const e = baseEvidence(); e.prices = [px(USDC_MAINNET, '1'), px(TOKEN_X, '2')];
    const d = evaluate({ intent: payIntent, quote: exampleQuote(), evidence: e, policy, nowMs: NOW, acknowledged: ['PREMIUM_EXCEEDS_POLICY'] });
    expect(['blocked', 'unknown']).toContain(d.status); expect(d.status).not.toBe('eligible');
  });
});
