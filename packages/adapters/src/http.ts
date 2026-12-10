export type FetchLike = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; text(): Promise<string>; headers: { get(k: string): string | null } }>;

export class UpstreamError extends Error {
  constructor(public provider: string, public status: number, message: string, public retryAfterMs?: number) {
    super(`${provider} ${status}: ${message}`);
  }
}

export interface CallMeta { provider: string; endpoint: string; status: number; fetchedAtMs: number; latencyMs: number; attempt: number }

export interface HttpOptions {
  provider: string;
  fetch: FetchLike;
  now: () => number;
  timeoutMs?: number;
  maxRetries?: number;
  onCall?: (m: CallMeta) => void;
  sleep?: (ms: number) => Promise<void>;
}

/** GET/POST JSON with timeout, bounded retry on 429/5xx with backoff (honors Retry-After). Never retries POSTs unless flagged idempotent. */
export async function requestJson<T>(o: HttpOptions, url: string, init: { method?: string; headers?: Record<string, string>; body?: unknown; idempotent?: boolean } = {}, endpointLabel = url): Promise<{ data: T; meta: CallMeta }> {
  const method = init.method ?? 'GET';
  const retries = method === 'GET' || init.idempotent ? (o.maxRetries ?? 2) : 0;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const started = o.now();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? 15_000);
    try {
      const res = await o.fetch(url, { method, headers: { accept: 'application/json', ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}), ...init.headers }, body: init.body !== undefined ? JSON.stringify(init.body) : undefined, signal: ctl.signal });
      const text = await res.text();
      const meta: CallMeta = { provider: o.provider, endpoint: endpointLabel, status: res.status, fetchedAtMs: o.now(), latencyMs: o.now() - started, attempt };
      o.onCall?.(meta);
      if (res.ok) {
        try { return { data: JSON.parse(text) as T, meta }; } catch { throw new UpstreamError(o.provider, res.status, 'non-JSON response'); }
      }
      const ra = Number(res.headers.get('retry-after'));
      const err = new UpstreamError(o.provider, res.status, safeSnippet(text), Number.isFinite(ra) && ra > 0 ? ra * 1000 : undefined);
      if ((res.status === 429 || res.status >= 500) && attempt < retries) { lastErr = err; await sleep(err.retryAfterMs ?? 300 * 2 ** attempt); continue; }
      throw err;
    } catch (e) {
      if (e instanceof UpstreamError) throw e;
      lastErr = e;
      o.onCall?.({ provider: o.provider, endpoint: endpointLabel, status: 0, fetchedAtMs: o.now(), latencyMs: o.now() - started, attempt });
      if (attempt >= retries) throw new UpstreamError(o.provider, 0, e instanceof Error ? e.message : 'network error');
      await sleep(300 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('request failed');
}

/** Error text may echo query strings: never let keys leak into logs/responses. */
function safeSnippet(t: string): string {
  return t.slice(0, 200).replace(/(api[-_]?key|x-cg-[a-z-]+)=[^&\s"]+/gi, '$1=REDACTED');
}
