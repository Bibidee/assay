import bs58 from 'bs58';
import type { Env } from './env.js';
import { network } from './env.js';
import { HttpError, b64url, enc, isAddress, now, randomHex, rid, sha256Hex, unb64url } from './util.js';

const CHALLENGE_TTL = 5 * 60_000;
const ACCESS_TTL = 15 * 60_000;
const REFRESH_TTL = 14 * 24 * 3600_000;

export interface Session { sid: string; address: string; network: string; exp: number }

async function hmacKey(env: Env) { return crypto.subtle.importKey('raw', enc.encode(env.SESSION_SIGNING_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); }
async function signToken(env: Env, s: Session): Promise<string> {
  const p = b64url(enc.encode(JSON.stringify(s)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(p)));
  return `${p}.${b64url(sig)}`;
}

export async function challenge(env: Env, address: unknown, origin = 'assay-api.assay-seeker.workers.dev') {
  if (!isAddress(address)) throw new HttpError(400, 'BAD_ADDRESS', 'Invalid Solana address');
  const nonce = randomHex(16); const issued = now(); const expires = issued + CHALLENGE_TTL;
  const message = `ASSAY sign-in\nDomain: ${origin}\nAddress: ${address}\nNetwork: ${network(env)}\nPurpose: authenticate to ASSAY. This does not authorize any transaction.\nNonce: ${nonce}\nIssued: ${new Date(issued).toISOString()}\nExpires: ${new Date(expires).toISOString()}`;
  await env.DB.prepare('INSERT INTO auth_nonces (nonce,address,network,message,expires_at) VALUES (?,?,?,?,?)').bind(nonce, address, network(env), message, expires).run();
  return { nonce, message, expiresAt: expires };
}

/** Verifies Ed25519 signature over the EXACT stored challenge message, binds to wallet/network, consumes the nonce atomically (single use). */
export async function verify(env: Env, p: { address: unknown; nonce: unknown; signature: unknown }) {
  if (!isAddress(p.address) || typeof p.nonce !== 'string' || typeof p.signature !== 'string') throw new HttpError(400, 'BAD_FIELD', 'address, nonce, signature required');
  const row = await env.DB.prepare('SELECT message, expires_at, consumed, address, network FROM auth_nonces WHERE nonce=?').bind(p.nonce).first<{ message: string; expires_at: number; consumed: number; address: string; network: string }>();
  if (!row || row.address !== p.address || row.network !== network(env)) throw new HttpError(401, 'BAD_CHALLENGE', 'Unknown challenge');
  if (row.expires_at < now()) throw new HttpError(401, 'CHALLENGE_EXPIRED', 'Challenge expired; request a new one');
  let sigBytes: Uint8Array; try { sigBytes = Uint8Array.from(atob(p.signature), (c) => c.charCodeAt(0)); } catch { throw new HttpError(400, 'BAD_SIGNATURE', 'Signature must be base64'); }
  const key = await crypto.subtle.importKey('raw', bs58.decode(p.address) as unknown as BufferSource, { name: 'Ed25519' }, false, ['verify']);
  const ok = await crypto.subtle.verify('Ed25519', key, sigBytes as unknown as BufferSource, enc.encode(row.message));
  if (!ok) throw new HttpError(401, 'BAD_SIGNATURE', 'Signature does not match the challenge for this wallet');
  const used = await env.DB.prepare('UPDATE auth_nonces SET consumed=1 WHERE nonce=? AND consumed=0').bind(p.nonce).run();
  if (!used.meta.changes) throw new HttpError(401, 'NONCE_REUSED', 'Challenge already used');
  return issue(env, p.address);
}

async function issue(env: Env, address: string) {
  const sid = rid(); const refresh = randomHex(32); const t = now();
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO users (address,network,created_at) VALUES (?,?,?)').bind(address, network(env), t),
    env.DB.prepare('INSERT INTO wallet_sessions (id,address,network,refresh_hash,created_at,expires_at) VALUES (?,?,?,?,?,?)').bind(sid, address, network(env), await sha256Hex(refresh), t, t + REFRESH_TTL),
  ]);
  const access = await signToken(env, { sid, address, network: network(env), exp: t + ACCESS_TTL });
  return { accessToken: access, accessExpiresAt: t + ACCESS_TTL, refreshToken: `${sid}.${refresh}`, address, network: network(env) };
}

export async function refresh(env: Env, token: unknown) {
  if (typeof token !== 'string' || !token.includes('.')) throw new HttpError(400, 'BAD_FIELD', 'refreshToken required');
  const [sid, secret] = token.split('.') as [string, string];
  const row = await env.DB.prepare('SELECT address, refresh_hash, expires_at, revoked FROM wallet_sessions WHERE id=? AND network=?').bind(sid, network(env)).first<any>();
  if (!row || row.revoked || row.expires_at < now() || row.refresh_hash !== (await sha256Hex(secret))) throw new HttpError(401, 'BAD_REFRESH', 'Session expired or revoked; reconnect your wallet');
  // rotation: revoke old session, issue new (replayed refresh tokens fail)
  const r = await env.DB.prepare('UPDATE wallet_sessions SET revoked=1 WHERE id=? AND revoked=0').bind(sid).run();
  if (!r.meta.changes) throw new HttpError(401, 'BAD_REFRESH', 'Refresh token already used');
  return issue(env, row.address);
}

export async function authenticate(env: Env, req: Request): Promise<Session> {
  const h = req.headers.get('authorization') ?? '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  const [p, s] = tok.split('.');
  if (!p || !s) throw new HttpError(401, 'UNAUTHENTICATED', 'Connect your wallet to continue');
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(env), unb64url(s) as unknown as BufferSource, enc.encode(p));
  if (!ok) throw new HttpError(401, 'BAD_TOKEN', 'Invalid session');
  const sess = JSON.parse(new TextDecoder().decode(unb64url(p))) as Session;
  if (sess.exp < now()) throw new HttpError(401, 'TOKEN_EXPIRED', 'Session expired; refresh');
  if (sess.network !== network(env)) throw new HttpError(401, 'WRONG_NETWORK', 'Session belongs to another network');
  const row = await env.DB.prepare('SELECT revoked FROM wallet_sessions WHERE id=?').bind(sess.sid).first<{ revoked: number }>();
  if (!row || row.revoked) throw new HttpError(401, 'REVOKED', 'Session revoked');
  return sess;
}

export async function logout(env: Env, s: Session) {
  await env.DB.batch([
    env.DB.prepare('UPDATE wallet_sessions SET revoked=1 WHERE id=?').bind(s.sid),
    env.DB.prepare('UPDATE devices SET revoked=1 WHERE address=? AND network=?').bind(s.address, s.network), // unregister private alerts on logout
  ]);
}

/** Fixed-window D1 rate limit. Keys: ip/user/global. Bounded writes (one row per key). */
export async function rateLimit(env: Env, key: string, limit: number, windowMs = 60_000) {
  const t = now(); const w = Math.floor(t / windowMs) * windowMs;
  const r = await env.DB.prepare('INSERT INTO rate_limits (k,window_start,n) VALUES (?,?,1) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN window_start=excluded.window_start THEN n+1 ELSE 1 END, window_start=excluded.window_start RETURNING n').bind(key, w).first<{ n: number }>();
  if ((r?.n ?? 0) > limit) throw new HttpError(429, 'RATE_LIMITED', 'Too many requests; retry shortly', 'wait');
}
