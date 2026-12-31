/**
 * server.js: puts a repository's own Node server together, inside the browser, for a Web Worker (kit/build/srv/core.js is what it finds there).
 *   await buildServer({ paths, over, rawBase, registry, esbuild, log }) -> { js, module, entry, dir, env, uses, needs, files, source }, or throws an Error with .stage
 * `over`: texts that are here already, a visitor's changes among them. `source`: the repository's own texts that the server is made of.
 */
import { Npm, inside } from '../build/npm.js';
import { exportsOf } from '../build/kit/kit.js';
import { dirOf, fileIn, findServer, join } from './find.js';

const text = new TextDecoder(), extOf = (p) => (p.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
const fail = (stage, message, more) => Object.assign(new Error(message), { stage, ...more });
// Named by the code, given by the worker
const GIVEN = new Set('assert assert/strict async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns domain events fs fs/promises http http2 https inspector module net os path path/posix perf_hooks process punycode querystring readline stream stream/promises stream/web string_decoder sys timers timers/promises tls tty url util util/types v8 vm worker_threads zlib dns/promises mongodb bson pg pg-native sqlite3 better-sqlite3 mysql mysql2 mysql2/promise'.split(' '));
const SWAP = { bcrypt: 'bcryptjs', 'node-sass': null, fsevents: null, 'bcrypt-nodejs': 'bcryptjs', '@mapbox/node-pre-gyp': null, nodemon: null, 'cross-env': null };
// What a browser can't give: an open connection to another machine, a program of the operating system, compiled code
export const BEYOND = { redis: 'Redis', ioredis: 'Redis', 'node-redis': 'Redis', amqplib: 'a message queue', kafkajs: 'a message queue', bull: 'Redis', oracledb: 'Oracle', mssql: 'SQL Server', tedious: 'SQL Server', 'cassandra-driver': 'Cassandra', 'neo4j-driver': 'Neo4j', '@prisma/client': 'Prisma', sharp: 'compiled code', canvas: 'compiled code', puppeteer: 'a browser of its own', playwright: 'a browser of its own', 'firebase-admin': 'a Firebase key', '@elastic/elasticsearch': 'Elasticsearch', 'socket.io': 'live connections', ws: 'live connections' };

function entry(inst, sub, kind) {
  const { pkg, files } = inst, has = (p) => files.has(p), req = kind === 'require-call' || kind === 'require-resolve'; let got = null;
  if (pkg.name === 'depd') return 'lib/browser/index.js';
  if (pkg.name === 'tslib' && !sub) return 'tslib.js';
  if (pkg.exports) try { got = exportsOf(pkg, sub ? `./${sub}` : '.', { require: req, conditions: ['node', 'production', 'default'], unsafe: false })?.[0]; } catch { /* below */ }
  if (!got && sub && has(`${sub}/package.json`)) got = `${sub}/${JSON.parse(text.decode(files.get(`${sub}/package.json`))).main || 'index'}`;
  got ||= sub || pkg.main || 'index';
  const T = ['', '.js', '.cjs', '.mjs', '.json', '/index.js', '/index.cjs', '/index.json'];
  return fileIn(has, got, T) || (!sub && fileIn(has, 'index', T)) || null;
}

export async function buildServer({ paths, over = {}, rawBase, registry, esbuild, log = () => {} }) {
  const t0 = performance.now(), has = new Set(paths), raw = (p) => rawBase + p.split('/').map(encodeURIComponent).join('/'), held = new Map(); let bytes = 0;
  const read = (p) => { if (!held.has(p)) held.set(p, (async () => { if (Object.hasOwn(over, p)) return over[p]; const r = await fetch(raw(p)); if (!r.ok) throw fail('fetch', `GitHub did not give ${p}`); const b = await r.arrayBuffer(); bytes += b.byteLength; return text.decode(b).replace(/^\uFEFF/, ''); })()); return held.get(p); };
  const found = await findServer(paths, read); if (!found.length) throw fail('find', 'No server was found in it.');
  const { dir, pkg, entry: start, web } = found[0], deps = { ...pkg.devDependencies, ...pkg.dependencies }; log(`server ${start} (${web})`);
  const mine = paths.filter((p) => !/(^|\/)(node_modules|\.git|coverage|client|frontend|public|dist|build|__tests__|tests?|cypress|migrations_old)\//.test(p) || p === start);
  const code = mine.filter((p) => /\.(m?[jt]s|cjs|json)$|(^|\/)bin\/\w+$/.test(p) && !/package-lock|\.d\.ts$|\.(test|spec)\./.test(p) && (!dir || p.startsWith(`${dir}/`) || !p.includes('/'))).slice(0, 400);
  await Promise.all(code.map((p) => read(p).catch(() => '')));
  const lockPath = [['package-lock.json', 'npm'], ['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn']].flatMap(([f, k]) => [dir, ''].map((d) => [join(d, f), k])).find(([f]) => has.has(f));
  const npm = new Npm({ registry, root: pkg, lock: lockPath && await read(lockPath[0]), lockKind: lockPath?.[1], overrides: pkg.overrides || pkg.resolutions, log });
  if (lockPath && dirOf(lockPath[0]) !== dir) npm.places &&= new Map([...npm.places].flatMap(([k, v]) => (k.startsWith(`${dir}/node_modules/`) ? [[k, v], [k.slice(dir.length + 1), v]] : [[k, v]])));
  let rootPkg = null; if (dir && has.has('package.json')) { rootPkg = JSON.parse(await read('package.json')); npm.wants = { ...rootPkg.devDependencies, ...rootPkg.dependencies, ...npm.wants }; }

  const insts = new Map(), uses = new Set(), lacking = new Set(), beyond = new Set(), HEAD = /^(@[^/]+\/[^/]+|[^@./][^/]*)(?:\/(.*))?$/, R = ['', '.js', '.ts', '.mjs', '.cjs', '.json', '.tsx', '.jsx', '/index.js', '/index.ts', '/index.mjs', '/index.json'];
  const inRepo = (p) => fileIn((x) => has.has(x), p, R) || (/\.m?js$/.test(p) ? fileIn((x) => has.has(x), p.replace(/\.m?js$/, ''), ['.ts', '.tsx', '.mts']) : null);
  let ts = {}; for (const f of [join(dir, 'tsconfig.json'), 'tsconfig.json']) if (has.has(f)) { try { ts = new Function(`return (${await read(f)})`)().compilerOptions || {}; } catch { /* plain */ } break; }
  const alias = Object.entries(ts.paths || {}).map(([k, v]) => [k.replace('*', ''), join(dir, ts.baseUrl || '', v[0].replace('*', ''))]).concat(Object.entries(pkg._moduleAliases || {}).map(([k, v]) => [`${k}/`, `${join(dir, v)}/`]));
  const inst0 = (a) => (a.namespace === 'npm' ? insts.get(a.importer.split('|')[0]) : null);
  const plugin = { name: 'server', setup(b) {
    b.onResolve({ filter: /.*/ }, async (a) => {
      if (a.kind === 'entry-point') return undefined; const path = a.path.replace(/^node:/, '').replace(/^(buffer|events|punycode|util|url|assert|string_decoder|process)\/$/, '$1');
      if (path.startsWith('/@repo/')) return { path: path.slice(7), namespace: 'repo' };
      if (inst0(a)?.pkg.name === 'transformers' && path === 'uglify-js') return { path, namespace: 'given' };
      if (path.startsWith('data:')) return { path, external: true };
      const inst = a.namespace === 'npm' ? insts.get(a.importer.split('|')[0]) : null, top = path.match(HEAD)?.[1];
      if (GIVEN.has(path) && !(inst && inst.pkg.dependencies?.[path] && !['mongodb', 'bson'].includes(path))) { if (/^(mongodb|bson|pg|sqlite3|better-sqlite3|mysql2?)\b/.test(path)) uses.add(path.split('/')[0]); return { path, namespace: 'given' }; }
      if (GIVEN.has(path) && /^(string_decoder|punycode|events|buffer|util|url|assert|process|querystring)$/.test(path)) return { path, namespace: 'given' };
      if (/^(mongodb|bson)\//.test(path)) return { path: top, namespace: 'given' };
      if (top in SWAP) { if (!SWAP[top]) return { path, namespace: 'lacking' }; }
      if (top in BEYOND && !inst) beyond.add(top);
      try {
        if (inst) {
          const file = a.importer.slice(a.importer.indexOf('|') + 1);
          if (/^\.{0,2}\/|^\.{1,2}$/.test(path)) { const to = join(dirOf(file), path), f = to ? inside({ files: inst.files, pkg: {} }, to) : entry(inst, '', a.kind); if (!f) throw new Error(`${inst.pkg.name} lacks ${path}`); return /\.node$/.test(f) ? { path, namespace: 'lacking' } : { path: `${inst.id}|${f}`, namespace: 'npm' }; }
          if (path.startsWith('#')) { const pick = (x) => (typeof x === 'string' ? x : x && pick(x.node || x.import || x.default || x.require)); const to = pick(inst.pkg.imports?.[path]); if (to?.startsWith('.')) return { path: `${inst.id}|${join(to)}`, namespace: 'npm' }; if (to && GIVEN.has(to.replace(/^node:/, ''))) return { path: to.replace(/^node:/, ''), namespace: 'given' }; }
        } else {
          const from = a.importer && dirOf(a.importer); for (const [k, v] of alias) if (k && path.startsWith(k)) { const f = inRepo(v + path.slice(k.length)); if (f) return { path: f, namespace: 'repo' }; }
          if (/^\.{0,2}\/|^\.{1,2}$/.test(path)) { const f = inRepo(join(from, path) || 'index'); if (f) return { path: f, namespace: 'repo' }; throw new Error(`the repository has no ${join(from, path)}`); }
          if (!(top in npm.wants) && ts.baseUrl) { const f = inRepo(join(dir, ts.baseUrl, path)); if (f) return { path: f, namespace: 'repo' }; }
        }
        const real = SWAP[top] || top, own = inst && inst.pkg.name === real && inst.pkg.exports ? inst : null; if (real !== top) { npm.wants[real] ||= '^2.4.3'; }
        const got = own || await npm.pack(real, real !== top ? null : inst); insts.set(got.id, got); const f = entry(got, (path.match(HEAD)[2] || '').replace(/\/$/, ''), a.kind); if (!f) throw new Error(`${top} has no file for "${path}"`);
        return { path: `${got.id}|${f}`, namespace: 'npm' };
      } catch (e) { const bare = path.replace(/\/$/, ''); if (GIVEN.has(bare)) return { path: bare, namespace: 'given' }; if (inst) return { path, namespace: 'lacking' }; lacking.add(e.message); return { path, namespace: 'lacking' }; }
    });
    b.onLoad({ filter: /.*/, namespace: 'given' }, (a) => ({ contents: `module.exports = globalThis.__node[${JSON.stringify(a.path)}] ?? {}` }));
    b.onLoad({ filter: /.*/, namespace: 'lacking' }, (a) => ({ contents: `throw Object.assign(new Error(${JSON.stringify(`Cannot find module '${a.path}'`)}), { code: 'MODULE_NOT_FOUND' })` }));
    b.onLoad({ filter: /.*/, namespace: 'npm' }, (a) => { const cut = a.path.indexOf('|'), inst = insts.get(a.path.slice(0, cut)), file = a.path.slice(cut + 1), body = inst.files.get(file), ext = extOf(file), at = `/app/node_modules/${inst.pkg.name}/${file}`; if (ext === 'json') return { contents: body, loader: 'json' }; if (!/^(m?js|cjs|ts|mts|)$/.test(ext)) return { contents: body, loader: 'text' };
      let c = text.decode(body).replace(/^#!.*/, '').replace(/\brequire\(\s*(?=["'`]\.{1,2}\/[^"'`)]*(?:["']\s*\+|`?\$\{))/g, '((p)=>{throw new Error("no "+p)})('); if (/\b__(dir|file)name\b/.test(c)) { needs.add(inst.id); c = named(c, at); } if (/require\(['"]amdefine['"]\)/.test(c)) c = c.replace(/^\s*if \(typeof define !== 'function'\) \{\s*var define = require\(['"]amdefine['"]\)\(module, require\);\s*\}/m, '').replace(/^define\(function\s*\(require, exports, module\)/m, '(function (exports, module)').replace(/\}\);\s*$/, '})(exports, module);'); if (/lib\/(router\/)?layer\.js$/.test(file)) c = c.replace(/(?:var|const) opts = options \|\| \{\};?/, '$&;this.__at = path;'); if (inst.pkg.name === 'app-root-path') c = c.replace(/requireFunction\.main\.filename/g, '"/app/index.js"'); if (inst.pkg.name === 'mongoose') c = c.replace(/require\(driver(?:Path)?\)/g, "require('./drivers/node-mongodb-native')").replace(/require\(driver \+ '\/(\w+)'\)/g, "require('./drivers/node-mongodb-native/$1')"); if (/import\.meta\.url/.test(c)) c = c.replace(/import\.meta\.url/g, JSON.stringify(`file://${at}`)); return { contents: c, loader: /ts$/.test(ext) ? 'ts' : 'js' }; });
    b.onLoad({ filter: /.*/, namespace: 'repo' }, async (a) => { source[a.path] = await read(a.path); const ext = extOf(a.path), body = (await read(a.path)).replace(/^#!.*/, '').replace(/\brequire\((?!\s*["'`][^"'`$]*["'`]\s*\))(?=\s*["'`\w])/g, `globalThis.__dynAt(${JSON.stringify(`/app/${dirOf(a.path)}`)})(`), at = `/app/${a.path}`; if (ext === 'json') return { contents: body, loader: 'json' }; if (/ts$/.test(ext) && ts.emitDecoratorMetadata && /^\s*@\w+/m.test(body)) { tsc ||= (async () => { const v = await npm.version('typescript', npm.wants.typescript || '5'), t = await npm.tar('typescript', v, null), m = { exports: {} }; new Function('module', 'exports', 'require', 'process', '__filename', '__dirname', text.decode(t.files.get('lib/typescript.js')))(m, m.exports, () => ({}), undefined, '/ts.js', '/'); return m.exports; })(); const T = await tsc; return { contents: named(T.transpileModule(body, { fileName: a.path, compilerOptions: { target: T.ScriptTarget.ES2021, module: T.ModuleKind.CommonJS, experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true } }).outputText, at), loader: 'js' }; } if (!/^([mc]?[jt]sx?|)$/.test(ext)) return { contents: body, loader: 'text' }; return { contents: named(body.replace(/import\.meta\.(url|dirname|filename)/g, (_, k) => JSON.stringify(k === 'url' ? `file://${at}` : k === 'filename' ? at : at.replace(/\/[^/]*$/, ''))).replace(/import\s+([\w{}\s,*]+)\s+from\s+(["'][^"']+\.json["'])\s*(?:with|assert)\s*\{[^}]*\}/g, 'import $1 from $2').replace(/require\.main\s*===?\s*module/g, 'true').replace(/require\.main\b/g, '({filename:"/app/index.js"})'), at), loader: { ts: 'ts', mts: 'ts', cts: 'ts', tsx: 'tsx', jsx: 'jsx' }[ext] || (/<[A-Z][\w.]*[\s/>]/.test(body) ? 'jsx' : 'js') }; });
  } };
  let tsc = null; const source = {}, needs = new Set(), named = (c, at) => { let head = ''; for (const [k, v] of [['__dirname', at.replace(/\/[^/]*$/, '')], ['__filename', at]]) if (new RegExp(`\\b${k}\\b`).test(c) && !new RegExp(`(?:const|let|var)\\s+(?:\\{[^}]*)?${k}\\b|,\\s*${k}\\s*=`).test(c)) head += `var ${k}=${JSON.stringify(v)};`; if (!head) return c; const strict = c.match(/^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*(["']use strict["'];?)/); return strict ? `"use strict";${head}${c}` : head + c; };

  // Modules that are named only while running: templates' engines, and whole folders of models or routes
  const lines = [], engines = ['ejs', 'pug', 'jade', 'hbs', 'handlebars', 'mustache', 'mustache-express', 'nunjucks', 'express-handlebars', 'eta', 'twig', 'express-react-views', 'babel-core', 'babel-polyfill', 'jstransformer-markdown-it'].filter((n) => deps[n] || rootPkg?.dependencies?.[n]);
  for (const n of engines) lines.push(`${JSON.stringify(n)}:()=>require(${JSON.stringify(n)})`);
  const folder = (await Promise.all(code.filter((p) => /\.[jt]s$|\.mjs$/.test(p)).map(async (p) => /\b(require|import)\(\s*(?!["'`][^"'`$]*["'`]\s*\))[^)\s]/.test(await read(p)))).then((l) => l.some(Boolean))) || !!deps.knex || !!deps.typeorm;
  if (folder) for (const p of code) if (p !== start) lines.push(`${JSON.stringify(`/app/${p}`)}:()=>require(${JSON.stringify(`/@repo/${p}`)})`);
  const all = (await Promise.all(code.map((p) => read(p).catch(() => '')))).join('\n'), env = { NODE_ENV: 'development', PORT: '3000', APP_ROOT_PATH: '/app' }, asks = [];
  for (const [, a1, a2] of all.matchAll(/process\.env(?:\.(\w+)|\[["'](\w+)["']\])/g)) { const n = a1 || a2; if (n in env) continue; if (/MONGO|^(DB|DATABASE)_?(URI|URL|CONNECT\w*|STRING)?$|ATLAS|CLUSTER/i.test(n)) env[n] = deps.pg || deps.sequelize && !deps.mysql2 && !deps.mongoose ? 'postgres://app:app@browser:5432/app' : deps.mysql || deps.mysql2 ? 'mysql://app:app@browser:3306/app' : 'mongodb://browser:27017/app'; else if (/SECRET|JWT|SESSION|TOKEN_?KEY|COOKIE|PRIVATE/i.test(n)) env[n] = /EXP|LIFE|TIME|AGE|DAYS/i.test(n) ? '1d' : 'made-up-for-this-browser'; else if (/SALT|ROUNDS/i.test(n)) env[n] = '8'; else if (/(DB|PG|SQL|DATABASE)_?(NAME|DATABASE|USER\w*|PASS\w*|PW|HOST)/i.test(n)) env[n] = 'app'; else if (/URL|ORIGIN|DOMAIN|HOST/i.test(n)) env[n] = 'http://localhost:3000'; else if (/KEY|CLIENT|_ID$|API|ACCOUNT|SID|TOKEN|SECRET/i.test(n)) { env[n] = 'not-set'; asks.push(n); } }
  for (const f of ['.env', '.env.development', '.env.local', 'config.env', 'config/config.env']) for (const d of new Set([dir, dirOf(start), ''])) if (has.has(join(d, f))) for (const l of (await read(join(d, f))).split('\n')) { const m = l.match(/^\s*(?:export\s+)?(\w+)\s*=\s*(.*?)\s*$/); if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2'); }
  for (const n of ['pg', 'mysql', 'mysql2', 'sqlite3', 'better-sqlite3']) if ((deps.sequelize || deps.knex || deps.typeorm) && deps[n]) uses.add(n);
  const outside = [...new Set([...all.matchAll(/process\.env(?:\.(\w+)|\[["'](\w+)["']\])/g)].map((m) => m[1] || m[2]).filter((n) => !(n in env)))];
  const plainJson = /\.json$/.test(start); const opts = { stdin: { contents: plainJson ? `const j=require('json-server'),s=j.create();s.use(j.defaults());s.use(j.router(${JSON.stringify(`/app/${start}`)}));s.listen(3000)` : `globalThis.__late={${lines.join(',')}};\n${/^\s*(import|export)\b/m.test(await read(start)) ? 'import' : 'require('} ${JSON.stringify(`/@repo/${start}`)}${/^\s*(import|export)\b/m.test(await read(start)) ? '' : ')'};`, resolveDir: '/' }, bundle: true, write: false, format: 'iife', target: 'es2022', platform: 'neutral', charset: 'utf8', logLevel: 'silent', treeShaking: true, legalComments: 'none', jsx: 'automatic', define: { global: 'globalThis' }, plugins: [plugin], tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, esModuleInterop: true } } };
  let r, module = false; try { r = await esbuild.build(opts); } catch (e) { if (/top-level await/i.test(e.message)) { module = true; try { r = await esbuild.build({ ...opts, format: 'esm' }); } catch (x) { throw fail('bundle', x.errors?.map((y) => y.text).slice(0, 3).join('; ') || x.message); } } else throw fail('bundle', e.errors?.map((x) => `${x.text}${x.location ? ` (${x.location.file}:${x.location.line})` : ''}`).slice(0, 3).join('; ') || e.message); }
  const files = {}; for (const p of paths) if (!/(^|\/)(\.git|node_modules)\//.test(p)) files[`/app/${p}`] = raw(p);
  // Files a package reads beside itself
  const beside = {}; for (const [p, c] of Object.entries(over)) if (has.has(p)) { delete files[`/app/${p}`]; beside[`/app/${p}`] = new TextEncoder().encode(c); }
  for (const id of needs) { const i = insts.get(id); let n = 0; for (const [f, b] of i.files) if (!/\.(map|md|ts|flow)$/i.test(f) && b.length < 3e5 && (n += b.length) < 2e6) beside[`/app/node_modules/${i.pkg.name}/${f}`] = b; }
  return { js: r.outputFiles[0].text, source, module, entry: start, dir, web, env, unset: outside, asks: asks.filter((n) => env[n] === 'not-set'), uses: [...uses], needs: [...beyond], lacking: [...lacking], files, beside, mongo2: /^[\^~]?[1-4]\./.test(deps.mongoose || '') || (!deps.mongoose && /^[\^~]?[12]\./.test(deps.mongodb || '')), oldMongo: /^[\^~]?[1-6]\./.test(deps.mongoose || '') || /^[\^~]?[1-5]\./.test(deps.mongodb || ''), stats: { ms: Math.round(performance.now() - t0), github: bytes, npm: npm.bytes, packages: npm.fetched, size: r.outputFiles[0].text.length } };
}
