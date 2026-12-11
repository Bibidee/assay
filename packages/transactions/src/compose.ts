import { AddressLookupTableAccount, ComputeBudgetProgram, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { sha256Hex, type Quote } from '@assay/decision';
import type { BuildResponse, JupInstruction } from '@assay/adapters';
import { PROGRAMS } from './programs.js';

export const b64 = {
  enc: (u: Uint8Array) => Buffer.from(u).toString('base64'),
  dec: (s: string) => new Uint8Array(Buffer.from(s, 'base64')),
};

export function toIx(i: JupInstruction): TransactionInstruction {
  return new TransactionInstruction({ programId: new PublicKey(i.programId), keys: i.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })), data: Buffer.from(i.data, 'base64') });
}

export function lookupTablesFrom(b: BuildResponse): AddressLookupTableAccount[] {
  return Object.entries(b.addressesByLookupTableAddress ?? {}).map(([k, addrs]) => new AddressLookupTableAccount({ key: new PublicKey(k), state: { deactivationSlot: BigInt('0xffffffffffffffff'), lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: addrs.map((a) => new PublicKey(a)) } }));
}

// Program-derived addresses need an on-curve search (~ms of CPU each); the same (owner, program, mint) triples recur within and across requests.
// Bounded memo (insertion-order eviction) so memory stays flat. Same idea as TALLY's bounded PDA cache, implemented independently.
const ATA_CACHE = new Map<string, string>(); const ATA_CACHE_MAX = 512; const ATA_PROGRAM = new PublicKey(PROGRAMS.ata); const TOKEN_PROGRAM_PK = new PublicKey(PROGRAMS.token);
export function ata(owner: PublicKey, mint: PublicKey, tokenProgram: PublicKey = TOKEN_PROGRAM_PK): PublicKey {
  const key = `${owner.toBase58()}|${tokenProgram.toBase58()}|${mint.toBase58()}`;
  const hit = ATA_CACHE.get(key); if (hit) return new PublicKey(hit);
  const out = PublicKey.findProgramAddressSync([owner.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];
  if (ATA_CACHE.size >= ATA_CACHE_MAX) ATA_CACHE.delete(ATA_CACHE.keys().next().value!);
  ATA_CACHE.set(key, out.toBase58()); return out;
}

/** ATA CreateIdempotent (instruction 1). Funder pays rent — surfaced to the user as an explicit cost. */
export function createAtaIdempotent(funder: PublicKey, owner: PublicKey, mint: PublicKey, tokenProgram = new PublicKey(PROGRAMS.token)): TransactionInstruction {
  return new TransactionInstruction({ programId: new PublicKey(PROGRAMS.ata), data: Buffer.from([1]), keys: [
    { pubkey: funder, isSigner: true, isWritable: true }, { pubkey: ata(owner, mint, tokenProgram), isSigner: false, isWritable: true }, { pubkey: owner, isSigner: false, isWritable: false },
    { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: tokenProgram, isSigner: false, isWritable: false } ] });
}

/** SPL Token TransferChecked (12): the ONLY token transfer form ASSAY emits (mint+decimals are bound). Reference keys are appended read-only per Solana Pay. */
export function transferChecked(p: { source: PublicKey; mint: PublicKey; dest: PublicKey; authority: PublicKey; amount: bigint; decimals: number; references?: PublicKey[]; tokenProgram?: PublicKey }): TransactionInstruction {
  const data = Buffer.alloc(10); data.writeUInt8(12, 0); data.writeBigUInt64LE(p.amount, 1); data.writeUInt8(p.decimals, 9);
  return new TransactionInstruction({ programId: p.tokenProgram ?? new PublicKey(PROGRAMS.token), data, keys: [
    { pubkey: p.source, isSigner: false, isWritable: true }, { pubkey: p.mint, isSigner: false, isWritable: false }, { pubkey: p.dest, isSigner: false, isWritable: true }, { pubkey: p.authority, isSigner: true, isWritable: false },
    ...(p.references ?? []).map((r) => ({ pubkey: r, isSigner: false, isWritable: false })) ] });
}

export interface Compiled { tx: VersionedTransaction; messageBytes: Uint8Array; messageDigest: string; wireBase64: string; instructions: TransactionInstruction[] }

export function compile(payer: PublicKey, blockhash: string, instructions: TransactionInstruction[], lookupTables: AddressLookupTableAccount[]): Compiled {
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions }).compileToV0Message(lookupTables);
  const tx = new VersionedTransaction(msg);
  const messageBytes = msg.serialize();
  return { tx, messageBytes, messageDigest: sha256Hex(messageBytes), wireBase64: b64.enc(tx.serialize()), instructions };
}

export interface SwapParts { quote: Quote; instructions: TransactionInstruction[]; lookupTables: AddressLookupTableAccount[] }

export function swapParts(b: BuildResponse, quote: Quote, priorityMicroLamports?: number): SwapParts {
  const ixs: TransactionInstruction[] = [];
  for (const c of b.computeBudgetInstructions) ixs.push(toIx(c));
  void priorityMicroLamports;
  for (const s of b.setupInstructions) ixs.push(toIx(s));
  ixs.push(toIx(b.swapInstruction));
  if (b.cleanupInstruction) ixs.push(toIx(b.cleanupInstruction));
  for (const o of b.otherInstructions) ixs.push(toIx(o));
  if (b.tipInstruction) throw new Error('ASSAY does not add landing tips; tip instruction refused');
  return { quote, instructions: ixs, lookupTables: lookupTablesFrom(b) };
}

/** Atomic any-token payment: swap (ExactIn) + exact USDC TransferChecked to the recipient, in ONE message. Fails/rolls back as a whole. */
export function composeAtomicPay(p: { user: PublicKey; recipient: PublicKey; settlementMint: PublicKey; settlementUnits: bigint; settlementDecimals: number; reference?: PublicKey; swap: SwapParts; blockhash: string; settlementTokenProgram?: PublicKey }): Compiled & { recipientAta: PublicKey; userSettlementAta: PublicKey } {
  if (BigInt(p.swap.quote.minOutAmount) < p.settlementUnits) throw new Error('minimum output does not cover exact settlement; refusing to compose');
  const tp = p.settlementTokenProgram ?? new PublicKey(PROGRAMS.token);
  const userAta = ata(p.user, p.settlementMint, tp);
  const recipAta = ata(p.recipient, p.settlementMint, tp);
  const ixs = [...p.swap.instructions, createAtaIdempotent(p.user, p.recipient, p.settlementMint, tp), transferChecked({ source: userAta, mint: p.settlementMint, dest: recipAta, authority: p.user, amount: p.settlementUnits, decimals: p.settlementDecimals, references: p.reference ? [p.reference] : [], tokenProgram: tp })];
  return { ...compile(p.user, p.blockhash, ixs, p.swap.lookupTables), recipientAta: recipAta, userSettlementAta: userAta };
}

/** Direct SPL payment: ATA-create (idempotent) + TransferChecked. No swap. */
export function composeDirectSpl(p: { user: PublicKey; recipient: PublicKey; mint: PublicKey; units: bigint; decimals: number; reference?: PublicKey; blockhash: string; tokenProgram?: PublicKey; computeUnitLimit?: number }): Compiled & { recipientAta: PublicKey; userAta: PublicKey } {
  const tp = p.tokenProgram ?? new PublicKey(PROGRAMS.token);
  const userAta = ata(p.user, p.mint, tp); const recipAta = ata(p.recipient, p.mint, tp);
  const ixs = [ComputeBudgetProgram.setComputeUnitLimit({ units: p.computeUnitLimit ?? 60_000 }), createAtaIdempotent(p.user, p.recipient, p.mint, tp), transferChecked({ source: userAta, mint: p.mint, dest: recipAta, authority: p.user, amount: p.units, decimals: p.decimals, references: p.reference ? [p.reference] : [], tokenProgram: tp })];
  return { ...compile(p.user, p.blockhash, ixs, []), recipientAta: recipAta, userAta };
}

/** Direct native SOL transfer. */
export function composeDirectSol(p: { user: PublicKey; recipient: PublicKey; lamports: bigint; reference?: PublicKey; blockhash: string }): Compiled {
  const ix = SystemProgram.transfer({ fromPubkey: p.user, toPubkey: p.recipient, lamports: p.lamports });
  if (p.reference) ix.keys.push({ pubkey: p.reference, isSigner: false, isWritable: false });
  return compile(p.user, p.blockhash, [ComputeBudgetProgram.setComputeUnitLimit({ units: 1_000 }), ix], []);
}

/** Earn deposit/withdraw: Jupiter Lend instructions bound to the signer, composed with compute budget. */
export function composeEarn(p: { user: PublicKey; instructions: JupInstruction[]; blockhash: string; lookupTables?: AddressLookupTableAccount[]; extraPre?: TransactionInstruction[] }): Compiled {
  return compile(p.user, p.blockhash, [ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ...(p.extraPre ?? []), ...p.instructions.map(toIx)], p.lookupTables ?? []);
}
