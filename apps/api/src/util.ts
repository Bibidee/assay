export class HttpError extends Error { constructor(public status: number, public code: string, message: string, public next?: string | { quote?: unknown }, public detail?: unknown) { super(message); } }
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? v.toString() : v)), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
export const now = () => Date.now();
export const rid = () => crypto.randomUUID();
export function randomHex(n: number): string { const b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); }
export const enc = new TextEncoder();
export function b64url(u: Uint8Array): string { return btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
export function unb64url(s: string): Uint8Array { const p = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4); return Uint8Array.from(atob(p), (c) => c.charCodeAt(0)); }
export async function sha256Hex(s: string): Promise<string> { const d = await crypto.subtle.digest('SHA-256', enc.encode(s)); return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isAddress = (s: unknown): boolean => typeof s === 'string' && B58.test(s);
export async function body<T = any>(req: Request, maxBytes = 16_384): Promise<T> {
  const t = await req.text();
  if (t.length > maxBytes) throw new HttpError(413, 'BODY_TOO_LARGE', 'Request body too large');
  try { return JSON.parse(t || '{}') as T; } catch { throw new HttpError(400, 'BAD_JSON', 'Body must be JSON'); }
}
export function reqStr(v: unknown, name: string, max = 200): string { if (typeof v !== 'string' || !v || v.length > max) throw new HttpError(400, 'BAD_FIELD', `Invalid ${name}`); return v; }
export function reqUnits(v: unknown, name: string): string { if (typeof v !== 'string' || !/^\d{1,30}$/.test(v) || v === '0') throw new HttpError(400, 'BAD_FIELD', `${name} must be a positive base-unit string`); return v; }
