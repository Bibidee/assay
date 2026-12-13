import { describe, expect, it } from 'vitest';
import { Keypair } from '@solana/web3.js';
import { composeDirectSol, createAtaIdempotent, compile, decodeMessage, costBreakdown, feeAllowance, WALLET_PRIORITY_HEADROOM_LAMPORTS } from '../src/index.js';

const user = Keypair.generate().publicKey, merchant = Keypair.generate().publicKey, reference = Keypair.generate().publicKey;
const BH = Keypair.generate().publicKey.toBase58();

describe('reviewed maximum SOL debit is principal + the fees/rent that are actually enforced', () => {
  it('a 0.01 SOL payment can debit MORE than 10,000,000 lamports (fees are not hidden inside the principal)', () => {
    const c = composeDirectSol({ user, recipient: merchant, lamports: 10_000_000n, reference, blockhash: BH });
    const m = decodeMessage(c.messageBytes, []);
    const k = costBreakdown(m, 10_000_000n);
    expect(k.principalLamports).toBe('10000000');
    expect(BigInt(k.networkFeeLamports)).toBeGreaterThanOrEqual(5_000n);
    expect(BigInt(k.maxTotalLamports)).toBeGreaterThan(10_000_000n);
    expect(BigInt(k.maxTotalLamports)).toBe(10_000_000n + feeAllowance(m).total + WALLET_PRIORITY_HEADROOM_LAMPORTS);
    // the observed devnet debit (0.000005375 SOL of fees) is inside the reviewed bound
    expect(10_005_375n <= BigInt(k.maxTotalLamports)).toBe(true);
  });
  it('account creation is itemised separately as rent', () => {
    const ata = createAtaIdempotent(user, user, Keypair.generate().publicKey);
    const m = decodeMessage(compile(user, BH, [ata], []).messageBytes, []);
    const k = costBreakdown(m, 0n);
    expect(k.accountsCreated).toBe(1);
    expect(BigInt(k.accountCreationLamports)).toBeGreaterThan(0n);
    expect(BigInt(k.maxTotalLamports)).toBe(BigInt(k.networkFeeLamports) + BigInt(k.priorityFeeLamports) + BigInt(k.walletHeadroomLamports) + BigInt(k.accountCreationLamports));
  });
});
