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

export async function createRule(env: Env, c: ReturnType<typeof clients>, s: Session, b: any) {
  const mint = reqStr(b.mint, 'mint'); if (!isAddress(mint)) throw new HttpError(400, 'BAD_MINT', 'Invalid mint');
  const metric = reqStr(b.metric, 'metric'); if (!METRICS.includes(metric)) throw new HttpError(400, 'BAD_METRIC', 'Unsupported metric');
  const direction = b.direction === 'below' ? 'below' : 'above';
  const threshold = metric === 'pct_move' ? String(Math.trunc(Number(b.threshold))) : parseScaled(String(b.threshold)).toString();
  if (!/^-?\d+$/.test(threshold) || BigInt(threshold) <= 0n) throw new HttpError(400, 'BAD_THRESHOLD', 'Threshold must be positive');
  // A rule that can never be evaluated is refused up front (an address that passes base58 validation but has no CoinGecko data would otherwise sit silent forever).
  const probe = await c.cg.tokenPrices([mint]).catch(() => null);
  if (!probe) throw new HttpError(503, 'PROVIDER_UNAVAILABLE', 'CoinGecko could not be reached to validate this token. Try again shortly; no rule was created.');
  if (!probe.prices.some((p) => p.mint === mint)) throw new HttpError(422, 'NO_PRICE_DATA', 'CoinGecko has no price data for this token address, so a rule could never be evaluated. Check the address.');
  const n = await env.DB.prepare('SELECT COUNT(*) c FROM watch_rules WHERE address=? AND network=?').bind(s.address, s.network).first<{ c: number }>();
  if ((n?.c ?? 0) >= MAX_RULES_PER_USER) throw new HttpError(429, 'RULE_LIMIT', `Up to ${MAX_RULES_PER_USER} rules`);
  const id = rid(); const cooldown = Math.min(Math.max(Number(b.cooldownMs ?? 3_600_000), 600_000), 86_400_000);
  const r = await env.DB.prepare('INSERT OR IGNORE INTO watch_rules (id,address,network,mint,metric,direction,threshold,cooldown_ms,created_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(id, s.address, s.network, mint, metric, direction, threshold, cooldown, now()).run();
  if (!r.meta.changes) return { duplicate: true };
  return { id, mint, metric, direction, threshold, cooldownMs: cooldown, currentValue: currentOf(metric, probe)?.toString() ?? null };
}
function currentOf(metric: string, pr: { prices: any[]; liquidity: any[] }): bigint | undefined {
  const p = pr.prices[0]; if (!p) return undefined;
  if (metric === 'price_usd') return BigInt(p.priceE18);
  if (metric === 'liquidity_usd') { const l = pr.liquidity[0]?.reserveUsdE18; return l ? BigInt(l) : undefined; }
  return p.change24hBps !== undefined ? BigInt(Math.abs(p.change24hBps)) : undefined;
}

export type RuleStatus = 'no-data' | 'awaiting-first-evaluation' | 'condition-already-met' | 'watching' | 'fired';
/** Pure, honest rule state from stored facts only. A crossing alert needs a previous observation on the other side, so a rule created while its condition already holds says so. */
export function ruleStatus(r: { direction: string; threshold: string; last_value: string | null; last_error: string | null; last_fired_at: number | null; armed: number }): RuleStatus {
  if (r.last_error) return 'no-data';
  if (r.last_value === null || r.last_value === undefined) return 'awaiting-first-evaluation';
  const v = BigInt(r.last_value), t = BigInt(r.threshold);
  const met = r.direction === 'above' ? v >= t : v <= t;
  if (met && !r.armed && r.last_fired_at) return 'fired';
  return met ? 'condition-already-met' : 'watching';
}
const STATUS_TEXT: Record<RuleStatus, string> = {
  'no-data': 'CoinGecko returned no value for this rule at the last check, so it cannot fire until data returns.',
  'awaiting-first-evaluation': 'Not evaluated yet. The scheduled check runs every few minutes.',
  'condition-already-met': 'The condition is already true. An alert needs a new crossing: the value must leave the threshold and cross it again.',
  watching: 'Watching. An alert is sent when the value crosses the threshold.',
  fired: 'The threshold was crossed and an alert was created. It re-arms when the value moves back.',
};
const STATUS_LABEL: Record<RuleStatus, string> = { 'no-data': 'Temporarily unavailable', 'awaiting-first-evaluation': 'Awaiting first observation', 'condition-already-met': 'Active (condition already met)', watching: 'Active', fired: 'Triggered' };
export const listRules = async (env: Env, s: Session) => {
  const rows = (await env.DB.prepare('SELECT id,mint,metric,direction,threshold,cooldown_ms,enabled,armed,last_value,last_fired_at,last_evaluated_at,last_error FROM watch_rules WHERE address=? AND network=? LIMIT 50').bind(s.address, s.network).all<any>()).results;
  const cron = await env.DB.prepare("SELECT v FROM kv_cache WHERE k='cron:last'").first<{ v: string }>();
  const dev = await env.DB.prepare('SELECT COUNT(*) c FROM devices WHERE address=? AND network=? AND revoked=0 AND consent=1').bind(s.address, s.network).first<{ c: number }>();
  // Rules on the same mint and metric always show the same, most recent observation (and when it was made).
  const latest = new Map<string, { v: string; at: number }>();
  for (const r of rows) { if (r.last_value == null || r.last_evaluated_at == null) continue; const k = r.mint + '|' + r.metric; const cur = latest.get(k); if (!cur || r.last_evaluated_at > cur.at) latest.set(k, { v: r.last_value, at: r.last_evaluated_at }); }
  return { rules: rows.map((r) => { const status = ruleStatus(r); const l = latest.get(r.mint + '|' + r.metric); return { ...r, status, statusLabel: STATUS_LABEL[status], statusText: STATUS_TEXT[status], latestValue: l?.v ?? null, latestAt: l?.at ?? null, lastEvaluatedAt: r.last_evaluated_at ?? null, lastError: r.last_error ?? null }; }), cron: cron ? JSON.parse(cron.v) : null, pushDevices: dev?.c ?? 0, scheduleMinutes: network(env) === 'mainnet' ? 10 : 15 };
};
export const inbox = async (env: Env, s: Session) => ({ alerts: (await env.DB.prepare('SELECT id,rule_id,mint,value,prev_value,observed_at,read,(SELECT group_concat(status) FROM push_log WHERE alert_id=alert_events.id) AS push,(SELECT metric FROM watch_rules WHERE id=alert_events.rule_id) AS metric FROM alert_events WHERE address=? AND network=? ORDER BY observed_at DESC LIMIT 50').bind(s.address, s.network).all()).results, note: 'Alerts are observed crossings, not guaranteed-instant. Tapping one opens a fresh review; nothing trades automatically.', attribution: 'Data provided by CoinGecko' });
/** Opening the inbox marks this wallet's alerts as read, so the Home badge counts only new ones. */
export const markRead = async (env: Env, s: Session) => { const r = await env.DB.prepare('UPDATE alert_events SET read=1 WHERE address=? AND network=? AND read=0').bind(s.address, s.network).run(); return { marked: r.meta.changes ?? 0 }; };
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
  const t0 = now();
  try { const r = await runCronInner(env, ctx); await env.DB.prepare("INSERT INTO kv_cache (k,v,expires_at) VALUES ('cron:last',?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, expires_at=excluded.expires_at").bind(JSON.stringify({ at: t0, evaluated: (r as any).evaluated ?? 0, fired: (r as any).fired ?? 0, error: null }), t0 + 7 * 86_400_000).run(); return r; }
  catch (e) { try { await env.DB.prepare("INSERT INTO kv_cache (k,v,expires_at) VALUES ('cron:last',?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, expires_at=excluded.expires_at").bind(JSON.stringify({ at: t0, evaluated: 0, fired: 0, error: String((e as any)?.message ?? e).slice(0, 160) }), t0 + 7 * 86_400_000).run(); } catch { /* keep original error */ } throw e; }
}
export interface CronDeps { tokenPrices(mints: string[]): Promise<{ prices: any[]; liquidity: any[] }>; push(alertId: string, address: string, network: string, mint: string): Promise<unknown>; now?: () => number }

async function runCronInner(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
  const u = usageRecorder(env, ctx); const c = clients(env, u.on);
  const push = (alertId: string, address: string, net: string, mint: string) => env.FCM_SERVICE_ACCOUNT_JSON ? sendAlertPush(env, { fetch: (x, i) => fetch(x, i), token: () => fcmAccessToken(env.FCM_SERVICE_ACCOUNT_JSON!) }, address, net, alertId, mint) : Promise.resolve();
  const r = await runCronWith(env, ctx, { tokenPrices: (m) => c.cg.tokenPrices(m), push });
  u.flush();
  return r;
}

/**
 * Evaluates due rules. Every rule on a mint that is due is evaluated together from the SAME observation (so rules on one token never disagree about the
 * latest value), crossing alerts are written first, and only then is each push attempted for exactly the alerts that were created.
 */
export async function runCronWith(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }, deps: CronDeps) {
  const t = (deps.now ?? now)();
  const BATCH = 40;
  const dueRows = (await env.DB.prepare('SELECT * FROM watch_rules WHERE enabled=1 AND network=? AND next_due_at<=? ORDER BY next_due_at LIMIT ?').bind(network(env), t, BATCH).all<any>()).results;
  if (!dueRows.length) return { evaluated: 0 };
  const mints = [...new Set(dueRows.map((r) => r.mint))];
  const ids = new Set(dueRows.map((r) => r.id));
  const siblings = (await env.DB.prepare(`SELECT * FROM watch_rules WHERE enabled=1 AND network=? AND mint IN (${mints.map(() => '?').join(',')}) LIMIT 100`).bind(network(env), ...mints).all<any>()).results.filter((r) => !ids.has(r.id));
  const due = [...dueRows, ...siblings];
  const pr = await deps.tokenPrices(mints);
  const { prices, liquidity } = pr;
  const byMint = new Map(prices.map((p) => [p.mint, p]));
  const liqByMint = new Map(liquidity.map((l) => [l.mint, l]));
  const stmts: D1PreparedStatement[] = []; const pushes: Array<{ id: string; address: string; network: string; mint: string }> = [];
  for (const r of due) {
    const p = byMint.get(r.mint);
    // Observed value per metric; missing provider data means no evaluation (never zero).
    const observed: bigint | undefined = !p ? undefined : r.metric === 'price_usd' ? BigInt(p.priceE18) : r.metric === 'liquidity_usd' ? (liqByMint.get(r.mint)?.reserveUsdE18 ? BigInt(liqByMint.get(r.mint)!.reserveUsdE18!) : undefined) : r.metric === 'pct_move' ? (p.change24hBps !== undefined ? BigInt(Math.abs(p.change24hBps)) : undefined) : undefined;
    if (observed === undefined) { stmts.push(env.DB.prepare('UPDATE watch_rules SET next_due_at=?, last_evaluated_at=?, last_error=? WHERE id=?').bind(t + 15 * 60_000, t, 'NO_DATA: CoinGecko returned no value for this metric', r.id)); continue; }
    const rule: WatchRule = { id: r.id, network: r.network, mint: r.mint, metric: r.metric, direction: r.direction, threshold: r.threshold, cooldownMs: r.cooldown_ms, enabled: true };
    const { event, next } = evaluateCrossing(rule, { armed: !!r.armed, lastValue: r.last_value ?? undefined, lastFiredAtMs: r.last_fired_at ?? undefined }, observed, t);
    stmts.push(env.DB.prepare('UPDATE watch_rules SET last_value=?, armed=?, last_fired_at=?, next_due_at=?, last_evaluated_at=?, last_error=NULL WHERE id=?').bind(next.lastValue ?? null, next.armed ? 1 : 0, next.lastFiredAtMs ?? null, t + 10 * 60_000, t, r.id));
    if (event) { stmts.push(env.DB.prepare('INSERT OR IGNORE INTO alert_events (id,rule_id,address,network,mint,value,prev_value,observed_at) VALUES (?,?,?,?,?,?,?,?)').bind(event.id, r.id, r.address, r.network, r.mint, event.value, event.prevValue, t)); pushes.push({ id: event.id, address: r.address, network: r.network, mint: r.mint }); }
  }
  await env.DB.batch(stmts);
  // Push only after the alert rows are committed; one attempt per created alert, each outcome recorded by the push pipeline (push_log).
  for (const a of pushes) ctx.waitUntil(deps.push(a.id, a.address, a.network, a.mint).catch(() => {}));
  await env.DB.batch([env.DB.prepare('DELETE FROM auth_nonces WHERE expires_at<?').bind(t - 3600_000), env.DB.prepare('DELETE FROM market_observations WHERE expires_at<?').bind(t - 86_400_000), env.DB.prepare('DELETE FROM rate_limits WHERE window_start<?').bind(t - 3600_000), env.DB.prepare('DELETE FROM kv_cache WHERE expires_at<?').bind(t)]);
  return { evaluated: due.length, fired: pushes.length };
}

/** Delivery check, separate from rule evaluation: sends a clearly labelled TEST notification to this wallet's registered devices and reports FCM's own answer per device. Not a price alert. */
/** Human-readable delivery summary; per-device detail stays in `result` for Diagnostics. Only active registrations are ever counted as devices. */
export function summarizeDelivery(res: Record<string, string>) {
  const v = Object.values(res);
  const n = (k: string) => v.filter((x) => x === k).length;
  const summary = { delivered: n('sent'), deactivated: n('revoked'), failed: n('failed'), duplicate: n('duplicate') };
  const parts: string[] = [];
  if (summary.delivered) parts.push(`Delivered to ${summary.delivered} device${summary.delivered === 1 ? '' : 's'}.`);
  if (summary.deactivated) parts.push(`${summary.deactivated} registration${summary.deactivated === 1 ? ' was' : 's were'} no longer valid and ${summary.deactivated === 1 ? 'was' : 'were'} deactivated.`);
  if (summary.failed) parts.push(`${summary.failed} delivery attempt${summary.failed === 1 ? '' : 's'} failed; try again shortly.`);
  if (summary.duplicate) parts.push('A delivery for this message was already in progress.');
  if (!v.length) parts.push('No active device registration was found for this wallet. Turn on push alerts first.');
  return { summary, message: parts.join(' ') };
}
export async function testPush(env: Env, s: Session) {
  if (!env.FCM_PROJECT_ID || !env.FCM_SERVICE_ACCOUNT_JSON) return { sent: 0, devices: 0, result: 'FCM_NOT_CONFIGURED' };
  const id = `test-${rid()}`;
  const r = await sendAlertPush(env, { fetch: (u, i) => fetch(u, i), token: () => fcmAccessToken(env.FCM_SERVICE_ACCOUNT_JSON!) }, s.address, s.network, id, 'SOL', 'test');
  const res = ((r as any).devices ?? {}) as Record<string, string>;
  return { sent: r.sent, devices: Object.keys(res).length, result: res, ...summarizeDelivery(res), note: 'This was a test message, not a market alert.' };
}
