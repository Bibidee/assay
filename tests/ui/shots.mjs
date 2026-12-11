// Renders the web preview at phone size and screenshots each route. PREVIEW FIXTURES ONLY; not device proof.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)(process.env.PW ?? 'playwright');
const base = process.env.BASE ?? 'http://127.0.0.1:8090'; const out = process.env.OUT ?? '/tmp/shots';
const routes = (process.env.ROUTES ?? '/,/explore,/scan,/wallet,/more,/token/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN,/pay/0123456789abcdef01234567,/merchant,/earn,/rwa,/policy,/watch,/diagnostics').split(',');
const schemes = (process.env.SCHEMES ?? 'light,dark').split(',');
const browser = await chromium.launch();
for (const scheme of schemes) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); const errs = [];
  if (process.env.SIGNED !== '0') await page.addInitScript(() => localStorage.setItem('assay-preview-signed-in', '1'));
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  for (const r of routes) {
    await page.goto(base + r, { waitUntil: 'networkidle' }); await page.waitForTimeout(900);
    const name = (process.env.SIGNED === '0' ? 'out-' : '') + (r === '/' ? 'home' : r.slice(1).replace(/\//g, '_')).slice(0, 24);
    await page.screenshot({ path: `${out}/${scheme}-${name}.png`, fullPage: process.env.FULL === '1' });
  }
  console.log(scheme, 'errors:', [...new Set(errs)].slice(0, 6));
  await ctx.close();
}
await browser.close();
