import { digestOf } from './sha256.js';
import type { Decision, EvidenceSet, Intent, Quote, SoftPolicy } from './types.js';

export type EnvelopePhase = 'proposed' | 'evaluated' | 'prepared' | 'authorized' | 'submitted' | 'reconciled' | 'expired' | 'rejected' | 'failed' | 'unknown';

export interface EvidenceDigest { kind: string; mint: string; digest: string; source: string; fetchedAtMs: number }

export interface Envelope {
  id: string;
  revision: number;
  phase: EnvelopePhase;
  intentDigest: string;
  policyDigest: string;
  evidence: EvidenceDigest[];
  quoteDigest?: string;
  decision?: Decision;
  messageDigest?: string; // sha256 of the exact serialized transaction message
  expectedEffects?: unknown;
  expiresAtMs?: number;
  acknowledged: string[];
  outcome?: unknown;
  /** digest over all of the above — any mutation changes it */
  envelopeDigest: string;
}

export function evidenceDigests(e: EvidenceSet): EvidenceDigest[] {
  const out: EvidenceDigest[] = [];
  for (const group of [e.prices, e.liquidity, e.holders, e.security] as const) {
    for (const o of group) out.push({ kind: o.kind, mint: o.mint, digest: digestOf(o), source: o.source, fetchedAtMs: o.fetchedAtMs });
  }
  for (const f of Object.values(e.mintFacts)) out.push({ kind: 'mint-facts', mint: f.mint, digest: digestOf(f), source: 'rpc', fetchedAtMs: f.fetchedAtMs });
  return out.sort((a, b) => (a.kind + a.mint + a.digest < b.kind + b.mint + b.digest ? -1 : 1));
}

function seal(e: Omit<Envelope, 'envelopeDigest'>): Envelope {
  return { ...e, envelopeDigest: digestOf(e) };
}

export function propose(intent: Intent, policy: SoftPolicy): Envelope {
  return seal({ id: intent.id, revision: intent.revision, phase: 'proposed', intentDigest: digestOf(intent), policyDigest: digestOf(policy), evidence: [], acknowledged: [] });
}

export function evaluated(env: Envelope, evidence: EvidenceSet, quote: Quote | undefined, decision: Decision, acknowledged: string[] = []): Envelope {
  const { envelopeDigest: _d, ...rest } = env;
  return seal({ ...rest, phase: 'evaluated', evidence: evidenceDigests(evidence), quoteDigest: quote ? digestOf(quote) : undefined, decision, acknowledged, expiresAtMs: quote?.expiresAtMs });
}

/** Binds the exact serialized message. Any later mutation of evidence/quote/message needs a new revision + renewed consent. */
export function prepared(env: Envelope, messageDigest: string, expectedEffects: unknown): Envelope {
  if (env.phase !== 'evaluated') throw new Error(`cannot prepare from phase ${env.phase}`);
  if (!env.decision || env.decision.status === 'blocked' || env.decision.status === 'unknown') throw new Error(`cannot prepare a ${env.decision?.status ?? 'unevaluated'} envelope`);
  if (env.decision.status === 'review' && env.acknowledged.length === 0) throw new Error('review decision requires explicit acknowledgement');
  const { envelopeDigest: _d, ...rest } = env;
  return seal({ ...rest, phase: 'prepared', messageDigest, expectedEffects });
}

export function authorized(env: Envelope, signedMessageDigest: string): Envelope {
  if (env.phase !== 'prepared') throw new Error(`cannot authorize from phase ${env.phase}`);
  if (signedMessageDigest !== env.messageDigest) throw new Error('signed message digest differs from the reviewed message');
  const { envelopeDigest: _d, ...rest } = env;
  return seal({ ...rest, phase: 'authorized' });
}

export function reconciled(env: Envelope, outcome: unknown): Envelope {
  if (env.phase !== 'authorized' && env.phase !== 'submitted') throw new Error(`cannot reconcile from phase ${env.phase}`);
  const { envelopeDigest: _d, ...rest } = env;
  return seal({ ...rest, phase: 'reconciled', outcome });
}

export function verifyEnvelope(env: Envelope): boolean {
  const { envelopeDigest, ...rest } = env;
  return digestOf(rest) === envelopeDigest;
}
