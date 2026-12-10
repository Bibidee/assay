import { E18 } from './fixed.js';
import type { HardInvariants, SoftPolicy } from './types.js';
import { TOKEN_2022_PROGRAM } from './types.js';

/** Jupiter v6/Swap-V2 aggregator and common venue programs are validated per-route by the transactions package; this is the base allowlist of top-level programs. */
export const DEFAULT_HARD: HardInvariants = {
  allowedNetworks: ['mainnet', 'devnet', 'fork'],
  allowedRoutePrograms: [],
  blockedTokenExtensions: ['transferHook', 'permanentDelegate', 'confidentialTransferMint', 'nonTransferable', 'transferFeeConfig', 'defaultAccountState', 'pausableConfig'],
  maxQuoteAgeMs: 120_000,
};

export const DEFAULT_SOFT: SoftPolicy = {
  version: 'assay-policy/1',
  maxQuoteAgeMs: 60_000,
  maxConversionPremiumBps: 100,
  premiumMode: 'block',
  slippageBps: 50,
  minReserveUsdE18: (10_000n * E18).toString(),
  minVolume24hUsdE18: (1_000n * E18).toString(),
  minPoolAgeSec: 24 * 3600,
  maxTop10HolderBps: 8000,
  maxQuoteGapBps: 300,
  requireIndependentPrice: true,
  maxPriceAgeMs: 120_000,
  allowFreezeAuthority: false,
  allowMintAuthority: false,
};

export { TOKEN_2022_PROGRAM };
