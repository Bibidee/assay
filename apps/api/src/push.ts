import type { Env } from './env.js';
import { now } from './util.js';

export interface PushDeps { fetch: typeof fetch; token: () => Promise<string> }

/** Cached OAuth token for the FCM service account (RSA signing is the expensive part; reuse it for ~50 minutes per isolate). */
let cached: { exp: number; v: string } | null = null;
export async function fcmAccessToken(saJson: string): Promise<string> {
  if (cached && cached.exp > Date.now()) return cached.v;
  const sa = JSON.parse(saJson); const t = Math.floor(Date.now() / 1000);
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const head = b64({ alg: 'RS256', typ: 'JWT' }); const claim = b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 });
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${claim}`)));
  const jwt = `${head}.${claim}.${btoa(String.fromCharCode(...sig)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}`;
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}` });
  const j = (await r.json()) as any; if (!j.access_token) throw new Error('fcm token exchange failed');
  cached = { exp: Date.now() + 50 * 60_000, v: j.access_token };
  return j.access_token;
}

export const deepLink = (net: string, mint: string) => `${net === 'devnet' ? 'assay-judge' : 'assay'}://token/${mint}`;

/**
 * FCM HTTP v1 delivery with a redacted payload (no balances, no amounts). Idempotent per (alert, device): the delivery row is claimed
 * before sending, so a repeated cron run cannot notify twice. Permanently invalid tokens are revoked; transient errors release the claim once.
 */
export async function sendAlertPush(env: Env, deps: PushDeps, address: string, net: string, alertId: string, mint: string, kind: 'alert' | 'test' = 'alert') {
  if (!env.FCM_PROJECT_ID) return { sent: 0, skipped: 'FCM_NOT_CONFIGURED' as const };
  const devs = (await env.DB.prepare('SELECT id, fcm_token FROM devices WHERE address=? AND network=? AND revoked=0 AND consent=1').bind(address, net).all<{ id: string; fcm_token: string }>()).results;
  let sent = 0; const out: Record<string, string> = {};
  for (const d of devs) {
    const claim = await env.DB.prepare('INSERT OR IGNORE INTO push_log (alert_id,device_id,status,created_at) VALUES (?,?,?,?)').bind(alertId, d.id, 'sending', now()).run();
    if (!claim.meta.changes) { out[d.id] = 'duplicate'; continue; }
    let status = 'failed'; let detail = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await deps.fetch(`https://fcm.googleapis.com/v1/projects/${env.FCM_PROJECT_ID}/messages:send`, { method: 'POST', headers: { authorization: `Bearer ${await deps.token()}`, 'content-type': 'application/json' }, body: JSON.stringify({ message: { token: d.fcm_token, notification: kind === 'test' ? { title: 'ASSAY test notification', body: 'Push delivery works. This is a test, not a price alert.' } : { title: 'ASSAY alert', body: 'A watched asset crossed your threshold. Open to review.' }, data: { deeplink: deepLink(net, mint), alertId }, android: { priority: 'HIGH', collapse_key: alertId, notification: { tag: alertId, channel_id: 'alerts' } } } }) }).catch(() => null);
      if (r?.ok) { status = 'sent'; sent++; break; }
      const body = r ? ((await r.json().catch(() => ({}))) as any) : {}; detail = `${r?.status ?? 'network'} ${body?.error?.status ?? ''}`.trim();
      if (r && (r.status === 404 || body?.error?.status === 'UNREGISTERED' || body?.error?.status === 'INVALID_ARGUMENT')) { await env.DB.prepare('UPDATE devices SET revoked=1 WHERE id=?').bind(d.id).run(); status = 'revoked'; break; }
      if (r && r.status < 500 && r.status !== 429) break; // permanent provider error (auth, quota policy): do not hammer
    }
    await env.DB.prepare('UPDATE push_log SET status=?, detail=? WHERE alert_id=? AND device_id=?').bind(status, detail.slice(0, 80), alertId, d.id).run();
    out[d.id] = status;
  }
  return { sent, devices: out };
}
