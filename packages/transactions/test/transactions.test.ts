import { describe, expect, it } from 'vitest';
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { USDC_MAINNET, WSOL_MINT } from '@assay/decision';
import { ata, compile, composeDirectSol, composeDirectSpl, createAtaIdempotent, decodeMessage, DEFAULT_ALLOWED_PROGRAMS, PROGRAMS, transferChecked, validateMessage, verifyPayment, planAnyTokenPayForTest, type Expectations, type Reconciliation } from './helpers.js';

const user = Keypair.generate().publicKey;
const merchant = Keypair.generate().publicKey;
const reference = Keypair.generate().publicKey;
const evil = Keypair.generate().publicKey;
const BH = Keypair.generate().publicKey.toBase58();
const USDC = new PublicKey(USDC_MAINNET);

const exp = (over: Partial<Expectations> = {}): Expectations => ({ user: user.toBase58(), allowedPrograms: DEFAULT_ALLOWED_PROGRAMS, mints: [USDC_MAINNET, WSOL_MINT], maxSystemTransferLamports: 0n, maxRouteInstructions: 1, maxComputeUnitPriceMicroLamports: 1_000_000n, settlement: { recipient: merchant.toBase58(), mint: USDC_MAINNET, units: 5_000_000n, decimals: 6, reference: reference.toBase58() }, ...over });
const check = (ixs: TransactionInstruction[], e = exp()) => validateMessage(decodeMessage(compile(user, BH, ixs, []).messageBytes, []), e).map((v) => v.code);

describe('pre-signing message validation', () => {
  it('accepts the exact direct SPL payment composed by ASSAY', () => {
    const c = composeDirectSpl({ user, recipient: merchant, mint: USDC, units: 5_000_000n, decimals: 6, reference, blockhash: BH });
    expect(validateMessage(decodeMessage(c.messageBytes, []), exp())).toEqual([]);
  });
  it('accepts a direct SOL transfer only for the exact recipient/amount', () => {
    const c = composeDirectSol({ user, recipient: merchant, lamports: 1_000_000n, reference, blockhash: BH });
    const e = exp({ settlement: undefined, directSol: { recipient: merchant.toBase58(), lamports: 1_000_000n } });
    expect(validateMessage(decodeMessage(c.messageBytes, []), e)).toEqual([]);
    const wrong = exp({ settlement: undefined, directSol: { recipient: merchant.toBase58(), lamports: 999n } });
    expect(validateMessage(decodeMessage(c.messageBytes, []), wrong).length).toBeGreaterThan(0);
  });
  it('rejects wrong recipient, wrong amount, wrong decimals', () => {
    const base = { source: ata(user, USDC), mint: USDC, authority: user, references: [reference] };
    expect(check([transferChecked({ ...base, dest: ata(evil, USDC), amount: 5_000_000n, decimals: 6 })])).toContain('TRANSFER_UNEXPECTED');
    expect(check([transferChecked({ ...base, dest: ata(merchant, USDC), amount: 5_000_001n, decimals: 6 })])).toContain('TRANSFER_UNEXPECTED');
    expect(check([transferChecked({ ...base, dest: ata(merchant, USDC), amount: 5_000_000n, decimals: 9 })])).toContain('TRANSFER_UNEXPECTED');
  });
  it('rejects a missing unique reference', () => {
    expect(check([transferChecked({ source: ata(user, USDC), mint: USDC, dest: ata(merchant, USDC), authority: user, amount: 5_000_000n, decimals: 6 })])).toContain('REFERENCE_MISSING');
  });
  it('rejects extra user debit (second transfer) and duplicate settlement', () => {
    const t = (to: PublicKey) => transferChecked({ source: ata(user, USDC), mint: USDC, dest: ata(to, USDC), authority: user, amount: 5_000_000n, decimals: 6, references: [reference] });
    expect(check([t(merchant), t(merchant)])).toContain('SETTLEMENT_COUNT');
    expect(check([t(merchant), transferChecked({ source: ata(user, USDC), mint: USDC, dest: ata(evil, USDC), authority: user, amount: 1n, decimals: 6 })])).toContain('TRANSFER_UNEXPECTED');
  });
  it('rejects delegate approvals, authority changes, unchecked transfers and closing foreign accounts', () => {
    const tok = new PublicKey(PROGRAMS.token);
    const approve = new TransactionInstruction({ programId: tok, data: Buffer.concat([Buffer.from([4]), Buffer.alloc(8, 255)]), keys: [{ pubkey: ata(user, USDC), isSigner: false, isWritable: true }, { pubkey: evil, isSigner: false, isWritable: false }, { pubkey: user, isSigner: true, isWritable: false }] });
    const setAuth = new TransactionInstruction({ programId: tok, data: Buffer.from([6, 2, 1, ...evil.toBytes()]), keys: [{ pubkey: ata(user, USDC), isSigner: false, isWritable: true }, { pubkey: user, isSigner: true, isWritable: false }] });
    const plain = new TransactionInstruction({ programId: tok, data: Buffer.concat([Buffer.from([3]), Buffer.alloc(8, 1)]), keys: [{ pubkey: ata(user, USDC), isSigner: false, isWritable: true }, { pubkey: ata(evil, USDC), isSigner: false, isWritable: true }, { pubkey: user, isSigner: true, isWritable: false }] });
    const closeForeign = new TransactionInstruction({ programId: tok, data: Buffer.from([9]), keys: [{ pubkey: ata(evil, USDC), isSigner: false, isWritable: true }, { pubkey: evil, isSigner: false, isWritable: true }, { pubkey: user, isSigner: true, isWritable: false }] });
    const closeToEvil = new TransactionInstruction({ programId: tok, data: Buffer.from([9]), keys: [{ pubkey: ata(user, USDC), isSigner: false, isWritable: true }, { pubkey: evil, isSigner: false, isWritable: true }, { pubkey: user, isSigner: true, isWritable: false }] });
    const e = exp({ settlement: undefined });
    expect(check([approve], e)).toContain('INSTRUCTION_NOT_ALLOWED');
    expect(check([setAuth], e)).toContain('INSTRUCTION_NOT_ALLOWED');
    expect(check([plain], e)).toContain('UNCHECKED_TRANSFER');
    expect(check([closeForeign], e)).toContain('CLOSE_ACCOUNT');
    expect(check([closeToEvil], e)).toContain('CLOSE_DEST');
  });
  it('rejects unknown programs, extra signers, foreign fee payer, SOL sent to a stranger, huge priority fee', () => {
    const unknown = new TransactionInstruction({ programId: evil, data: Buffer.alloc(1), keys: [] });
    expect(check([unknown], exp({ settlement: undefined }))).toContain('PROGRAM_NOT_ALLOWED');
    const co = new TransactionInstruction({ programId: new PublicKey(PROGRAMS.system), data: Buffer.alloc(0), keys: [{ pubkey: evil, isSigner: true, isWritable: false }] });
    expect(check([co], exp({ settlement: undefined }))).toContain('EXTRA_SIGNER');
    const msg = compile(evil, BH, [], []);
    expect(validateMessage(decodeMessage(msg.messageBytes, []), exp({ settlement: undefined })).map((v) => v.code)).toContain('FEE_PAYER');
    expect(check([SystemProgram.transfer({ fromPubkey: user, toPubkey: evil, lamports: 5n })], exp({ settlement: undefined }))).toContain('SYSTEM_TRANSFER_DEST');
    expect(check([ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000_000 })], exp({ settlement: undefined }))).toContain('PRIORITY_FEE');
  });
  it('rejects token accounts created for strangers/unknown mints, or funded by someone else', () => {
    expect(check([createAtaIdempotent(user, evil, USDC)], exp({ settlement: undefined }))).toContain('ATA_OWNER');
    expect(check([createAtaIdempotent(user, user, new PublicKey(Keypair.generate().publicKey))], exp({ settlement: undefined }))).toContain('ATA_MINT');
  });
  it('compiled bytes decode back to exactly the same digest-bound message (tamper evidence)', () => {
    const c = composeDirectSpl({ user, recipient: merchant, mint: USDC, units: 5_000_000n, decimals: 6, reference, blockhash: BH });
    const d = decodeMessage(c.messageBytes, []);
    expect(d.instructions.map((i) => i.kind)).toEqual(['computeBudget', 'ata.createIdempotent', 'token.transferChecked']);
    const c2 = composeDirectSpl({ user, recipient: merchant, mint: USDC, units: 5_000_001n, decimals: 6, reference, blockhash: BH });
    expect(c2.messageDigest).not.toBe(c.messageDigest);
  });
});

describe('payment verification from chain data', () => {
  const rec = (over: Partial<Reconciliation> = {}): Reconciliation => ({ status: 'confirmed', signature: 's', tokenDeltas: [{ owner: merchant.toBase58(), mint: USDC_MAINNET, delta: 5_000_000n, decimals: 6 }], lamportDeltas: {}, accountKeys: [reference.toBase58()], referencesPresent: [], messageDigestSource: 'rpc', ...over });
  const e = { network: 'mainnet', recipient: merchant.toBase58(), mint: USDC_MAINNET, units: 5_000_000n, reference: reference.toBase58(), payer: user.toBase58() };
  it('paid only on exact delta + reference + successful status', () => { expect(verifyPayment(rec(), e).paid).toBe(true); });
  it('underpayment, overpayment, wrong mint, missing reference, failed tx, not found are exceptions — never paid', () => {
    expect(verifyPayment(rec({ tokenDeltas: [{ owner: merchant.toBase58(), mint: USDC_MAINNET, delta: 4_999_999n, decimals: 6 }] }), e)).toMatchObject({ paid: false, exception: 'UNDERPAYMENT' });
    expect(verifyPayment(rec({ tokenDeltas: [{ owner: merchant.toBase58(), mint: USDC_MAINNET, delta: 5_000_001n, decimals: 6 }] }), e)).toMatchObject({ paid: false, exception: 'OVERPAYMENT_OR_EXTRA_TRANSFER' });
    expect(verifyPayment(rec({ tokenDeltas: [{ owner: merchant.toBase58(), mint: 'OtherMint', delta: 5_000_000n, decimals: 6 }] }), e).exception).toBe('NO_RECIPIENT_DELTA');
    expect(verifyPayment(rec({ accountKeys: [] }), e).exception).toBe('REFERENCE_MISSING');
    expect(verifyPayment(rec({ status: 'failed' }), e).exception).toBe('TX_FAILED');
    expect(verifyPayment(rec({ status: 'not_found' }), e).exception).toBe('NOT_FOUND');
    expect(verifyPayment(rec(), e, 'finalized').exception).toBe('AWAITING_FINALITY');
  });
  it('regression: settlement after request expiry is never paid; unknown block time is not paid', () => {
    expect(verifyPayment(rec({ blockTime: 2000 }), { ...e, expiresAtMs: 1_999_000 }).exception).toBe('PAID_AFTER_EXPIRY');
    expect(verifyPayment(rec({ blockTime: 1999 }), { ...e, expiresAtMs: 1_999_000 }).paid).toBe(true);
    expect(verifyPayment(rec({ blockTime: null }), { ...e, expiresAtMs: 1_999_000 }).exception).toBe('BLOCK_TIME_UNKNOWN');
  });
  it('regression: native SOL goes through the same exact-amount/reference/finality verifier', () => {
    const sol = { ...e, mint: 'SOL', units: 1_000_000n };
    const r = (over: Partial<Reconciliation> = {}) => rec({ tokenDeltas: [], lamportDeltas: { [merchant.toBase58()]: 1_000_000n }, ...over });
    expect(verifyPayment(r(), sol).paid).toBe(true);
    expect(verifyPayment(r({ accountKeys: [] }), sol).exception).toBe('REFERENCE_MISSING');
    expect(verifyPayment(r(), sol, 'finalized').exception).toBe('AWAITING_FINALITY');
    expect(verifyPayment(r({ lamportDeltas: { [merchant.toBase58()]: 999_999n } }), sol).exception).toBe('UNDERPAYMENT');
  });
});

describe('any-token input search (bounded, exact-in only)', () => {
  it('scales input until guaranteed minimum output covers settlement, within the quote cap', async () => {
    let calls = 0;
    const r = await planAnyTokenPayForTest(async (inAmt) => { calls++; const out = (inAmt * 95n) / 100n; return { quote: { source: 'jupiter', route: [], routePrograms: [], inMint: 'a', outMint: 'b', inAmount: inAmt.toString(), outAmount: out.toString(), minOutAmount: ((out * 995n) / 1000n).toString(), slippageBps: 50, fetchedAtMs: 0, expiresAtMs: 1 } }; });
    expect(r.ok).toBe(true); expect(calls).toBeLessThanOrEqual(4);
    expect(BigInt(r.chosen!.quote.minOutAmount)).toBeGreaterThanOrEqual(5_000_000n);
  });
  it('fails closed when balance is insufficient or no route', async () => {
    const r = await planAnyTokenPayForTest(async () => { throw new Error('no route'); });
    expect(r.ok).toBe(false); expect(r.reason).toBe('NO_ROUTE');
    const r2 = await planAnyTokenPayForTest(async (n) => ({ quote: { source: 'jupiter', route: [], routePrograms: [], inMint: 'a', outMint: 'b', inAmount: n.toString(), outAmount: '1', minOutAmount: '1', slippageBps: 50, fetchedAtMs: 0, expiresAtMs: 1 } }), 1n);
    expect(r2.reason).toBe('INSUFFICIENT_BALANCE');
  });
});
