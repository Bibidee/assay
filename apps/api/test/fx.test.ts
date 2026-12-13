import { describe, expect, it, beforeEach } from 'vitest';
import { makeDb } from './d1shim.js';
import { createRequest, publicRequest } from '../src/requests.js';
import { createGroup } from '../src/groups.js';
import { quote } from '../src/fx.js';
import { _clearMemoForTests } from '../src/services.js';
import { fiatToUsdcUnits, parseFiat, parseRate, usdcUnitsToFiatText, buildQuote } from '../src/fx-core.js';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const MERCHANT = '4Nd1mYQq3PgGk8bLwTz2VxHcRu7JsE9fAoKtDiXnB5Wc';
const NOW = Date.now();
const cl = (rates: Record<string, string>, observedAtMs: number | null = NOW - 10_000) => ({ cg: { usdcFiatRates: async () => ({ rates, observedAtMs, meta: { fetchedAtMs: NOW } }) }, rpc: { mintFacts: async () => ({ decimals: 6 }) } }) as any;
const mk = (network = 'mainnet') => { const { DB, raw } = makeDb(); return { env: { DB, APP_ENV: 'production', NETWORK: network, FLAG_PAY: 'on' } as any, s: { address: MERCHANT, network } as any, raw }; };
beforeEach(() => _clearMemoForTests());

describe('fixed-point fiat conversion', () => {
  it('ceil rounding, exact cases and no float drift', () => {
    expect(fiatToUsdcUnits(parseFiat('1368.25'), parseRate('1368.25'))).toBe(1_000_000n);          // exactly 1 USDC
    expect(fiatToUsdcUnits(parseFiat('0.01'), parseRate('1368.248992378713'))).toBe(8n);            // 7.3e-6 -> ceil
    expect(fiatToUsdcUnits(parseFiat('1.00'), parseRate('0.9999115680544831'))).toBe(1_000_089n);  // USD is NOT assumed to equal USDC
    expect(fiatToUsdcUnits(parseFiat('999999999.99'), parseRate('130.1484896979715'))).toBeGreaterThan(0n);
  });
  it('rejects malformed money and rates', () => {
    for (const bad of ['', '0', '0.00', '-5', '1e3', '1.234', 'abc', '1,000']) expect(() => parseFiat(bad)).toThrow();
    for (const bad of ['', '0', '-1', '1e-7', 'NaN']) expect(() => parseRate(bad)).toThrow();
  });
  it('stale and missing rates are refused honestly', () => {
    expect(buildQuote({ currency: 'NGN', fiatAmount: '5000', rateText: '1368.2', observedAtMs: NOW - 10 * 60_000, fetchedAtMs: NOW, judge: false }).status).toBe('stale');
    expect(buildQuote({ currency: 'NGN', fiatAmount: '5000', rateText: null, observedAtMs: null, fetchedAtMs: NOW, judge: false }).status).toBe('unavailable');
  });
  it('fiat equivalent display is derived from the locked rate, half-up', () => {
    expect(usdcUnitsToFiatText(1_000_000n, parseRate('1368.25'))).toBe('1368.25');
    expect(usdcUnitsToFiatText(3_650_000n, parseRate('1368.248992378713'))).toBe('4994.11');
  });
});

describe('locked fiat request', () => {
  const rates = { NGN: '1368.248992378713', USD: '0.9999115680544831' };
  it('locks fiat, rate and settlement; payer view shows original denomination; no bank-deposit claim', async () => {
    const { env, s, raw } = mk(); const c = cl(rates);
    const q: any = await quote(env, c, 'ngn', '5000');
    expect(q.status).toBe('ok'); expect(q.settlementAsset).toBe('USDC');
    const r: any = await createRequest(env, c, s, { mint: USDC, fiat: { currency: 'NGN', amount: '5000' }, expectUnits: q.settlementUnits });
    expect(r.units).toBe(q.settlementUnits);
    const pub: any = await publicRequest(env, r.publicId);
    expect(pub.referenceAmount).toMatchObject({ currency: 'NGN', amount: '5000', exact: true });
    expect(pub.referenceAmount.rate.fiatPerUsdc).toBe('1368.2489923787'); expect(pub.referenceAmount.settlesIn).toContain('not a bank deposit');
    // the rate moving later can never reprice an issued request
    const c2 = cl({ NGN: '2000' }); await quote(env, c2, 'NGN', '5000');
    expect((await publicRequest(env, r.publicId) as any).units).toBe(q.settlementUnits);
    expect(raw.prepare('SELECT fx_rate FROM payment_requests WHERE id=?').get(r.id).fx_rate).toBe(parseRate('1368.248992378713').toString());
  });
  it('requires explicit confirmation of the reviewed amount and refuses a moved rate (409), never silently repricing', async () => {
    const { env, s } = mk();
    await expect(createRequest(env, cl(rates), s, { mint: USDC, fiat: { currency: 'NGN', amount: '5000' } })).rejects.toMatchObject({ code: 'EXPECT_UNITS_REQUIRED' });
    const reviewed = ((await quote(env, cl(rates), 'NGN', '5000')) as any).settlementUnits;
    _clearMemoForTests();
    await expect(createRequest(env, cl({ NGN: '1200' }), s, { mint: USDC, fiat: { currency: 'NGN', amount: '5000' }, expectUnits: reviewed })).rejects.toMatchObject({ code: 'RATE_MOVED' });
  });
  it('any difference from the reviewed amount, however small, requires fresh approval (no tolerance)', async () => {
    const { env, s } = mk();
    const reviewed = BigInt(((await quote(env, cl(rates), 'NGN', '5000')) as any).settlementUnits);
    for (const delta of [1n, -1n]) {
      _clearMemoForTests();
      await expect(createRequest(env, cl(rates), s, { mint: USDC, fiat: { currency: 'NGN', amount: '5000' }, expectUnits: (reviewed + delta).toString() })).rejects.toMatchObject({ code: 'RATE_MOVED', status: 409 });
    }
    _clearMemoForTests();
    await expect(createRequest(env, cl(rates), s, { mint: USDC, fiat: { currency: 'NGN', amount: '5000' }, expectUnits: reviewed.toString() })).resolves.toBeTruthy();
  });
  it('stale or unavailable rate blocks creation; client-supplied units cannot override the server conversion', async () => {
    const { env, s } = mk();
    await expect(createRequest(env, cl(rates, NOW - 900_000), s, { mint: USDC, fiat: { currency: 'NGN', amount: '5000' }, expectUnits: '1' })).rejects.toMatchObject({ code: 'RATE_STALE' });
    _clearMemoForTests();
    await expect(createRequest(env, cl({}), s, { mint: USDC, fiat: { currency: 'KES', amount: '100' }, expectUnits: '1' })).rejects.toMatchObject({ code: 'RATE_UNAVAILABLE' });
    _clearMemoForTests();
    await expect(createRequest(env, cl(rates), s, { mint: 'SOL', fiat: { currency: 'NGN', amount: '5000' }, expectUnits: '1' })).rejects.toMatchObject({ code: 'FIAT_NEEDS_SETTLEMENT_ASSET' });
  });
  it('judge build: real rate evidence, clearly labelled devnet test settlement in SOL', async () => {
    const { env, s } = mk('devnet'); const c = cl(rates);
    const q: any = await quote(env, c, 'USD', '5');
    expect(q.settlementAsset).toBe('SOL'); expect(q.note).toContain('no monetary value');
    const r: any = await createRequest(env, c, s, { mint: 'SOL', fiat: { currency: 'USD', amount: '5' }, expectUnits: q.settlementUnits });
    expect(r.fiat.note).toContain('DEVNET TEST');
  });
  it('legacy client-supplied refCurrency/refAmount can no longer fake fiat evidence', async () => {
    const { env, s, raw } = mk();
    const r: any = await createRequest(env, cl(rates), s, { mint: USDC, units: '5000000', refCurrency: 'NGN', refAmount: '1' });
    expect(raw.prepare('SELECT ref_currency FROM payment_requests WHERE id=?').get(r.id).ref_currency).toBeNull();
  });
});

describe('fiat bill split reconciles exactly', () => {
  it('a one-unit difference from the reviewed total is refused with RATE_MOVED', async () => {
    const { env, s } = mk(); const c = cl({ NGN: '1368.248992378713' });
    const q: any = await quote(env, c, 'NGN', '10000.01');
    _clearMemoForTests();
    await expect(createGroup(env, c, s, { title: 'Dinner', fiat: { currency: 'NGN', amount: '10000.01' }, expectUnits: (BigInt(q.settlementUnits) + 1n).toString(), members: [{ label: 'A' }, { label: 'B' }] })).rejects.toMatchObject({ code: 'RATE_MOVED' });
  });
  it('shares sum to the locked total; each share carries the locked rate; derived equivalents shown', async () => {
    const { env, s, raw } = mk(); const c = cl({ NGN: '1368.248992378713' });
    const q: any = await quote(env, c, 'NGN', '10000.01');
    const g: any = await createGroup(env, c, s, { title: 'Dinner', fiat: { currency: 'NGN', amount: '10000.01' }, expectUnits: q.settlementUnits, members: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] });
    expect(g.shares.reduce((a: bigint, x: any) => a + BigInt(x.units), 0n)).toBe(BigInt(q.settlementUnits));
    expect(g.check).toBe(true); expect(g.fiat.amount).toBe('10000.01');
    const rows = raw.prepare('SELECT fx_rate, ref_currency, units FROM payment_requests').all();
    expect(rows.every((x: any) => x.fx_rate && x.ref_currency === 'NGN')).toBe(true);
    expect((await publicRequest(env, g.shares[0].link.split('/').pop()) as any).referenceAmount.exact).toBe(false);
  });
});

import { createJudgeTestRequest } from '../src/requests.js';
describe('judge one-phone test request', () => {
  it('devnet only, bounded, throw-away recipient, never auto-paid', async () => {
    const { env, s, raw } = mk('devnet');
    const r: any = await createJudgeTestRequest(env, cl({}), s, { sol: 0.01 });
    expect(r.judgeTest).toBe(true); expect(r.units).toBe('10000000');
    expect(raw.prepare('SELECT recipient,status FROM payment_requests WHERE id=?').get(r.id)).toMatchObject({ status: 'open' });
    expect(r.recipient).not.toBe(MERCHANT);
    await expect(createJudgeTestRequest(env, cl({}), s, { sol: 5 })).rejects.toMatchObject({ code: 'BAD_AMOUNT' });
    await expect(createJudgeTestRequest(mk('mainnet').env, cl({}), s, {})).rejects.toMatchObject({ code: 'JUDGE_ONLY' });
  });
});
