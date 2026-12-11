// Interactive preview flow: decision -> acknowledge -> prepared. FIXTURE DATA, not a device run.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)(process.env.PW ?? 'playwright');
const base = process.env.BASE ?? 'http://127.0.0.1:8090'; const out = process.env.OUT ?? '/tmp/shots';
const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); await page.addInitScript(() => localStorage.setItem('assay-preview-signed-in', '1'));
  const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await page.goto(base + '/token/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Test this swap' }).click(); await page.waitForTimeout(900);
  await page.getByText('Evidence', { exact: true }).last().scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -380));
  await page.screenshot({ path: `${out}/${scheme}-flow-1-verdict.png` });
  await page.evaluate(() => window.scrollBy(0, 760)); await page.waitForTimeout(200); await page.screenshot({ path: `${out}/${scheme}-flow-2-evidence.png` });
  await page.getByRole('checkbox').first().click(); await page.getByRole('button', { name: 'Prepare for signing' }).click(); await page.waitForTimeout(900);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(200); await page.screenshot({ path: `${out}/${scheme}-flow-3-prepared.png` });
  console.log(scheme, errs.slice(0, 3));
  await ctx.close();
}
await browser.close();
