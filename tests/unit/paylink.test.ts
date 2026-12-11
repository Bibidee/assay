import { describe, expect, it } from 'vitest';
import { parsePayTarget } from '../../apps/mobile/src/assay/paylink';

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
