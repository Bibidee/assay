import { describe, expect, it } from 'vitest';
import { explainWalletError } from '../../apps/mobile/src/assay/walletErrors';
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
