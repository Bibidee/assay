import { describe, expect, it } from 'vitest';
import { classifyHolders, devSellEvidence, movementStatements, reconcileDevHolding, windowStats } from '../src/intel-core.js';
import { normalizeTrades } from '@assay/adapters';

const H = (rank: number, address: string, pctBps: number, label: string | null = null) => ({ rank, address, pctBps, label, valueUsd: 1 });
describe('holder classification', () => {
  it('excludes only exact LP labels or CoinGecko-listed pools; ambiguous labels and unlabeled addresses stay included', () => {
    const r = classifyHolders([H(1, 'POOL1', 5000, 'LP'), H(2, 'A', 900, 'Escrow-ish'), H(3, 'B', 800), H(4, 'C', 700, 'lp pool wallet'), H(5, 'POOL2', 600)], new Set(['POOL2']));
    expect(r.rawTop10Bps).toBe(8000); expect(r.excluded.map((x) => x.address)).toEqual(['POOL1', 'POOL2']);
    expect(r.rows.find((x) => x.address === 'A')!.includedInAdjusted).toBe(true); // ambiguous label NOT exempt
    expect(r.rows.find((x) => x.address === 'C')!.includedInAdjusted).toBe(true); // "lp pool wallet" is not exactly "LP"
    expect(r.rows.find((x) => x.address === 'B')!.class).toBe('unidentified'); expect(r.adjustedTop10Bps).toBe(2400); expect(r.coverage).toBe('partial');
  });
  it('adjusted concentration: sums shares of total supply over the 10 largest non-pool holders; out-of-order input is ranked; coverage is partial when fewer than 10 remain', () => {
    const hs = [H(12, 'K', 100), H(1, 'POOL', 4000, 'LP'), ...Array.from({ length: 10 }, (_, i) => H(i + 2, 'A' + i, 300))];
    const r = classifyHolders(hs, new Set());
    expect(r.rawTop10Bps).toBe(4000 + 9 * 300); // ranks 1-10 only
    expect(r.adjustedTop10Bps).toBe(10 * 300); // pool set aside, next ten non-pool holders by rank (ranks 2-11)
    expect(r.coverage).toBe('full'); expect(r.note).toMatch(/denominator/);
    const few = classifyHolders([H(1, 'POOL', 4000, 'LP'), H(2, 'A', 300)], new Set());
    expect(few.adjustedTop10Bps).toBe(300); expect(few.coverage).toBe('partial');
  });
  it('no rows = no data, never zero', () => { const r = classifyHolders([], new Set()); expect(r.rawTop10Bps).toBeNull(); expect(r.coverage).toBe('none'); });
});
describe('developer holding', () => {
  it('distinguishes zero, unavailable, verified and material discrepancy', () => {
    expect(reconcileDevHolding(null, null).state).toBe('unknown');
    expect(reconcileDevHolding(5, null)).toMatchObject({ state: 'unknown' });
    expect(reconcileDevHolding(0, 0)).toMatchObject({ state: 'verified', zero: true, material: false });
    expect(reconcileDevHolding(10, 4)).toMatchObject({ material: true, discrepancyPct: 6 });
    expect(reconcileDevHolding(null, 3)).toMatchObject({ state: 'verified', providerPct: null, material: false });
  });
});
const T = (kind: string, from: string, to: string, ts: string, usd: number | null, tx = 'tx' + ts) => ({ txHash: tx, kind, poolAddress: 'P', blockTime: ts, fromToken: from, toToken: to, fromAmount: '1', toAmount: '1', volumeUsd: usd, txFrom: 'D' });
describe('developer selling evidence', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  it('counts only swaps that sell the token inside the window; a balance change alone is not evidence', () => {
    const e = devSellEvidence([T('sell', 'MINT', 'SOL', '2026-12-12T10:00:00Z', 40), T('buy', 'SOL', 'MINT', '2026-12-12T09:00:00Z', 10), T('sell', 'MINT', 'SOL', '2026-12-10T10:00:00Z', 99), T('sell', 'OTHER', 'SOL', '2026-12-12T08:00:00Z', 5), T('sell', 'MINT', 'SOL', '2026-12-11T10:00:00Z', 7)], 'MINT', now, 24);
    expect(e.count).toBe(1); expect(e.usd).toBe(40); expect(e.coverage).toBe('covers-window'); expect(e.note).toMatch(/not evidence of bad intent/);
    expect(devSellEvidence([], 'MINT', now).count).toBe(0);
  });
  it('flags when the returned page may not reach back to the window start, and unknown USD stays unknown', () => {
    const e = devSellEvidence([T('sell', 'MINT', 'SOL', '2026-12-12T11:00:00Z', null)], 'MINT', now, 24);
    expect(e.coverage).toBe('may-not-cover-window'); expect(e.usd).toBeNull(); expect(e.usdComplete).toBe(false);
  });
});
describe('market movement', () => {
  const candles = Array.from({ length: 96 }, (_, i) => ({ t: 1000 + i * 900, o: 1 + i * 0.01, h: 1.2 + i * 0.01, l: 0.9 + i * 0.01, c: 1 + (i + 1) * 0.01, v: i < 48 ? 1 : 3 }));
  it('window stats name the high a window high; malformed candles are ignored', () => {
    const w = windowStats([...candles, { t: NaN, o: 1, h: 1, l: 1, c: 1, v: 1 } as any])!; expect(w.candles).toBe(96); expect(w.windowHigh).toBeCloseTo(1.2 + 95 * 0.01); expect(windowStats([candles[0]!])).toBeNull();
  });
  it('statements are deterministic, number-backed and never causal', () => {
    const trades = Array.from({ length: 6 }, (_, i) => T(i < 4 ? 'sell' : 'buy', 'A', 'B', `2026-12-12T11:0${i}:00Z`, 10));
    const s = movementStatements({ candles24h: candles, trades, pool: { buys24h: 10, sells24h: 30, volume24hUsd: 5000, reserveUsd: 2000, change1hPct: -4.2, change24hPct: 12 }, nowMs: 0 });
    const txt = s.map((x) => x.text).join(' | ');
    expect(txt).toContain('-4.20%'); expect(txt).toContain('3.0x'); expect(txt).toContain('candle highs and lows within this window only, not an all-time high'); expect(txt).toContain('67% of the USD volume was sells'); expect(txt).not.toMatch(/because|due to|caused|rug|dump|manipulat/i);
    expect(s.every((x) => x.basis.length > 0)).toBe(true);
    expect(movementStatements({ candles24h: null, trades: null, pool: null, nowMs: 0 })).toEqual([]);
  });
});
describe('provider response normalisation', () => {
  it('drops malformed trade rows instead of guessing', () => {
    const rows = normalizeTrades({ data: [{ attributes: { tx_hash: 'x', block_timestamp: '2026-12-12T00:00:00Z', kind: 'buy', volume_in_usd: '12.5' } }, { attributes: { kind: 'buy' } }, null, { attributes: { tx_hash: 'y', block_timestamp: 't', volume_in_usd: 'abc' } }] });
    expect(rows).toHaveLength(2); expect(rows[0]!.volumeUsd).toBe(12.5); expect(rows[1]!.volumeUsd).toBeNull(); expect(normalizeTrades(null)).toEqual([]);
  });
});

import { movementStatements as _ms, volumeToLiquidity as _vl } from '../src/intel-core.js';
import { poolsToLiquidity as _ptl } from '@assay/adapters';
describe('volume / liquidity scope', () => {
  it('same-pool ratio only; zero or invalid reserve gives no ratio', () => {
    expect(_vl(2_737_711, 228_584)).toBeCloseTo(11.98, 2);
    expect(_vl(562_000, 228_584)).toBeCloseTo(2.46, 2);
    expect(_vl(1, 0)).toBeNull(); expect(_vl(NaN, 5)).toBeNull();
  });
  it('the movement statement names its pool and uses that pool only', () => {
    const s = _ms({ candles24h: null, trades: null, nowMs: 0, pool: { name: 'TWO / SOL', dex: 'raydium', buys24h: 1, sells24h: 1, volume24hUsd: 562_000, reserveUsd: 228_584, change1hPct: null, change24hPct: null } });
    expect(s.find((x) => /liquidity of/.test(x.text))!.text).toMatch(/TWO \/ SOL on raydium.*2\.46x/);
  });
  it('liquidity observation labels token-wide volume versus the largest pool', () => {
    const mk = (a: string, res: string, vol: string) => ({ address: a, name: a, dex: 'd', baseMint: 'M', quoteMint: 'Q', baseTokenPriceUsdE18: null, reserveUsdE18: res, volume24hUsdE18: vol, volume1hUsdE18: null, buys24h: 1, sells24h: 1, change24hBps: null, change1hBps: null, createdAt: '2026-01-01T00:00:00Z', fdvUsdE18: null, fetchedAtMs: 1 });
    const E = 10n ** 18n;
    const o = _ptl('M', [mk('big', (228_584n * E).toString(), (562_000n * E).toString()), mk('small', (1_000n * E).toString(), (2_175_711n * E).toString())], 1)!;
    expect(o.poolCount).toBe(2); expect(BigInt(o.volume24hUsdE18!)).toBe(2_737_711n * E); expect(BigInt(o.bestPoolVolume24hUsdE18!)).toBe(562_000n * E);
  });
});
