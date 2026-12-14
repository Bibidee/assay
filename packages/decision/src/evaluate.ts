import { E18, parseScaled, parseUnits, ratioBps, valueOf } from './fixed.js';
import { payPremium, quoteGapBps } from './pay.js';
import { DEFAULT_HARD } from './defaults.js';
import { buildChecks } from './checks.js';
import type { Decision, EvidenceSet, HardInvariants, Intent, LiquidityObservation, Observation, PriceObservation, Quote, Reason, SoftPolicy, Status } from './types.js';
import { TOKEN_2022_PROGRAM, USDC_MAINNET, WSOL_MINT } from './types.js';

/** Canonical, deeply liquid mints whose identity is allowlisted; pool-level evidence is not required (price still is). */
export const CANONICAL_LIQUID = new Set<string>([WSOL_MINT, USDC_MAINNET, 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);

export interface EvaluateInput {
  intent: Intent;
  quote?: Quote;
  evidence: EvidenceSet;
  policy: SoftPolicy;
  hard?: HardInvariants;
  nowMs: number;
  /** Acknowledged soft review codes the user explicitly accepted. Never applies to hard failures. */
  acknowledged?: string[];
}

const fresh = (o: { expiresAtMs: number }, nowMs: number) => o.expiresAtMs > nowMs;

function latest<T extends Observation>(obs: T[], mint: string, now: number): { o?: T; stale?: T } {
  const m = obs.filter((x) => x.mint === mint && x.coverage !== 'missing').sort((a, b) => b.fetchedAtMs - a.fetchedAtMs);
  const f = m.find((x) => fresh(x, now));
  return f ? { o: f } : { stale: m[0] };
}

/**
 * Deterministic decision: hard invariants first (non-overridable), then soft user policy.
 * Unknown (missing evidence) is distinct from fail and pass; unknown never becomes eligible.
 */
export function evaluate(inp: EvaluateInput): Decision {
  const { intent, quote, evidence, policy, nowMs } = inp;
  const hard = inp.hard ?? DEFAULT_HARD;
  const reasons: Reason[] = [];
  const add = (r: Reason) => reasons.push(r);
  /** Evidence actually evaluated per check (a check passes only when its input existed and was within bounds; absence of a failure is not a pass). */
  const ran: Record<string, number> = {};
  const did = (id: string) => { ran[id] = (ran[id] ?? 0) + 1; };
  const marketAware = intent.operation === 'swap' || intent.operation === 'pay-any-token' || intent.operation === 'earn-deposit';

  // ---- HARD: chain identity -------------------------------------------------
  if (!hard.allowedNetworks.includes(intent.network)) add({ code: 'NETWORK_NOT_ALLOWED', kind: 'hard', outcome: 'fail', message: `Network ${intent.network} is not enabled in this build.` });

  const checkAsset = (a: { mint: string; decimals: number; tokenProgram: string }, label: string) => {
    if (a.mint === 'SOL') return;
    const f = evidence.mintFacts[a.mint];
    if (!f) { add({ code: 'MINT_MISMATCH', kind: 'hard', outcome: 'unknown', message: `${label}: mint not verified on-chain; refusing to trust provider identity alone.`, metric: 'onchain_mint', observed: 'missing' }); return; }
    did('mint-identity'); did('token-extensions');
    if (f.mint !== a.mint) add({ code: 'MINT_MISMATCH', kind: 'hard', outcome: 'fail', message: `${label}: on-chain mint ${f.mint} does not match intent ${a.mint}.` });
    if (f.decimals !== a.decimals) add({ code: 'DECIMALS_MISMATCH', kind: 'hard', outcome: 'fail', message: `${label}: decimals ${a.decimals} in intent but ${f.decimals} on-chain.`, observed: String(f.decimals), threshold: String(a.decimals) });
    if (f.tokenProgram !== a.tokenProgram) add({ code: 'TOKEN_PROGRAM_MISMATCH', kind: 'hard', outcome: 'fail', message: `${label}: token program mismatch.` });
    const bad = f.extensions.filter((e) => hard.blockedTokenExtensions.includes(e));
    if (bad.length) add({ code: 'UNSUPPORTED_EXTENSION', kind: 'hard', outcome: 'fail', message: `${label}: unsupported Token-2022 extension(s): ${bad.join(', ')}.`, observed: bad.join(',') });
    const canonical = CANONICAL_LIQUID.has(a.mint);
    if (!canonical) { did('freeze-authority'); did('mint-authority'); }
    if (canonical && (f.freezeAuthority || f.mintAuthority)) add({ code: 'OK', kind: 'info', outcome: 'pass', message: `${label}: issuer-controlled stablecoin — the issuer can freeze balances or mint supply. Accepted for canonical mints; disclosed, not hidden.` });
    if (!canonical && f.freezeAuthority && !policy.allowFreezeAuthority) add({ code: 'FREEZE_AUTHORITY', kind: 'soft', outcome: 'fail', message: `${label}: a freeze authority exists and can freeze your balance.`, observed: f.freezeAuthority });
    if (!canonical && f.mintAuthority && !policy.allowMintAuthority) add({ code: 'MINT_AUTHORITY', kind: 'soft', outcome: 'fail', message: `${label}: a mint authority exists and can inflate supply.`, observed: f.mintAuthority });
  };
  checkAsset(intent.input, 'Input token');
  if (intent.output) checkAsset(intent.output, 'Output token');
  void TOKEN_2022_PROGRAM;

  // ---- HARD: quote ----------------------------------------------------------
  const needsQuote = intent.operation === 'swap' || intent.operation === 'pay-any-token';
  let q: Quote | undefined;
  did('network');
  if (needsQuote) {
    if (quote) did('quote-present');
    if (!quote) add({ code: 'QUOTE_MISSING', kind: 'hard', outcome: 'unknown', message: 'No executable quote for this amount.' });
    else {
      q = quote; did('quote-fresh'); did('route-programs'); if (intent.operation === 'pay-any-token') did('min-out-covers');
      const age = nowMs - q.fetchedAtMs;
      const maxAge = Math.min(policy.maxQuoteAgeMs, hard.maxQuoteAgeMs);
      if (q.expiresAtMs <= nowMs || age > maxAge) add({ code: 'QUOTE_EXPIRED', kind: 'hard', outcome: 'fail', message: `Quote is ${Math.round(age / 1000)}s old (limit ${Math.round(maxAge / 1000)}s) or past provider expiry.`, observed: String(age), threshold: String(maxAge) });
      const nm = (x: string) => (x === 'SOL' ? WSOL_MINT : x);
      if (q.inMint !== nm(intent.input.mint) || (intent.output && q.outMint !== nm(intent.output.mint))) add({ code: 'QUOTE_MINT_MISMATCH', kind: 'hard', outcome: 'fail', message: 'Quote mints do not match the reviewed intent.' });
      const bad = hard.allowedRoutePrograms.length ? q.routePrograms.filter((p) => !hard.allowedRoutePrograms.includes(p)) : [];
      if (bad.length) add({ code: 'ROUTE_PROGRAM_NOT_ALLOWED', kind: 'hard', outcome: 'fail', message: `Route uses non-approved program(s): ${bad.join(', ')}.`, observed: bad.join(',') });
      if (intent.operation === 'pay-any-token' && BigInt(q.minOutAmount) < parseUnits(intent.amountUnits)) add({ code: 'MIN_OUT_BELOW_SETTLEMENT', kind: 'hard', outcome: 'fail', message: 'Guaranteed minimum output does not cover the exact settlement amount; atomic settlement is not possible on this route.' });
    }
  }

  // ---- SOFT: independent market evidence (CoinGecko) ------------------------
  let premium: Decision['premium'];
  let gap: number | undefined;
  if (marketAware) {
    const inMint = intent.input.mint === 'SOL' ? 'So11111111111111111111111111111111111111112' : intent.input.mint;
    const outAsset = intent.output;
    const outMint = outAsset ? (outAsset.mint === 'SOL' ? 'So11111111111111111111111111111111111111112' : outAsset.mint) : undefined;
    const pin = latest<PriceObservation>(evidence.prices, inMint, nowMs);
    const pout = outMint ? latest<PriceObservation>(evidence.prices, outMint, nowMs) : {};
    const need = (p: { o?: PriceObservation; stale?: PriceObservation }, mint: string, label: string) => {
      if (p.o) return p.o;
      if (p.stale) add({ code: 'PRICE_STALE', kind: 'soft', outcome: 'fail', message: `${label}: CoinGecko price is stale (${Math.round((nowMs - p.stale.fetchedAtMs) / 1000)}s old).`, observedAt: p.stale.fetchedAtMs, metric: 'price_age_ms', observed: String(nowMs - p.stale.fetchedAtMs), threshold: String(policy.maxPriceAgeMs) });
      else add({ code: 'PRICE_UNAVAILABLE', kind: 'soft', outcome: 'unknown', message: `${label}: no independent CoinGecko price for ${mint.slice(0, 6)}…; fair value cannot be assessed.`, metric: 'price', observed: 'missing' });
      return undefined;
    };
    const priceIn = need(pin, inMint, 'Input');
    const priceOut = outMint ? need(pout, outMint, 'Output') : undefined;

    if (priceIn && (priceOut || !outAsset)) did('price-evidence');
    const ageViolation = [priceIn, priceOut].filter((p): p is PriceObservation => !!p).find((p) => nowMs - p.fetchedAtMs > policy.maxPriceAgeMs);
    if (ageViolation) add({ code: 'PRICE_STALE', kind: 'soft', outcome: 'fail', message: `CoinGecko price older than policy limit (${Math.round(policy.maxPriceAgeMs / 1000)}s).`, observedAt: ageViolation.fetchedAtMs, metric: 'price_age_ms', observed: String(nowMs - ageViolation.fetchedAtMs), threshold: String(policy.maxPriceAgeMs) });

    // liquidity / activity / age / concentration for every non-canonical asset in the flow
    const toCheck = [inMint, outMint].filter((m): m is string => !!m && !CANONICAL_LIQUID.has(m));
    for (const m of toCheck) {
      const label = m === inMint ? 'Input asset' : 'Output asset';
      const liq = latest<LiquidityObservation>(evidence.liquidity, m, nowMs).o;
      if (!liq) { add({ code: 'LIQUIDITY_UNAVAILABLE', kind: 'soft', outcome: 'unknown', message: `${label}: pool liquidity evidence unavailable.`, metric: 'reserve_usd' }); }
      else {
        if (liq.reserveUsdE18 === undefined) add({ code: 'LIQUIDITY_UNAVAILABLE', kind: 'soft', outcome: 'unknown', message: `${label}: provider did not report reserves.`, metric: 'reserve_usd' });

        else { did('liquidity'); if (BigInt(liq.reserveUsdE18) < BigInt(policy.minReserveUsdE18)) add({ code: 'LIQUIDITY_LOW', kind: 'soft', outcome: 'fail', message: `${label}: reported pool reserve below your floor. Reserve value is not executable depth.`, metric: 'reserve_usd', observed: liq.reserveUsdE18, threshold: policy.minReserveUsdE18, observedAt: liq.fetchedAtMs }); }
        if (liq.volume24hUsdE18 === undefined) add({ code: 'ACTIVITY_UNAVAILABLE', kind: 'soft', outcome: 'unknown', message: `${label}: provider did not report 24h volume.`, metric: 'volume_24h_usd' });
        else { did('activity'); if (BigInt(liq.volume24hUsdE18) < BigInt(policy.minVolume24hUsdE18)) add({ code: 'ACTIVITY_LOW', kind: 'soft', outcome: 'fail', message: `${label}: 24h volume below your floor.`, metric: 'volume24h_usd', observed: liq.volume24hUsdE18, threshold: policy.minVolume24hUsdE18, observedAt: liq.fetchedAtMs }); }
        // Pool age is reported only by some CoinGecko endpoints. When absent the check is shown as NOT evaluated (never as passed) but does not gate the verdict: it is advisory evidence.
        if (liq.poolCreatedAt) {
          did('pool-age');
          const ageSec = Math.floor((nowMs - Date.parse(liq.poolCreatedAt)) / 1000);
          if (ageSec < policy.minPoolAgeSec) add({ code: 'POOL_YOUNG', kind: 'soft', outcome: 'fail', message: `${label}: pool is only ${Math.max(ageSec, 0)}s old.`, metric: 'pool_age_sec', observed: String(ageSec), threshold: String(policy.minPoolAgeSec), observedAt: liq.fetchedAtMs });
        }
      }
      const h = latest(evidence.holders, m, nowMs).o;
      if (!h || h.top10PctBps === undefined) add({ code: 'CONCENTRATION_UNAVAILABLE', kind: 'soft', outcome: 'unknown', message: `${label}: holder concentration unavailable (not the same as safe).`, metric: 'top10_pct' });
      else if (did('concentration'), h.top10PctBps > policy.maxTop10HolderBps) add({ code: 'CONCENTRATION_HIGH', kind: 'soft', outcome: 'fail', message: `${label}: top-10 holders hold ${(h.top10PctBps / 100).toFixed(1)}% (limit ${(policy.maxTop10HolderBps / 100).toFixed(0)}%). This describes concentration, not fraud.`, metric: 'top10_pct_bps', observed: String(h.top10PctBps), threshold: String(policy.maxTop10HolderBps), observedAt: h.fetchedAtMs });
    }

    // quote gap + premium need prices & quote
    if (q && priceIn && (priceOut || !outAsset)) {
      const inUnits = BigInt(q.inAmount);
      const outUnits = BigInt(q.outAmount);
      try {
        if (outAsset && priceOut) {
          did('quote-gap');
          gap = quoteGapBps(inUnits, intent.input.decimals, BigInt(priceIn.priceE18), outUnits, outAsset.decimals, BigInt(priceOut.priceE18));
          if (gap > policy.maxQuoteGapBps) add({ code: 'QUOTE_GAP_HIGH', kind: 'soft', outcome: 'fail', message: `Executable quote is ${(gap / 100).toFixed(2)}% worse than the independent reference value (limit ${(policy.maxQuoteGapBps / 100).toFixed(2)}%).`, metric: 'quote_gap_bps', observed: String(gap), threshold: String(policy.maxQuoteGapBps) });
          if (intent.operation === 'pay-any-token' && !reasons.some((r) => r.code === 'MIN_OUT_BELOW_SETTLEMENT')) {
            did('conversion-premium');
            premium = payPremium({ maxInUnits: inUnits, inDecimals: intent.input.decimals, inPriceE18: BigInt(priceIn.priceE18), settlementUnits: parseUnits(intent.amountUnits), outDecimals: outAsset.decimals, outPriceE18: BigInt(priceOut.priceE18), expectedOutUnits: outUnits, minOutUnits: BigInt(q.minOutAmount), separateFeesV18: q.feeUsdE18 ? BigInt(q.feeUsdE18) : 0n });
            const worst = premium.worstCasePremiumBps;
            if (worst > policy.maxConversionPremiumBps) add({ code: 'PREMIUM_EXCEEDS_POLICY', kind: 'soft', outcome: 'fail', message: `Worst-case conversion premium ${(worst / 100).toFixed(2)}% exceeds your ${(policy.maxConversionPremiumBps / 100).toFixed(2)}% limit (expected ${(premium.expectedPremiumBps / 100).toFixed(2)}%).`, metric: 'worst_case_premium_bps', observed: String(worst), threshold: String(policy.maxConversionPremiumBps) });
          }
        }
      } catch {
        add({ code: 'PREMIUM_UNKNOWN', kind: 'soft', outcome: 'unknown', message: 'Premium could not be computed from available evidence.' });
      }
    } else if (needsQuote && q && policy.requireIndependentPrice) {
      add({ code: 'MARKET_EVIDENCE_REQUIRED', kind: 'soft', outcome: 'unknown', message: 'This protected flow requires independent market evidence, which is unavailable. Use the explicitly limited raw transfer instead.' });
    }
  }

  const d = finalize(reasons, premium, gap, nowMs, inp.acknowledged ?? [], policy);
  const { checks, summary } = buildChecks(intent, d.reasons.filter((r) => !(r.code === 'OK' && r.kind === 'info')), ran);
  // The all-clear sentence is derived from the actual check results: an unknown check is never described as passed.
  if (!d.reasons.length) d.reasons.push({ code: 'OK', kind: 'info', outcome: 'pass', message: okMessage(checks) });
  return { ...d, checks, checkSummary: summary };
}

/** Plain-language all-clear that never counts an unknown check as passed. */
export function okMessage(checks: { label: string; outcome: string; id: string }[]): string {
  const unknown = checks.filter((c) => c.outcome === 'unknown');
  const passed = checks.filter((c) => c.outcome === 'pass').length;
  const tail = 'This is not a prediction of price or execution.';
  if (!unknown.length) return passed ? `All applicable checks passed at the observed time. ${tail}` : `No evidence-dependent checks apply to this action. ${tail}`;
  const names = unknown.map((c) => c.label.replace(/ \(your policy\)$/, '')).join('; ');
  return `${passed ? 'Available checks passed' : 'No check could be completed'}. Could not be verified: ${names}. ${tail}`;
}

function finalize(reasons: Reason[], premium: Decision['premium'], gap: number | undefined, nowMs: number, acked: string[], policy: SoftPolicy): Decision {
  const hardFail = reasons.some((r) => r.kind === 'hard' && r.outcome === 'fail');
  const hardUnknown = reasons.some((r) => r.kind === 'hard' && r.outcome === 'unknown');
  const softFails = reasons.filter((r) => r.kind === 'soft' && r.outcome === 'fail');
  const softUnknowns = reasons.filter((r) => r.kind === 'soft' && r.outcome === 'unknown');
  let status: Status;
  let needsAck = false;
  if (hardFail) status = 'blocked';
  else if (hardUnknown) status = 'unknown';
  else {
    const premiumFail = softFails.find((r) => r.code === 'PREMIUM_EXCEEDS_POLICY');
    const blockingSoft = premiumFail && policy.premiumMode === 'block';
    const unackedFails = softFails.filter((r) => !acked.includes(r.code));
    // Safety rules are not overridable by acknowledgement: block-mode premium stays blocked and missing evidence stays unknown.
    if (blockingSoft) status = 'blocked';
    else if (softUnknowns.length) status = 'unknown';
    else if (unackedFails.length) { status = 'review'; needsAck = true; }
    else status = 'eligible';
  }
  return { status, reasons, premium, quoteGapBps: gap, evaluatedAtMs: nowMs, needsAcknowledgement: needsAck };
}

export { E18, parseScaled, ratioBps, valueOf };
