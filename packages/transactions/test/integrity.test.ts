import { describe, expect, it } from 'vitest';
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { createHash } from 'node:crypto';
import { USDC_MAINNET } from '@assay/decision';
import { ata, checkGuard, guardContext, checkLend, compile, composeDirectSpl, decodeMessage, DEFAULT_ALLOWED_PROGRAMS, EARN_ALLOWED_PROGRAMS, LEND_DISCRIMINATORS, LIGHTHOUSE_PROGRAM, matchSigned, PROGRAMS, reviewedRefOf, validateMessage, type Expectations } from './helpers.js';

const user = Keypair.generate().publicKey; const merchant = Keypair.generate().publicKey; const reference = Keypair.generate().publicKey; const evil = Keypair.generate().publicKey;
const BH = Keypair.generate().publicKey.toBase58(); const BH2 = Keypair.generate().publicKey.toBase58();
const USDC = new PublicKey(USDC_MAINNET); const LH = new PublicKey(LIGHTHOUSE_PROGRAM);
const exp = (o: Partial<Expectations> = {}): Expectations => ({ user: user.toBase58(), allowedPrograms: DEFAULT_ALLOWED_PROGRAMS, mints: [USDC_MAINNET], maxSystemTransferLamports: 0n, maxRouteInstructions: 1, maxComputeUnitPriceMicroLamports: 1_000_000n, settlement: { recipient: merchant.toBase58(), mint: USDC_MAINNET, units: 5_000_000n, decimals: 6, reference: reference.toBase58() }, ...o });
const core = () => composeDirectSpl({ user, recipient: merchant, mint: USDC, units: 5_000_000n, decimals: 6, reference, blockhash: BH }).instructions.filter((i) => !i.programId.equals(ComputeBudgetProgram.programId));
const bytes = (ixs: TransactionInstruction[], bh = BH) => compile(user, bh, ixs, []).messageBytes;
const guard = (disc: number, keys: PublicKey[], len = 40, writable = false) => new TransactionInstruction({ programId: LH, keys: keys.map((k) => ({ pubkey: k, isSigner: false, isWritable: writable })), data: Buffer.from([disc, ...new Array(len).fill(1)]) });
const reviewed = () => reviewedRefOf(bytes(core()));
const run = (signed: Uint8Array, e = exp({ allowWalletGuards: true })) => matchSigned(reviewed(), signed, [], (m) => validateMessage(m, e));
const touched = () => core().flatMap((i) => i.keys.map((k) => k.pubkey));

describe('wallet-injected Lighthouse guards', () => {
  it('exact reviewed bytes pass; wallet guards before/after pass with the core, blockhash and fee payer unchanged', () => {
    expect(run(bytes(core())).exact).toBe(true);
    const ua = ata(user, USDC);
    const m = run(bytes([guard(5, [ua]), ...core(), guard(9, [ua]), guard(4, [ua, merchant])]));
    expect(m.ok).toBe(true); expect(m.exact).toBe(false); expect(m.guardCount).toBe(3);
  });
  it('a plain payment allows at most the floor of 8 guards (bound derived from the reviewed accounts)', () => {
    const ua = ata(user, USDC); const gs = Array.from({ length: 11 }, (_, i) => guard([2, 5, 9, 10][i % 4]!, [i % 2 ? ua : user]));
    expect(run(bytes([...gs.slice(0, 5), ...core(), ...gs.slice(5)])).violations?.[0]?.code).toBe('GUARD_COUNT'); // a plain payment touches few accounts, so the bound stays at the floor
  });
  it('rejects too many guards, memory writes/closes, unknown discriminators, wrong account counts, oversized data', () => {
    const ua = ata(user, USDC);
    expect(run(bytes([...Array.from({ length: 33 }, () => guard(5, [ua], 1)), ...core()])).violations?.[0]?.code).toBe('GUARD_COUNT');
    for (const d of [0, 1]) expect(run(bytes([...core(), guard(d, [ua])])).violations?.map((v) => v.code)).toContain('GUARD_MUTATION');
    expect(run(bytes([...core(), guard(99, [ua])])).violations?.map((v) => v.code)).toContain('GUARD_UNKNOWN');
    expect(run(bytes([...core(), guard(4, [ua])])).violations?.map((v) => v.code)).toContain('GUARD_SHAPE');
    const fake: any = { index: 0, program: LIGHTHOUSE_PROGRAM, accounts: [{ pubkey: ua.toBase58(), isSigner: false, isWritable: false }], data: new Uint8Array(1100).fill(5) };
    expect(checkGuard(fake, guardContext(decodeMessage(bytes(core()), []), user.toBase58()))[0]?.code).toBe('GUARD_SHAPE');
  });
  it('rejects privilege escalation: a guard that makes an unrelated account writable or a new signer', () => {
    expect(run(bytes([...core(), guard(5, [evil], 40, true)])).violations?.map((v) => v.code)).toContain('GUARD_PRIVILEGE');
    const sig = new TransactionInstruction({ programId: LH, keys: [{ pubkey: evil, isSigner: true, isWritable: false }], data: Buffer.from([5, 1, 2]) });
    expect(run(bytes([...core(), sig])).violations?.map((v) => v.code)).toContain('GUARD_PRIVILEGE');
  });
  it('is refused entirely when guards were not permitted (pre-signing)', () => {
    expect(validateMessage(decodeMessage(bytes([...core(), guard(5, [user])]), []), exp()).map((v) => v.code)).toContain('GUARD_NOT_ALLOWED');
  });
});

describe('malicious substitution', () => {
  it('instruction substitution, recipient change, appended transfer and reordering are MESSAGE_SUBSTITUTED', () => {
    const c = core();
    expect(run(bytes([...c, SystemProgram.transfer({ fromPubkey: user, toPubkey: evil, lamports: 1 })])).code).toBe('MESSAGE_SUBSTITUTED');
    const other = composeDirectSpl({ user, recipient: evil, mint: USDC, units: 5_000_000n, decimals: 6, reference, blockhash: BH }).instructions;
    expect(run(bytes(other)).code).toBe('MESSAGE_SUBSTITUTED');
    expect(run(bytes([...c].reverse())).code).toBe('MESSAGE_SUBSTITUTED');
  });
  it('changed blockhash is refused (renewed authorization required)', () => {
    const m = run(bytes([...core(), guard(5, [user])], BH2)); expect(m.code).toBe('BLOCKHASH_CHANGED');
  });
  it('a different fee payer is refused', () => {
    const other = compile(evil, BH, core(), []).messageBytes; expect(run(other).ok).toBe(false);
  });
});

describe('priority-fee tuning', () => {
  const budget = (price: number, limit: number) => [ComputeBudgetProgram.setComputeUnitLimit({ units: limit }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: price })];
  it('a reasonable priority fee is accepted; an unsafe one is rejected before signing and after wallet modification', () => {
    expect(run(bytes([...budget(1000, 200_000), ...core()])).ok).toBe(true);
    const big = run(bytes([...budget(1_000_000, 1_400_000), ...core()]), exp({ allowWalletGuards: true, maxComputeUnitPriceMicroLamports: 5_000_000n, maxPriorityFeeLamports: 100_000n }));
    expect(big.violations?.map((v) => v.code)).toContain('PRIORITY_FEE_TOTAL');
  });
});

const sh = (n: string) => createHash('sha256').update(`global:${n}`).digest().subarray(0, 8).toString('hex');
describe('Jupiter Lend instruction validation', () => {
  const asset = USDC; const shareMint = Keypair.generate().publicKey; const tp = new PublicKey(PROGRAMS.token);
  const k = (p: PublicKey, s = false, w = true) => ({ pubkey: p, isSigner: s, isWritable: w });
  const pad = () => Array.from({ length: 8 }, () => k(Keypair.generate().publicKey));
  const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
  const depIx = (amt: bigint, over: Partial<{ source: PublicKey; recv: PublicKey; mint: PublicKey; share: PublicKey }> = {}) => new TransactionInstruction({ programId: new PublicKey(PROGRAMS.jupiterLend), keys: [k(user, true), k(over.source ?? ata(user, asset)), k(over.recv ?? ata(user, shareMint)), k(over.mint ?? asset, false, false), k(Keypair.generate().publicKey), k(Keypair.generate().publicKey), k(over.share ?? shareMint), ...pad().slice(0, 7), k(tp, false, false), k(new PublicKey(PROGRAMS.ata), false, false), k(new PublicKey(PROGRAMS.system), false, false)], data: Buffer.concat([Buffer.from(LEND_DISCRIMINATORS.deposit, 'hex'), u64(amt)]) });
  const decode = (ix: TransactionInstruction) => decodeMessage(bytes([ix]), []).instructions[0]!;
  const spec = { action: 'deposit' as const, owner: user.toBase58(), asset: asset.toBase58(), shareMint: shareMint.toBase58(), amount: 5_000_000n };
  it('discriminators match the Anchor derivation', () => { expect(LEND_DISCRIMINATORS.deposit).toBe(sh('deposit')); expect(LEND_DISCRIMINATORS.withdraw).toBe(sh('withdraw')); expect(LEND_DISCRIMINATORS.redeem).toBe(sh('redeem')); });
  it('accepts the exact deposit', () => expect(checkLend(decode(depIx(5_000_000n)), spec)).toEqual([]));
  it('rejects wrong amount, source, receiver, asset, share mint, wrong operation', () => {
    const codes = (ix: TransactionInstruction, s = spec) => checkLend(decode(ix), s).map((v) => v.code);
    expect(codes(depIx(5_000_001n))).toContain('LEND_AMOUNT');
    expect(codes(depIx(5_000_000n, { source: ata(evil, asset) }))).toContain('LEND_SOURCE');
    expect(codes(depIx(5_000_000n, { recv: ata(evil, shareMint) }))).toContain('LEND_RECEIVER');
    expect(codes(depIx(5_000_000n, { mint: evil }))).toContain('LEND_ASSET');
    expect(codes(depIx(5_000_000n, { share: evil }))).toContain('LEND_SHARE_MINT');
    expect(codes(depIx(5_000_000n), { ...spec, action: 'withdraw' })).toEqual(expect.arrayContaining(['LEND_KIND']));
  });
  it('accepts an eleven-guard Earn-style layout; the bound follows the accounts the lend instruction touches', () => {
    const e: Expectations = { user: user.toBase58(), allowedPrograms: EARN_ALLOWED_PROGRAMS, mints: [asset.toBase58(), shareMint.toBase58()], maxSystemTransferLamports: 0n, maxRouteInstructions: 3, maxComputeUnitPriceMicroLamports: 5_000_000n, lend: spec, allowWalletGuards: true };
    const dep = depIx(5_000_000n); const rv = reviewedRefOf(bytes([dep])); const ua = ata(user, asset);
    const gs = Array.from({ length: 11 }, (_, i) => guard([2, 5, 9, 10][i % 4]!, [i % 2 ? ua : dep.keys[3]!.pubkey]));
    expect(matchSigned(rv, bytes([...gs.slice(0, 6), dep, ...gs.slice(6)]), [], (m) => validateMessage(m, e)).ok).toBe(true);
    const bad = matchSigned(rv, bytes([...gs, guard(0, [ua]), dep]), [], (m) => validateMessage(m, e));
    expect(bad.violations?.map((v) => v.code)).toContain('GUARD_MUTATION');
  });
  it('a lend instruction without a reviewed LendSpec is refused by the message validator', () => {
    const e: Expectations = { user: user.toBase58(), allowedPrograms: EARN_ALLOWED_PROGRAMS, mints: [asset.toBase58(), shareMint.toBase58()], maxSystemTransferLamports: 0n, maxRouteInstructions: 3, maxComputeUnitPriceMicroLamports: 5_000_000n };
    expect(validateMessage(decodeMessage(bytes([depIx(5_000_000n)]), []), e).map((v) => v.code)).toContain('LEND_UNEXPECTED');
    expect(validateMessage(decodeMessage(bytes([depIx(5_000_000n)]), []), { ...e, lend: spec }).map((v) => v.code)).not.toContain('LEND_UNEXPECTED');
  });
});
