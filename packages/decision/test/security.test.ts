import { describe, expect, it } from 'vitest';
import { reconcileSecurity, type SecurityObservation } from '../src/index.js';
import { NOW, TOKEN_X, mintFacts } from './fixtures.js';

const prov = (m?: boolean, f?: boolean): SecurityObservation => ({ kind: 'security', mint: TOKEN_X, source: 'coingecko', endpoint: 'fx', fetchedAtMs: NOW, expiresAtMs: NOW + 1, coverage: 'full', mintAuthorityPresent: m, freezeAuthorityPresent: f } as SecurityObservation);

describe('security facts: on-chain state is authoritative and conflicts are explicit', () => {
  it('provider says none, chain says authorities exist (OPENAI PreStocks case): fail + explicit conflict', () => {
    const a = reconcileSecurity(mintFacts(TOKEN_X, 6, { mintAuthority: 'Auth1', freezeAuthority: 'Auth2' }), prov(false, false));
    expect(a.outcome).toBe('fail'); expect(a.conflicts.length).toBe(2); expect(a.detail).toMatch(/Sources disagree/); expect(a.facts.every((f) => f.source === 'on-chain' && f.state === 'present')).toBe(true);
  });
  it('provider says present, chain says none: chain wins, conflict still shown', () => {
    const a = reconcileSecurity(mintFacts(TOKEN_X, 6), prov(true, true));
    expect(a.outcome).toBe('pass'); expect(a.conflicts.length).toBe(2);
  });
  it('missing provider info is not proof of safety; verified chain state passes when clean', () => {
    expect(reconcileSecurity(mintFacts(TOKEN_X, 6), undefined).outcome).toBe('pass');
    const a = reconcileSecurity(undefined, prov(false, false));
    expect(a.outcome).toBe('unknown'); expect(a.detail).toMatch(/not proof of safety/);
    expect(reconcileSecurity(undefined, undefined).outcome).toBe('unknown');
    expect(reconcileSecurity(undefined, prov(undefined, undefined)).outcome).toBe('unknown');
  });
  it('provider-only authority present fails (cannot be dismissed without chain proof)', () => {
    expect(reconcileSecurity(undefined, prov(true, false)).outcome).toBe('fail');
  });
  it('canonical stablecoin authorities are disclosed and accepted', () => {
    const a = reconcileSecurity(mintFacts(TOKEN_X, 6, { freezeAuthority: 'Circle' }), prov(false, true), { canonical: true });
    expect(a.outcome).toBe('pass'); expect(a.detail).toMatch(/Issuer-controlled/);
  });
});
