// PREVIEW ONLY: fixture responses for https://mock.assay.invalid so the UI can be rendered without a backend.
// Values are illustrative fixtures, NOT market data or real balances.
const E18 = (n: number) => (BigInt(Math.round(n * 1e6)) * 10n ** 12n).toString()
const pool = (name: string, sym: string, mint: string, chg: number, res: number, vol: number) => ({
  address: 'P' + mint.slice(0, 20), name, dex: 'Raydium', baseMint: mint, quoteMint: 'So11111111111111111111111111111111111111112', baseSymbol: sym,
  imageUrl: null, reserveUsdE18: E18(res), volume24hUsdE18: E18(vol), change24hBps: Math.round(chg * 100), fetchedAtMs: Date.now(),
})
const IMG: Record<string, string> = {"JUP": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAtElEQVR4nO3ZsQnCUBRG4USDgmAjxCLTWFlkAacJgZSZQQJiZ+cguoAb2Fhaxs4mYJMbDsL5Bvh5h1u+dHsuk382ox8wlgE0A2gG0AygGUAzgGYAzQCaATQDaAbQDKAZQJsw4HG4TDf+5QVoBtDiA677Nnzzhyx8cbNcF6t8Mc+e71f4+FB8QHPvTruqT/r6dgwfH0r9I4MZQDOAZgDNAJoBNANoBtAMoBlAM4BmAM0AmgG0DxIPEFRbKddiAAAAAElFTkSuQmCC", "WIF": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAABaklEQVR4nO3ZT0vCcBzH8e/8/4fqpwWx8CI5Ay9CqeRB6ClUxy5175EUXTr2NOrQE0hEoqM6CYpCEIPNUApBW4eBT6Df+BB8Xqexwz57w7bLjLvjpPxnIfQN/BUD0BiAxgA0BqAxAI0BaAxAYwAaA9AYgMYANAagMQBNc0D5/MasH/nHjat26fTCPy6dXZr1Q71bPs0Brt1ShT0RiSRXvMVcFav++YxVdboPerd8+gPWtndFRBVrH0/34VgqFI0b4WgonpqNR3q3fBG9l5u8d1ObeTGMzM6+023Gs+Zqviw/i8/nR71DS5oDxPOmg37atFSh8nJ7ndjIZYo1bzF3OoE8PxLEV8i1W8qqhGOJ+ffEtVvKqqnAXgAJKCB3cDJ564jIdGCnzUIiu/U1etU+5NMfMO6310sNp9cUEfG8mTucuUPtK0sG/5GBMQCNAWgMQGMAGgPQGIDGADQGoDEAjQFoDEBjABoD0H4BVW1Y2jrHvWkAAAAASUVORK5CYII=", "BONK": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAA+ElEQVR4nO3ZMQ7BYBjG8feTD4kQBqsYjI3FBcxu4BYWMYqIY1iMXKCJzQGYGBlsmhAJFtoydNHZ9+aJ5Pkd4Gn/ydupJugW5Z9l0C/wKwagMQCNAWgMQGMAGgPQGIDGADQGoDEAjQFoDEBjAJp1vlidBeF+LWJMofRYTJ4b3/kjvrkPkPB1HXdExNab5f78rBygeELhcfuOI739hGJAzmvfZwO9/YTCCdlsZeiLzWcbredu9c/fQM2rjJbu99MUTyi+X6LTQW8/oXZCcSwit2nP/X6a4T8yMAagMQCNAWgMQGMAGgPQGIDGADQGoDEAjQFoDEBjANoH2DIy4o9FPOgAAAAASUVORK5CYII="}
const POOLS0 = [
  pool('JUP / SOL', 'JUP', 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 4.2, 18_400_000, 22_100_000),
  pool('BONK / SOL', 'BONK', 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', -2.8, 9_700_000, 11_300_000),
  pool('WIF / SOL', 'WIF', 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', 12.6, 7_200_000, 15_800_000),
  pool('FIXTURE / SOL', 'NEW', '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', 86.4, 41_000, 380_000),
]
// Fixture: the server enriches discovery rows with exact-mint metadata; the last row has no image and so shows initials.
const POOLS = POOLS0.map((p: any) => ({ ...p, symbol: p.name.split(' / ')[0], imageUrl: IMG[p.name.split(' / ')[0]] ?? null }))
const R = (code: string, kind: string, outcome: string, message: string) => ({ code, kind, outcome, message })
const DIMS = [
  { name: 'identity', outcome: 'pass', detail: 'On-chain mint verified; SPL Token program, 6 decimals, no risky extensions.' },
  { name: 'liquidity', outcome: 'pass', detail: 'Pool liquidity · CoinGecko $18,400,000 (reserve is not executable depth).' },
  { name: 'activity', outcome: 'pass', detail: '24h volume $22,100,000; buys 8,412, sells 7,950.' },
  { name: 'concentration', outcome: 'fail', detail: 'Top-10 holders: 83.2%. Concentration is not fraud and may include pools or escrow.' },
  { name: 'security', outcome: 'pass', detail: 'Provider: mint authority none, freeze authority none.' },
]
const DECISION = {
  status: 'eligible', needsAcknowledgement: false, checkSummary: { pass: 13, fail: 0, unknown: 1, na: 2, total: 16 }, quoteGapBps: 132, evaluatedAtMs: Date.now(),
  premium: { grossPremiumBps: 246, expectedPremiumBps: 165, worstCasePremiumBps: 216, grossCommittedV18: '0', settlementV18: '0', expectedNetCostV18: '0', worstCaseNetCostV18: '0', expectedSurplusUnits: '0', minSurplusUnits: '0' },
  reasons: [
    R('TOP10_CONCENTRATION', 'soft', 'fail', 'Top-10 holders own 83.2%, above your 80% limit.'),
    R('QUOTE_GAP', 'soft', 'pass', 'CoinGecko price and the executable quote differ by 1.32% (limit 3%).'),
    R('LIQUIDITY', 'soft', 'pass', 'Reserve $18.4M is above your $10,000 minimum.'),
    R('NETWORK', 'hard', 'pass', 'Mainnet chain identity verified.'),
    R('MINT_VERIFIED', 'hard', 'pass', 'Mint, decimals and token program match on-chain state.'),
    R('QUOTE_FRESH', 'hard', 'pass', 'Quote is 4 seconds old (limit 60).'),
  ],
}
const hex = (n: number) => Array.from({ length: n }, (_, i) => ((i * 7 + 3) % 16).toString(16)).join('')
const routes: Record<string, (body: any) => unknown> = {
  'GET /v1/health': () => ({ ok: true, service: 'assay-api', version: '0.1.0', env: 'preview', network: 'mainnet', flags: { swap: true, pay: true, earn: true, rwa: true }, fcm: false, providerUsageToday: [{ provider: 'coingecko', calls: 412, errors: 0 }, { provider: 'jupiter', calls: 96, errors: 1 }] }),
  'POST /v1/auth/challenge': () => ({ nonce: 'n', message: 'ASSAY sign-in', expiresAt: Date.now() + 60000 }),
  'POST /v1/auth/verify': () => ({ accessToken: 'preview', refreshToken: 'preview' }),
  'POST /v1/auth/logout': () => ({ ok: true }),
  'GET /v1/assets/meta': () => ({ assets: {}, attribution: 'Token metadata and images: CoinGecko' }),
  'GET /v1/market/discover': () => ({ kind: 'trending', scope: 'Solana pools (CoinGecko onchain)', rankingBasis: 'provider trending_pools metric (1h)', pools: POOLS }),
  'GET /v1/market/search': () => ({ candidates: [{ mint: POOLS[0].baseMint, symbol: 'JUP', name: 'Jupiter' }, { mint: POOLS[3].baseMint, symbol: 'JUP', name: 'Jupiter (copycat fixture)' }], requiresExplicitSelection: true }),
  'GET /v1/market/tokens': () => ({ mint: POOLS[0].baseMint, network: 'mainnet', name: 'Jupiter', symbol: 'JUP', imageUrl: null, priceUsdE18: E18(0.7421), priceFetchedAtMs: Date.now(), dimensions: DIMS, pools: POOLS.slice(0, 3).map((p) => ({ address: p.address, name: p.name, reserveUsdE18: p.reserveUsdE18 })), gaps: [] }),
  'GET /v1/wallet': () => ({ address: 'x', network: 'mainnet', solLamports: '2410000000', referenceValueUsd: E18(512.84), valueNote: 'CoinGecko reference market value; not a guaranteed liquidation value.', holdings: [
    { mint: POOLS[0].baseMint, units: '180250000', decimals: 6, symbol: 'JUP', valueUsd: 133.77, valueStatus: 'reference' },
    { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', units: '96440000', decimals: 6, symbol: 'USDC', valueUsd: 96.44, valueStatus: 'reference' },
    { mint: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', units: '5000000000', decimals: 9, symbol: null, valueUsd: null, valueStatus: 'unquoted' }], pnl: { covered: false } }),
  'GET /v1/alerts/inbox': () => ({ alerts: [{ id: 'a1', mint: POOLS[0].baseMint, value: '0.7421', prev_value: '0.6890', observed_at: Date.now() - 600000 }] }),
  'GET /v1/policies': () => ({ policy: { maxConversionPremiumBps: 100, slippageBps: 50, maxQuoteGapBps: 300, maxQuoteAgeMs: 60000, minPoolAgeSec: 86400, maxTop10HolderBps: 8000, premiumMode: 'block', allowFreezeAuthority: false, allowMintAuthority: false } }),
  'GET /v1/watch/rules': () => ({ rules: [{ id: 'r1', mint: POOLS[0].baseMint, metric: 'price_usd', direction: 'above', threshold: '800000000000000000' }] }),
  'GET /v1/earn/markets': () => ({ enabled: true, rateNote: 'Variable protocol rates, set by the protocol: not guaranteed, not insured, not from CoinGecko.', markets: [
    { id: 1, shareToken: 'jlUSDC', symbol: 'jlUSDC', asset: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', assetSymbol: 'USDC', decimals: 6, totalRateBps: 612 },
    { id: 2, shareToken: 'jlSOL', symbol: 'jlSOL', asset: 'So11111111111111111111111111111111111111112', assetSymbol: 'SOL', decimals: 9, totalRateBps: 488 }] }),
  'GET /v1/earn/positions': () => ({ positions: [{ shareToken: 'jlUSDC', symbol: 'jlUSDC', underlyingAssets: '25000000' }] }),
  'GET /v1/market/rwa': () => ({ enabled: true, note: 'A token is not direct ownership of the underlying instrument.', issuers: [{ id: 'ondo-finance', name: 'Ondo Finance' }, { id: 'backed', name: 'Backed' }] }),
  'GET /v1/pay': () => ({ publicId: 'abc', network: 'mainnet', recipient: '4Nd1mYQq3PgGk8bLwTz2VxHcRu7JsE9fAoKtDiXnB5Wc', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6, units: '5000000', reference: 'ref', purpose: 'Coffee and croissant', status: 'open', referenceAmount: { currency: 'usd', amount: '5.00' } }),
  'POST /v1/intents': () => ({ intent: { id: 'i1' }, decision: DECISION, ablation: { withoutCoinGecko: { status: 'unknown', degraded: ['PRICE_UNAVAILABLE'], materialDifference: true } }, gaps: [], attribution: 'Market data: CoinGecko' }),
  'POST /v1/intents/i1/prepare': () => ({ intent: { id: 'i1' }, decision: DECISION, ablation: { withoutCoinGecko: { status: 'unknown', degraded: ['PRICE_UNAVAILABLE'], materialDifference: true } }, gaps: [], attribution: 'Market data: CoinGecko', prepared: true, revision: 1, messageDigest: 'a41f9c0e77b2d6538e1c4f0a9b7d2e6c58f3a1b04d9e7c26', transaction: 'AAAA', expectedEffects: { minOutUnits: '148583494' } }),
  'POST /v1/requests': () => ({ id: 'q1', publicId: 'abc', link: 'assay://pay/0123456789abcdef01234567' }),
  'GET /v1/requests': () => ({ status: 'waiting' }),
}
void hex
export { DECISION, routes }
const real = globalThis.fetch
if (!(globalThis as any).__ASSAY_TEST__) globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(typeof input === 'string' ? input : input.url)
  if (!url.includes('mock.assay.invalid')) return real(input, init)
  const u = new URL(url)
  const method = (init?.method ?? 'GET').toUpperCase()
  const seg = u.pathname.split('/').slice(0, 4).join('/')
  const h = routes[`${method} ${u.pathname}`] ?? routes[`${method} ${seg}`] ?? routes[`${method} ${u.pathname.split('/').slice(0, 3).join('/')}`]
  await new Promise((r) => setTimeout(r, 120))
  if (!h) return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'no fixture' } }), { status: 404 })
  return new Response(JSON.stringify(h(init?.body ? JSON.parse(init.body) : {})), { status: 200, headers: { 'content-type': 'application/json' } })
}) as typeof fetch
