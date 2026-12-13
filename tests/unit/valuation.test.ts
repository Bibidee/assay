import { describe, expect, it } from 'vitest';
import { describeValue } from '../../apps/mobile/src/assay/valuation';

const f = (n: number) => `$${n.toFixed(2)}`;
describe('valuation wording', () => {
  it('covers priced, partial (lower bound), empty, devnet and unavailable without ever showing unknown as zero', () => {
    expect(describeValue({ value: 12.5, state: 'priced' }, f).text).toBe('$12.50');
    expect(describeValue({ value: 12.5, state: 'partial', unpricedCount: 2 }, f)).toMatchObject({ text: 'At least $12.50', lowerBound: true });
    expect(describeValue({ value: 0, state: 'empty' }, f).text).toBe('$0.00');
    expect(describeValue({ value: null, state: 'no-market-devnet' }, f).text).toBe('No market value');
    expect(describeValue({ value: null, state: 'provider-unavailable' }, f).text).toBe('Unavailable');
    expect(describeValue({ value: null }, f).text).toBe('Unavailable');
  });
});
