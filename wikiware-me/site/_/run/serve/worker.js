// worker.js: runs a server that was put together (server.js) in a Web Worker without an address. Talks to index.js only.
{
  const put = self.postMessage.bind(self), jar = new Map();
  self.addEventListener('message', async function first(e) {
    const m = e.data; if (m.kind !== 'start') return; self.removeEventListener('message', first);
    const { job, kit, rows, parts } = m, t = performance.now(), load = async (f) => (0, eval)(`${await (await fetch(kit + f)).text()}\n//# sourceURL=${f}`);
    try {
      // PostgreSQL starts before Node's globals are here, or it takes this for Node
      if (job.uses.includes('pg')) {  const { PGlite } = await import(`${kit}pglite.js`); const w = parts['pglite.wasm'], i = parts['initdb.wasm'], d = new Blob([parts['pglite.data']]); const db = new PGlite({ pgliteWasmModule: await WebAssembly.compile(w), initdbWasmModule: i && await WebAssembly.compile(i), fsBundle: d }); await db.waitReady; self.__pglite = async () => db; delete self.process; }
      await load('core.js'); const h = self.__host; h.log = (s) => put({ kind: 'log', text: String(s).slice(0, 600) }); h.rows = rows; h.late = m.late; h.oldMongo = job.oldMongo; h.mongo2 = job.mongo2; h.cwd = job.dir ? `/app/${job.dir}` : '/app';
      for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = (...a) => h.log(`${k}: ${a.map((x) => (x instanceof Error ? x.stack || x.message : typeof x === 'object' ? (() => { try { return JSON.stringify(x); } catch { return String(x); } })() : String(x))).join(' ')}`);
      Object.assign(h.env, job.env); for (const [p, u] of Object.entries(job.files)) h.place(p, u); for (const [p, b] of Object.entries(job.beside)) h.place(p, self.Buffer.from(b));
      const uses = new Set(job.uses); if (uses.has('mongodb') || uses.has('bson')) await load('mongo.js');
      if ([...uses].some((x) => /pg|sqlite|mysql/.test(x))) { if ([...uses].some((x) => /sqlite|mysql/.test(x))) { await load('sqlite.js'); self.__SQL = await self.initSqlJs({ locateFile: (f) => `${kit}${f.replace('sql-wasm.wasm', 'sql-wasm-browser.wasm')}` }); }  await load('sql.js'); }
      // What was kept last time
      for (const [k, v] of Object.entries(rows?.jar || {})) if (v) jar.set(k, JSON.parse(v)); h.replaying = true; for (const [k, v] of Object.entries(rows?.file || {})) { if (v === null) h.files.delete(k); else h.place(k, self.Buffer.from(v, 'base64')); } for (const [k, v] of Object.entries(rows?.mongo || {})) h.loadMongo(k, v);
      for (const k of Object.keys(rows?.sql || {}).sort()) { const [kind, name, sql, args] = JSON.parse(rows.sql[k]); try { if (kind === 'pg') await self.__pgReplay(sql, args); else await self.__liteReplay(name, sql, args); } catch (x) { h.log(`kept statement: ${x.message}`); } h.sqlAt = Number(k); } h.replaying = false;
      h.saved = (kind, key, value) => { if (kind === 'file' && value) value = self.Buffer.from(value).toString('base64'); put({ kind: 'saved', what: kind, key, value }); };
      self.__dyn = Object.assign((n) => { n = String(n).replace(/^node:/, ''); if (n in self.__node) return self.__node[n]; if (self.__late?.[n]) return self.__late[n](); const p = self.__node.path.resolve(h.cwd, n); for (const x of ['', '.js', '.ts', '.mjs', '.json', '/index.js', '/index.ts']) if (self.__late?.[p + x]) return self.__late[p + x](); if (/\.json$/.test(p) && self.__node.fs.existsSync(p)) return JSON.parse(self.__node.fs.readFileSync(p, 'utf8')); throw Object.assign(new Error(`Cannot find module '${n}'`), { code: 'MODULE_NOT_FOUND' }); }, { resolve: (n) => { if (self.__late?.[n] || n in self.__node) return n; throw Object.assign(new Error(`Cannot find module '${n}'`), { code: 'MODULE_NOT_FOUND' }); }, cache: {}, main: { filename: '/app/index.js' }, extensions: {} }); self.require = self.__dyn; self.__dynAt = (d) => (n) => self.__dyn(/^\.{1,2}(\/|$)/.test(String(n)) ? self.__node.path.resolve(d, String(n)) : n); if (!h.files.has(`${h.cwd}/.env`)) h.place(`${h.cwd}/.env`, self.Buffer.from(''));
      h.listening = (port) => put({ kind: 'listening', port, ms: Math.round(performance.now() - t) });
      const bad = (x) => { const e2 = x.reason || x.error || x; if (!e2?.exit) h.log(`uncaught: ${e2?.stack || e2?.message || x.message || e2}`); put({ kind: 'uncaught', text: String(e2?.message || x.message || e2).slice(0, 400) }); x.preventDefault?.(); };
      self.addEventListener('error', bad); self.addEventListener('unhandledrejection', bad);
      const url = URL.createObjectURL(new Blob([job.js], { type: 'text/javascript' })); if (job.module) await import(url); else (0, eval)(`${job.js}\n//# sourceURL=server.js`);
      put({ kind: 'started', ms: Math.round(performance.now() - t) });
    } catch (x) { put({ kind: 'failed', stage: 'start', text: String(x?.message || x).slice(0, 500) }); }
  });
  // What Express, Koa or Fastify was told to answer
  const routes = () => { const out = []; for (const sv of self.__host.servers.values()) for (const f of sv.listeners('request')) { const seen = new Set(), walk = (st, pre) => { for (const l of st || []) { if (seen.has(l)) continue; seen.add(l); if (l.route) for (const p of [].concat(l.route.path)) for (const k of Object.keys(l.route.methods)) out.push(`${k.toUpperCase()} ${pre}${p}`); else if (l.handle?.stack) { const at = typeof l.__at === 'string' ? l.__at.replace(/\/$/, '') : ''; walk(l.handle.stack, pre + at); } } }; let a = f._router; if (!a) try { a = f.router; } catch { /* Express 4 says no */ } a ||= f; walk(a.stack, ''); } return out.slice(0, 200); };
  self.addEventListener('message', async (e) => {
    const m = e.data; if (m.kind === 'routes') { put({ kind: 'routes', list: routes() }); return; } if (m.kind !== 'ask') return; let { method, url, headers = {}, body } = m, r, hops = 0;
    for (;;) {
      const c = [...jar].map(([k, v]) => `${k}=${v.value}`).join('; '); r = await self.__host.ask({ port: m.port, method, url, headers: { ...headers, ...(c ? { cookie: c } : {}) }, body });
      for (const [k, v] of r.headers) if (/^set-cookie$/i.test(k)) { const [kv, ...rest] = v.split(';'), i = kv.indexOf('='), n = kv.slice(0, i).trim(), val = kv.slice(i + 1); if (/expires=Thu, 01 Jan 1970|max-age=(0|-\d+)\b/i.test(rest.join(';')) || !val) jar.delete(n); else jar.set(n, { value: val, http: /httponly/i.test(rest.join(';')) }); put({ kind: 'saved', what: 'jar', key: n, value: jar.has(n) ? JSON.stringify(jar.get(n)) : null }); }
      const to = r.headers.find(([k]) => /^location$/i.test(k))?.[1]; if (!to || r.status < 301 || r.status > 308 || (hops += 1) > 8) break;
      const u = new URL(to, `https://app.invalid${url}`); if (!/^(app\.invalid|localhost|127\.0\.0\.1)$/.test(u.hostname)) { r.away = u.href; break; } url = u.pathname + u.search; if (r.status !== 307 && r.status !== 308) { if (method !== 'HEAD') method = 'GET'; body = undefined; headers = Object.fromEntries(Object.entries(headers).filter(([k]) => !/^content-/i.test(k))); }
    }
    put({ kind: 'answer', n: m.n, status: r.status, headers: r.headers, body: r.body, url, away: r.away, cookie: [...jar].filter(([, v]) => !v.http).map(([k, v]) => `${k}=${v.value}`).join('; ') });
  });
}
