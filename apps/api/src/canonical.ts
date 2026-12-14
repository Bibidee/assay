/**
 * ASSAY's registry of canonical assets, keyed by network-specific mint. A mint is "canonical" only because the mint address itself appears here,
 * never because of a ticker or a logo. Anything else with the same symbol is a different, unverified token.
 */
export interface CanonicalAsset { symbol: string; name: string; decimals: number; mainnet: string; devnet?: string }

export const CANONICAL: CanonicalAsset[] = [
  { symbol: 'SOL', name: 'Solana', decimals: 9, mainnet: 'SOL', devnet: 'SOL' },
  { symbol: 'SOL', name: 'Wrapped SOL', decimals: 9, mainnet: 'So11111111111111111111111111111111111111112', devnet: 'So11111111111111111111111111111111111111112' },
  { symbol: 'USDC', name: 'USD Coin', decimals: 6, mainnet: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', devnet: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU' },
  { symbol: 'USDT', name: 'Tether USD', decimals: 6, mainnet: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB' },
];

export type Net = 'mainnet' | 'devnet' | 'fork';
const netKey = (n: Net): 'mainnet' | 'devnet' => (n === 'devnet' ? 'devnet' : 'mainnet');

/** The canonical asset a mint is on THIS network, or undefined. A devnet mint is never looked up in the mainnet column or vice versa. */
export function canonicalOf(mint: string, n: Net): CanonicalAsset | undefined {
  const k = netKey(n);
  return CANONICAL.find((c) => c[k] === mint);
}

/** The mainnet mint whose CoinGecko metadata describes this canonical asset (used for logos only; devnet balances and prices are never taken from it). */
export function brandMint(c: CanonicalAsset): string { return c.mainnet === 'SOL' ? 'So11111111111111111111111111111111111111112' : c.mainnet; }

export function canonicalBySymbol(symbol: string, n: Net): CanonicalAsset[] {
  const k = netKey(n); const s = symbol.toLowerCase();
  return CANONICAL.filter((c) => c[k] && c.symbol.toLowerCase() === s);
}
