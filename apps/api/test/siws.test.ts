import { generateKeyPairSync, sign } from 'node:crypto';
import bs58 from 'bs58';
import { describe, expect, it } from 'vitest';
import { makeDb } from './d1shim.js';
import { parseSiws, siwsChallenge, siwsVerify } from '../src/auth.js';

const mkEnv = () => { const { DB, raw } = makeDb(); return { __raw: raw, DB, APP_ENV: 'judge', NETWORK: 'devnet', SESSION_SIGNING_SECRET: 'test-secret-test-secret-test-secret' } as any; };
const wallet = () => { const { publicKey, privateKey } = generateKeyPairSync('ed25519'); const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32); return { address: bs58.encode(raw), sign: (m: Uint8Array) => Buffer.from(sign(null, Buffer.from(m), privateKey)).toString('base64') }; };
/** The Sign In With Solana message layout every compliant wallet produces from the payload. */
const siwsText = (p: any, address: string) => `${p.domain} wants you to sign in with your Solana account:\n${address}\n\n${p.statement}\n\nURI: ${p.uri}\nVersion: ${p.version}\nChain ID: ${p.chainId}\nNonce: ${p.nonce}\nIssued At: ${p.issuedAt}\nExpiration Time: ${p.expirationTime}`;
const b64 = (t: string) => Buffer.from(t).toString('base64');
const DOMAIN = 'assay-api-judge.assay-seeker.workers.dev';

describe('combined authorize + sign-in (SIWS)', () => {
  it('accepts a wallet-signed SIWS message exactly once and issues a session', async () => {
    const env = mkEnv(); const w = wallet(); const { payload } = await siwsChallenge(env, DOMAIN);
    const text = siwsText(payload, w.address);
    const s = await siwsVerify(env, { address: w.address, nonce: payload.nonce, signedMessage: b64(text), signature: w.sign(new TextEncoder().encode(text)) });
    expect(s.address).toBe(w.address); expect(s.network).toBe('devnet'); expect(s.accessToken).toBeTruthy();
    await expect(siwsVerify(env, { address: w.address, nonce: payload.nonce, signedMessage: b64(text), signature: w.sign(new TextEncoder().encode(text)) })).rejects.toMatchObject({ code: 'NONCE_REUSED' });
  });
  it('rejects a wrong domain, wrong nonce, wrong chain, another address, a forged signature and an unknown nonce', async () => {
    const env = mkEnv(); const w = wallet(); const other = wallet();
    const attempt = async (mutate: (p: any) => any, addr = w.address, signer = w) => { const { payload } = await siwsChallenge(env, DOMAIN); const p = mutate({ ...payload }); const text = siwsText(p, addr); return siwsVerify(env, { address: addr, nonce: payload.nonce, signedMessage: b64(text), signature: signer.sign(new TextEncoder().encode(text)) }); };
    await expect(attempt((p) => ({ ...p, domain: 'evil.example' }))).rejects.toMatchObject({ code: 'SIWS_MISMATCH' });
    await expect(attempt((p) => ({ ...p, chainId: 'mainnet' }))).rejects.toMatchObject({ code: 'SIWS_MISMATCH' });
    await expect(attempt((p) => ({ ...p, statement: 'Send all my funds' }))).rejects.toMatchObject({ code: 'SIWS_MISMATCH' });
    await expect(attempt((p) => ({ ...p, nonce: 'ffffffffffffffffffffffffffffffff' }))).rejects.toMatchObject({ code: 'SIWS_MISMATCH' });
    await expect(attempt((p) => p, w.address, other)).rejects.toMatchObject({ code: 'BAD_SIGNATURE' }); // signed by a different key
    const { payload } = await siwsChallenge(env, DOMAIN); const t = siwsText(payload, w.address);
    await expect(siwsVerify(env, { address: w.address, nonce: 'deadbeef', signedMessage: b64(t), signature: w.sign(new TextEncoder().encode(t)) })).rejects.toMatchObject({ code: 'BAD_CHALLENGE' });
  });
  it('an expired challenge is refused, and a legacy address-bound nonce cannot be used through the SIWS path (or vice versa)', async () => {
    const env = mkEnv(); const w = wallet(); const { payload } = await siwsChallenge(env, DOMAIN);
    const text = siwsText(payload, w.address);
    const { challenge, verify } = await import('../src/auth.js');
    const legacy = await challenge(env, w.address, DOMAIN);
    await expect(siwsVerify(env, { address: w.address, nonce: legacy.nonce, signedMessage: b64(text), signature: w.sign(new TextEncoder().encode(text)) })).rejects.toMatchObject({ code: 'BAD_CHALLENGE' });
    await expect(verify(env, { address: w.address, nonce: payload.nonce, signature: w.sign(new TextEncoder().encode(legacy.message)) })).rejects.toMatchObject({ code: 'BAD_CHALLENGE' });
  });
  it('an expired challenge is refused', async () => {
    const { DB, raw } = makeDb(); const env: any = { DB, APP_ENV: 'judge', NETWORK: 'devnet', SESSION_SIGNING_SECRET: 'x'.repeat(32) }; const w = wallet();
    const { payload } = await siwsChallenge(env, DOMAIN); raw.prepare('UPDATE auth_nonces SET expires_at=1').run();
    const text = siwsText(payload, w.address);
    await expect(siwsVerify(env, { address: w.address, nonce: payload.nonce, signedMessage: b64(text), signature: w.sign(new TextEncoder().encode(text)) })).rejects.toMatchObject({ code: 'CHALLENGE_EXPIRED' });
  });
  it('parseSiws only accepts the SIWS layout', () => {
    expect(parseSiws('hello')).toBeNull();
    const w = wallet(); expect(parseSiws(siwsText({ domain: 'a.b', statement: 's', uri: 'https://a.b', version: '1', chainId: 'devnet', nonce: 'n', issuedAt: 'i', expirationTime: 'e' }, w.address))?.address).toBe(w.address);
  });
  it('tolerates only the three legitimate wallet re-serialisations (URI slash, timestamp precision, CAIP-2 chain prefix) and records field diagnostics on a mismatch', async () => {
    const env = mkEnv(); const w = wallet();
    const attempt = async (mutate: (p: any) => any) => { const { payload } = await siwsChallenge(env, DOMAIN); const p = mutate(payload); const text = siwsText(p, w.address); return siwsVerify(env, { address: w.address, nonce: payload.nonce, signedMessage: b64(text), signature: w.sign(new TextEncoder().encode(text)) }); };
    await expect(attempt((p) => ({ ...p, uri: p.uri + '/' }))).resolves.toBeTruthy();
    await expect(attempt((p) => ({ ...p, issuedAt: p.issuedAt.replace(/\.\d+Z$/, 'Z'), expirationTime: p.expirationTime.replace(/\.\d+Z$/, 'Z') }))).resolves.toBeTruthy();
    await expect(attempt((p) => ({ ...p, chainId: 'solana:' + p.chainId }))).resolves.toBeTruthy();
    // never tolerated
    await expect(attempt((p) => ({ ...p, chainId: 'solana:mainnet' }))).rejects.toMatchObject({ code: 'SIWS_MISMATCH' });
    await expect(attempt((p) => ({ ...p, issuedAt: new Date(Date.parse(p.issuedAt) + 60_000).toISOString() }))).rejects.toMatchObject({ code: 'SIWS_MISMATCH', detail: { fields: ['issuedAt'] } });
    await expect(attempt((p) => ({ ...p, uri: 'https://evil.example' }))).rejects.toMatchObject({ code: 'SIWS_MISMATCH' });
    expect(env.__raw.prepare("SELECT count(*) c FROM exceptions WHERE reason='SIWS_MISMATCH'").get().c).toBeGreaterThanOrEqual(3);
  });
});
