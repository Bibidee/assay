#!/usr/bin/env node
// Fails if any known credential pattern appears in tracked files, or in paths given as arguments
// (e.g. an unpacked APK directory). Used locally and in CI.
import { execSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const patterns = [
  [/CG-[A-Za-z0-9]{20,}/, 'CoinGecko API key'],
  [/jup_[a-f0-9]{40,}/, 'Jupiter API key'],
  [/api-key=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i, 'Helius URL with key'],
  [/-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/, 'PEM private key'],
  [/"private_key"\s*:\s*"-----BEGIN/, 'service-account private key'],
  [/storePassword\s*=\s*\S+/, 'keystore password'],
];

const roots = process.argv.slice(2);
let files = [];
if (roots.length === 0) {
  files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean);
} else {
  const walk = (p) => {
    const s = statSync(p);
    if (s.isDirectory()) for (const f of readdirSync(p)) walk(join(p, f));
    else files.push(p);
  };
  roots.forEach(walk);
}

let bad = 0;
for (const f of files) {
  if (!existsSync(f) || /\.(png|jpg|jpeg|webp|ttf|otf|jar|keystore)$/.test(f) || f.includes('node_modules') || f.endsWith('package-lock.json') || f.endsWith('secret-scan.mjs')) continue;
  let txt;
  try { txt = readFileSync(f, 'latin1'); } catch { continue; }
  for (const [re, name] of patterns) {
    if (re.test(txt)) { console.error(`LEAK? ${name} in ${f}`); bad++; }
  }
}
console.log(bad ? `secret-scan: ${bad} finding(s)` : `secret-scan: clean (${files.length} files)`);
process.exit(bad ? 1 : 0);
