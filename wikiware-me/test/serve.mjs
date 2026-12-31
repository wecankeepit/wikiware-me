// Serves a built site the way Firebase Hosting does (firebase.json's rewrites and headers), for tests: import { serve } from './serve.mjs'; await serve('<output>/..', port)
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.xml': 'text/xml', '.md': 'text/markdown', '.txt': 'text/plain' };
export function serve(folder, port = 0) {
  const { hosting } = JSON.parse(readFileSync(join(folder, 'firebase.json'), 'utf8'));
  const fits = (g, p) => { const not = g.startsWith('!'), rule = new RegExp(`^${(not ? g.slice(1) : g).replace(/[.]/g, '\\.').replace(/\/\*\*/g, '(/.*)?').replace(/^\*\*/, '.*').replace(/(?<![.)])\*/g, '[^/]*')}$`); return rule.test(p) !== not; };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = join(folder, 'public', path);
    if (!existsSync(file) || statSync(file).isDirectory()) { if (path.startsWith('/_/')) { res.writeHead(404, { 'Content-Type': 'text/html' }); return res.end('Not found'); } file = join(folder, 'public/index.html'); }
    for (const h of hosting.headers) if (h.regex ? new RegExp(h.regex).test(path) : fits(h.source, path)) for (const { key, value } of h.headers) res.setHeader(key, value.replaceAll('https://wikiware.me', `http://${req.headers.host}`));   // Safari's engine doesn't take 'self' in a sealed frame, so the site's own name stands beside it
    res.writeHead(200, { 'Content-Type': TYPE[extname(file)] || 'application/octet-stream' }); res.end(readFileSync(file));
  });
  return new Promise((yes) => { server.listen(port, '127.0.0.1', () => yes({ port: server.address().port, close: () => server.close() })); });
}
