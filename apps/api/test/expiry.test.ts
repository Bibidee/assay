import { describe, expect, it } from 'vitest';
import { blockhashVisible, isBlockhashNotFound, retryOnBlockhashLag, submitWindow } from '../src/expiry.js';

const noSleep = async () => {};

describe('blockhash lag and expiry', () => {
  it('recognises the RPC error in both shapes', () => {
    expect(isBlockhashNotFound('BlockhashNotFound')).toBe(true);
    expect(isBlockhashNotFound({ InstructionError: [0, 'x'] })).toBe(false);
    expect(isBlockhashNotFound(null)).toBe(false);
  });
  it('re-simulates the identical bytes through node lag and succeeds', async () => {
    let calls = 0;
    const r = await retryOnBlockhashLag(async () => ({ err: ++calls < 3 ? 'BlockhashNotFound' : null }), { sleep: noSleep });
    expect(r.attempts).toBe(3); expect(r.result.err).toBeNull();
  });
  it('gives up after the bounded number of tries and reports the error (caller asks for refresh and review)', async () => {
    let calls = 0;
    const r = await retryOnBlockhashLag(async () => { calls++; return { err: 'BlockhashNotFound' }; }, { sleep: noSleep, tries: 4 });
    expect(calls).toBe(4); expect(isBlockhashNotFound(r.result.err)).toBe(true);
  });
  it('never retries a different failure (insufficient funds is not node lag)', async () => {
    let calls = 0;
    const r = await retryOnBlockhashLag(async () => { calls++; return { err: 'InvalidAccountForFee' }; }, { sleep: noSleep });
    expect(calls).toBe(1); expect(r.attempts).toBe(1);
  });
  it('waits for the RPC pool to see a fresh blockhash', async () => {
    let n = 0;
    const rpc = { call: async () => ({ value: ++n >= 2 }) };
    expect(await blockhashVisible(rpc, 'bh', { sleep: noSleep })).toBe(true);
    expect(await blockhashVisible({ call: async () => { throw new Error('rpc down'); } }, 'bh', { sleep: noSleep })).toBe(false);
  });
  it('slow wallet approval: a quote-free message with a live blockhash is still accepted, an expired quote or dead blockhash is not', () => {
    const base = { expiresAt: 1000, nowMs: 5000 };
    expect(submitWindow({ ...base, nowMs: 900, blockhashValid: false })).toBe('ok');
    expect(submitWindow({ ...base, quoteExpiresAtMs: null, blockhashValid: true })).toBe('ok');
    expect(submitWindow({ ...base, quoteExpiresAtMs: 2000, blockhashValid: true })).toBe('expired');
    expect(submitWindow({ ...base, quoteExpiresAtMs: null, blockhashValid: false })).toBe('expired');
    expect(submitWindow({ ...base, quoteExpiresAtMs: null, blockhashValid: null })).toBe('expired');
  });
});
