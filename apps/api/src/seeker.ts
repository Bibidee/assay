// Read-only Seeker ecosystem indicators, resolved server-side (Workers have WebCrypto; React Native does not).
// IMPORTANT: these are ON-CHAIN indicators about a wallet address. They do NOT prove that the signing device is a physical Seeker
// (that needs Seed Vault / device attestation, which ASSAY does not claim). No staking, no rewards, no transactions.
import { getPrimarySkrDomain, resolveSkrDomain, normalizeSkrName } from '@solana-mobile/skr-domain';
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token';
import { address as addr, createSolanaRpc } from '@solana/kit';
import type { Env } from './env.js';
import { network, rpcUrl } from './env.js';
import { memo } from './services.js';
import { HttpError, isAddress } from './util.js';

export async function seekerInfo(env: Env, wallet: string) {
  if (!isAddress(wallet)) throw new HttpError(400, 'BAD_ADDRESS', 'Invalid address');
  const base = { address: wallet, basis: 'on-chain wallet indicators (mainnet); not a physical-device or Seed Vault verification' };
  if (network(env) !== 'mainnet') return { ...base, network: network(env), status: 'not-applicable', note: 'Seeker Genesis Token and .skr names exist on mainnet only.' };
  return memo(`seeker:${wallet}`, 600_000, async () => {
    const rpc = createSolanaRpc(rpcUrl(env) as any);
    const a = addr(wallet);
    const [sgt, dom] = await Promise.allSettled([getSeekerGenesisTokens(rpc as any, a), getPrimarySkrDomain(rpc as any, a)]);
    return {
      ...base, network: 'mainnet', status: sgt.status === 'fulfilled' || dom.status === 'fulfilled' ? 'ok' : 'unavailable', checkedAt: new Date().toISOString(),
      seekerGenesisToken: sgt.status === 'fulfilled' ? { held: sgt.value.length > 0, memberNumbers: sgt.value.map((t) => String(t.memberNumber)).slice(0, 5) } : { held: null, note: 'Could not be checked right now.' },
      primarySkrDomain: dom.status === 'fulfilled' ? dom.value : null,
      primarySkrDomainChecked: dom.status === 'fulfilled',
    };
  });
}

/** Resolve a .skr name with the official library. Mainnet only. The caller must show the address and bind it; ownership can change, so it is re-resolved at lock time. */
export async function resolveName(env: Env, raw: string) {
  const t = String(raw ?? '').trim().toLowerCase();
  if (!/^[a-z0-9-]{1,63}(\.skr)?$/.test(t)) return { status: 'invalid' as const, reason: 'Not a valid .skr name', name: t };
  if (network(env) !== 'mainnet') return { status: 'unsupported' as const, reason: '.skr names resolve on mainnet only; this devnet build needs a wallet address.', name: t };
  const name = `${normalizeSkrName(t)}.skr`;
  try {
    const rpc = createSolanaRpc(rpcUrl(env) as any);
    const d = await resolveSkrDomain(rpc as any, name);
    if (!d) return { status: 'unresolved' as const, reason: `${name} is not registered, has expired, or is not a .skr name.`, name };
    return { status: 'resolved' as const, name, address: String(d.owner), nameAccount: String(d.nameAccount), expiresAt: d.expiresAt == null ? null : String(d.expiresAt), resolvedAt: Date.now(), reason: '' };
  } catch { return { status: 'unavailable' as const, reason: 'The name could not be checked right now. Nothing was resolved.', name }; }
}
