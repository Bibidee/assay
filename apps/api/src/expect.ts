import { AddressLookupTableAccount, PublicKey, VersionedMessage } from '@solana/web3.js';
import type { Rpc } from '@assay/adapters';
import { coreDigest, decodeMessage, type Expectations, type DecodedMessage } from '@assay/transactions';

/** Expectations hold bigints; persisted as strings so the same rules can be re-applied to a wallet-modified message at submit time. */
export function packExp(e: Expectations): string {
  return JSON.stringify(e, (_, v) => (typeof v === 'bigint' ? { $big: v.toString() } : v));
}
export function unpackExp(j: string): Expectations {
  return JSON.parse(j, (_, v) => (v && typeof v === 'object' && '$big' in v ? BigInt(v.$big) : v)) as Expectations;
}

/** Resolve the address lookup tables a v0 message references from chain state (never from the client). */
export async function tablesOf(rpc: Rpc, messageBytes: Uint8Array): Promise<AddressLookupTableAccount[]> {
  const m = VersionedMessage.deserialize(messageBytes);
  const keys = m.addressTableLookups.map((l) => l.accountKey.toBase58());
  if (!keys.length) return [];
  const r = await rpc.call<{ value: Array<{ data: [string, string] } | null> }>('getMultipleAccounts', [keys, { encoding: 'base64', commitment: 'confirmed' }]);
  return r.value.map((a, i) => {
    if (!a) throw new Error(`lookup table ${keys[i]} not found`);
    const data = Uint8Array.from(atob(a.data[0]), (x) => x.charCodeAt(0));
    return new AddressLookupTableAccount({ key: new PublicKey(keys[i]!), state: AddressLookupTableAccount.deserialize(data) });
  });
}

export const anchors = (bytes: Uint8Array, tables: AddressLookupTableAccount[] = []): { decoded: DecodedMessage; core: string } => { const decoded = decodeMessage(bytes, tables); return { decoded, core: coreDigest(decoded) }; };
