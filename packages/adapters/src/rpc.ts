import { requestJson, type CallMeta, type FetchLike } from './http.js';
import type { MintFacts, Network } from '@assay/decision';

type Obj = Record<string, any>;

export const GENESIS: Record<'mainnet' | 'devnet', string> = {
  mainnet: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
  devnet: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',
};

/** Only these methods can ever be invoked. The backend never forwards arbitrary client RPC. */
export const ALLOWED_RPC_METHODS = ['getAccountInfo', 'getMultipleAccounts', 'getBalance', 'getTokenAccountsByOwner', 'getLatestBlockhash', 'isBlockhashValid', 'simulateTransaction', 'sendTransaction', 'getSignatureStatuses', 'getTransaction', 'getSlot', 'getGenesisHash', 'getSignaturesForAddress', 'getHealth', 'getMinimumBalanceForRentExemption', 'getBlockHeight', 'getEpochInfo'] as const;
export type RpcMethod = (typeof ALLOWED_RPC_METHODS)[number];

export class Rpc {
  private verified = false;
  constructor(private cfg: { url: string; network: Network; fetch: FetchLike; now?: () => number; onCall?: (m: CallMeta) => void; headers?: Record<string, string> }) {}
  private now = () => (this.cfg.now ?? Date.now)();

  async call<T = any>(method: RpcMethod, params: unknown[] = [], idempotent = true): Promise<T> {
    if (!ALLOWED_RPC_METHODS.includes(method)) throw new Error(`RPC method not allowed: ${method}`);
    const { data } = await requestJson<{ result?: T; error?: { code: number; message: string } }>({ provider: 'rpc', fetch: this.cfg.fetch, now: this.now, onCall: this.cfg.onCall, timeoutMs: 20_000, maxRetries: method === 'sendTransaction' ? 0 : 2 }, this.cfg.url, { method: 'POST', headers: this.cfg.headers, idempotent: idempotent && method !== 'sendTransaction', body: { jsonrpc: '2.0', id: 1, method, params } }, method);
    if (data.error) throw new RpcError(method, data.error.code, data.error.message, (data.error as Obj).data);
    return data.result as T;
  }

  /** Verifies this endpoint's genesis hash matches the build's network. Fork endpoints are allowed only for the 'fork' network. */
  async assertChain(): Promise<void> {
    if (this.verified) return;
    if (this.cfg.network === 'fork') { this.verified = true; return; }
    const g = await this.call<string>('getGenesisHash');
    if (g !== GENESIS[this.cfg.network]) throw new Error(`RPC chain identity mismatch: expected ${this.cfg.network}, got genesis ${g}`);
    this.verified = true;
  }

  async mintFacts(mint: string): Promise<MintFacts | null> {
    const r = await this.call<{ value: Obj | null }>('getAccountInfo', [mint, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
    const v = r.value;
    if (!v) return null;
    const parsed = v.data?.parsed;
    if (!parsed || parsed.type !== 'mint') return null;
    const info = parsed.info ?? {};
    return { mint, tokenProgram: v.owner, decimals: info.decimals, mintAuthority: info.mintAuthority ?? null, freezeAuthority: info.freezeAuthority ?? null, extensions: ((info.extensions ?? []) as Obj[]).map((e) => e.extension as string), fetchedAtMs: this.now() };
  }

  /** Independent holding of `owner` in `mint` as a percentage of supply, read straight from chain. null = could not be determined. */
  async holdingPct(owner: string, mint: string): Promise<{ raw: bigint; supply: bigint; pct: number; decimals: number } | null> {
    const [m, a] = await Promise.all([
      this.call<{ value: Obj | null }>('getAccountInfo', [mint, { encoding: 'jsonParsed', commitment: 'confirmed' }]),
      this.call<{ value: Obj[] }>('getTokenAccountsByOwner', [owner, { mint }, { encoding: 'jsonParsed', commitment: 'confirmed' }]),
    ]);
    const info = m.value?.data?.parsed?.info; if (m.value?.data?.parsed?.type !== 'mint' || info?.supply == null) return null;
    const supply = BigInt(info.supply); if (supply <= 0n) return null;
    let raw = 0n; for (const x of a.value ?? []) { const i = x.account?.data?.parsed?.info; if (i?.mint === mint && i?.owner === owner) raw += BigInt(i.tokenAmount.amount); }
    return { raw, supply, pct: Number((raw * 10_000_000n) / supply) / 100_000, decimals: Number(info.decimals ?? 0) };
  }

  async tokenBalances(owner: string): Promise<Array<{ mint: string; tokenProgram: string; account: string; amount: string; decimals: number }>> {
    const out: Array<{ mint: string; tokenProgram: string; account: string; amount: string; decimals: number }> = [];
    for (const program of ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']) {
      const r = await this.call<{ value: Obj[] }>('getTokenAccountsByOwner', [owner, { programId: program }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
      for (const a of r.value) { const i = a.account.data.parsed.info; out.push({ mint: i.mint, tokenProgram: program, account: a.pubkey, amount: i.tokenAmount.amount, decimals: i.tokenAmount.decimals }); }
    }
    return out;
  }

  async solBalance(address: string): Promise<bigint> { const r = await this.call<{ value: number }>('getBalance', [address, { commitment: 'confirmed' }]); return BigInt(r.value); }
}

export class RpcError extends Error {
  constructor(public method: string, public code: number, message: string, public data?: unknown) { super(`rpc ${method} ${code}: ${message}`); }
}
