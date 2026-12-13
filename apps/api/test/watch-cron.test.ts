import { describe, expect, it } from 'vitest';
import { makeDb } from './d1shim.js';
import { listRules, runCronWith } from '../src/watch.js';

const SOL = 'So11111111111111111111111111111111111111112';
const ADDR = '4Nd1mYQq3PgGk8bLwTz2VxHcRu7JsE9fAoKtDiXnB5Wc';
const E = 10n ** 18n;
const price = (usd: string) => ({ prices: [{ mint: SOL, priceE18: (BigInt(Math.round(Number(usd) * 1e6)) * (E / 1_000_000n)).toString() }], liquidity: [] });

const setup = () => {
  const { DB, raw } = makeDb(); const env = { DB, NETWORK: 'mainnet' } as any;
  const rule = (id: string, dir: string, thr: string, created: number, nextDue: number) => raw.prepare("INSERT INTO watch_rules (id,address,network,mint,metric,direction,threshold,cooldown_ms,created_at,next_due_at) VALUES (?,?,?,?,?,?,?,?,?,?)").run(id, ADDR, 'mainnet', SOL, 'price_usd', dir, (BigInt(thr) * E).toString(), 600_000, created, nextDue);
  return { env, raw, rule };
};
const ctx = () => { const ps: Promise<unknown>[] = []; return { ctx: { waitUntil: (p: Promise<unknown>) => { ps.push(p); } }, done: () => Promise.all(ps) }; };

describe('scheduled market-event dispatch (controlled fixtures, not live market events)', () => {
  it('a real crossing creates one inbox alert, then pushes exactly once after the row exists; no duplicate on the next run', async () => {
    const { env, raw, rule } = setup(); rule('r1', 'below', '58', 1, 0);
    const pushes: string[] = []; const c = ctx(); let t = 1_000_000;
    const push = async (id: string) => { pushes.push(id); expect(raw.prepare('SELECT COUNT(*) n FROM alert_events WHERE id=?').get(id).n).toBe(1); };
    await runCronWith(env, c.ctx, { tokenPrices: async () => price('58.216706'), push, now: () => t });          // first observation above the line
    expect(raw.prepare('SELECT COUNT(*) n FROM alert_events').get().n).toBe(0);
    t += 15 * 60_000; await runCronWith(env, c.ctx, { tokenPrices: async () => price('57.92427'), push, now: () => t }); // crosses below 58
    await c.done();
    expect(raw.prepare('SELECT COUNT(*) n FROM alert_events').get().n).toBe(1); expect(pushes).toHaveLength(1);
    t += 15 * 60_000; await runCronWith(env, c.ctx, { tokenPrices: async () => price('57.5'), push, now: () => t }); // still below: no second alert
    await c.done(); expect(raw.prepare('SELECT COUNT(*) n FROM alert_events').get().n).toBe(1); expect(pushes).toHaveLength(1);
  });
  it('two rules on one token share one observation and always show the same latest value and time', async () => {
    const { env, raw, rule } = setup(); rule('a', 'below', '58', 1, 0); rule('b', 'above', '60', 2, 10 ** 15); // b is not due itself
    const c = ctx();
    await runCronWith(env, c.ctx, { tokenPrices: async () => price('58.5'), push: async () => {}, now: () => 5_000_000 });
    const rows = raw.prepare('SELECT id,last_value,last_evaluated_at FROM watch_rules ORDER BY id').all();
    expect(rows[0].last_value).toBe(rows[1].last_value); expect(rows[0].last_evaluated_at).toBe(rows[1].last_evaluated_at);
    const l = await listRules(env, { address: ADDR, network: 'mainnet' } as any);
    expect(new Set(l.rules.map((r: any) => r.latestValue)).size).toBe(1);
    expect(l.rules.map((r: any) => r.statusLabel)).toEqual(['Active', 'Active']);
  });
  it('missing provider data is shown as unavailable and never fires', async () => {
    const { env, raw, rule } = setup(); rule('x', 'below', '58', 1, 0); const c = ctx();
    await runCronWith(env, c.ctx, { tokenPrices: async () => ({ prices: [], liquidity: [] }), push: async () => { throw new Error('must not push'); }, now: () => 9_000_000 });
    const l = await listRules(env, { address: ADDR, network: 'mainnet' } as any);
    expect(l.rules[0].statusLabel).toBe('Temporarily unavailable'); expect(raw.prepare('SELECT COUNT(*) n FROM alert_events').get().n).toBe(0);
  });
});
