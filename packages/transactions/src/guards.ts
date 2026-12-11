import type { AddressLookupTableAccount } from '@solana/web3.js';
import { VersionedMessage } from '@solana/web3.js';
import { sha256Hex } from '@assay/decision';
import { PROGRAMS } from './programs.js';
import { decodeMessage, type DecodedIx, type DecodedMessage } from './decode.js';
import type { Violation } from './validate.js';

/**
 * Wallet-injected safety assertions (Lighthouse). Wallets such as Phantom rewrite a message before signing and may append read-only
 * assertions. Layout independently verified against the published `lighthouse-sdk@3.0.0` (program address, instruction enum and account metas):
 * discriminator 0 MemoryWrite and 1 MemoryClose take a signer and writable accounts and are NEVER accepted; 2..17 are Assert* instructions,
 * which declare no signer and no writable account.
 */
export const LIGHTHOUSE_PROGRAM = 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95';
export const LIGHTHOUSE_MEMORY_WRITE = 0; export const LIGHTHOUSE_MEMORY_CLOSE = 1;
/** Assert* discriminator -> exact number of accounts (from the SDK: AssertMerkleTreeAccount takes 3, AssertAccountDelta 2, AssertSysvarClock 0, the rest 1). */
export const LIGHTHOUSE_ASSERT_ACCOUNTS: Readonly<Record<number, number>> = { 2: 1, 3: 1, 4: 2, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1, 11: 1, 12: 1, 13: 1, 14: 1, 15: 0, 16: 3, 17: 1 };
export const GUARD_MAX_DATA = 1_024; export const GUARD_FLOOR = 8; export const GUARD_CEILING = 32;

export const isGuard = (ix: Pick<DecodedIx, 'program'>) => ix.program === LIGHTHOUSE_PROGRAM;
export const isBudget = (ix: Pick<DecodedIx, 'program'>) => ix.program === PROGRAMS.computeBudget;

export interface GuardContext { user: string; coreSigners: Set<string>; coreWritable: Set<string>; maxGuards: number }
/**
 * The number of guards a wallet may add is bounded by the accounts the REVIEWED instructions touch (a wallet asserts on the accounts a
 * transaction uses), within [8, 32]. Roles are transaction-wide in Solana, so a guard may only reference a signer/writable account that the
 * reviewed core instructions already use with that role.
 */
export function guardContext(m: DecodedMessage, user: string): GuardContext {
  const coreSigners = new Set<string>(), coreWritable = new Set<string>(), touched = new Set<string>();
  for (const ix of m.instructions) {
    if (isGuard(ix) || isBudget(ix)) continue;
    for (const a of ix.accounts) { touched.add(a.pubkey); if (a.isSigner) coreSigners.add(a.pubkey); if (a.isWritable) coreWritable.add(a.pubkey); }
  }
  return { user, coreSigners, coreWritable, maxGuards: Math.min(GUARD_CEILING, Math.max(GUARD_FLOOR, touched.size)) };
}

/** Violations for one wallet-injected instruction; empty when it is a recognised, bounded, read-only assertion. */
export function checkGuard(ix: DecodedIx, ctx: GuardContext): Violation[] {
  const v = (code: string, message: string): Violation[] => [{ code, message, instruction: ix.index }];
  const d = ix.data;
  if (d.length < 1) return v('GUARD_SHAPE', 'Wallet-added instruction has no data');
  if (d.length > GUARD_MAX_DATA) return v('GUARD_SHAPE', 'Wallet-added instruction is unreasonably large');
  const disc = d[0]!;
  if (disc === LIGHTHOUSE_MEMORY_WRITE || disc === LIGHTHOUSE_MEMORY_CLOSE) return v('GUARD_MUTATION', 'Wallet-added instruction writes or closes memory accounts, which can move SOL');
  const want = LIGHTHOUSE_ASSERT_ACCOUNTS[disc];
  if (want === undefined) return v('GUARD_UNKNOWN', `Wallet-added instruction ${disc} is not a recognised read-only assertion`);
  if (d.length < 2) return v('GUARD_SHAPE', 'Wallet-added assertion has no body');
  if (ix.accounts.length !== want) return v('GUARD_SHAPE', `Assertion ${disc} must reference exactly ${want} account(s)`);
  for (const a of ix.accounts) {
    if (a.isSigner && !(a.pubkey === ctx.user && ctx.coreSigners.has(a.pubkey))) return v('GUARD_PRIVILEGE', 'Wallet-added assertion would add a signer');
    if (a.isWritable && !ctx.coreWritable.has(a.pubkey)) return v('GUARD_PRIVILEGE', 'Wallet-added assertion would make an account writable that the reviewed transaction does not write');
  }
  return [];
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
/**
 * Immutable reviewed financial core: fee payer + every instruction except wallet guards and compute-budget tuning, with fully resolved
 * accounts, roles and data, in order. Identical for the reviewed message and any permitted wallet-modified message.
 */
export function coreDigest(m: DecodedMessage): string {
  const core = m.instructions.filter((i) => !isGuard(i) && !isBudget(i))
    .map((i) => `${i.program}|${i.accounts.map((k) => `${k.pubkey}${k.isSigner ? 's' : ''}${k.isWritable ? 'w' : ''}`).join(',')}|${hex(i.data)}`).join(';');
  return sha256Hex(new TextEncoder().encode(`${m.feePayer};${core}`));
}
export const messageDigest = (bytes: Uint8Array): string => sha256Hex(bytes);

export interface SignedMatch {
  ok: boolean; code?: string; message?: string; violations?: Violation[];
  exact: boolean; reviewedDigest: string; signedDigest: string; reviewedCore?: string; signedCore?: string; guardCount?: number; budgetChanged?: boolean;
}
/** What is persisted at review time: the three anchors of the reviewed transaction. */
export interface ReviewedRef { messageDigest: string; coreDigest: string; recentBlockhash: string; feePayer: string }
export function reviewedRefOf(bytes: Uint8Array, tables: AddressLookupTableAccount[] = []): ReviewedRef {
  const m = decodeMessage(bytes, tables); return { messageDigest: messageDigest(bytes), coreDigest: coreDigest(m), recentBlockhash: m.recentBlockhash, feePayer: m.feePayer };
}
/**
 * Does the wallet-returned message represent the reviewed transaction? Exact bytes: yes. Otherwise ONLY if the financial core is identical,
 * the blockhash and fee payer are unchanged, every extra instruction is a bounded read-only guard, compute-budget tuning stays inside the
 * validated caps, and the whole message passes the same validation as the reviewed one. Anything else is a substitution.
 */
export function matchSigned(reviewed: ReviewedRef, signedBytes: Uint8Array, tables: AddressLookupTableAccount[], validate: (m: DecodedMessage) => Violation[]): SignedMatch {
  const reviewedDigest = reviewed.messageDigest, signedDigest = messageDigest(signedBytes);
  if (reviewedDigest === signedDigest) return { ok: true, exact: true, reviewedDigest, signedDigest, reviewedCore: reviewed.coreDigest, signedCore: reviewed.coreDigest };
  const no = (code: string, message: string, extra: Partial<SignedMatch> = {}): SignedMatch => ({ ok: false, exact: false, reviewedDigest, signedDigest, code, message, ...extra });
  let b: DecodedMessage;
  try { b = decodeMessage(signedBytes, tables); } catch { return no('MESSAGE_UNREADABLE', 'The signed message could not be decoded'); }
  if (b.unresolvedLookups.length) return no('UNRESOLVED_LOOKUP', 'Lookup tables of the signed message could not be resolved');
  const signedCore = coreDigest(b);
  if (reviewed.coreDigest !== signedCore) return no('MESSAGE_SUBSTITUTED', 'The signed message differs from the reviewed financial instructions', { reviewedCore: reviewed.coreDigest, signedCore });
  if (reviewed.recentBlockhash !== b.recentBlockhash) return no('BLOCKHASH_CHANGED', 'The wallet changed the transaction lifetime (blockhash). Review and approve again.', { reviewedCore: reviewed.coreDigest, signedCore });
  if (reviewed.feePayer !== b.feePayer) return no('FEE_PAYER_CHANGED', 'The fee payer changed', { reviewedCore: reviewed.coreDigest, signedCore });
  const violations = validate(b);
  if (violations.length) return no('MESSAGE_REJECTED', `The wallet-modified message failed validation: ${violations.map((x) => x.code).join(', ')}`, { violations, reviewedCore: reviewed.coreDigest, signedCore });
  return { ok: true, exact: false, reviewedDigest, signedDigest, reviewedCore: reviewed.coreDigest, signedCore, guardCount: b.instructions.filter(isGuard).length, budgetChanged: true };
}
export const messageBytesOfTx = (wire: Uint8Array): Uint8Array => { let n = 0, shift = 0, i = 0; for (;;) { const x = wire[i++]; if (x === undefined) throw new Error('Malformed transaction'); n |= (x & 0x7f) << shift; if ((x & 0x80) === 0) break; shift += 7; } return wire.slice(i + n * 64); };
void VersionedMessage;
