import type { Quote } from '@assay/decision';
import { requestJson, type CallMeta, type FetchLike } from './http.js';

type Obj = Record<string, any>;

export interface JupiterConfig { apiKey: string; baseUrl?: string; fetch: FetchLike; now?: () => number; onCall?: (m: CallMeta) => void; quoteTtlMs?: number }

export interface JupInstruction { programId: string; accounts: Array<{ pubkey: string; isSigner: boolean; isWritable: boolean }>; data: string /* base64 */ }

export interface BuildResponse {
  inputMint: string; outputMint: string; inAmount: string; outAmount: string; otherAmountThreshold: string; swapMode: string; slippageBps: number; priceImpactPct: string;
  routePlan: Array<{ percent: number; bps: number; swapInfo: { ammKey: string; label: string; inputMint: string; outputMint: string; inAmount: string; outAmount: string } }>;
  computeBudgetInstructions: JupInstruction[]; setupInstructions: JupInstruction[]; swapInstruction: JupInstruction; cleanupInstruction: JupInstruction | null; otherInstructions: JupInstruction[]; tipInstruction: JupInstruction | null;
  addressesByLookupTableAddress: Record<string, string[]> | null;
  blockhashWithMetadata: { blockhash: number[]; lastValidBlockHeight: number };
  transactionVersion: number;
}

export class Jupiter {
  private base: string;
  private now: () => number;
  constructor(private cfg: JupiterConfig) { this.base = cfg.baseUrl ?? 'https://api.jup.ag'; this.now = cfg.now ?? Date.now; }

  private req<T>(path: string, init: { method?: string; body?: unknown; idempotent?: boolean } = {}) {
    return requestJson<T>({ provider: 'jupiter', fetch: this.cfg.fetch, now: this.now, onCall: this.cfg.onCall, timeoutMs: 20_000 }, this.base + path, { ...init, headers: { 'x-api-key': this.cfg.apiKey } }, path.split('?')[0]);
  }

  /** Swap V2 router `/build`: returns raw instructions, ALTs and blockhash. Never mixed with `/execute`. ExactIn only. */
  async build(p: { inputMint: string; outputMint: string; amount: string; taker: string; slippageBps: number; maxAccounts?: number }): Promise<{ build: BuildResponse; quote: Quote; meta: CallMeta }> {
    const qs = new URLSearchParams({ inputMint: p.inputMint, outputMint: p.outputMint, amount: p.amount, taker: p.taker, slippageBps: String(p.slippageBps) });
    if (p.maxAccounts) qs.set('maxAccounts', String(p.maxAccounts));
    const { data, meta } = await this.req<BuildResponse>(`/swap/v2/build?${qs}`);
    if (!data?.swapInstruction) throw new Error('Jupiter /build returned no swap instruction');
    return { build: data, meta, quote: this.toQuote(data, meta.fetchedAtMs) };
  }

  /** Indicative quote without instructions (managed /order, taker optional) for size ladders. Not used to execute. */
  async order(p: { inputMint: string; outputMint: string; amount: string; taker?: string }): Promise<{ quote: Quote; raw: Obj; meta: CallMeta }> {
    const qs = new URLSearchParams({ inputMint: p.inputMint, outputMint: p.outputMint, amount: p.amount });
    if (p.taker) qs.set('taker', p.taker);
    const { data, meta } = await this.req<Obj>(`/swap/v2/order?${qs}`);
    const route: string[] = (data.routePlan ?? []).map((r: Obj) => r.swapInfo?.label).filter(Boolean);
    const q: Quote = { source: 'jupiter', route, routePrograms: [], inMint: data.inputMint, outMint: data.outputMint, inAmount: data.inAmount, outAmount: data.outAmount, minOutAmount: data.otherAmountThreshold ?? data.outAmount, slippageBps: data.slippageBps ?? 0, priceImpactBps: data.priceImpactPct != null ? Math.round(Number(data.priceImpactPct) * 10_000) : undefined, fetchedAtMs: meta.fetchedAtMs, expiresAtMs: meta.fetchedAtMs + (this.cfg.quoteTtlMs ?? 60_000) };
    return { quote: q, raw: data, meta };
  }

  private toQuote(b: BuildResponse, fetchedAtMs: number): Quote {
    const programs = new Set<string>();
    for (const i of [...b.computeBudgetInstructions, ...b.setupInstructions, b.swapInstruction, ...(b.cleanupInstruction ? [b.cleanupInstruction] : []), ...b.otherInstructions]) programs.add(i.programId);
    return { source: 'jupiter', route: b.routePlan.map((r) => r.swapInfo.label), routePrograms: [...programs], inMint: b.inputMint, outMint: b.outputMint, inAmount: b.inAmount, outAmount: b.outAmount, minOutAmount: b.otherAmountThreshold, slippageBps: b.slippageBps, priceImpactBps: Math.round(Number(b.priceImpactPct) * 10_000), fetchedAtMs, expiresAtMs: fetchedAtMs + (this.cfg.quoteTtlMs ?? 60_000) };
  }

  // ----- Lend Earn ---------------------------------------------------------
  async earnTokens() { const { data, meta } = await this.req<Obj[]>('/lend/v1/earn/tokens'); return { markets: data, meta }; }
  async earnPositions(user: string) { const { data, meta } = await this.req<Obj[]>(`/lend/v1/earn/positions?users=${user}`); return { positions: data, meta }; }
  async earnDepositInstructions(p: { asset: string; signer: string; amount: string }) { const { data, meta } = await this.req<{ instructions: JupInstruction[] }>('/lend/v1/earn/deposit-instructions', { method: 'POST', body: p }); return { instructions: data.instructions, meta }; }
  async earnWithdrawInstructions(p: { asset: string; signer: string; amount: string }) { const { data, meta } = await this.req<{ instructions: JupInstruction[] }>('/lend/v1/earn/withdraw-instructions', { method: 'POST', body: p }); return { instructions: data.instructions, meta }; }
  async earnRedeemInstructions(p: { asset: string; signer: string; shares: string }) { const { data, meta } = await this.req<{ instructions: JupInstruction[] }>('/lend/v1/earn/redeem-instructions', { method: 'POST', body: p }); return { instructions: data.instructions, meta }; }
}
