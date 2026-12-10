// Local test helper: forwards /cg/* and /jup/* to the real providers (adds nothing; the Worker supplies its own key headers).
// Needed only because the sandbox's workerd cannot resolve external DNS. Run with NODE_USE_ENV_PROXY=1.
import http from 'node:http';
const map = { '/cg': 'https://pro-api.coingecko.com/api/v3', '/jup': 'https://api.jup.ag' };
http.createServer(async (req, res) => {
  const pre = Object.keys(map).find((p) => req.url.startsWith(p));
  if (!pre) { res.writeHead(404).end(); return; }
  const chunks = []; for await (const c of req) chunks.push(c);
  const headers = { ...req.headers }; delete headers.host; delete headers['content-length'];
  const r = await fetch(map[pre] + req.url.slice(pre.length), { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
  res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json' });
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(8788, '127.0.0.1', () => console.log('forwarder on 8788'));
