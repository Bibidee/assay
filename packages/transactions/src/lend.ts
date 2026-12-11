import { PublicKey } from '@solana/web3.js';
import { PROGRAMS } from './programs.js';
import { ata } from './compose.js';
import type { DecodedIx } from './decode.js';
import type { Violation } from './validate.js';

/**
 * Jupiter Lend Earn instruction discriminators: first 8 bytes of sha256("global:<name>"). They are re-derived from the names in
 * packages/transactions/test/lend.test.ts and were compared with the live Jupiter Lend API responses (deposit-, withdraw- and redeem-instructions).
 */
export const LEND_DISCRIMINATORS = { deposit: 'f223c68952e1f2b6', withdraw: 'b712469c946da122', redeem: 'b80c569546c461e1' } as const;
export type LendAction = keyof typeof LEND_DISCRIMINATORS;
export interface LendSpec {
  action: LendAction; owner: string; asset: string; shareMint: string;
  /** deposit/withdraw: exact asset units. redeem: exact share count (a full exit redeems shares, not assets). */
  amount: bigint;
  tokenProgram?: string;
}
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const u64 = (b: Uint8Array) => { let v = 0n; for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(b[i]!); return v; };

/**
 * Operation-specific validation (verified against the live API layout): deposit has 17 accounts, withdraw/redeem 18.
 * Binds discriminator, the exact u64 argument, the owner as the only signer, the owner's own source/receiving token accounts in the
 * right roles, the asset mint, the exact share mint, and the token / associated-token / system programs at the tail.
 * Protocol PDAs (lending state, reserves, rate model) are NOT pinned: the program enforces them and pinning would break on re-configuration.
 */
export function checkLend(ix: DecodedIx, s: LendSpec): Violation[] {
  const out: Violation[] = []; const bad = (code: string, message: string) => { out.push({ code, message, instruction: ix.index }); };
  if (ix.program !== PROGRAMS.jupiterLend) return [{ code: 'LEND_PROGRAM', message: 'Not the Jupiter Lend program', instruction: ix.index }];
  const d = ix.data; if (d.length !== 16) { bad('LEND_DATA', 'Lending instruction has an unexpected length'); return out; }
  if (hex(d.slice(0, 8)) !== LEND_DISCRIMINATORS[s.action]) bad('LEND_KIND', `Lending instruction is not a ${s.action}`);
  if (u64(d.slice(8, 16)) !== s.amount) bad('LEND_AMOUNT', s.action === 'redeem' ? 'Share count differs from the reviewed share count' : 'Amount differs from the reviewed amount');
  const k = ix.accounts.map((a) => a.pubkey);
  const tp = new PublicKey(s.tokenProgram ?? PROGRAMS.token); const owner = new PublicKey(s.owner);
  const assetAta = ata(owner, new PublicKey(s.asset), tp).toBase58(); const shareAta = ata(owner, new PublicKey(s.shareMint), tp).toBase58();
  const dep = s.action === 'deposit'; const n = dep ? 17 : 18;
  if (k.length !== n) { bad('LEND_ACCOUNTS', `Expected ${n} accounts, found ${k.length}`); return out; }
  if (k[0] !== s.owner || !ix.accounts[0]!.isSigner) bad('LEND_SIGNER', 'The owner must be the signer');
  if (ix.accounts.some((a, i) => i > 0 && a.isSigner)) bad('LEND_SIGNER', 'Unexpected additional signer');
  if (dep) {
    if (k[1] !== assetAta) bad('LEND_SOURCE', 'Source is not the owner\'s asset account'); if (k[2] !== shareAta) bad('LEND_RECEIVER', 'Share receiver is not the owner\'s share account');
    if (k[3] !== s.asset) bad('LEND_ASSET', 'Asset mint differs'); if (k[6] !== s.shareMint) bad('LEND_SHARE_MINT', 'Share mint differs');
    if (k[14] !== PROGRAMS.token || k[15] !== PROGRAMS.ata || k[16] !== PROGRAMS.system) bad('LEND_PROGRAMS', 'Supporting programs differ');
  } else {
    if (k[1] !== shareAta) bad('LEND_SOURCE', 'Shares are not taken from the owner\'s share account'); if (k[2] !== assetAta) bad('LEND_RECEIVER', 'Assets are not paid to the owner\'s asset account');
    if (k[5] !== s.asset) bad('LEND_ASSET', 'Asset mint differs'); if (k[6] !== s.shareMint) bad('LEND_SHARE_MINT', 'Share mint differs');
    if (k[15] !== PROGRAMS.token || k[16] !== PROGRAMS.ata || k[17] !== PROGRAMS.system) bad('LEND_PROGRAMS', 'Supporting programs differ');
  }
  return out;
}
