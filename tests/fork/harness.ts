import { Keypair, PublicKey } from '@solana/web3.js';
import { Rpc, type FetchLike } from '@assay/adapters';

export const nodeFetch: FetchLike = (url, init) => fetch(url, init as RequestInit) as any;
export const FORK_URL = process.env.SURFPOOL_RPC_URL ?? 'http://127.0.0.1:8899';
export const forkRpc = () => new Rpc({ url: FORK_URL, network: 'fork', fetch: nodeFetch });

/** Raw JSON-RPC for Surfpool cheatcodes (private local fork only; never exposed by the backend). */
export async function cheat(method: string, params: unknown[]): Promise<any> {
  const r = await fetch(FORK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j: any = await r.json();
  if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error)}`);
  return j.result;
}

export function newWallet(): Keypair { return Keypair.generate(); }

export async function fundSol(pk: PublicKey, lamports: bigint) { await cheat('surfnet_setAccount', [pk.toBase58(), { lamports: Number(lamports) }]); }
export async function fundToken(owner: PublicKey, mint: string, amount: bigint, tokenProgram = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA') {
  await cheat('surfnet_setTokenAccount', [owner.toBase58(), mint, { amount: Number(amount) }, tokenProgram]);
}
