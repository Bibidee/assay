import { fromBaseUnits, toBaseUnits } from '@assay/decision'

/** Exact (BigInt) conversions between human amounts and base units. No floating point anywhere on the money path. */
export function parseAmount(human: string, decimals: number): string {
  const t = human.trim().replace(/,/g, '')
  const u = toBaseUnits(t, decimals) // throws on junk or excess precision
  if (u <= 0n) throw new Error('Enter an amount greater than zero')
  return u.toString()
}

/** Display base units as a grouped decimal string, truncated (never rounded up) to maxFrac places. */
export function fmtUnits(units: string | bigint | undefined | null, decimals: number, maxFrac = 4): string {
  if (units === undefined || units === null) return '—'
  let s: string
  try { s = fromBaseUnits(BigInt(units), decimals, Math.min(maxFrac, decimals)) } catch { return '—' }
  const [i, f] = s.split('.')
  const g = (i ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return f && /[1-9]/.test(f) ? `${g}.${f.replace(/0+$/, '')}` : g
}
