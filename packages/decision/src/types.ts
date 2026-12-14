import type { } from './fixed.js';

export type Network = 'mainnet' | 'devnet' | 'fork';
export const SOL_NATIVE = 'SOL' as const;
export const WSOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MAINNET = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

/** Native SOL is a distinct unit from wrapped SOL. `mint` is 'SOL' for native lamports. */
export interface AssetRef {
  network: Network;
  mint: string;
  tokenProgram: string;
  decimals: number;
}

export type Coverage = 'full' | 'partial' | 'missing';

/** Every CoinGecko-derived fact carries provenance. */
export interface Provenance {
  source: 'coingecko' | 'jupiter' | 'rpc' | 'fixture';
  endpoint: string;
  /** provider-reported time of the data (ISO) if available */
  sourceTime?: string;
  /** when ASSAY fetched it (epoch ms) */
  fetchedAtMs: number;
  /** hard expiry (epoch ms) after which the observation must be treated as stale */
  expiresAtMs: number;
  coverage: Coverage;
}

export interface PriceObservation extends Provenance {
  kind: 'price';
  mint: string;
  currency: string; // e.g. 'usd'
  priceE18: string; // bigint as string
  change24hBps?: number;
}

export interface LiquidityObservation extends Provenance {
  kind: 'liquidity';
  mint: string;
  poolAddress?: string;
  reserveUsdE18?: string;
  volume24hUsdE18?: string;
  buys24h?: number;
  sells24h?: number;
  poolCreatedAt?: string;
  dex?: string;
  /** Scope of each figure: reserve/buys/sells/bestPoolVolume belong to the deepest pool; volume24hUsdE18 is the sum over all `poolCount` listed pools of the token. */
  poolCount?: number;
  bestPoolVolume24hUsdE18?: string;
  poolName?: string;
}

export interface HolderObservation extends Provenance {
  kind: 'holders';
  mint: string;
  top10PctBps?: number;
  topHolderPctBps?: number;
  holderCount?: number;
}

export interface SecurityObservation extends Provenance {
  kind: 'security';
  mint: string;
  gtScore?: number;
  gtVerified?: boolean;
  mintAuthorityPresent?: boolean;
  freezeAuthorityPresent?: boolean;
}

export type Observation = PriceObservation | LiquidityObservation | HolderObservation | SecurityObservation;

/** Verified-on-chain facts (Helius/RPC), independent of CoinGecko. */
export interface MintFacts {
  mint: string;
  tokenProgram: string;
  decimals: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  /** Token-2022 extension names present on the mint */
  extensions: string[];
  fetchedAtMs: number;
}

export interface Quote {
  source: 'jupiter';
  route: string[]; // venue labels
  routePrograms: string[]; // program IDs touched
  inMint: string;
  outMint: string;
  inAmount: string; // base units (maxIn for exact-out style; the committed input)
  outAmount: string; // expected output, base units
  minOutAmount: string; // otherAmountThreshold
  slippageBps: number;
  priceImpactBps?: number;
  feeUsdE18?: string; // explicit separately-payable fees in reference value (not double counted with in/out)
  fetchedAtMs: number;
  expiresAtMs: number;
}

export type Operation = 'swap' | 'pay-direct' | 'pay-any-token' | 'earn-deposit' | 'earn-withdraw' | 'transfer-raw';

export interface Intent {
  id: string;
  revision: number;
  operation: Operation;
  network: Network;
  signer: string;
  recipient?: string;
  input: AssetRef;
  output?: AssetRef;
  /** For swap: exact input units. For pay-any-token: agreed settlement units of `output`. For pay-direct/raw: units of `input`. */
  amountUnits: string;
  reference?: string;
  policyVersion: string;
  createdAtMs: number;
}

/** Hard invariants are not user-adjustable; soft policy values are. */
export interface HardInvariants {
  allowedNetworks: Network[];
  allowedRoutePrograms: string[];
  blockedTokenExtensions: string[]; // e.g. transferHook, permanentDelegate, confidentialTransfer*
  maxQuoteAgeMs: number; // absolute ceiling
}

export interface SoftPolicy {
  version: string;
  maxQuoteAgeMs: number; // default 60_000
  maxConversionPremiumBps: number; // default 100 (1%)
  premiumMode: 'block' | 'review';
  slippageBps: number; // default 50
  minReserveUsdE18: string; // liquidity floor, default $10,000
  minVolume24hUsdE18: string; // activity floor
  minPoolAgeSec: number; // default 24h
  maxTop10HolderBps: number; // concentration, default 80%
  maxQuoteGapBps: number; // reference vs executable gap, default 300 (3%)
  requireIndependentPrice: boolean; // market-aware flows need CoinGecko price
  maxPriceAgeMs: number; // default 120_000 for price observation freshness
  allowFreezeAuthority: boolean;
  allowMintAuthority: boolean;
}

export type Status = 'eligible' | 'review' | 'blocked' | 'unknown';

export type ReasonCode =
  | 'NETWORK_NOT_ALLOWED'
  | 'MINT_MISMATCH'
  | 'DECIMALS_MISMATCH'
  | 'TOKEN_PROGRAM_MISMATCH'
  | 'UNSUPPORTED_EXTENSION'
  | 'ROUTE_PROGRAM_NOT_ALLOWED'
  | 'QUOTE_EXPIRED'
  | 'QUOTE_MISSING'
  | 'QUOTE_MINT_MISMATCH'
  | 'MIN_OUT_BELOW_SETTLEMENT'
  | 'PRICE_UNAVAILABLE'
  | 'PRICE_STALE'
  | 'LIQUIDITY_UNAVAILABLE'
  | 'LIQUIDITY_LOW'
  | 'ACTIVITY_LOW'
  | 'POOL_YOUNG'
  | 'CONCENTRATION_UNAVAILABLE'
  | 'ACTIVITY_UNAVAILABLE'
  | 'CONCENTRATION_HIGH'
  | 'FREEZE_AUTHORITY'
  | 'MINT_AUTHORITY'
  | 'QUOTE_GAP_HIGH'
  | 'PREMIUM_EXCEEDS_POLICY'
  | 'PREMIUM_UNKNOWN'
  | 'MARKET_EVIDENCE_REQUIRED'
  | 'OK';

export interface Reason {
  code: ReasonCode;
  /** 'hard' reasons can never be overridden; 'soft' ones come from the user's policy */
  kind: 'hard' | 'soft' | 'info';
  outcome: 'pass' | 'fail' | 'unknown';
  message: string;
  metric?: string;
  observed?: string;
  threshold?: string;
  observedAt?: number;
}

export interface Premium {
  /** reference value (V18) of the payer's gross committed input (max debit) */
  grossCommittedV18: string;
  /** reference value (V18) of settlement */
  settlementV18: string;
  grossPremiumBps: number;
  expectedNetCostV18: string;
  expectedPremiumBps: number;
  worstCaseNetCostV18: string;
  worstCasePremiumBps: number;
  expectedSurplusUnits: string;
  minSurplusUnits: string;
}

export interface Decision {
  status: Status;
  reasons: Reason[];
  premium?: Premium;
  quoteGapBps?: number;
  evaluatedAtMs: number;
  /** true when the user may proceed only after explicit acknowledgement */
  needsAcknowledgement: boolean;
  /** Full checklist (pass/fail/unknown/not-applicable) and its counts; reasons remain the source of truth. */
  checks?: import('./checks.js').Check[];
  checkSummary?: import('./checks.js').CheckSummary;
}

export interface EvidenceSet {
  prices: PriceObservation[];
  liquidity: LiquidityObservation[];
  holders: HolderObservation[];
  security: SecurityObservation[];
  mintFacts: Record<string, MintFacts>;
}
