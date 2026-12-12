/**
 * Interrupted-submission recovery records. Pure logic over an injected key-value store (SecureStore in the app) so it is unit-testable.
 * A record is bound to wallet + network + intent + revision, is written BEFORE any network submission (a failed write aborts the send),
 * and is cleared only by a terminal, independently established outcome. Unresolved or unverified outcomes are never silently discarded.
 */
export type InflightState = 'signed' | 'submitted' | 'unverified' | 'exception' | 'verified' | 'failed'
export interface Inflight { v: 2; address: string; network: string; intentId: string; revision: number; signed?: string; signature?: string; state: InflightState; note?: string; savedAt: number }
export interface KV { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void>; del(k: string): Promise<void> }

const INDEX = 'assay.inflight.v2.index'
export const keyOf = (network: string, address: string) => `assay.inflight.v2.${network}.${address}`
/** Unresolved: may still execute or its financial verification is outstanding. Never auto-cleared. */
export const isUnresolved = (r: Inflight) => r.state === 'signed' || r.state === 'submitted' || r.state === 'unverified'
/** Terminal and independently established (verified settlement, definitive on-chain failure, or a recorded exception the user has seen). */
export const isTerminal = (r: Inflight) => !isUnresolved(r)

async function readIndex(kv: KV): Promise<string[]> { try { const j = JSON.parse((await kv.get(INDEX)) ?? '[]'); return Array.isArray(j) ? j.filter((x) => typeof x === 'string') : [] } catch { return [] } }

/** Throws when the record cannot be persisted: callers MUST NOT send anything to the network in that case. */
export async function saveInflight(kv: KV, r: Omit<Inflight, 'v' | 'savedAt'>): Promise<Inflight> {
  if (!r.address || !r.network || !r.intentId || !Number.isInteger(r.revision)) throw new Error('Recovery record is missing its wallet, network, intent or revision')
  const rec: Inflight = { ...r, v: 2, savedAt: Date.now() }
  const k = keyOf(r.network, r.address)
  // Never overwrite ANOTHER unresolved transaction of this wallet+network: its signed bytes may still execute.
  const existing = await loadInflight(kv, r.network, r.address)
  if (existing && isUnresolved(existing) && (existing.intentId !== r.intentId || existing.revision !== r.revision)) throw new Error('RECOVERY_OCCUPIED: another transaction of this wallet is still unresolved')
  await kv.set(k, JSON.stringify(rec))
  const back = await kv.get(k) // read-back: a silent storage failure must not look like success
  if (!back || JSON.parse(back).intentId !== r.intentId) throw new Error('Recovery record could not be verified after saving')
  const idx = await readIndex(kv); if (!idx.includes(k)) await kv.set(INDEX, JSON.stringify([...idx, k]))
  return rec
}

/** The record for exactly this wallet + network, or null. A record bound to another wallet/network is never returned here. */
export async function loadInflight(kv: KV, network: string, address: string): Promise<Inflight | null> {
  try {
    const raw = await kv.get(keyOf(network, address)); if (!raw) return null
    const r = JSON.parse(raw) as Inflight
    if (r.v !== 2 || r.address !== address || r.network !== network || !r.intentId) return null
    return r
  } catch { return null }
}
/** Unresolved records belonging to OTHER wallets (or the other network) on this device: shown as a notice, never submitted or cleared. */
export async function foreignUnresolved(kv: KV, network: string, address: string): Promise<Inflight[]> {
  const out: Inflight[] = []
  for (const k of await readIndex(kv)) {
    if (k === keyOf(network, address)) continue
    try { const r = JSON.parse((await kv.get(k)) ?? 'null') as Inflight | null; if (r && r.v === 2 && isUnresolved(r)) out.push(r) } catch { /* corrupt entry is kept, not deleted */ }
  }
  return out
}
export async function updateInflight(kv: KV, cur: Inflight, patch: Partial<Pick<Inflight, 'state' | 'signature' | 'note'>>): Promise<Inflight> {
  return saveInflight(kv, { address: cur.address, network: cur.network, intentId: cur.intentId, revision: cur.revision, signed: cur.signed, signature: patch.signature ?? cur.signature, state: patch.state ?? cur.state, note: patch.note ?? cur.note })
}
/** Clears only a terminal record. Returns whether it was cleared. Unresolved records survive every call. */
export async function clearIfTerminal(kv: KV, r: Inflight | null): Promise<boolean> {
  if (!r || !isTerminal(r)) return false
  const k = keyOf(r.network, r.address); await kv.del(k)
  const idx = await readIndex(kv); await kv.set(INDEX, JSON.stringify(idx.filter((x) => x !== k)))
  return true
}

/** Server error codes that mean "nothing was broadcast": the only errors after which a signed record may be dropped. */
export const NOTHING_SENT = new Set(['MESSAGE_CHANGED', 'BLOCKHASH_CHANGED', 'MESSAGE_REJECTED', 'RESIMULATION_FAILED', 'SIMULATED_EFFECTS_REJECTED', 'NO_EFFECT_BOUNDS', 'EXPIRED', 'NOT_PREPARED', 'BAD_SIGNATURE', 'NOT_SIGNED', 'REQUEST_NOT_OPEN', 'REQUEST_EXPIRED', 'REQUEST_MISMATCH', 'REFERENCE_IN_USE'])
/** Map a status response to the stored state; anything not definitively verified stays unresolved. */
export function stateFromStatus(st: { status?: string; verified?: boolean; deviation?: string } | null): InflightState | null {
  if (!st) return null
  if (st.status === 'failed') return 'failed'
  if (st.status === 'rejected') return 'exception'
  if (st.status === 'confirmed' || st.status === 'finalized') return st.verified === true ? 'verified' : st.deviation ? 'exception' : 'unverified'
  return 'submitted'
}

/** Codes proving the server stopped BEFORE reserving/broadcasting. Safe to drop only while the record was never acknowledged as submitted. */
export const PRE_BROADCAST = new Set(['MESSAGE_CHANGED', 'BLOCKHASH_CHANGED', 'MESSAGE_REJECTED', 'RESIMULATION_FAILED', 'SIMULATED_EFFECTS_REJECTED', 'NO_EFFECT_BOUNDS', 'BAD_SIGNATURE', 'NOT_SIGNED'])
/**
 * After a submit/retry error: may the signed record be discarded? Expired/superseded/not-open/in-use answers are AMBIGUOUS: they are exactly what the
 * server says when OUR OWN earlier submission already landed (intent consumed, request paid, reference in use). They never discard on their own;
 * only the server's authoritative 404 NO_ATTEMPT (an attempt row is written before any broadcast) proves nothing was sent.
 */
export async function mayDiscardAfterError(code: string | undefined, rec: Pick<Inflight, 'state'>, probe: () => Promise<'no-attempt' | 'attempt' | 'unknown'>): Promise<boolean> {
  if (!code) return false
  if (PRE_BROADCAST.has(code)) return rec.state === 'signed'
  if (NOTHING_SENT.has(code)) return (await probe().catch(() => 'unknown' as const)) === 'no-attempt'
  return false
}
