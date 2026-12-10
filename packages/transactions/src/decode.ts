import { AddressLookupTableAccount, VersionedMessage, VersionedTransaction } from '@solana/web3.js';
import { PROGRAMS } from './programs.js';

export interface DecodedIx {
  index: number;
  program: string;
  accounts: Array<{ pubkey: string; isSigner: boolean; isWritable: boolean }>;
  data: Uint8Array;
  kind: string; // human label
  detail?: Record<string, string>;
}
export interface DecodedMessage {
  version: 'legacy' | 0;
  feePayer: string;
  requiredSignatures: number;
  signers: string[];
  recentBlockhash: string;
  instructions: DecodedIx[];
  lookupTableAddresses: string[];
  unresolvedLookups: string[];
}

export function decodeTransactionBytes(wire: Uint8Array): VersionedTransaction { return VersionedTransaction.deserialize(wire); }

/** Decode a serialized message independent of who built it. All account roles (incl. ALT-loaded) are resolved from provided tables. */
export function decodeMessage(messageBytes: Uint8Array, tables: AddressLookupTableAccount[] = []): DecodedMessage {
  const m = VersionedMessage.deserialize(messageBytes);
  const keys = m.getAccountKeys({ addressLookupTableAccounts: tables.length ? tables : undefined });
  const staticKeys = m.staticAccountKeys;
  const h = m.header;
  const nStatic = staticKeys.length;
  const signerCount = h.numRequiredSignatures;
  const writableLookups = m.addressTableLookups.reduce((s, l) => s + l.writableIndexes.length, 0);
  const total = keys.length;
  const isSigner = (i: number) => i < signerCount;
  const isWritable = (i: number) => {
    if (i < nStatic) return i < signerCount - h.numReadonlySignedAccounts || (i >= signerCount && i < nStatic - h.numReadonlyUnsignedAccounts);
    return i - nStatic < writableLookups; // loaded writable come first
  };
  const instructions: DecodedIx[] = m.compiledInstructions.map((ci, index) => {
    const program = keys.get(ci.programIdIndex)!.toBase58();
    const accounts = ci.accountKeyIndexes.map((ai) => ({ pubkey: keys.get(ai)!.toBase58(), isSigner: isSigner(ai), isWritable: isWritable(ai) }));
    return { index, program, accounts, data: ci.data, ...label(program, ci.data, accounts) };
  });
  void total;
  const unresolved = m.version === 0 && tables.length === 0 && m.addressTableLookups.length > 0 ? m.addressTableLookups.map((l) => l.accountKey.toBase58()) : [];
  return {
    version: m.version === 'legacy' ? 'legacy' : 0,
    feePayer: staticKeys[0]!.toBase58(), requiredSignatures: signerCount, signers: staticKeys.slice(0, signerCount).map((k) => k.toBase58()),
    recentBlockhash: m.recentBlockhash, instructions, lookupTableAddresses: m.addressTableLookups.map((l) => l.accountKey.toBase58()), unresolvedLookups: unresolved,
  };
}

function u64(d: Uint8Array, off: number): bigint { return Buffer.from(d).readBigUInt64LE(off); }

function label(program: string, data: Uint8Array, accounts: DecodedIx['accounts']): { kind: string; detail?: Record<string, string> } {
  try { return labelUnsafe(program, data, accounts); } catch { return { kind: 'malformed' }; }
}

function need(data: Uint8Array, n: number, accounts: DecodedIx['accounts'], k: number): void {
  if (data.length < n || accounts.length < k) throw new Error('short instruction');
}

function labelUnsafe(program: string, data: Uint8Array, accounts: DecodedIx['accounts']): { kind: string; detail?: Record<string, string> } {
  if (program === PROGRAMS.system) {
    need(data, 4, accounts, 0);
    const t = Buffer.from(data).readUInt32LE(0);
    if (t === 2) { need(data, 12, accounts, 2); return { kind: 'system.transfer', detail: { lamports: u64(data, 4).toString(), from: accounts[0]?.pubkey ?? '', to: accounts[1]?.pubkey ?? '' } }; }
    return { kind: `system.${t}` };
  }
  if (program === PROGRAMS.token || program === PROGRAMS.token2022) {
    need(data, 1, accounts, 0);
    const t = data[0]!;
    switch (t) {
      case 3: need(data, 9, accounts, 3); return { kind: 'token.transfer', detail: { amount: u64(data, 1).toString(), source: accounts[0]!.pubkey, dest: accounts[1]!.pubkey, authority: accounts[2]!.pubkey } };
      case 12: need(data, 10, accounts, 4); return { kind: 'token.transferChecked', detail: { amount: u64(data, 1).toString(), decimals: String(data[9]), source: accounts[0]!.pubkey, mint: accounts[1]!.pubkey, dest: accounts[2]!.pubkey, authority: accounts[3]!.pubkey } };
      case 4: return { kind: 'token.approve', detail: { delegate: accounts[1]?.pubkey ?? '' } };
      case 13: return { kind: 'token.approveChecked', detail: { delegate: accounts[2]?.pubkey ?? '' } };
      case 6: return { kind: 'token.setAuthority' };
      case 9: need(data, 1, accounts, 3); return { kind: 'token.closeAccount', detail: { account: accounts[0]!.pubkey, destination: accounts[1]!.pubkey, owner: accounts[2]!.pubkey } };
      case 17: need(data, 1, accounts, 1); return { kind: 'token.syncNative', detail: { account: accounts[0]!.pubkey } };
      case 8: return { kind: 'token.burn' };
      case 7: return { kind: 'token.mintTo' };
      default: return { kind: `token.${t}` };
    }
  }
  if (program === PROGRAMS.ata) return { kind: data.length === 0 || data[0] === 0 ? 'ata.create' : data[0] === 1 ? 'ata.createIdempotent' : `ata.${data[0]}`, detail: { funder: accounts[0]?.pubkey ?? '', ata: accounts[1]?.pubkey ?? '', owner: accounts[2]?.pubkey ?? '', mint: accounts[3]?.pubkey ?? '' } };
  if (program === PROGRAMS.computeBudget) return { kind: 'computeBudget' };
  if (program === PROGRAMS.memo) return { kind: 'memo' };
  if (program === PROGRAMS.jupiterV6) return { kind: 'jupiter.route' };
  if (program === PROGRAMS.jupiterLend) return { kind: 'jupiter.lend' };
  return { kind: 'unknown' };
}
