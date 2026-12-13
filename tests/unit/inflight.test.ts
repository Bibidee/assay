import { describe, expect, it } from 'vitest';
import { clearIfTerminal, foreignUnresolved, loadInflight, saveInflight, stateFromStatus, updateInflight, NOTHING_SENT, mayDiscardAfterError, type KV } from '../../apps/mobile/src/assay/inflight.js';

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

describe('recovery: overwrite and retry-error safety (v0.1.2)', () => {
  it('another unresolved transaction can never overwrite the record; the same intent/revision can update it', async () => {
    const kv = mem(); await saveInflight(kv, base);
    await expect(saveInflight(kv, { ...base, intentId: 'i2', signed: 'BBBB' })).rejects.toThrow(/RECOVERY_OCCUPIED/);
    await expect(saveInflight(kv, { ...base, revision: 3 })).rejects.toThrow(/RECOVERY_OCCUPIED/);
    expect((await loadInflight(kv, 'mainnet', 'WALLET_A'))?.signed).toBe('AAAA');
    await saveInflight(kv, { ...base, state: 'submitted' });
    await updateInflight(kv, (await loadInflight(kv, 'mainnet', 'WALLET_A'))!, { state: 'verified' });
    await expect(saveInflight(kv, { ...base, intentId: 'i2' })).resolves.toBeTruthy();
  });
  it('an expired/superseded/request-paid answer to a RETRY never discards a possibly-landed transaction', async () => {
    const never = async () => 'attempt' as const; const unknown = async () => 'unknown' as const;
    for (const code of ['EXPIRED', 'NOT_PREPARED', 'REQUEST_NOT_OPEN', 'REQUEST_EXPIRED', 'REFERENCE_IN_USE']) {
      expect(await mayDiscardAfterError(code, { state: 'submitted' }, never)).toBe(false);
      expect(await mayDiscardAfterError(code, { state: 'signed' }, unknown)).toBe(false);
    }
  });
  it('only the server-authoritative "no attempt exists" proves nothing was sent', async () => {
    expect(await mayDiscardAfterError('EXPIRED', { state: 'signed' }, async () => 'no-attempt')).toBe(true);
    for (const code of ['MESSAGE_CHANGED', 'BLOCKHASH_CHANGED', 'MESSAGE_REJECTED', 'RESIMULATION_FAILED', 'SIMULATED_EFFECTS_REJECTED', 'NO_EFFECT_BOUNDS', 'BAD_SIGNATURE', 'NOT_SIGNED']) {
      // A pre-broadcast rejection of a retry never discards a previously attempted signed transaction on its own.
      expect(await mayDiscardAfterError(code, { state: 'signed' }, async () => 'unknown')).toBe(false);
      expect(await mayDiscardAfterError(code, { state: 'signed' }, async () => 'attempt')).toBe(false);
      expect(await mayDiscardAfterError(code, { state: 'signed' }, async () => { throw new Error('net') })).toBe(false);
      expect(await mayDiscardAfterError(code, { state: 'signed' }, async () => 'no-attempt')).toBe(true);
    }
    expect(await mayDiscardAfterError('MESSAGE_CHANGED', { state: 'submitted' }, async () => 'no-attempt')).toBe(false);
    expect(await mayDiscardAfterError('INTERNAL', { state: 'signed' }, async () => 'no-attempt')).toBe(false);
    expect(await mayDiscardAfterError('EXPIRED', { state: 'signed' }, async () => { throw new Error('net') })).toBe(false);
  });
});
