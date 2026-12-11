// Non-broadcast MAINNET simulation of Jupiter Lend withdraw/redeem for a public holder: nothing is signed or sent (sigVerify=false).
// Validates the exact instruction layout, strict lend validation and share/asset movement accounting against live mainnet state.
import { PublicKey } from '@solana/web3.js';
import { composeEarn, decodeMessage, validateMessage, EARN_ALLOWED_PROGRAMS } from '@assay/transactions';
const H = process.env.HELIUS_API_KEY!, J = process.env.JUPITER_API_KEY!;
const rpc = async (m: string, p: unknown[]) => (await (await fetch(`https://mainnet.helius-rpc.com/?api-key=${H}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: m, params: p }) })).json() as any).result;
const jup = async (path: string, body?: unknown) => (await (await fetch(`https://api.jup.ag${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-api-key': J, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json() as any);
const markets = await jup('/lend/v1/earn/tokens'); const out: any[] = [];
for (const sym of ['jlUSDC', 'jlWSOL']) {
  const mk = markets.find((m: any) => m.symbol === sym); const dec = mk.decimals;
  const big = (await rpc('getTokenLargestAccounts', [mk.address])).value[0]; const info = (await rpc('getAccountInfo', [big.address, { encoding: 'jsonParsed' }])).value.data.parsed.info; const owner = info.owner; const shares = BigInt(big.amount);
  for (const action of ['withdraw', 'redeem'] as const) {
    const per = BigInt(mk.convertToAssets); const unit = 10n ** BigInt(dec);
    const amount = action === 'redeem' ? shares : ((shares * per) / unit) / 4n; // partial withdrawal: a quarter of the position value
    const ixs = action === 'redeem' ? await jup('/lend/v1/earn/redeem-instructions', { asset: mk.assetAddress, signer: owner, shares: shares.toString() }) : await jup('/lend/v1/earn/withdraw-instructions', { asset: mk.assetAddress, signer: owner, amount: amount.toString() });
    const bh = (await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }])).value.blockhash;
    const c = composeEarn({ user: new PublicKey(owner), instructions: ixs.instructions, blockhash: bh });
    const dec2 = decodeMessage(c.messageBytes, []);
    const viol = validateMessage(dec2, { user: owner, allowedPrograms: EARN_ALLOWED_PROGRAMS, mints: [mk.assetAddress, mk.address], maxSystemTransferLamports: 0n, maxRouteInstructions: 3, maxComputeUnitPriceMicroLamports: 5_000_000n, lend: { action, owner, asset: mk.assetAddress, shareMint: mk.address, amount: action === 'redeem' ? shares : amount } });
    const sim = await rpc('simulateTransaction', [c.wireBase64, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed' }]);
    out.push({ sym, action, holderShares: shares.toString(), validationViolations: viol.map((v) => v.code), simulated: sim.value.err == null, err: sim.value.err, unitsConsumed: sim.value.unitsConsumed, instructionKinds: dec2.instructions.map((i) => i.kind) });
  }
}
console.log(JSON.stringify({ note: 'MAINNET simulation only (nothing signed, nothing broadcast)', at: new Date().toISOString(), results: out }, null, 2));
