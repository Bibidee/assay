import type { MintFacts, SecurityObservation } from './types.js';

/**
 * One normalized security statement per mint. Hierarchy: verified on-chain mint state is authoritative for mint/freeze authority;
 * the provider's observation is shown with its source and time, and any disagreement is reported explicitly. Missing provider
 * information is never proof of safety.
 */
export type AuthState = 'present' | 'none' | 'unknown';
export interface SecurityFact { name: 'mint authority' | 'freeze authority'; state: AuthState; source: 'on-chain' | 'provider' | 'none'; onChain: AuthState; provider: AuthState; conflict: boolean }
export interface SecurityAssessment { outcome: 'pass' | 'fail' | 'unknown'; detail: string; facts: SecurityFact[]; conflicts: string[]; onChainObservedAtMs?: number; providerObservedAtMs?: number }

const st = (v: boolean | undefined): AuthState => (v === undefined ? 'unknown' : v ? 'present' : 'none');
const chain = (v: string | null | undefined, have: boolean): AuthState => (!have ? 'unknown' : v ? 'present' : 'none');

export function reconcileSecurity(onchain: MintFacts | undefined, provider: SecurityObservation | undefined, opts: { canonical?: boolean } = {}): SecurityAssessment {
  const defs: [SecurityFact['name'], AuthState, AuthState][] = [
    ['mint authority', chain(onchain?.mintAuthority, !!onchain), st(provider?.mintAuthorityPresent)],
    ['freeze authority', chain(onchain?.freezeAuthority, !!onchain), st(provider?.freezeAuthorityPresent)],
  ];
  const facts: SecurityFact[] = defs.map(([name, on, pr]) => {
    const conflict = on !== 'unknown' && pr !== 'unknown' && on !== pr;
    const state = on !== 'unknown' ? on : pr;
    return { name, state, source: on !== 'unknown' ? 'on-chain' : pr !== 'unknown' ? 'provider' : 'none', onChain: on, provider: pr, conflict };
  });
  const conflicts = facts.filter((f) => f.conflict).map((f) => `${f.name}: on-chain state is "${f.onChain}" but CoinGecko reported "${f.provider}". The on-chain state is authoritative.`);
  const anyPresent = facts.some((f) => f.state === 'present');
  const allKnownNone = facts.every((f) => f.state === 'none');
  const everyOnChain = facts.every((f) => f.source === 'on-chain');
  const part = (f: SecurityFact) => `${f.name} ${f.state === 'unknown' ? 'unknown' : f.state === 'present' ? 'present' : 'none'} (${f.source === 'none' ? 'no source' : f.source === 'on-chain' ? 'verified on-chain' : 'CoinGecko-reported, not verified on-chain'})`;
  let outcome: SecurityAssessment['outcome'];
  let detail = facts.map(part).join('; ') + '.';
  if (anyPresent) {
    outcome = opts.canonical ? 'pass' : 'fail';
    if (opts.canonical) detail += ' Issuer-controlled stablecoin: disclosed, accepted for canonical mints.';
  } else if (allKnownNone && everyOnChain) outcome = 'pass';
  else { outcome = 'unknown'; detail += ' A provider "none" is not proof of safety; the on-chain mint was not verified.'; }
  if (conflicts.length) detail += ' Sources disagree — ' + conflicts.join(' ');
  return { outcome, detail, facts, conflicts, onChainObservedAtMs: onchain?.fetchedAtMs, providerObservedAtMs: provider?.fetchedAtMs };
}
