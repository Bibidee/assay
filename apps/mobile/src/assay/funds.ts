import { useEffect, useState } from 'react'
import { get } from './api'
import { useSession } from './session'
import { useRefreshTick } from './refresh'

import type { Funds } from './fundscheck'
export { checkFunds, FEE_RESERVE_LAMPORTS, ACCOUNT_RENT_LAMPORTS } from './fundscheck'
export type { Funds, FundsNeed, FundsVerdict } from './fundscheck'
const EMPTY: Funds = { sol: null, tokens: new Map(), loaded: false }

/** Wallet balances for the signed-in address (one request per refresh tick). Unknown stays unknown: a failed read never counts as zero. */
export function useFunds(): Funds {
  const s = useSession()
  const tick = useRefreshTick()
  const [f, setF] = useState<Funds>(EMPTY)
  useEffect(() => {
    if (!s.address) return
    let live = true
    get(`/v1/wallet/${s.address}`).then((w) => {
      if (!live) return
      const tokens = new Map<string, { units: bigint; decimals: number }>()
      for (const h of w.holdings ?? []) { try { tokens.set(h.mint, { units: BigInt(h.units), decimals: h.decimals }) } catch { /* skip malformed row */ } }
      let sol: bigint | null = null
      try { sol = BigInt(w.solLamports) } catch { /* unknown */ }
      setF({ sol, tokens, loaded: true })
    }).catch(() => { if (live) setF(EMPTY) })
    return () => { live = false }
  }, [s.address, tick])
  return f
}

