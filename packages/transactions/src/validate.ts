import { PROGRAMS } from './programs.js';
import { ata } from './compose.js';
import { PublicKey } from '@solana/web3.js';
import type { DecodedMessage } from './decode.js';
import { checkGuard, guardContext, isGuard } from './guards.js';
import { checkLend, type LendSpec } from './lend.js';

export type Violation = { code: string; message: string; instruction?: number };

export interface Expectations {
  user: string;
  allowedPrograms: string[];
  /** mints the user's own token accounts may be created for / touched */
  mints: string[];
  /** exact settlement transfer expected (pay flows); absent for swap/earn */
  settlement?: { recipient: string; mint: string; units: bigint; decimals: number; reference?: string };
  /** for direct sends */
  directSol?: { recipient: string; lamports: bigint };
  /** maximum lamports the user may move via system transfers (wrapping input, not fees) */
  maxSystemTransferLamports: bigint;
  /** Jupiter / Earn route instruction may appear at most this many times */
  maxRouteInstructions: number;
  /** compute unit price ceiling (micro-lamports) to prevent fee-bloat */
  maxComputeUnitPriceMicroLamports: bigint;
  /** total priority fee the compute-budget instructions may imply (price x limit); default 2,000,000 lamports */
  maxPriorityFeeLamports?: bigint;
  /** Jupiter Lend operation the message must contain exactly once (Earn) */
  lend?: LendSpec;
  /** accept bounded, read-only wallet-injected guard assertions (post-signing validation only) */
  allowWalletGuards?: boolean;
}

/**
 * Pre-signing static validation of the exact message bytes. Rejects (not warns on) anything the intent did not authorize:
 * unknown programs, token approvals/delegates/authority changes, closing anyone else's accounts, unexpected token transfers,
 * extra signers, fee-payer mismatch, unresolved lookup tables. Hard protocol bounds must be in the signed message.
 */
export function validateMessage(m: DecodedMessage, e: Expectations): Violation[] {
  const v: Violation[] = [];
  const push = (code: string, message: string, instruction?: number) => v.push({ code, message, instruction });
  if (m.feePayer !== e.user) push('FEE_PAYER', 'Fee payer is not the authorizing user');
  if (m.requiredSignatures !== 1 || m.signers[0] !== e.user) push('EXTRA_SIGNER', `Message requires ${m.requiredSignatures} signature(s); only the user may sign`);
  if (m.unresolvedLookups.length) push('UNRESOLVED_LOOKUP', 'Address lookup tables were not resolved; cannot verify account roles');
  const userAtas = new Set(e.mints.map((mt) => ata(new PublicKey(e.user), new PublicKey(mt)).toBase58()));
  const userAtas22 = new Set(e.mints.map((mt) => ata(new PublicKey(e.user), new PublicKey(mt), new PublicKey(PROGRAMS.token2022)).toBase58()));
  const isUserAta = (a: string) => userAtas.has(a) || userAtas22.has(a);
  let routeCount = 0, settlementSeen = 0, sysLamports = 0n, solDirectSeen = 0, lendSeen = 0, guardSeen = 0, priceSeen = 0, limitSeen = 0, cuLimit: number | undefined, cuPrice = 0n;
  const gctx = guardContext(m, e.user);

  for (const ix of m.instructions) {
    if (isGuard(ix)) { guardSeen++; if (!e.allowWalletGuards) push('GUARD_NOT_ALLOWED', 'Wallet-injected instructions are not permitted before signing', ix.index); else v.push(...checkGuard(ix, gctx)); continue; }
    if (!e.allowedPrograms.includes(ix.program)) { push('PROGRAM_NOT_ALLOWED', `Unapproved program ${ix.program}`, ix.index); continue; }
    switch (ix.kind) {
      case 'jupiter.route': routeCount++; break;
      case 'jupiter.lend': lendSeen++; if (!e.lend) push('LEND_UNEXPECTED', 'A lending instruction was not part of the reviewed intent', ix.index); else v.push(...checkLend(ix, e.lend)); break;
      case 'computeBudget': {
        const d = ix.data;
        if (d.length === 0) { push('COMPUTE_BUDGET', 'Empty compute budget instruction', ix.index); break; }
        if ((d[0] === 3 || d[0] === 2) && (d[0] === 3 ? priceSeen++ : limitSeen++) > 0) push('COMPUTE_BUDGET', 'Duplicate compute budget instruction', ix.index);
        if (d[0] === 3 && d.length === 9) { const price = Buffer.from(d).readBigUInt64LE(1); cuPrice = price; if (price > e.maxComputeUnitPriceMicroLamports) push('PRIORITY_FEE', `Compute unit price ${price} exceeds bound`, ix.index); }
        else if (d[0] === 2 && d.length === 5) { cuLimit = Buffer.from(d).readUInt32LE(1); if (cuLimit > 1_400_000) push('COMPUTE_LIMIT', 'Compute unit limit above 1.4M', ix.index); }
        else if (d[0] !== 1 && d[0] !== 4) push('COMPUTE_BUDGET', `Unexpected compute budget instruction ${d[0]}`, ix.index);
        break;
      }
      case 'system.transfer': {
        const { from, to, lamports } = ix.detail!;
        if (from !== e.user) { push('SYSTEM_TRANSFER_SOURCE', 'System transfer not from the user', ix.index); break; }
        const l = BigInt(lamports!);
        if (e.directSol && to === e.directSol.recipient && l === e.directSol.lamports) { solDirectSeen++; break; }
        if (!isUserAta(to!)) { push('SYSTEM_TRANSFER_DEST', `SOL sent to unexpected account ${to}`, ix.index); break; }
        sysLamports += l; break;
      }
      case 'token.syncNative': if (!isUserAta(ix.detail!.account!)) push('SYNC_NATIVE', 'syncNative on non-user account', ix.index); break;
      case 'token.closeAccount': {
        const d = ix.detail!;
        if (!isUserAta(d.account!)) push('CLOSE_ACCOUNT', `Closes account ${d.account} that is not the user's own token account`, ix.index);
        if (d.destination !== e.user) push('CLOSE_DEST', 'Close destination is not the user', ix.index);
        break;
      }
      case 'token.transferChecked': {
        const d = ix.detail!; const s = e.settlement;
        if (!s) { if (!isUserAta(d.dest!)) push('TRANSFER_UNEXPECTED', 'Token transfer out of the user not covered by the reviewed intent', ix.index); break; }
        const recipAta = ata(new PublicKey(s.recipient), new PublicKey(s.mint)).toBase58();
        const recipAta22 = ata(new PublicKey(s.recipient), new PublicKey(s.mint), new PublicKey(PROGRAMS.token2022)).toBase58();
        const okDest = d.dest === recipAta || d.dest === recipAta22;
        if (d.authority !== e.user) push('TRANSFER_AUTHORITY', 'Token transfer authority is not the user', ix.index);
        if (d.mint === s.mint && okDest && BigInt(d.amount!) === s.units && Number(d.decimals) === s.decimals) {
          settlementSeen++;
          if (s.reference && !ix.accounts.some((a) => a.pubkey === s.reference)) push('REFERENCE_MISSING', 'Request reference is not bound into the transfer', ix.index);
        } else push('TRANSFER_UNEXPECTED', `Unexpected token transfer of ${d.amount} (mint ${d.mint}) to ${d.dest}`, ix.index);
        break;
      }
      case 'token.transfer': push('UNCHECKED_TRANSFER', 'Unchecked token transfer (no mint/decimals binding) is not permitted', ix.index); break;
      case 'ata.createIdempotent': case 'ata.create': {
        const d = ix.detail!;
        const ownerOk = d.owner === e.user || (e.settlement && d.owner === e.settlement.recipient);
        if (!ownerOk) push('ATA_OWNER', `Creates a token account for unexpected owner ${d.owner}`, ix.index);
        if (!e.mints.includes(d.mint!)) push('ATA_MINT', `Creates a token account for unexpected mint ${d.mint}`, ix.index);
        if (d.funder !== e.user) push('ATA_FUNDER', 'Account creation funded by someone other than the user', ix.index);
        break;
      }
      case 'memo': break;
      default: push('INSTRUCTION_NOT_ALLOWED', `Instruction ${ix.kind} is not permitted`, ix.index);
    }
  }
  if (e.lend && lendSeen !== 1) push('LEND_COUNT', `Expected exactly one lending instruction, found ${lendSeen}`);
  if (guardSeen > gctx.maxGuards) push('GUARD_COUNT', `Too many wallet-added assertions (${guardSeen} > ${gctx.maxGuards})`);
  const priority = (cuPrice * BigInt(cuLimit ?? 200_000)) / 1_000_000n; if (priority > (e.maxPriorityFeeLamports ?? 2_000_000n)) push('PRIORITY_FEE_TOTAL', `Priority fee ${priority} lamports exceeds the cap`);
  if (sysLamports > e.maxSystemTransferLamports) push('SYSTEM_TRANSFER_TOTAL', `User system transfers ${sysLamports} lamports exceed bound ${e.maxSystemTransferLamports}`);
  if (routeCount > e.maxRouteInstructions) push('ROUTE_COUNT', 'Too many route instructions');
  if (e.settlement && settlementSeen !== 1) push('SETTLEMENT_COUNT', `Expected exactly one settlement transfer, found ${settlementSeen}`);
  if (e.directSol && solDirectSeen !== 1) push('DIRECT_SOL_COUNT', `Expected exactly one direct SOL transfer, found ${solDirectSeen}`);
  return v;
}

export const SIGNATURE_FEE_LAMPORTS = 5_000n;
export const ATA_RENT_ALLOWANCE = 2_100_000n; // token account rent (Token-2022 ATAs with immutable-owner are slightly larger than 2,039,280)
/**
 * Upper bound on lamports the user may spend on top of the authorized transfer amount, derived from the message itself:
 * signature fee + priority fee (price x limit) + rent for every associated token account the message creates.
 */
export function feeAllowance(m: DecodedMessage): { total: bigint; base: bigint; priority: bigint; rent: bigint; ataCreates: number; computeUnitLimit: bigint } {
  let price = 0n, limit: bigint | undefined, ataCreates = 0, nonBuiltin = 0n;
  for (const ix of m.instructions) {
    if (ix.kind === 'ata.createIdempotent' || ix.kind === 'ata.create') ataCreates++;
    if (ix.program !== PROGRAMS.computeBudget) nonBuiltin++;
    if (ix.program === PROGRAMS.computeBudget) {
      const d = ix.data;
      if (d[0] === 3 && d.length === 9) price = Buffer.from(d).readBigUInt64LE(1);
      else if (d[0] === 2 && d.length === 5) limit = BigInt(Buffer.from(d).readUInt32LE(1));
    }
  }
  if (limit === undefined) limit = nonBuiltin * 200_000n > 1_400_000n ? 1_400_000n : nonBuiltin * 200_000n;
  const priority = (price * limit + 999_999n) / 1_000_000n; const rent = BigInt(ataCreates) * ATA_RENT_ALLOWANCE;
  return { total: SIGNATURE_FEE_LAMPORTS * BigInt(m.requiredSignatures) + priority + rent, base: SIGNATURE_FEE_LAMPORTS * BigInt(m.requiredSignatures), priority, rent, ataCreates, computeUnitLimit: limit };
}

/**
 * The SOL a reviewed transaction can take from the payer, itemised. `maxTotalLamports` equals the bound that simulation and post-execution
 * reconciliation enforce (principal + signature fees + priority fee + rent of accounts the message creates), so what is displayed is what is enforced.
 */
/** Most a wallet may add as priority fee on top of the reviewed message before the executed result is rejected (a wallet may adjust fees; observed: 375 lamports). */
export const WALLET_PRIORITY_HEADROOM_LAMPORTS = 100_000n;
export function costBreakdown(m: DecodedMessage, solPrincipalLamports: bigint): { principalLamports: string; networkFeeLamports: string; priorityFeeLamports: string; walletHeadroomLamports: string; accountCreationLamports: string; accountsCreated: number; maxTotalLamports: string } {
  const a = feeAllowance(m);
  return { principalLamports: solPrincipalLamports.toString(), networkFeeLamports: a.base.toString(), priorityFeeLamports: a.priority.toString(), walletHeadroomLamports: WALLET_PRIORITY_HEADROOM_LAMPORTS.toString(), accountCreationLamports: a.rent.toString(), accountsCreated: a.ataCreates, maxTotalLamports: (solPrincipalLamports + a.total + WALLET_PRIORITY_HEADROOM_LAMPORTS).toString() };
}
