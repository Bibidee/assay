import { evaluateCrossing, parseScaled, E18, type WatchRule } from '@assay/decision';
import type { Env } from './env.js';
import { network } from './env.js';
import type { Session } from './auth.js';
import { clients, usageRecorder } from './services.js';
import { HttpError, isAddress, now, reqStr, rid } from './util.js';

const METRICS = ['price_usd']; // the cron evaluates price only; unsupported metrics are rejected rather than silently never firing
const MAX_RULES_PER_USER = 25;

export async function createRule(env: Env, s: Session, b: any) {
  const mint = reqStr(b.mint, 'mint'); if (!isAddress(mint)) throw new HttpError(400, 'BAD_MINT', 'Invalid mint');
  const metric = reqStr(b.metric, 'metric'); if (!METRICS.includes(metric)) throw new HttpError(400, 'BAD_METRIC', 'Unsupported metric');
  const direction = b.direction === 'below' ? 'below' : 'above';
  const threshold = metric === 'top10_holder_bps' || metric === 'pct_move' ? String(Math.trunc(Number(b.threshold))) : parseScaled(String(b.threshold)).toString();
  if (!/^-?\d+$/.test(threshold) || BigInt(threshold) <= 0n) throw new HttpError(400, 'BAD_THRESHOLD', 'Threshold must be positive');
  const n = await env.DB.prepare('SELECT COUNT(*) c FROM watch_rules WHERE address=? AND network=?').bind(s.address, s.network).first<{ c: number }>();
  if ((n?.c ?? 0) >= MAX_RULES_PER_USER) throw new HttpError(429, 'RULE_LIMIT', `Up to ${MAX_RULES_PER_USER} rules`);
  const id = rid(); const cooldown = Math.min(Math.max(Number(b.cooldownMs ?? 3_600_000), 600_000), 86_400_000);
  const r = await env.DB.prepare('INSERT OR IGNORE INTO watch_rules (id,address,network,mint,metric,direction,threshold,cooldown_ms,created_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(id, s.address, s.network, mint, metric, direction, threshold, cooldown, now()).run();
  if (!r.meta.changes) return { duplicate: true };
  return { id, mint, metric, direction, threshold, cooldownMs: cooldown };
}
export const listRules = async (env: Env, s: Session) => ({ rules: (await env.DB.prepare('SELECT id,mint,metric,direction,threshold,cooldown_ms,enabled,last_value,last_fired_at FROM watch_rules WHERE address=? AND network=? LIMIT 50').bind(s.address, s.network).all()).results });
export const inbox = async (env: Env, s: Session) => ({ alerts: (await env.DB.prepare('SELECT id,rule_id,mint,value,prev_value,observed_at,read FROM alert_events WHERE address=? AND network=? ORDER BY observed_at DESC LIMIT 50').bind(s.address, s.network).all()).results, note: 'Alerts are observed crossings, not guaranteed-instant. Tapping one opens a fresh review; nothing trades automatically.', attribution: 'Data provided by CoinGecko' });
export async function registerDevice(env: Env, s: Session, b: any) {
  const tok = reqStr(b.fcmToken, 'fcmToken', 400);
  if (b.consent !== true) throw new HttpError(400, 'CONSENT_REQUIRED', 'Notification consent required');
  await env.DB.prepare('INSERT INTO devices (id,address,network,fcm_token,consent,created_at) VALUES (?,?,?,?,1,?)').bind(rid(), s.address, s.network, tok, now()).run();
  return { registered: true };
}

/** Bounded Cron: only due rules, small resumable batches, one batched CoinGecko call per batch. Prices are the evaluable metric here; others reuse cached evidence. */
export async function runCron(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
  const u = usageRecorder(env, ctx); const c = clients(env, u.on); const t = now();
  const BATCH = 40;
  const due = (await env.DB.prepare('SELECT * FROM watch_rules WHERE enabled=1 AND network=? AND next_due_at<=? ORDER BY next_due_at LIMIT ?').bind(network(env), t, BATCH).all<any>()).results;
  if (!due.length) return { evaluated: 0 };
  const mints = [...new Set(due.map((r) => r.mint))];
  const { prices } = await c.cg.tokenPrices(mints);
  const byMint = new Map(prices.map((p) => [p.mint, p]));
  const stmts: D1PreparedStatement[] = []; let fired = 0;
  for (const r of due) {
    const p = byMint.get(r.mint);
    if (!p || r.metric !== 'price_usd') { stmts.push(env.DB.prepare('UPDATE watch_rules SET next_due_at=? WHERE id=?').bind(t + 15 * 60_000, r.id)); continue; } // missing data: no evaluation, never zero
    const rule: WatchRule = { id: r.id, network: r.network, mint: r.mint, metric: r.metric, direction: r.direction, threshold: r.threshold, cooldownMs: r.cooldown_ms, enabled: true };
    const { event, next } = evaluateCrossing(rule, { armed: !!r.armed, lastValue: r.last_value ?? undefined, lastFiredAtMs: r.last_fired_at ?? undefined }, BigInt(p.priceE18), t);
    stmts.push(env.DB.prepare('UPDATE watch_rules SET last_value=?, armed=?, last_fired_at=?, next_due_at=? WHERE id=?').bind(next.lastValue ?? null, next.armed ? 1 : 0, next.lastFiredAtMs ?? null, t + 10 * 60_000, r.id));
    if (event) { fired++; stmts.push(env.DB.prepare('INSERT OR IGNORE INTO alert_events (id,rule_id,address,network,mint,value,prev_value,observed_at) VALUES (?,?,?,?,?,?,?,?)').bind(event.id, r.id, r.address, r.network, r.mint, event.value, event.prevValue, t)); ctx.waitUntil(pushToDevices(env, r.address, r.network, r.mint).catch(() => {})); }
  }
  await env.DB.batch(stmts);
  // retention
  await env.DB.batch([env.DB.prepare('DELETE FROM auth_nonces WHERE expires_at<?').bind(t - 3600_000), env.DB.prepare('DELETE FROM market_observations WHERE expires_at<?').bind(t - 86_400_000), env.DB.prepare('DELETE FROM rate_limits WHERE window_start<?').bind(t - 3600_000)]);
  u.flush();
  return { evaluated: due.length, fired, e18: E18.toString() };
}

/** FCM HTTP v1 delivery with redacted payload (no balances). Active only when service-account credentials are configured. */
async function pushToDevices(env: Env, address: string, net: string, mint: string) {
  if (!env.FCM_PROJECT_ID || !env.FCM_SERVICE_ACCOUNT_JSON) return;
  const devs = (await env.DB.prepare('SELECT fcm_token FROM devices WHERE address=? AND network=? AND revoked=0 AND consent=1').bind(address, net).all<{ fcm_token: string }>()).results;
  if (!devs.length) return;
  const token = await fcmAccessToken(env.FCM_SERVICE_ACCOUNT_JSON);
  for (const d of devs) await fetch(`https://fcm.googleapis.com/v1/projects/${env.FCM_PROJECT_ID}/messages:send`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ message: { token: d.fcm_token, notification: { title: 'ASSAY alert', body: 'A watched asset crossed your threshold. Open to review.' }, data: { deeplink: `assay://inspect/${mint}` }, android: { priority: 'HIGH' } } }) });
}

async function fcmAccessToken(saJson: string): Promise<string> {
  const sa = JSON.parse(saJson); const t = Math.floor(Date.now() / 1000);
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const head = b64({ alg: 'RS256', typ: 'JWT' }); const claim = b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 });
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${claim}`)));
  const jwt = `${head}.${claim}.${btoa(String.fromCharCode(...sig)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}`;
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}` });
  return ((await r.json()) as any).access_token;
}
