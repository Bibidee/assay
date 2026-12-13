import { describe, expect, it } from 'vitest';
import { explainSimulation } from '../src/simerr.js';

const SYS = '11111111111111111111111111111111', TOK = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
describe('simulation failures are explained without losing the exact error', () => {
  it('InvalidAccountForFee = no SOL for fees (user fixable), exact error preserved', () => {
    const f = explainSimulation('InvalidAccountForFee');
    expect(f).toMatchObject({ category: 'INSUFFICIENT_SOL_FOR_FEES', userFixable: true, exact: 'InvalidAccountForFee' });
    expect(f.message).toMatch(/SOL/);
  });
  it('distinguishes insufficient SOL, insufficient token, provider route failure and slippage', () => {
    expect(explainSimulation({ InstructionError: [2, { Custom: 1 }] }, () => SYS).category).toBe('INSUFFICIENT_SOL');
    expect(explainSimulation({ InstructionError: [2, { Custom: 1 }] }, () => TOK).category).toBe('INSUFFICIENT_TOKEN');
    expect(explainSimulation({ InstructionError: [3, { Custom: 6001 }] }, () => 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4').category).toBe('SLIPPAGE_OR_PRICE_MOVED');
    const p = explainSimulation({ InstructionError: [3, { Custom: 5464 }] }, () => 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4');
    expect(p).toMatchObject({ category: 'PROVIDER_ROUTE_FAILURE', userFixable: false }); expect(p.message).toMatch(/not caused by your balance/);
    expect(explainSimulation({ InstructionError: [0, 'InsufficientFunds'] }).category).toBe('INSUFFICIENT_SOL');
  });
  it('unknown errors stay unknown and keep the raw value', () => {
    const e = { Weird: 1 }; const f = explainSimulation(e);
    expect(f.category).toBe('UNKNOWN'); expect(f.exact).toBe(e);
  });
});
