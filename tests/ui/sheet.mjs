import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)(process.env.PW ?? 'playwright');
import { readdirSync, readFileSync } from 'node:fs';
const [dir, scheme, outFile] = process.argv.slice(2);
const files = readdirSync(dir).filter((f) => f.startsWith(scheme + '-') && f.endsWith('.png') && !f.includes('flow')).sort();
const html = `<body style="margin:0;background:#888;display:flex;flex-wrap:wrap;gap:8px;padding:8px;width:${files.length > 4 ? 4 * 398 : files.length * 398}px">${files.map((f) => `<img src="data:image/png;base64,${readFileSync(dir + '/' + f).toString('base64')}" width="390">`).join('')}</body>`;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); await p.setContent(html); await p.screenshot({ path: outFile, fullPage: true }); await b.close();
console.log(files.join(' '));
