/**
 * Fixed-point decimal arithmetic on BigInt. No floating point is used for money.
 * Prices are "E18": USD (or any reference currency) per whole token, scaled by 1e18.
 * Values are "V18": reference-currency value scaled by 1e18.
 */
export const E18 = 10n ** 18n;
export const BPS = 10_000n;

const DEC_RE = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/** Parse a decimal string (incl. exponent form like "3.3e-06") into a scaled bigint, rounding half up (away from zero). */
export function parseScaled(input: string | number | bigint, scale = 18): bigint {
  if (typeof input === 'bigint') return input * 10n ** BigInt(scale);
  const s = (typeof input === 'number' ? numberToPlain(input) : input).trim();
  const m = DEC_RE.exec(s);
  if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) throw new Error(`invalid decimal: ${JSON.stringify(input)}`);
  const sign = m[1] === '-' ? -1n : 1n;
  const intPart = m[2] ?? '';
  const frac = m[3] ?? '';
  const exp = m[4] ? parseInt(m[4], 10) : 0;
  if (Math.abs(exp) > 400) throw new Error('decimal exponent out of range');
  let digits = (intPart + frac).replace(/^0+(?=\d)/, '');
  // value = digits * 10^(exp - frac.length); want scaled by 10^scale
  const shift = exp - frac.length + scale;
  let n = BigInt(digits === '' ? '0' : digits);
  if (shift >= 0) n *= 10n ** BigInt(shift);
  else {
    const div = 10n ** BigInt(-shift);
    const q = n / div;
    const r = n % div;
    n = r * 2n >= div ? q + 1n : q;
  }
  return sign * n;
}

function numberToPlain(n: number): string {
  if (!Number.isFinite(n)) throw new Error('non-finite number');
  return n.toString();
}

/** Format a scaled bigint as a plain decimal string with up to `maxFrac` fraction digits (truncating, trimming zeros). */
export function formatScaled(v: bigint, scale = 18, maxFrac = scale): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const base = 10n ** BigInt(scale);
  const ip = a / base;
  let fp = (a % base).toString().padStart(scale, '0').slice(0, maxFrac).replace(/0+$/, '');
  return `${neg ? '-' : ''}${ip.toString()}${fp ? '.' + fp : ''}`;
}

/** Base-unit string -> bigint with validation (decimal strings only, no sign, no leading junk). */
export function parseUnits(s: string): bigint {
  if (!/^\d{1,40}$/.test(s)) throw new Error(`invalid base-unit string: ${JSON.stringify(s)}`);
  return BigInt(s);
}

/** Human decimal amount ("12.5") to base units for a given decimals; rejects precision beyond decimals. */
export function toBaseUnits(human: string, decimals: number): bigint {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(human.trim());
  if (!m) throw new Error(`invalid amount: ${JSON.stringify(human)}`);
  const frac = m[2] ?? '';
  if (frac.length > decimals) throw new Error(`amount has more than ${decimals} decimal places`);
  return BigInt(m[1]! + frac.padEnd(decimals, '0'));
}

export function fromBaseUnits(units: bigint, decimals: number, maxFrac = decimals): string {
  return formatScaled(units, decimals, maxFrac);
}

/** Value (V18) of `units` base units of a token with `decimals`, priced at priceE18 per whole token. */
export function valueOf(units: bigint, decimals: number, priceE18: bigint): bigint {
  return (units * priceE18) / 10n ** BigInt(decimals);
}

/** Base units worth `valueV18` at `priceE18` (rounded UP — conservative for required input). */
export function unitsForValueCeil(valueV18: bigint, decimals: number, priceE18: bigint): bigint {
  if (priceE18 <= 0n) throw new Error('price must be positive');
  const num = valueV18 * 10n ** BigInt(decimals);
  return (num + priceE18 - 1n) / priceE18;
}

/** (a - b) / b expressed in basis points, rounded half away from zero. Throws on b == 0 (never treats unknown as zero). */
export function ratioBps(a: bigint, b: bigint): bigint {
  if (b === 0n) throw new Error('division by zero');
  const num = a * BPS;
  const sign = (num < 0n) !== (b < 0n) ? -1n : 1n;
  const an = num < 0n ? -num : num;
  const bn = b < 0n ? -b : b;
  const q = an / bn;
  const r = an % bn;
  return sign * (r * 2n >= bn ? q + 1n : q);
}

export function absBig(a: bigint): bigint {
  return a < 0n ? -a : a;
}

export function minBig(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

export function maxBig(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}

/** Deterministic split of `total` base units among weights; remainder distributed one unit at a time by index order. Sum is exact. */
export function splitUnits(total: bigint, weights: bigint[]): bigint[] {
  if (weights.length === 0) throw new Error('no participants');
  const sw = weights.reduce((a, b) => a + b, 0n);
  if (sw <= 0n || weights.some((w) => w < 0n)) throw new Error('invalid weights');
  const base = weights.map((w) => (total * w) / sw);
  let rem = total - base.reduce((a, b) => a + b, 0n);
  const out = [...base];
  for (let i = 0; rem > 0n; i = (i + 1) % out.length) {
    if (weights[i]! > 0n) { out[i]! += 1n; rem -= 1n; }
  }
  return out;
}
