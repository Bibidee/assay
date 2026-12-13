import { describe, expect, it } from 'vitest';
import { explainWalletError, mayFallBack } from '../../apps/mobile/src/assay/walletErrors';
describe('wallet error guidance', () => {
  it('maps cases', () => {
    expect(explainWalletError(new Error('Found no installed wallet that supports the required MWA features'), true)).toMatch(/Install Phantom/);
    expect(explainWalletError(new Error('User declined authorization request'), false)).toMatch(/declined/);
    expect(explainWalletError(new Error('cluster devnet not supported'), true)).toMatch(/Testnet Mode/);
    expect(explainWalletError(new Error('cluster devnet not supported'), false)).toMatch(/Mainnet/);
    expect(explainWalletError(new Error('Wallet returned an unexpected signature format'), true)).toMatch(/unexpected signature/);
    expect(explainWalletError(new Error('weird'), true)).toContain('weird');
  });
});

describe('sign-in compatibility fallback is restricted', () => {
  it('only unsupported-wallet or format-mismatch conditions may fall back', () => {
    expect(mayFallBack({ code: 'SIWS_MISMATCH', status: 401, message: 'x' })).toBe(true);
    expect(mayFallBack({ code: -32601, message: 'x' })).toBe(true);
    expect(mayFallBack(new Error('Sign in result not retrieved.'))).toBe(true);
  });
  it('never falls back after a decline, a bad signature, a reused nonce, a timeout or a network failure', () => {
    for (const e of [new Error('User declined'), new Error('Request rejected'), new Error('cancelled'), { code: 'BAD_SIGNATURE', status: 401, message: 'x' }, { code: 'NONCE_REUSED', status: 401, message: 'x' }, { code: 'CHALLENGE_EXPIRED', status: 401, message: 'x' }, new Error('timeout'), new Error('Network request failed')]) expect(mayFallBack(e)).toBe(false);
  });
});
