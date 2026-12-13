import { describe, expect, it } from 'vitest';
import { formatSiws, signatureOf } from '../../apps/mobile/src/assay/siws';
import { parseSiws, siwsDiff } from '../../apps/api/src/auth';

const payload = { domain: 'assay-api.assay-seeker.workers.dev', statement: 'Sign in to ASSAY.', uri: 'https://assay-api.assay-seeker.workers.dev', version: '1', chainId: 'mainnet', nonce: 'abc123', issuedAt: '2026-12-13T10:00:00.000Z', expirationTime: '2026-12-13T10:05:00.000Z' };
const ADDR = '11111111111111111111111111111112';

describe('client SIWS text', () => {
  it('is exactly what the server parser and field comparison accept', () => {
    const parsed = parseSiws(formatSiws(payload, ADDR));
    expect(parsed).not.toBeNull();
    expect(siwsDiff(parsed, payload, ADDR)).toEqual([]);
  });
  it('server tolerates CRLF and a trailing newline from a wallet but still pins every field', () => {
    const t = formatSiws(payload, ADDR).replace(/\n/g, '\r\n') + '\r\n';
    expect(siwsDiff(parseSiws(t), payload, ADDR)).toEqual([]);
    expect(siwsDiff(parseSiws(formatSiws({ ...payload, nonce: 'other' }, ADDR)), payload, ADDR).map((d) => d.field)).toEqual(['nonce']);
  });
  it('accepts a bare or message-prefixed signature only', () => {
    const m = new Uint8Array(10);
    expect(signatureOf(new Uint8Array(64), m)?.length).toBe(64);
    expect(signatureOf(new Uint8Array(74), m)?.length).toBe(64);
    expect(signatureOf(new Uint8Array(30), m)).toBeNull();
  });
});
