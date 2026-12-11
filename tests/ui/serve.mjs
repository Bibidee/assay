// Tiny static server with SPA fallback for the web preview export.
import { createServer } from 'node:http'; import { readFileSync, existsSync, statSync } from 'node:fs'; import { join, extname } from 'node:path';
const root = process.argv[2], port = Number(process.argv[3] ?? 8090);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.json': 'application/json' };
createServer((req, res) => { let p = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!existsSync(p) || statSync(p).isDirectory()) p = join(root, 'index.html'); res.setHeader('content-type', mime[extname(p)] ?? 'application/octet-stream'); res.end(readFileSync(p)); }).listen(port);
