/** One wording for the wallet's reference value everywhere (Home, Wallet, widget). Unknown is never shown as zero. */
export interface ValuationInput { value: number | null; state?: string; unpricedCount?: number }
export const VALUE_LABEL = 'Reference value'
export function describeValue(v: ValuationInput, fmt: (n: number) => string): { text: string; note: string; lowerBound: boolean } {
  const lowerBound = v.state === 'partial'
  if (v.state === 'no-market-devnet') return { text: 'No market value', note: 'Devnet test assets have no market price. Balances are read from devnet.', lowerBound: false }
  if (v.state === 'provider-unavailable' || v.value === null) return { text: 'Unavailable', note: 'CoinGecko pricing could not be reached just now. Balances still come from the chain.', lowerBound: false }
  if (v.state === 'empty') return { text: fmt(0), note: 'This wallet holds no SOL or tokens on mainnet.', lowerBound: false }
  if (lowerBound) return { text: `At least ${fmt(v.value)}`, note: `${v.unpricedCount ?? 'Some'} token${v.unpricedCount === 1 ? '' : 's'} without a CoinGecko price ${v.unpricedCount === 1 ? 'is' : 'are'} not counted and never shown as zero.`, lowerBound }
  return { text: fmt(v.value), note: 'CoinGecko reference market value, not a guaranteed sale price.', lowerBound }
}
