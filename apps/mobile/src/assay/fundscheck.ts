/** Pure funds pre-check (no React Native imports, unit-testable). */
export interface Funds { sol: bigint | null; tokens: Map<string, { units: bigint; decimals: number }>; loaded: boolean }
/** SOL kept aside for network + priority fees on any transaction. */
export const FEE_RESERVE_LAMPORTS = 3_000_000n
/** Extra SOL needed when the transaction creates a token account (Earn deposit share account, a new output ATA). */
export const ACCOUNT_RENT_LAMPORTS = 2_100_000n

export interface FundsNeed { mint: string; units: bigint; symbol: string; decimals: number; createsAccount?: boolean }
export type FundsVerdict = { ok: true; known: boolean } | { ok: false; kind: 'asset' | 'sol'; message: string }

/** Pure: can this wallet cover the reviewed spend plus fees? Unknown balances never block (the server still simulates). */
export function checkFunds(f: Funds, need: FundsNeed | null, fmt: (u: bigint, d: number) => string): FundsVerdict {
  if (!f.loaded) return { ok: true, known: false }
  if (!need) return { ok: true, known: true }
  const solNeed = (need.mint === 'SOL' ? need.units : 0n) + FEE_RESERVE_LAMPORTS + (need.createsAccount ? ACCOUNT_RENT_LAMPORTS : 0n)
  if (need.mint === 'SOL') {
    if (f.sol !== null && f.sol < solNeed) return { ok: false, kind: 'sol', message: `You have ${fmt(f.sol, 9)} SOL but this needs about ${fmt(solNeed, 9)} SOL (amount plus network fees${need.createsAccount ? ' and account creation' : ''}). Reduce the amount or add SOL.` }
  } else {
    const have = f.tokens.get(need.mint)?.units ?? 0n
    if (have < need.units) return { ok: false, kind: 'asset', message: `You have ${fmt(have, need.decimals)} ${need.symbol} but this needs ${fmt(need.units, need.decimals)} ${need.symbol}. Reduce the amount or fund your wallet.` }
    if (f.sol !== null && f.sol < solNeed) return { ok: false, kind: 'sol', message: `You have ${fmt(f.sol, 9)} SOL, but network fees${need.createsAccount ? ' and creating a token account' : ''} need about ${fmt(solNeed, 9)} SOL. Add a little SOL first.` }
  }
  return { ok: true, known: true }
}
