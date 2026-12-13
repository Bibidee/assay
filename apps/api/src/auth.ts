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
  return issue(env, p.address as string);
}

export async function issue(env: Env, address: string) {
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

// ---- Combined authorize + sign-in (Mobile Wallet Adapter `sign_in_payload`, Sign In With Solana) ----
const SIWS_STATEMENT = 'Sign in to ASSAY. This authenticates your wallet only and cannot authorize any transaction.';
const chainIdOf = (env: Env) => (network(env) === 'mainnet' ? 'mainnet' : network(env) === 'devnet' ? 'devnet' : 'localnet');

/** Server-issued, single-use, address-less nonce (the wallet address is not known before the wallet answers). Bound to domain, network and expiry. */
export async function siwsChallenge(env: Env, domain: string) {
  const nonce = randomHex(16); const issued = now(); const expires = issued + CHALLENGE_TTL;
  const payload = { domain, statement: SIWS_STATEMENT, uri: `https://${domain}`, version: '1', chainId: chainIdOf(env), nonce, issuedAt: new Date(issued).toISOString(), expirationTime: new Date(expires).toISOString() };
  await env.DB.prepare('INSERT INTO auth_nonces (nonce,address,network,message,expires_at) VALUES (?,?,?,?,?)').bind(nonce, '*', network(env), JSON.stringify(payload), expires).run();
  return { payload, expiresAt: expires };
}

/** Parses the SIWS message the wallet signed and returns its fields, or null if it is not exactly the SIWS layout. */
export function parseSiws(raw: string): { domain: string; address: string; statement: string; fields: Record<string, string> } | null {
  const text = raw.replace(/\r\n/g, '\n').replace(/\n+$/, '\n');
  const m = /^([^\n]+) wants you to sign in with your Solana account:\n([1-9A-HJ-NP-Za-km-z]{32,44})\n\n([^\n]*)\n\n((?:[A-Za-z ]+: [^\n]+\n?)+)$/.exec(text);
  if (!m) return null;
  const fields: Record<string, string> = {};
  for (const line of m[4]!.split('\n')) { if (!line) continue; const i = line.indexOf(': '); const k = line.slice(0, i); if (k in fields) return null; fields[k] = line.slice(i + 2); }
  return { domain: m[1]!, address: m[2]!, statement: m[3]!, fields };
}

const normUri = (u: string) => u.replace(/\/+$/, '');
const sameInstant = (a: string | undefined, b: string) => { if (a === b) return true; const x = Date.parse(a ?? ''), y = Date.parse(b); return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) < 1000; };
/**
 * Field-by-field comparison of the wallet-signed SIWS text with what ASSAY issued. Wallets legitimately re-serialise three things, so those are compared
 * by meaning: a trailing slash on the URI, the timestamp's sub-second precision, and a CAIP-2 `solana:` prefix on the chain id. Domain, statement, nonce
 * (single-use), version and the signing address are always exact; the Ed25519 signature is verified over the exact signed bytes afterwards.
 */
export function siwsDiff(parsed: ReturnType<typeof parseSiws>, issued: { domain: string; statement: string; uri: string; version: string; chainId: string; nonce: string; issuedAt: string; expirationTime: string }, address: string): { field: string; expected: string; got: string }[] {
  if (!parsed) return [{ field: 'layout', expected: 'SIWS text', got: 'other' }];
  const f = parsed.fields; const out: { field: string; expected: string; got: string }[] = [];
  const chk = (field: string, okay: boolean, expected: string, got: string | undefined) => { if (!okay) out.push({ field, expected, got: got ?? '' }); };
  chk('domain', parsed.domain === issued.domain, issued.domain, parsed.domain);
  chk('address', parsed.address === address, address, parsed.address);
  chk('statement', parsed.statement === issued.statement, issued.statement, parsed.statement);
  chk('uri', normUri(f['URI'] ?? '') === normUri(issued.uri), issued.uri, f['URI']);
  chk('version', f['Version'] === issued.version, issued.version, f['Version']);
  chk('chainId', f['Chain ID'] === issued.chainId || f['Chain ID'] === 'solana:' + issued.chainId, issued.chainId, f['Chain ID']);
  chk('nonce', f['Nonce'] === issued.nonce, '(issued nonce)', f['Nonce'] ? '(different)' : '');
  chk('issuedAt', sameInstant(f['Issued At'], issued.issuedAt), issued.issuedAt, f['Issued At']);
  chk('expirationTime', sameInstant(f['Expiration Time'], issued.expirationTime), issued.expirationTime, f['Expiration Time']);
  return out;
}

/**
 * Verifies the wallet's signature over the exact bytes it returned AND that those bytes say what ASSAY asked for: our domain, our statement, our
 * nonce, this network's chain id, unexpired, and the signing address. Consumes the nonce atomically (replay is refused).
 */
export async function siwsVerify(env: Env, p: { address: unknown; nonce: unknown; signedMessage: unknown; signature: unknown }) {
  if (!isAddress(p.address) || typeof p.nonce !== 'string' || typeof p.signedMessage !== 'string' || typeof p.signature !== 'string') throw new HttpError(400, 'BAD_FIELD', 'address, nonce, signedMessage, signature required');
  const row = await env.DB.prepare('SELECT message, expires_at, consumed, address, network FROM auth_nonces WHERE nonce=?').bind(p.nonce).first<any>();
  if (!row || row.address !== '*' || row.network !== network(env)) throw new HttpError(401, 'BAD_CHALLENGE', 'Unknown challenge');
  if (row.expires_at < now()) throw new HttpError(401, 'CHALLENGE_EXPIRED', 'Challenge expired; request a new one');
  const issued = JSON.parse(row.message) as { domain: string; statement: string; uri: string; version: string; chainId: string; nonce: string; issuedAt: string; expirationTime: string };
  let msgBytes: Uint8Array, sigBytes: Uint8Array;
  try { msgBytes = Uint8Array.from(atob(p.signedMessage), (c) => c.charCodeAt(0)); sigBytes = Uint8Array.from(atob(p.signature), (c) => c.charCodeAt(0)); } catch { throw new HttpError(400, 'BAD_SIGNATURE', 'Signed message and signature must be base64'); }
  const parsed = parseSiws(new TextDecoder().decode(msgBytes));
  const f = parsed?.fields ?? {};
  const diff = siwsDiff(parsed, issued, p.address as string);
  if (diff.length) {
    // Field names and the wallet's non-secret values only (never the nonce), so a wallet-specific formatting difference can be identified from the database.
    const detail = JSON.stringify(diff.map((d) => ({ field: d.field, expected: d.expected.slice(0, 120), got: d.got.slice(0, 120) })));
    // For a layout difference also keep the wallet's message shape with the one-time nonce redacted, so the wallet's real format can be read from the database.
    const shape = parsed ? '' : new TextDecoder().decode(msgBytes).replaceAll(issued.nonce, '<nonce>').slice(0, 700);
    try { await env.DB.prepare('INSERT INTO exceptions (network,reason,detail,created_at) VALUES (?,?,?,?)').bind(network(env), 'SIWS_MISMATCH', shape ? detail + ' shape=' + JSON.stringify(shape) : detail, now()).run(); } catch { /* diagnostics must never change the verdict */ }
    throw new HttpError(401, 'SIWS_MISMATCH', 'The signed sign-in message is not the one ASSAY issued (' + diff.map((d) => d.field).join(', ') + ' differ)', undefined, { fields: diff.map((d) => d.field) });
  }
  const key = await crypto.subtle.importKey('raw', bs58.decode(p.address as string) as unknown as BufferSource, { name: 'Ed25519' }, false, ['verify']);
  if (!(await crypto.subtle.verify('Ed25519', key, sigBytes as unknown as BufferSource, msgBytes as unknown as BufferSource))) throw new HttpError(401, 'BAD_SIGNATURE', 'Signature does not match the signed message for this wallet');
  const used = await env.DB.prepare('UPDATE auth_nonces SET consumed=1 WHERE nonce=? AND consumed=0').bind(p.nonce).run();
  if (!used.meta.changes) throw new HttpError(401, 'NONCE_REUSED', 'Challenge already used');
  return issue(env, p.address as string);
}
