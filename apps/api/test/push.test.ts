import { describe, expect, it } from 'vitest';
import { makeDb } from './d1shim.js';
import { registerDevice, revokeDevice } from '../src/watch.js';
import { sendAlertPush, deepLink } from '../src/push.js';

const s: any = { address: 'Addr1', network: 'mainnet' };
const setup = () => { const { DB, raw } = makeDb(); return { env: { DB, FCM_PROJECT_ID: 'proj' } as any, raw }; };
const resp = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
const deps = (replies: Response[], calls: any[] = []) => ({ calls, fetch: (async (_u: string, i: any) => { calls.push(JSON.parse(i.body)); return replies.shift() ?? resp(200); }) as any, token: async () => 't' });

describe('push: registration, refresh, revocation', () => {
  it('requires consent; the same token is stored once; refresh revokes the previous token', async () => {
    const { env, raw } = setup();
    await expect(registerDevice(env, s, { fcmToken: 'tok1' })).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' });
    await registerDevice(env, s, { fcmToken: 'tok1', consent: true }); await registerDevice(env, s, { fcmToken: 'tok1', consent: true });
    expect(raw.prepare('SELECT COUNT(*) c FROM devices').get().c).toBe(1);
    await registerDevice(env, s, { fcmToken: 'tok2', previousToken: 'tok1', consent: true });
    expect(raw.prepare("SELECT fcm_token FROM devices WHERE revoked=0").all().map((r: any) => r.fcm_token)).toEqual(['tok2']);
    await revokeDevice(env, s, { fcmToken: 'tok2' });
    expect(raw.prepare("SELECT COUNT(*) c FROM devices WHERE revoked=0 AND consent=1").get().c).toBe(0);
  });
});

describe('push: delivery handling', () => {
  it('sends a redacted, deep-linked notification once; a repeat for the same alert is a duplicate', async () => {
    const { env } = setup(); await registerDevice(env, s, { fcmToken: 'tok1', consent: true });
    const d = deps([resp(200)]);
    const r1 = await sendAlertPush(env, d, s.address, 'mainnet', 'alert-1', 'MintX');
    expect(r1.sent).toBe(1);
    const m = d.calls[0].message; expect(m.data.deeplink).toBe('assay://token/MintX'); expect(JSON.stringify(m)).not.toMatch(/balance|amount|\$/i);
    const r2 = await sendAlertPush(env, d, s.address, 'mainnet', 'alert-1', 'MintX');
    expect(r2.sent).toBe(0); expect(d.calls.length).toBe(1);
  });
  it('an unregistered token is revoked and never used again', async () => {
    const { env, raw } = setup(); await registerDevice(env, s, { fcmToken: 'dead', consent: true });
    await sendAlertPush(env, deps([resp(404, { error: { status: 'UNREGISTERED' } })]), s.address, 'mainnet', 'a1', 'M');
    expect(raw.prepare("SELECT revoked FROM devices").get().revoked).toBe(1);
    const d = deps([]); expect((await sendAlertPush(env, d, s.address, 'mainnet', 'a2', 'M')).sent).toBe(0); expect(d.calls.length).toBe(0);
  });
  it('transient provider errors retry once; permanent auth errors do not hammer', async () => {
    const { env } = setup(); await registerDevice(env, s, { fcmToken: 't', consent: true });
    const a = deps([resp(503), resp(200)]); expect((await sendAlertPush(env, a, s.address, 'mainnet', 'a1', 'M')).sent).toBe(1); expect(a.calls.length).toBe(2);
    const b = deps([resp(401, { error: { status: 'UNAUTHENTICATED' } }), resp(200)]); expect((await sendAlertPush(env, b, s.address, 'mainnet', 'a2', 'M')).sent).toBe(0); expect(b.calls.length).toBe(1);
  });
  it('no consent or no FCM project means nothing is sent; judge builds link into their own scheme', async () => {
    const { env } = setup(); const d = deps([]);
    expect((await sendAlertPush({ ...env, FCM_PROJECT_ID: undefined }, d, s.address, 'mainnet', 'a', 'M')).skipped).toBe('FCM_NOT_CONFIGURED');
    expect((await sendAlertPush(env, d, s.address, 'mainnet', 'a', 'M')).sent).toBe(0);
    expect(deepLink('devnet', 'M')).toBe('assay-judge://token/M');
  });
});
