import { evaluateCrossing, parseScaled, E18, type WatchRule } from '@assay/decision';
import type { Env } from './env.js';
import { network } from './env.js';
import type { Session } from './auth.js';
import { clients, usageRecorder } from './services.js';
import { fcmAccessToken, sendAlertPush } from './push.js';
import { HttpError, isAddress, now, reqStr, rid } from './util.js';

// Metrics the cron can evaluate from ONE batched CoinGecko token-price call (price, pool liquidity reserve, absolute 24h move). Metrics needing per-token calls are rejected rather than silently never firing.
const METRICS = ['price_usd', 'liquidity_usd', 'pct_move'];
const MAX_RULES_PER_USER = 25;

export async function createRule(env: Env, s: Session, b: any) {
  const mint = reqStr(b.mint, 'mint'); if (!isAddress(mint)) throw new HttpError(400, 'BAD_MINT', 'Invalid mint');
  const metric = reqStr(b.metric, 'metric'); if (!METRICS.includes(metric)) throw new HttpError(400, 'BAD_METRIC', 'Unsupported metric');
  const direction = b.direction === 'below' ? 'below' : 'above';
  const threshold = metric === 'pct_move' ? String(Math.trunc(Number(b.threshold))) : parseScaled(String(b.threshold)).toString();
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
  // Token refresh: the previous token of this wallet is revoked; the same token is never stored twice.
  if (typeof b.previousToken === 'string' && b.previousToken !== tok) await env.DB.prepare('UPDATE devices SET revoked=1, consent=0 WHERE network=? AND address=? AND fcm_token=?').bind(s.network, s.address, b.previousToken.slice(0, 400)).run();
  await env.DB.prepare('INSERT INTO devices (id,address,network,fcm_token,consent,created_at) VALUES (?,?,?,?,1,?) ON CONFLICT(network,fcm_token) DO UPDATE SET address=excluded.address, consent=1, revoked=0').bind(rid(), s.address, s.network, tok, now()).run();
  return { registered: true };
}
/** Revocation: stop all notifications for this token (consent withdrawn). */
export async function revokeDevice(env: Env, s: Session, b: any) {
  const tok = reqStr(b.fcmToken, 'fcmToken', 400);
  await env.DB.prepare('UPDATE devices SET revoked=1, consent=0 WHERE network=? AND address=? AND fcm_token=?').bind(s.network, s.address, tok).run();
  return { revoked: true };
}

/** Bounded Cron: only due rules, small resumable batches, one batched CoinGecko call per batch. Prices are the evaluable metric here; others reuse cached evidence. */
export async function runCron(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
  const u = usageRecorder(env, ctx); const c = clients(env, u.on); const t = now();
  const BATCH = 40;
  const due = (await env.DB.prepare('SELECT * FROM watch_rules WHERE enabled=1 AND network=? AND next_due_at<=? ORDER BY next_due_at LIMIT ?').bind(network(env), t, BATCH).all<any>()).results;
  if (!due.length) return { evaluated: 0 };
  const mints = [...new Set(due.map((r) => r.mint))];
  const pr = await c.cg.tokenPrices(mints);
  const { prices, liquidity } = pr;
  const byMint = new Map(prices.map((p) => [p.mint, p]));
  const liqByMint = new Map(liquidity.map((l) => [l.mint, l]));
  const stmts: D1PreparedStatement[] = []; let fired = 0;
  for (const r of due) {
    const p = byMint.get(r.mint);
    // Observed value per metric; missing provider data means no evaluation (never zero).
    const observed: bigint | undefined = !p ? undefined : r.metric === 'price_usd' ? BigInt(p.priceE18) : r.metric === 'liquidity_usd' ? (liqByMint.get(r.mint)?.reserveUsdE18 ? BigInt(liqByMint.get(r.mint)!.reserveUsdE18!) : undefined) : r.metric === 'pct_move' ? (p.change24hBps !== undefined ? BigInt(Math.abs(p.change24hBps)) : undefined) : undefined;
    if (observed === undefined) { stmts.push(env.DB.prepare('UPDATE watch_rules SET next_due_at=? WHERE id=?').bind(t + 15 * 60_000, r.id)); continue; } // missing data: no evaluation, never zero
    const rule: WatchRule = { id: r.id, network: r.network, mint: r.mint, metric: r.metric, direction: r.direction, threshold: r.threshold, cooldownMs: r.cooldown_ms, enabled: true };
    const { event, next } = evaluateCrossing(rule, { armed: !!r.armed, lastValue: r.last_value ?? undefined, lastFiredAtMs: r.last_fired_at ?? undefined }, observed, t);
    stmts.push(env.DB.prepare('UPDATE watch_rules SET last_value=?, armed=?, last_fired_at=?, next_due_at=? WHERE id=?').bind(next.lastValue ?? null, next.armed ? 1 : 0, next.lastFiredAtMs ?? null, t + 10 * 60_000, r.id));
    if (event) { fired++; stmts.push(env.DB.prepare('INSERT OR IGNORE INTO alert_events (id,rule_id,address,network,mint,value,prev_value,observed_at) VALUES (?,?,?,?,?,?,?,?)').bind(event.id, r.id, r.address, r.network, r.mint, event.value, event.prevValue, t)); ctx.waitUntil(env.FCM_SERVICE_ACCOUNT_JSON ? sendAlertPush(env, { fetch: (u, i) => fetch(u, i), token: () => fcmAccessToken(env.FCM_SERVICE_ACCOUNT_JSON!) }, r.address, r.network, event.id, r.mint).catch(() => {}) : Promise.resolve()); }
  }
  await env.DB.batch(stmts);
  // retention
  await env.DB.batch([env.DB.prepare('DELETE FROM auth_nonces WHERE expires_at<?').bind(t - 3600_000), env.DB.prepare('DELETE FROM market_observations WHERE expires_at<?').bind(t - 86_400_000), env.DB.prepare('DELETE FROM rate_limits WHERE window_start<?').bind(t - 3600_000), env.DB.prepare('DELETE FROM kv_cache WHERE expires_at<?').bind(t)]);
  u.flush();
  return { evaluated: due.length, fired, e18: E18.toString() };
}
