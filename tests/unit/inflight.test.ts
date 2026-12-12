import { describe, expect, it } from 'vitest';
import { clearIfTerminal, foreignUnresolved, loadInflight, saveInflight, stateFromStatus, updateInflight, NOTHING_SENT, type KV } from '../../apps/mobile/src/assay/inflight.js';

const mem = (opts: { failWrites?: boolean; dropWrites?: boolean } = {}): KV & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, get: async (k) => m.get(k) ?? null, set: async (k, v) => { if (opts.failWrites) throw new Error('disk full'); if (!opts.dropWrites) m.set(k, v); }, del: async (k) => { m.delete(k); } }; };
const base = { address: 'WALLET_A', network: 'mainnet', intentId: 'i1', revision: 2, signed: 'AAAA', signature: 'SIG', state: 'signed' as const };

describe('interrupted-submission recovery records', () => {
  it('is persisted and read back before any network call; a failing or silently dropping store aborts', async () => {
    await expect(saveInflight(mem({ failWrites: true }), base)).rejects.toThrow();
    await expect(saveInflight(mem({ dropWrites: true }), base)).rejects.toThrow(/verified after saving/);
    const kv = mem(); await saveInflight(kv, base); expect((await loadInflight(kv, 'mainnet', 'WALLET_A'))?.signed).toBe('AAAA');
  });
  it('is bound to wallet and network: another wallet or network never sees or resumes it', async () => {
    const kv = mem(); await saveInflight(kv, base);
    expect(await loadInflight(kv, 'mainnet', 'WALLET_B')).toBeNull(); expect(await loadInflight(kv, 'devnet', 'WALLET_A')).toBeNull();
    expect((await foreignUnresolved(kv, 'mainnet', 'WALLET_B')).map((r) => r.intentId)).toEqual(['i1']);
    expect(await foreignUnresolved(kv, 'mainnet', 'WALLET_A')).toEqual([]);
    await expect(saveInflight(kv, { ...base, address: '' })).rejects.toThrow();
  });
  it('unresolved records survive every clear attempt (termination, timeout, navigation, unexpected response, unverified confirmation)', async () => {
    const kv = mem();
    for (const state of ['signed', 'submitted', 'unverified'] as const) {
      const r = await saveInflight(kv, { ...base, state });
      expect(await clearIfTerminal(kv, r)).toBe(false); expect(await loadInflight(kv, 'mainnet', 'WALLET_A')).not.toBeNull();
    }
  });
  it('confirmed but not verified stays unresolved; a deviation becomes a retained exception; only a verified or failed outcome is clearable', async () => {
    expect(stateFromStatus({ status: 'finalized', verified: false })).toBe('unverified');
    expect(stateFromStatus({ status: 'confirmed', verified: false, deviation: 'x' })).toBe('exception');
    expect(stateFromStatus({ status: 'rejected' })).toBe('exception');
    expect(stateFromStatus({ status: 'finalized', verified: true })).toBe('verified');
    expect(stateFromStatus({ status: 'failed' })).toBe('failed');
    expect(stateFromStatus({ status: 'not_found' })).toBe('submitted'); expect(stateFromStatus(null)).toBeNull();
    const kv = mem(); let r = await saveInflight(kv, base);
    r = await updateInflight(kv, r, { state: 'verified' }); expect(await clearIfTerminal(kv, r)).toBe(true); expect(await loadInflight(kv, 'mainnet', 'WALLET_A')).toBeNull();
  });
  it('only "nothing was sent" server errors justify dropping a signed record', () => {
    for (const c of ['MESSAGE_CHANGED', 'SIMULATED_EFFECTS_REJECTED', 'REQUEST_NOT_OPEN']) expect(NOTHING_SENT.has(c)).toBe(true);
    for (const c of ['SUBMIT_UNKNOWN', 'ATTEMPT_IN_FLIGHT', 'INTERNAL', 'TIMEOUT']) expect(NOTHING_SENT.has(c)).toBe(false);
  });
});
