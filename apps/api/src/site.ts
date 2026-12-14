import { PRIVACY_HTML, TERMS_HTML } from './site-content.js';
import type { Env } from './env.js';

/** Public, read-only information pages (no cookies, no scripts, no third-party requests). Served by the Worker itself, so they cost nothing extra. */
const REPO = 'https://github.com/Bibidee/assay';
const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="description" content="ASSAY: know before you sign. Independent CoinGecko evidence for every Solana swap and payment."><style>body{font:16px/1.55 system-ui,sans-serif;max-width:720px;margin:0 auto;padding:24px;color:#16102c;background:#f6f2ea}h1{font-size:28px}a{color:#5b3df5}code{background:#e9e2f7;padding:1px 4px;border-radius:4px}nav a{margin-right:14px}.card{background:#fff;border:1px solid #e0d8c8;border-radius:12px;padding:16px;margin:16px 0}</style></head><body><nav><a href="/">ASSAY</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/support">Support</a></nav>${body}<p style="color:#6b6385;font-size:13px">Market data provided by CoinGecko. ASSAY is non-custodial and is not financial advice.</p></body></html>`;

const HOME = `<h1>ASSAY</h1><p><strong>Know before you sign.</strong> A native Android app for Solana Seeker that puts independent CoinGecko market evidence, your own policy, an executable Jupiter quote and the exact transaction digest in front of you before your wallet is asked to sign, then verifies the outcome from chain data.</p>
<div class="card"><strong>Download</strong><p>Signed APKs and SHA-256 checksums are published on <a href="${REPO}/releases">GitHub Releases</a>. Verify with <code>sha256sum -c SHA256SUMS</code>. The production app (<code>app.assay.seeker</code>) uses Solana mainnet; the judge build (<code>app.assay.seeker.judge</code>) uses devnet test assets only.</p></div>
<p>ASSAY never holds keys or funds; your wallet signs every transaction.</p>
<p><a href="${REPO}">Source, documentation and evidence</a> · <a href="${REPO}/blob/main/docs/SUBMISSION.md">Submission overview</a></p>`;

const SUPPORT = `<h1>Support</h1><p>Report problems, ask questions or request deletion of off-chain records by opening an issue at <a href="${REPO}/issues">${REPO}/issues</a>. Please do not post private keys, seed phrases or secrets: ASSAY will never ask for them. Wallet addresses and transaction signatures are public data.</p><p>Documentation: <a href="${REPO}">${REPO}</a>. Security issues: open an issue titled "Security" without exploit details and the publisher will respond.</p>`;

const html = (body: string) => new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'" } });

export function sitePage(path: string, _env?: Env): Response | null {
  switch (path) {
    case '': case '/': return html(page('ASSAY — know before you sign', HOME));
    case '/privacy': return html(page('ASSAY Privacy Policy', PRIVACY_HTML));
    case '/terms': return html(page('ASSAY Terms of Service', TERMS_HTML));
    case '/support': return html(page('ASSAY Support', SUPPORT));
    default: return null;
  }
}
