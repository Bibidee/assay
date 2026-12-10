import { DEFAULT_SOFT, E18, USDC_MAINNET, WSOL_MINT, TOKEN_PROGRAM, type EvidenceSet, type Intent, type Quote, type PriceObservation, type MintFacts } from '../src/index.js';

export const NOW = 1_800_000_000_000;
export const TOKEN_X = 'XxXxXxXxXxXxXxXxXxXxXxXxXxXxXxXxXxXxXxXxXxX1';
export const SIGNER = 'Signer1111111111111111111111111111111111111';

export const px = (mint: string, usd: string, ageMs = 5_000, source: PriceObservation['source'] = 'coingecko'): PriceObservation => ({
  kind: 'price', mint, currency: 'usd', priceE18: (BigInt(Math.round(parseFloat(usd) * 1e6)) * (E18 / 1_000_000n)).toString(),
  source, endpoint: 'fixture', fetchedAtMs: NOW - ageMs, expiresAtMs: NOW - ageMs + 120_000, coverage: 'full',
});

export const mintFacts = (mint: string, decimals: number, over: Partial<MintFacts> = {}): MintFacts => ({ mint, tokenProgram: TOKEN_PROGRAM, decimals, mintAuthority: null, freezeAuthority: null, extensions: [], fetchedAtMs: NOW, ...over });

export function baseEvidence(): EvidenceSet {
  return {
    prices: [px(USDC_MAINNET, '1'), px(TOKEN_X, '1.08')],
    liquidity: [{ kind: 'liquidity', mint: TOKEN_X, source: 'coingecko', endpoint: 'fixture', fetchedAtMs: NOW - 5000, expiresAtMs: NOW + 60_000, coverage: 'full', reserveUsdE18: (500_000n * E18).toString(), volume24hUsdE18: (80_000n * E18).toString(), poolCreatedAt: new Date(NOW - 30 * 86400_000).toISOString() }],
    holders: [{ kind: 'holders', mint: TOKEN_X, source: 'coingecko', endpoint: 'fixture', fetchedAtMs: NOW - 5000, expiresAtMs: NOW + 60_000, coverage: 'full', top10PctBps: 3500 }],
    security: [],
    mintFacts: { [USDC_MAINNET]: mintFacts(USDC_MAINNET, 6), [TOKEN_X]: mintFacts(TOKEN_X, 6) },
  };
}

export const payIntent: Intent = {
  id: 'i1', revision: 1, operation: 'pay-any-token', network: 'mainnet', signer: SIGNER, recipient: 'Merchant11111111111111111111111111111111111',
  input: { network: 'mainnet', mint: TOKEN_X, tokenProgram: TOKEN_PROGRAM, decimals: 6 },
  output: { network: 'mainnet', mint: USDC_MAINNET, tokenProgram: TOKEN_PROGRAM, decimals: 6 },
  amountUnits: '50000000', reference: 'ref1', policyVersion: DEFAULT_SOFT.version, createdAtMs: NOW,
};

/** Spec §10 illustrative example: 50 USDC settlement; input worth $54 at CoinGecko price; Jupiter est. 51 USDC out, 50.25 min. */
export function exampleQuote(over: Partial<Quote> = {}): Quote {
  return { source: 'jupiter', route: ['Fixture'], routePrograms: [], inMint: TOKEN_X, outMint: USDC_MAINNET, inAmount: '50000000', outAmount: '51000000', minOutAmount: '50250000', slippageBps: 50, fetchedAtMs: NOW - 2000, expiresAtMs: NOW + 30_000, ...over };
}
export { WSOL_MINT };
