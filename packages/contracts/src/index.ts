/**
 * Shared API response contracts (Worker ⇄ mobile ⇄ preview fixtures).
 * Types are the single source of truth; the validators are used by contract tests that run the REAL engine
 * and the preview fixtures through the same checks, so a renamed field can no longer silently render as NaN.
 */
import type { Decision, Premium, Status } from '@assay/decision';

export type { Decision, Premium, Status };
export interface AblationView { withoutCoinGecko: { status: Status; degraded: string[]; materialDifference: boolean } }
export interface QuoteView { inAmount: string; outAmount: string; minOutAmount: string; priceImpactBps?: number; expiresAtMs: number }
export interface EvaluateResponse { intent: { id: string }; envelope?: { envelopeDigest: string }; decision: Decision; ablation: AblationView; quote?: QuoteView; gaps: string[]; attribution: string }
export interface PrepareResponse extends Omit<EvaluateResponse, 'ablation'> { ablation: AblationView; prepared: boolean; reason?: 'blocked' | 'unknown' | 'ACKNOWLEDGEMENT_REQUIRED' | 'REVIEW_CHANGED'; changes?: string[]; revision?: number; transaction?: string; messageDigest?: string; expiresAt?: number; expectedEffects?: Record<string, unknown> }
export interface StatusResponse { signature: string; network: 'mainnet' | 'devnet' | 'fork'; status: 'not_found' | 'failed' | 'confirmed' | 'finalized' | 'rejected'; verified: boolean; deviation?: string; reviewedDigest?: string; signedDigest?: string; walletModified?: boolean; source: 'rpc-chain-data' }

export const PREMIUM_FIELDS = ['grossPremiumBps', 'expectedPremiumBps', 'worstCasePremiumBps'] as const;
const STATUSES = ['eligible', 'review', 'blocked', 'unknown'];

type Check = string[];
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown) => typeof v === 'string';

export function validateDecision(d: any, path = 'decision'): Check {
  const e: Check = [];
  if (!d || typeof d !== 'object') return [`${path}: missing`];
  if (!STATUSES.includes(d.status)) e.push(`${path}.status invalid`);
  if (!Array.isArray(d.reasons)) e.push(`${path}.reasons must be an array`);
  else d.reasons.forEach((r: any, i: number) => { if (!isStr(r?.code) || !['hard', 'soft', 'info'].includes(r?.kind) || !['pass', 'fail', 'unknown'].includes(r?.outcome) || !isStr(r?.message)) e.push(`${path}.reasons[${i}] malformed`); });
  if (d.premium !== undefined) for (const f of PREMIUM_FIELDS) if (!isNum(d.premium[f])) e.push(`${path}.premium.${f} must be a number`);
  if (d.quoteGapBps !== undefined && !isNum(d.quoteGapBps)) e.push(`${path}.quoteGapBps must be a number`);
  if (typeof d.needsAcknowledgement !== 'boolean') e.push(`${path}.needsAcknowledgement must be boolean`);
  return e;
}
export function validateAblation(a: any): Check {
  return a && STATUSES.includes(a.withoutCoinGecko?.status) && Array.isArray(a.withoutCoinGecko?.degraded) && typeof a.withoutCoinGecko?.materialDifference === 'boolean' ? [] : ['ablation.withoutCoinGecko.{status,degraded[],materialDifference} required'];
}
export function validateEvaluate(r: any): Check {
  const e = [...validateDecision(r?.decision), ...validateAblation(r?.ablation)];
  if (!isStr(r?.intent?.id)) e.push('intent.id required');
  return e;
}
export function validatePrepare(r: any): Check {
  const e = validateEvaluate(r);
  if (typeof r?.prepared !== 'boolean') e.push('prepared must be boolean');
  if (r?.prepared) { if (!isStr(r.transaction) || !isStr(r.messageDigest) || !isNum(r.revision)) e.push('prepared response needs transaction, messageDigest, revision'); }
  return e;
}
