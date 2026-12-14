import { assetLinks, iconResponse } from './identity.js';
import type { Env } from './env.js';
import { flagOn, network } from './env.js';
import { authenticate, challenge, logout, rateLimit, refresh, verify, siwsChallenge, siwsVerify } from './auth.js';
import { clients, usageRecorder } from './services.js';
import { HttpError, body, isAddress, json, now, rid } from './util.js';
import * as market from './market.js';
import * as intel from './intel.js';
import { searchTokens } from './search.js'
import { sitePage } from './site.js';
import * as assets from './assets.js';
import { seekerInfo, resolveName } from './seeker.js';
import { quote as fxQuote } from './fx.js';
import * as wintel from './wallet-intel.js';
import * as groups from './groups.js';
import * as intents from './intents.js';
import * as requests from './requests.js';
import * as watch from './watch.js';
import * as earn from './earn.js';

const VERSION = '0.1.6';

function cors(env: Env, req: Request, res: Response): Response {
  const o = req.headers.get('origin'); const allowed = env.ALLOWED_WEB_ORIGINS.split(',').map((x) => x.trim()).filter(Boolean);
  const h = new Headers(res.headers);
  if (o && allowed.includes(o)) { h.set('access-control-allow-origin', o); h.set('vary', 'origin'); }
  h.set('x-content-type-options', 'nosniff');
  return new Response(res.body, { status: res.status, headers: h });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const requestId = rid(); const url = new URL(req.url); const t0 = now();
    if (req.method === 'OPTIONS') return cors(env, req, new Response(null, { status: 204, headers: { 'access-control-allow-methods': 'GET,POST,PATCH,DELETE', 'access-control-allow-headers': 'authorization,content-type,idempotency-key' } }));
    try {
      const res = await route(req, env, ctx, url);
      const out = cors(env, req, res); out.headers.set('x-request-id', requestId); return out;
    } catch (e) {
      if (e instanceof HttpError) return cors(env, req, json({ error: { code: e.code, message: e.message, requestId, safeNextAction: typeof e.next === 'string' ? e.next : null, detail: e.detail ?? (typeof e.next === 'object' ? e.next : undefined) } }, e.status, { 'x-request-id': requestId }));
      console.error(JSON.stringify({ requestId, path: url.pathname, err: String((e as Error)?.message ?? e).replace(/api-key=[^&\s"]+/gi, 'api-key=REDACTED').slice(0, 300), ms: now() - t0 }));
      return cors(env, req, json({ error: { code: 'INTERNAL', message: 'Something went wrong. No funds were moved by this request.', requestId } }, 500, { 'x-request-id': requestId }));
    }
  },
  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext) { ctx.waitUntil(watch.runCron(env, ctx).catch((e) => console.error('cron', String(e).slice(0, 200)))); },
};

async function route(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const p = url.pathname.replace(/\/+$/, ''); const m = req.method;
  const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
  if (m === 'GET' && p === '/.well-known/assetlinks.json') return new Response(JSON.stringify(assetLinks()), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
  if (m === 'GET') { const sp = sitePage(p); if (sp) return sp; }
  if (m === 'GET' && (p === '/icon.png' || p === '/favicon.ico')) return iconResponse();
  if (p === '/v1/health') {
    const day = new Date().toISOString().slice(0, 10);
    const usage = (await env.DB.prepare('SELECT provider,calls,errors FROM provider_usage WHERE day=?').bind(day).all()).results;
    return json({ ok: true, service: 'assay-api', version: VERSION, env: env.APP_ENV, network: network(env), flags: { swap: flagOn(env, 'SWAP'), pay: flagOn(env, 'PAY'), earn: flagOn(env, 'EARN'), rwa: flagOn(env, 'RWA') }, fcm: !!(env.FCM_PROJECT_ID && env.FCM_SERVICE_ACCOUNT_JSON), providerUsageToday: usage, time: new Date().toISOString() });
  }
  await rateLimit(env, `ip:${ip}`, 120); await rateLimit(env, 'global', 6000);
  const u = usageRecorder(env, ctx); const c = clients(env, u.on); ctx.waitUntil(Promise.resolve().then(() => {}));
  const done = (r: Response) => { u.flush(); return r; };

  // ---- public market reads ----
  if (m === 'GET' && p === '/v1/market/discover') return done(json(await market.discover(env, c, url.searchParams.get('kind') ?? 'trending', Math.min(Math.max(Number(url.searchParams.get('page') ?? 1), 1), 5))));
  if (m === 'GET' && p === '/v1/market/search') return done(json(await searchTokens(env, c, (url.searchParams.get('q') ?? '').trim())));
  if (m === 'GET' && p.startsWith('/v1/market/intel/')) return done(json(await intel.intel(env, c, p.split('/')[4]!)));
  if (m === 'GET' && p.startsWith('/v1/market/chart/')) return done(json(await intel.chart(env, c, p.split('/')[4]!, url.searchParams.get('range') ?? '24h')));
  if (m === 'GET' && p.startsWith('/v1/market/tokens/')) return done(json(await market.inspect(env, c, p.split('/')[4]!, url.searchParams.get('amount') ?? undefined)));
  if (m === 'GET' && p === '/v1/assets/meta') return done(json(await assets.assetMeta(env, c, (url.searchParams.get('mints') ?? '').split(',').map((x) => x.trim()).filter(Boolean))));
  if (m === 'GET' && p === '/v1/market/rwa') return done(json(await market.rwa(env, c)));
  if (m === 'GET' && p.startsWith('/v1/market/rwa/issuers/')) return done(json(await market.rwaIssuerSolana(env, c, decodeURIComponent(p.split('/')[5]!))));
  if (m === 'GET' && p === '/v1/fx/quote') return done(json(await fxQuote(env, c, url.searchParams.get('currency') ?? '', url.searchParams.get('amount') ?? '')));
  if (m === 'GET' && p === '/v1/seeker/resolve') return done(json(await resolveName(env, url.searchParams.get('name') ?? '')));
  if (m === 'GET' && p.startsWith('/v1/seeker/')) return done(json(await seekerInfo(env, p.split('/')[3]!)));
  if (m === 'GET' && p.startsWith('/v1/wallet/') && p.endsWith('/activity')) return done(json(await wintel.activity(env, c, p.split('/')[3]!, Math.min(Math.max(Number(url.searchParams.get('page') ?? 1) || 1, 1), 5))));
  if (m === 'GET' && p.startsWith('/v1/wallet/') && p.endsWith('/insights')) { const w: any = await market.wallet(env, c, p.split('/')[3]!); return done(json({ address: w.address, valuation: w.valuation, ...(await wintel.insights(env, c, w.holdings.map((h: any) => ({ mint: h.mint, valueUsd: h.valueUsd })), w.solValueUsd)) })); }
  if (m === 'GET' && p.startsWith('/v1/wallet/')) return done(json(await market.wallet(env, c, p.split('/')[3]!)));
  if (m === 'GET' && p === '/v1/earn/markets') return done(json(await earn.markets(env, c)));
  if (m === 'GET' && p === '/v1/earn/positions') { const a = url.searchParams.get('address') ?? ''; return done(json(await earn.positions(env, c, a))); }
  if (m === 'GET' && p.startsWith('/v1/pay/')) return json(await requests.publicRequest(env, p.split('/')[3]!));
  if (m === 'GET' && p.startsWith('/v1/receipts/')) return json(await requests.publicReceipt(env, p.split('/')[3]!));

  // ---- auth ----
  if (m === 'POST' && p === '/v1/auth/challenge') { const b = await body(req); await rateLimit(env, `ch:${ip}`, 20); return json(await challenge(env, b.address, url.host)); }
  if (m === 'POST' && p === '/v1/auth/siws-challenge') { await rateLimit(env, `ch:${ip}`, 20); return json(await siwsChallenge(env, url.host)); }
  if (m === 'POST' && p === '/v1/auth/siws-verify') return json(await siwsVerify(env, await body(req)));
  if (m === 'POST' && p === '/v1/auth/verify') return json(await verify(env, await body(req)));
  if (m === 'POST' && p === '/v1/auth/refresh') return json(await refresh(env, (await body(req)).refreshToken));
  const s = await authenticate(env, req);
  await rateLimit(env, `u:${s.address}`, 90);
  if (m === 'POST' && p === '/v1/auth/logout') { await logout(env, s); return json({ ok: true }); }

  // ---- private: policy / watch / devices ----
  if (m === 'GET' && p === '/v1/policies') return json({ policy: await intents.loadPolicy(env, s) });
  if (m === 'PATCH' && p === '/v1/policies') {
    const b = await body(req); const cur = await intents.loadPolicy(env, s);
    const next = { ...cur, ...pickPolicy(b) };
    const v = ((await env.DB.prepare('SELECT MAX(version) v FROM policies WHERE address=? AND network=?').bind(s.address, s.network).first<{ v: number }>())?.v ?? 0) + 1;
    await env.DB.prepare('INSERT INTO policies (address,network,version,body,created_at) VALUES (?,?,?,?,?)').bind(s.address, s.network, v, JSON.stringify(next), now()).run();
    return json({ version: v, policy: next, note: 'Soft policy only; hard chain-safety rules cannot be changed.' });
  }
  if (m === 'POST' && p === '/v1/groups') return json(await groups.createGroup(env, c, s, await body(req)));
  if (m === 'GET' && p.startsWith('/v1/groups/')) return json(await groups.getGroup(env, c, s, p.split('/')[3]!));
  if (m === 'POST' && p === '/v1/roundups') return json(await groups.recordRoundup(env, c, s, await body(req)));
  if (m === 'GET' && p === '/v1/roundups') return json(await groups.roundupSummary(env, s));
  if (m === 'POST' && p === '/v1/watch/rules') return json(await watch.createRule(env, c, s, await body(req)));
  if (m === 'GET' && p === '/v1/watch/rules') return json(await watch.listRules(env, s));
  if (m === 'DELETE' && p === '/v1/devices') return json(await watch.revokeDevice(env, s, await body(req)));
  if (m === 'POST' && p === '/v1/devices') return json(await watch.registerDevice(env, s, await body(req)));
  if (m === 'POST' && p === '/v1/alerts/test-push') { await rateLimit(env, `testpush:${s.address}`, 5, 3_600_000); return json(await watch.testPush(env, s)); }
  if (m === 'POST' && p === '/v1/alerts/read') return json(await watch.markRead(env, s));
  if (m === 'GET' && p === '/v1/alerts/inbox') return json(await watch.inbox(env, s));

  // ---- intents / transactions ----
  if (m === 'POST' && p === '/v1/intents') return done(json(await intents.createIntent(env, c, s, { ...(await body(req)), idempotencyKey: req.headers.get('idempotency-key') ?? undefined })));
  if (m === 'POST' && /^\/v1\/intents\/[^/]+\/prepare$/.test(p)) { const b = await body(req); return done(json(await intents.prepareIntent(env, c, s, p.split('/')[3]!, Array.isArray(b.acknowledged) ? b.acknowledged.filter((x: unknown) => typeof x === 'string').slice(0, 20) : [], typeof b.reviewedDigest === 'string' ? b.reviewedDigest : undefined)));
  }
  if (m === 'POST' && p === '/v1/transactions/submit') return done(json(await intents.submitSigned(env, c, s, await body(req, 24_000))));
  if (m === 'POST' && p === '/v1/transactions/report') return done(json(await intents.reportSignature(env, c, s, await body(req))));
  if (m === 'GET' && p === '/v1/activity') return done(json(await intents.activity(env, s)));
  if (m === 'GET' && p.startsWith('/v1/transactions/')) return done(json(await intents.statusOf(env, c, s, p.split('/')[3]!)));

  // ---- merchant requests ----
  if (m === 'POST' && p === '/v1/judge/test-request') return done(json(await requests.createJudgeTestRequest(env, c, s, await body(req))));
  if (m === 'POST' && p === '/v1/requests') return done(json(await requests.createRequest(env, c, s, await body(req))));
  if (m === 'GET' && /^\/v1\/requests\/[^/]+\/status$/.test(p)) return done(json(await requests.requestStatus(env, c, s, p.split('/')[3]!)));

  // ---- earn ----
  if (m === 'POST' && p === '/v1/earn/intents') return done(json(await earn.earnIntent(env, c, s, await body(req))));

  throw new HttpError(404, 'NOT_FOUND', 'Unknown endpoint');
}

function pickPolicy(b: any) {
  const o: Record<string, unknown> = {};
  const num = (k: string, lo: number, hi: number) => { if (typeof b[k] === 'number' && b[k] >= lo && b[k] <= hi) o[k] = Math.trunc(b[k]); };
  num('maxConversionPremiumBps', 0, 5000); num('slippageBps', 1, 1000); num('maxQuoteGapBps', 0, 5000); num('maxQuoteAgeMs', 5000, 120000); num('minPoolAgeSec', 0, 30 * 86400); num('maxTop10HolderBps', 1000, 10000);
  if (b.premiumMode === 'block' || b.premiumMode === 'review') o.premiumMode = b.premiumMode;
  for (const k of ['allowFreezeAuthority', 'allowMintAuthority']) if (typeof b[k] === 'boolean') o[k] = b[k];
  return o;
}
void isAddress;
