/**
 * find.js: whether a repository holds a small Node server of its own, and where it starts. check.js asks it before anything runs, server.js when it puts the server together.
 */
export const dirOf = (p) => p.slice(0, p.lastIndexOf('/') + 1).replace(/\/$/, '');
export const join = (...p) => { const out = []; for (const s of p.join('/').split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };
const TRY = ['', '.mjs', '.js', '.cjs', '.jsx', '.ts', '.tsx', '.json', '.css', '/index.mjs', '/index.js', '/index.cjs', '/index.ts', '/index.json'];
const clean = (p) => { const out = []; for (const s of p.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };
// As in build/npm.js, which is too much to load for a question
export const fileIn = (has, path, more = TRY) => { const p = clean(path); for (const t of more) if (has(p + t)) return p + t; if (/\.js$/.test(p)) for (const t of ['.ts', '.tsx']) if (has(p.slice(0, -3) + t)) return p.slice(0, -3) + t; return null; };
const WEB = ['express', 'koa', 'fastify', '@hapi/hapi', 'hapi', 'restify', 'polka', 'json-server', 'apollo-server', '@nestjs/core', 'micro', '@hono/node-server', 'express-generator', 'http-server'];

/** Every server in it, the likeliest first: { dir, pkg, entry, web }. */
export async function findServer(paths, read) {
  const has = new Set(paths), out = [];
  for (const p of paths.filter((x) => /(^|\/)package\.json$/.test(x) && !/(^|\/)(node_modules|examples?|tests?|__tests__|fixtures|templates|docs?)\//.test(x) && x.split('/').length < 5).slice(0, 30)) {
    let pkg; try { pkg = JSON.parse((await read(p)).replace(/^\uFEFF/, '')); } catch { continue; }
    const dir = dirOf(p), deps = { ...pkg.devDependencies, ...pkg.dependencies }, web = WEB.find((w) => deps[w]);
    const said = [pkg.scripts?.start, pkg.scripts?.server, pkg.scripts?.['start:server'], pkg.scripts?.dev, pkg.scripts?.serve, pkg.scripts?.['server:dev'], pkg.scripts?.watch, ...Object.values(pkg.scripts || {})].filter(Boolean).flatMap((s) => [...s.matchAll(/\b(?:node|nodemon|ts-node|ts-node-dev|tsx|babel-node|pm2 start)\s+((?:-{1,2}[\w-]+(?:[= ](?!-)[\w./-]+(?=\s+\S))?\s+)*)([\w./-]+)/g)].map((m) => m[2]));
    const cand = [...said, pkg.main, 'server.js', 'index.js', 'app.js', 'main.js', 'src/index.js', 'src/server.js', 'src/app.js', 'server/index.js', 'server/server.js', 'server/app.js', 'backend/server.js', 'backend/index.js', 'backend/app.js', 'api/index.js', 'bin/www', 'src/index.ts', 'src/server.ts', 'src/app.ts', 'server.ts', 'index.ts', 'src/main.ts', 'server/index.ts'].filter(Boolean);
    for (const c of cand) {
      const f = fileIn((x) => has.has(x), join(dir, c), ['', '.js', '.ts', '.mjs', '/index.js', '/index.ts']) || (/^dist\/|^build\//.test(c.replace(/^\.\//, '')) && fileIn((x) => has.has(x), join(dir, c.replace(/^(\.\/)?(dist|build)\//, 'src/').replace(/\.js$/, '')), ['.ts', '.js']));
      if (!f || !/\.(m?js|cjs|ts)$|bin\/\w+$/.test(f)) continue; const body = (await read(f)).replace(/^\s*\/\/.*$/gm, '');
      if (/\blisten\s*\(|createServer|\.serve\s*\(|NestFactory|standalone/.test(body) || (web && said.includes(c) && /require|import/.test(body) && !/ReactDOM/.test(body))) { out.push({ dir, pkg, entry: f, web: web || (/createServer/.test(body) ? 'http' : null), score: (web ? 5 : 0) + (pkg.dependencies?.[web] ? 2 : 0) + (said.includes(c) ? 2 : 0) + (/server|backend|api/.test(dir) ? 1 : 0) - dir.split('/').filter(Boolean).length }); break; }
    }
  }
  if (!out.length) for (const p of paths.filter((x) => /(^|\/)package\.json$/.test(x) && x.split('/').length < 5)) { try { const pkg = JSON.parse(await read(p)), m = Object.values(pkg.scripts || {}).join(' ').match(/json-server\b[^&|]*?([\w./-]+\.json)/), f = m && join(dirOf(p), m[1]); if (f && has.has(f)) out.push({ dir: dirOf(p), pkg, entry: f, web: 'json-server', score: 1 }); } catch { /* not one */ } }
  return out.filter((x) => x.web).sort((a, b) => b.score - a.score);
}

/** Whether that server does more than hand out files, which is all that many of them do. */
export async function works({ dir, entry, web }, paths, read) {
  if (web === 'json-server') return true;
  const near = paths.filter((p) => /\.(m?[jt]s|cjs)$/.test(p) && (!dir || p.startsWith(`${dir}/`)) && /(^|\/)(routes?|router|routers|controllers?|api|models?|handlers?|modules)(\/|\.\w+$)/i.test(p.slice(dir.length)) && !/(^|\/)(node_modules|client|frontend|public|dist|build|tests?)\//.test(p)).slice(0, 12), files = [entry, ...near.filter((p) => p !== entry)];
  const texts = await Promise.all(files.map((p) => read(p)));
  return texts.some((c) => /\.(get|post|put|patch|delete|all|route)\s*\(\s*(\[\s*)?["'`]\/|@(Get|Post|Controller)\(|method\s*:\s*["'](GET|POST)|\breq(uest)?\.(url|method)\b/i.test(c || ''));
}
/** Whether a page asks a server of its own for something, or sends a form to it. */
export const asksServer = (texts) => texts.some((c) => /(\bfetch|\baxios(\.\w+)?|\$\.(get|post|ajax|getJSON)|\$http(\.\w+)?|\.open)\s*\(\s*(["']\w+["']\s*,\s*)?(\{[^}]{0,80}\burl\s*:\s*)?["'`](\/(?!\/)|https?:\/\/(localhost|127\.0\.0\.1))[^"'`]*["'`$]|<form\b[^>]*\b(action\s*=\s*["']?\/(?!\/)|method\s*=\s*["']?post)/i.test(c || ''));
