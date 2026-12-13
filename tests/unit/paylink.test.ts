import { describe, expect, it } from 'vitest';
import { otherNetworkOf, parsePayTarget } from '../../apps/mobile/src/assay/paylink';

const id = '0123456789abcdef01234567';
describe('regression: network-specific deep links, no unverified domains', () => {
  it('production accepts only assay:// and bare ids', () => {
    expect(parsePayTarget(`assay://pay/${id}`, false)).toBe(id);
    expect(parsePayTarget(id, false)).toBe(id);
    expect(parsePayTarget(`assay-judge://pay/${id}`, false)).toBeNull();
  });
  it('judge (devnet) accepts only assay-judge://', () => {
    expect(parsePayTarget(`assay-judge://pay/${id}`, true)).toBe(id);
    expect(parsePayTarget(`assay://pay/${id}`, true)).toBeNull();
  });
  it('look-alike web links are never trusted', () => {
    for (const j of [false, true]) { expect(parsePayTarget(`https://assay.app/pay/${id}`, j)).toBeNull(); expect(parsePayTarget(`https://evil.example/pay/${id}`, j)).toBeNull(); }
  });
});

import { parseScanTarget } from '../../apps/mobile/src/assay/paylink';
describe('token QR targets', () => {
  const mint = 'So11111111111111111111111111111111111111112';
  it('recognises token addresses without ever treating them as payments', () => {
    expect(parseScanTarget(mint, false)).toEqual({ kind: 'token', mint });
    expect(parseScanTarget(`solana:${mint}`, false)).toEqual({ kind: 'token', mint });
    expect(parseScanTarget(`assay://token/${mint}`, false)).toEqual({ kind: 'token', mint });
    expect(parseScanTarget(`assay://token/${mint}`, true)).toBeNull();
    expect(parseScanTarget('https://evil.example/' + mint, false)).toBeNull();
    expect(parseScanTarget('hello', false)).toBeNull();
  });
  it('payment ids still win', () => {
    const id = 'a'.repeat(24);
    expect(parseScanTarget(id, false)).toEqual({ kind: 'pay', id });
  });
});

describe('wrong-network links', () => {
  it('each build recognises the other build\'s scheme and refuses to open it', () => {
    expect(otherNetworkOf('assay-judge://pay/' + 'a'.repeat(24), false)).toBe('devnet');
    expect(otherNetworkOf('assay://pay/' + 'a'.repeat(24), true)).toBe('mainnet');
    expect(otherNetworkOf('assay://pay/' + 'a'.repeat(24), false)).toBeNull();
    expect(otherNetworkOf('assay-judge://pay/' + 'a'.repeat(24), true)).toBeNull();
    expect(parsePayTarget('assay-judge://pay/' + 'a'.repeat(24), false)).toBeNull();
  });
});
