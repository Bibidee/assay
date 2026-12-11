import { PublicKey, Keypair } from '@solana/web3.js';
import { ata } from '../../packages/transactions/src/compose.ts';
const o = Keypair.generate().publicKey, m = Keypair.generate().publicKey;
const t = (n: string, f: () => unknown, k = 300) => { f(); const s = performance.now(); for (let i = 0; i < k; i++) f(); console.log(n, ((performance.now() - s) / k).toFixed(3), 'ms'); };
t('ata (memo, hot)', () => ata(o, m));
t('findProgramAddressSync (uncached)', () => PublicKey.findProgramAddressSync([o.toBuffer(), new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA').toBuffer(), m.toBuffer()], new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')), 100);
