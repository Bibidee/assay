/**
 * Plain-language translation of a failed transaction simulation. The exact RPC error is ALWAYS kept in `exact` for diagnostics; the category
 * separates "your wallet cannot afford this" from "the route/provider failed" from "this transaction is not supported".
 */
export type SimFailureCategory = 'INSUFFICIENT_SOL_FOR_FEES' | 'INSUFFICIENT_SOL' | 'INSUFFICIENT_TOKEN' | 'ACCOUNT_MISSING' | 'SLIPPAGE_OR_PRICE_MOVED' | 'STALE_BLOCKHASH' | 'PROVIDER_ROUTE_FAILURE' | 'UNSUPPORTED' | 'UNKNOWN';
export interface SimFailure { category: SimFailureCategory; message: string; exact: unknown; userFixable: boolean }

const SYSTEM = '11111111111111111111111111111111';
const TOKEN_PROGRAMS = new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const JUPITER_SLIPPAGE = new Set([6001, 6017, 6024, 6037]); // route-program slippage / minimum-out violations

export function explainSimulation(err: unknown, programAt?: (index: number) => string | undefined): SimFailure {
  const exact = err;
  const s = typeof err === 'string' ? err : '';
  if (s === 'InvalidAccountForFee' || s === 'InsufficientFundsForFee') return { category: 'INSUFFICIENT_SOL_FOR_FEES', exact, userFixable: true, message: 'Your wallet does not have enough SOL to pay the network fee. Add a small amount of SOL (about 0.003) and try again. Nothing was sent.' };
  if (s === 'AccountNotFound') return { category: 'ACCOUNT_MISSING', exact, userFixable: true, message: 'The paying wallet account does not exist on this network yet (it holds no SOL). Fund it with a little SOL first. Nothing was sent.' };
  if (s === 'BlockhashNotFound') return { category: 'STALE_BLOCKHASH', exact, userFixable: false, message: 'The network did not recognise the transaction\'s recent blockhash. Please try again. Nothing was sent.' };
  if (s === 'InsufficientFundsForRent') return { category: 'INSUFFICIENT_SOL', exact, userFixable: true, message: 'The transaction would leave an account below the minimum balance the network requires. Add a little SOL or reduce the amount.' };
  if (s === 'ProgramAccountNotFound' || s === 'UnsupportedVersion' || s === 'SanitizeFailure' || s === 'AddressLookupTableNotFound') return { category: 'UNSUPPORTED', exact, userFixable: false, message: 'The network cannot process this kind of transaction here. Nothing was sent.' };
  const ie = (err as any)?.InstructionError;
  if (Array.isArray(ie)) {
    const idx = Number(ie[0]); const e = ie[1]; const prog = programAt?.(idx);
    const custom = typeof e === 'object' && e && 'Custom' in e ? Number((e as any).Custom) : undefined;
    if (e === 'InsufficientFunds' || (prog === SYSTEM && custom === 1)) return { category: 'INSUFFICIENT_SOL', exact, userFixable: true, message: 'Your wallet does not have enough SOL for this amount plus fees and any accounts that must be created. Reduce the amount or add SOL.' };
    if (prog && TOKEN_PROGRAMS.has(prog) && custom === 1) return { category: 'INSUFFICIENT_TOKEN', exact, userFixable: true, message: 'Your wallet does not hold enough of the token being spent. Reduce the amount or fund the wallet.' };
    if (custom !== undefined && JUPITER_SLIPPAGE.has(custom)) return { category: 'SLIPPAGE_OR_PRICE_MOVED', exact, userFixable: false, message: 'The market moved past the reviewed minimum while the route was being checked, so the route refused. Evaluate again for a fresh quote. Nothing was sent.' };
    if (custom !== undefined) return { category: 'PROVIDER_ROUTE_FAILURE', exact, userFixable: false, message: 'The swap or lending route failed its own checks during simulation (program error ' + custom + '). This is not caused by your balance. Try again or choose a smaller amount. Nothing was sent.' };
    if (e === 'AccountNotInitialized' || e === 'UninitializedAccount') return { category: 'ACCOUNT_MISSING', exact, userFixable: true, message: 'A token account needed by this transaction does not exist yet. Hold some of the token first or choose another asset.' };
    return { category: 'UNKNOWN', exact, userFixable: false, message: 'The simulation of this transaction failed. Nothing was sent. The exact network error is in the diagnostic detail.' };
  }
  return { category: 'UNKNOWN', exact, userFixable: false, message: 'The simulation of this transaction failed. Nothing was sent. The exact network error is in the diagnostic detail.' };
}
