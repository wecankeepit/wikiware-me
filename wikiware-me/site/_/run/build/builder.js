/**
 * builder.js: builds a repository's web app inside the browser, without a server and without running its build scripts.
 *
 *   await build({ paths, over, rawBase, registry, esbuild, log })  ->  { html, js, css, publics, base, source, stats } or throws Error with .stage
 *
 * `over`: texts that are here already, a visitor's changes among them; they come before what GitHub has. `source`: the texts that the app is made of.
 *
 * It reads what the app's own tool would be told (vite.config, tailwind.config and the like are run here with stand-ins for their plugins), fetches only the npm packages that the
 * code imports, and puts everything together with esbuild. Vite, Create React App, Vue CLI, Parcel, plain webpack and Next.js (as a page only) are understood.
 */
import { NEXT, actions, nextEntry } from './next.js';
import { component } from './angular.js';
import { Npm, entryOf, fileIn, inside, mapped } from './npm.js';
import { UNABLE, choose, find } from './find.js';

const text = new TextDecoder();
const KIT = new URL('./kit/', import.meta.url).href;
const dirOf = (p) => p.slice(0, p.lastIndexOf('/') + 1).replace(/\/$/, '');
const join = (...p) => { const out = []; for (const s of p.join('/').split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };
const extOf = (p) => (p.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
const CODE = /\.(m?[jt]sx?|cjs|cts|vue|svelte|css|s[ac]ss|less|styl|json5?|html?|mdx?|graphql|gql|glsl|vert|frag|wgsl|txt|svg|ya?ml|csv)$/i;
const ASSET = /\.(png|jpe?g|gif|webp|avif|ico|bmp|mp[34]|webm|ogg|wav|m4a|flac|aac|woff2?|ttf|otf|eot|glb|gltf|bin|hdr|exr|pdf|wasm|riv|lottie|fbx|obj|mtl|ktx2|basis|zip|cur|webmanifest|dae|stl)$/i;
const NODE = new Set(['assert', 'buffer', 'child_process', 'cluster', 'constants', 'crypto', 'dgram', 'dns', 'events', 'fs', 'fs/promises', 'http', 'http2', 'https', 'module', 'net', 'os', 'path', 'perf_hooks', 'process', 'punycode', 'querystring', 'readline', 'stream', 'string_decoder', 'timers', 'tls', 'tty', 'url', 'util', 'v8', 'vm', 'worker_threads', 'zlib', 'async_hooks']);
const POLY = new Set(['assert', 'buffer', 'crypto', 'events', 'os', 'path', 'process', 'punycode', 'querystring', 'stream', 'string_decoder', 'url', 'util']);
const fail = (stage, message, more) => Object.assign(new Error(message), { stage, ...more });

export async function build({ paths, over = {}, rawBase, registry, esbuild, log = () => {} }) {
  const t0 = performance.now(), marks = {}, mark = (n) => { marks[n] = Math.round(performance.now() - t0); };
  const has = new Set(paths), raw = (p) => rawBase + p.split('/').map(encodeURIComponent).join('/'), held = new Map();
  let bytes = 0, asked = 0;
  const get = (p) => { if (!held.has(p)) held.set(p, (async () => { asked += 1; for (let n = 0; ; n += 1) { try { const r = await fetch(raw(p)); if (!r.ok) throw new Error(`${r.status}`); const b = await r.arrayBuffer(); bytes += b.byteLength; return b; } catch (e) { if (n > 1) throw fail('fetch', `GitHub did not give ${p}: ${e.message}`); } } })()); return held.get(p); };
  const read = async (p) => (Object.hasOwn(over, p) ? over[p] : text.decode(await get(p))).replace(/^\uFEFF/, '');
  const warn = [];

  paths = [...new Set([...paths, ...Object.keys(over)])];
  const found = await find(paths, (p) => read(p).catch(() => ''));
  if (!found.length) throw fail('find', 'No web app was found in it.');
  const app = choose(found), { dir, pkg, kind } = app, deps = { ...pkg.peerDependencies, ...pkg.devDependencies, ...pkg.dependencies };
  log('Fetching its source');
  if (UNABLE[kind]) throw fail('kind', `It is made with ${UNABLE[kind]}, which wikiware.me can’t build yet.`, { app: { dir, kind } });
  const at = (p) => join(dir, p), hasAt = (p) => has.has(at(p));

  // ---- Everything the app may need as text, side by side
  const inApp = paths.filter((p) => (!dir || p.startsWith(`${dir}/`)) && !/(^|\/)(node_modules|dist|build|\.git|coverage|\.next)\//.test(p));
  const early = inApp.filter((p) => CODE.test(p) && !/(^|\/)public\/|\.(test|spec|stories)\.|\.d\.ts$|\.(txt|csv|ya?ml|mdx?)$/i.test(p)).slice(0, 700);
  const lockPath = [['package-lock.json', 'npm'], ['npm-shrinkwrap.json', 'npm'], ['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn']].flatMap(([f, k]) => [dir, ''].map((d) => [join(d, f), k])).find(([f]) => has.has(f));
  await Promise.all([lockPath && read(lockPath[0]), ...early.map((p) => read(p).catch(() => ''))]);
  mark('source'); log('Fetching the packages it uses');
  const npm = new Npm({ registry, root: pkg, lock: lockPath && await read(lockPath[0]), lockKind: lockPath?.[1], overrides: pkg.overrides || pkg.resolutions || pkg.pnpm?.overrides, log });
  if (lockPath && dirOf(lockPath[0]) !== dir) npm.places &&= new Map([...npm.places].flatMap(([k, v]) => (k.startsWith(`${dir}/node_modules/`) ? [[k, v], [k.slice(dir.length + 1), v]] : [[k, v]])));
  // Packages that live in the repository itself (a monorepo)
  const local = new Map();
  await Promise.all(paths.filter((p) => /(^|\/)package\.json$/.test(p) && !/node_modules/.test(p) && p.split('/').length < 6).slice(0, 80).map(async (p) => { try { const j = JSON.parse(await read(p)); if (j.name && dirOf(p) !== dir) local.set(j.name, { dir: dirOf(p), pkg: j }); } catch { /* not one */ } }));

  // ---- .env files, and what the tool would put in their place
  const env = {};
  for (const f of ['.env', '.env.local', '.env.production']) if (hasAt(f)) for (const l of (await read(at(f))).split('\n')) { const m = l.match(/^\s*(?:export\s+)?([\w.]+)\s*=\s*(.*?)\s*$/); if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2'); }

  const isReact = !!deps.react, reactMajor = Number(String(deps.react || '').match(/\d+/)?.[0] || 18);
  const settings = { alias: [], define: {}, base: '/', root: '', publicDir: 'public', less: {}, sass: {}, entry: null };

  // ---- One plugin that finds every module: the repository's from GitHub, the rest from npm
  const insts = new Map(), missing = new Set(), lacks = new Map();
  const HEAD = /^(@[^/]+\/[^/]+|[^@./][^/]*)(?:\/(.*))?$/;
  const loaderOf = { js: 'jsx', mjs: 'jsx', cjs: 'jsx', jsx: 'jsx', ts: 'ts', mts: 'ts', cts: 'ts', tsx: 'tsx', json: 'json', css: 'css', txt: 'text', md: 'text', html: 'text', htm: 'text', glsl: 'text', vert: 'text', frag: 'text', wgsl: 'text', csv: 'text' };
  const REPO_TRY = ['', '.tsx', '.ts', '.jsx', '.js', '.mjs', '.vue', '.svelte', '.json', '.css', '.scss', '.less', '/index.tsx', '/index.ts', '/index.jsx', '/index.js', '/index.vue', '/index.mjs', '/index.scss'];
  const inRepo = (p) => { const f = fileIn((x) => has.has(x), p, REPO_TRY); return f || (/\.jsx?$/.test(p) ? fileIn((x) => has.has(x), p.replace(/\.jsx?$/, ''), ['.tsx', '.ts']) : null); };
  function aliased(path) {
    for (const { find: f, replacement } of settings.alias) {
      if (f instanceof RegExp ? f.test(path) : path === f || path.startsWith(f.endsWith('/') ? f : `${f}/`)) return f instanceof RegExp ? path.replace(f, replacement) : replacement + path.slice(f.length);
    }
    return null;
  }
  async function fromNpm(path, inst, how) {
    const [, name, sub = ''] = path.match(HEAD) || [];
    if (!name) return null;
    const got = inst && inst.pkg.name === name && inst.pkg.exports ? inst : await npm.pack(name, inst);
    insts.set(got.id, got);
    const file = entryOf(got, sub.replace(/\/$/, ''), how);
    if (file === false) return { path: 'empty', namespace: 'empty' };
    if (!file) throw new Error(`${name} has no file for "${path}"`);
    return { path: `${got.id}|${file}`, namespace: 'npm', sideEffects: got.pkg.sideEffects === false ? false : undefined };
  }
  const repoFile = (f, query, how) => {
    if (how === 'url-token' && !/\.svg$/i.test(f)) return { path: raw(f), external: true };
    return { path: f + query, namespace: 'repo', pluginData: how };
  };
  const plugin = (light) => ({ name: 'repo', setup(b) {
    b.onResolve({ filter: /.*/ }, async (a) => {
      if (a.kind === 'entry-point' && a.namespace !== 'repo') return undefined;
      let { path } = a;
      if (/^(https?:|data:|blob:|\/\/)/.test(path) || (a.kind === 'url-token' && path.startsWith('#'))) return { path, external: true };
      if (/^\.prisma\//.test(path)) return { path, namespace: 'proxy' };
      if (path === 'empty:') return { path: 'empty', namespace: 'empty' };
      if (kind === 'next' && (a.namespace !== 'npm' || /^(next|next\/.*|server-only|client-only)$/.test(path)) && NEXT[path.replace(/\.js$/, '')] !== undefined) return { path: path.replace(/\.js$/, ''), namespace: 'next' };
      if (kind === 'next' && /^next\/font\//.test(path)) return { path, namespace: 'nextfont' };
      if (path === 'wikiware:late' || path === 'wikiware:buffer') return { path, namespace: 'next' };
      if (path === 'wikiware:jsx/jsx-runtime') return { path: 'wikiware:jsx', namespace: 'next' };
      if (/^virtual:|^\0|^~icons\//.test(path)) return { path, namespace: 'virtual' };
      if (a.kind === 'url-token') path = path.replace(/[?#].*$/, '');
      const query = path.match(/\?[\w&=.,-]*$/)?.[0] || ''; if (query) path = path.slice(0, -query.length);
      path = path.replace(/^(?:[\w-]+-loader[^!]*!)+/, '').replace(/^!+/, '');
      const inst = a.namespace === 'npm' ? insts.get(a.importer.split('|')[0]) : null;
      try {
        if (inst) {
          const file = a.importer.slice(a.importer.indexOf('|') + 1);
          if (/^\.{0,2}\/|^\.{1,2}$/.test(path) || (a.kind === 'url-token' && !path.startsWith('~'))) {
            let f = mapped(inst, inside(inst, join(dirOf(file), path)));
            if (f === false) return { path: 'empty', namespace: 'empty' };
            if (!f) throw new Error(`${inst.pkg.name} lacks ${path}`);
            return { path: `${inst.id}|${f}`, namespace: 'npm', pluginData: a.kind, sideEffects: inst.pkg.sideEffects === false ? false : undefined };
          }
          const br = inst.pkg.browser; if (br && typeof br === 'object' && path in br) { if (br[path] === false) return { path: 'empty', namespace: 'empty' }; if (/^\./.test(br[path])) return { path: `${inst.id}|${fileIn((p) => inst.files.has(p), br[path])}`, namespace: 'npm' }; path = br[path]; }
          if (path.startsWith('#')) { const i = inst.pkg.imports?.[path], pick = (x) => (typeof x === 'string' ? x : x && pick(x.browser || x.module || x.import || x.default || x.require)); const to = pick(i); if (to?.startsWith('.')) return { path: `${inst.id}|${fileIn((p) => inst.files.has(p), to)}`, namespace: 'npm' }; if (to) path = to; }
        } else {
          const ali = aliased(path); if (ali) path = ali;
          if (path.startsWith('/@repo/')) { const f = inRepo(path.slice(7)); if (f) return repoFile(f, query, a.kind); if (ali && !((a.path.match(HEAD)?.[1] || '') in npm.wants)) throw new Error(`the repository has no ${path.slice(7)}`); if (ali) path = a.path.replace(/\?[\w&=.,-]*$/, ''); }
          const from = a.importer.replace(/\?.*$/, ''), here = a.importer ? dirOf(from) : dir;
          const css = a.kind === 'import-rule' || a.kind === 'url-token';
          if (path.startsWith('.') || path.startsWith('/') || css) {
            const tilde = path.startsWith('~'); if (tilde) path = aliased(path.slice(1)) || path.slice(1);
            if (tilde && path.startsWith('/@repo/')) { const f = inRepo(path.slice(7)); if (f) return repoFile(f, query, a.kind); }
            const f = tilde ? null : path.startsWith('/') ? inRepo(join(dir, settings.root, path)) || inRepo(join(dir, settings.publicDir, path)) || inRepo(join(dir, path)) || inRepo(join(here, `.${path}`)) : inRepo(join(here, path)) || (css ? inRepo(join(dir, settings.publicDir, path)) : null);
            if (f) return repoFile(f, query, a.kind);
            if (a.kind === 'url-token' && !((path.match(HEAD)?.[1] || '') in npm.wants)) { warn.push(`missing ${path}`); return { path: raw(join(here, path)), external: true }; }
            if (path.startsWith('.') || path.startsWith('/')) { if (a.kind === 'url-token') return { path, external: true }; throw new Error(`the repository has no ${join(here, path)}`); }
          }
          // paths of tsconfig's baseUrl, NODE_PATH=src and Create React App's jsconfig
          const top = path.match(HEAD)?.[1];
          if (top && !(top in npm.wants)) for (const base of settings.bases || []) { const f = inRepo(join(base, path)); if (f) return repoFile(f, query, a.kind); }
        }
        const bare = path.replace(/^node:/, '').replace(/\/$/, ''), name = path.match(HEAD)?.[1];
        if (NODE.has(bare) && !(inst ? { ...inst.pkg.dependencies } : npm.wants)[bare]) return POLY.has(bare) ? { path: bare, namespace: 'node' } : kind === 'next' ? { path: bare, namespace: 'proxy' } : { path: 'empty', namespace: 'empty' };
        if (!inst && local.has(name)) {
          const l = local.get(name), sub = path.slice(name.length + 1), pick = (x) => (typeof x === 'string' ? x : x && pick(x.source || x.development || x.import || x.module || x.default || x.require));
          for (const c of [sub && pick(l.pkg.exports?.[`./${sub}`]), !sub && pick(l.pkg.exports?.['.'] || (typeof l.pkg.exports === 'string' && l.pkg.exports)), sub, sub && `src/${sub}`, !sub && l.pkg.source, !sub && l.pkg.module, !sub && l.pkg.main, !sub && 'src/index', !sub && 'index'].filter(Boolean)) { const f = inRepo(join(l.dir, c)); if (f) return repoFile(f, query, a.kind); }
        }
        if (light && !(name in npm.wants)) return { path, namespace: 'proxy' };
        const got = await fromNpm(path, inst, a.kind);
        if (got && query) got.path += query;
        return got;
      } catch (e) {
        // An import inside try/catch or of an optional package may stay unanswered, as in the real tools
        if (inst && (inst.pkg.peerDependenciesMeta?.[path.match(HEAD)?.[1]]?.optional || inst.pkg.optionalDependencies?.[path.match(HEAD)?.[1]] || a.kind === 'require-call' || a.kind === 'require-resolve' || a.kind === 'dynamic-import')) return { path, namespace: 'lacking' };
        missing.add(e.message);
        return { errors: [{ text: e.message }] };
      }
    });
    b.onLoad({ filter: /.*/, namespace: 'next' }, (a) => ({ contents: NEXT[a.path] || 'export {}' }));
    b.onLoad({ filter: /.*/, namespace: 'nextfont' }, () => ({ contents: `const f=(name)=>(o={})=>({className:'',variable:'',style:{fontFamily:name}});const l=f('inherit');export default new Proxy(l,{get:(t,k)=>f(String(k).replace(/_/g,' '))});` }));
    b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'module.exports = {}' }));
    b.onLoad({ filter: /.*/, namespace: 'lacking' }, (a) => ({ contents: `throw new Error(${JSON.stringify(`Cannot find module '${a.path}'`)})` }));
    b.onLoad({ filter: /.*/, namespace: 'virtual' }, (a) => ({ contents: /pwa-register/.test(a.path) ? 'export const registerSW = () => () => {}; export const useRegisterSW = () => ({ needRefresh: [false, () => {}], offlineReady: [false, () => {}], updateServiceWorker() {} });' : 'export default {}' }));
    b.onLoad({ filter: /.*/, namespace: 'node' }, async (a) => ({ contents: await (await fetch(`${KIT}node/${a.path}.js`)).text(), loader: 'js' }));
    b.onLoad({ filter: /.*/, namespace: 'npm' }, async (a) => {
      const full = a.path.replace(/\?[\w&=.,-]*$/, ''), cut = full.indexOf('|'), inst = insts.get(full.slice(0, cut)), file = full.slice(cut + 1), body = inst.files.get(file), ext = extOf(file), query = a.path.slice(full.length);
      if (!body) return { errors: [{ text: `${full} is empty` }] };
      if (/\?url/.test(query)) return { contents: `export default ${JSON.stringify(`data:text/javascript;base64,${b64(body)}`)}` };
      if (/\?raw/.test(query)) return { contents: body, loader: 'text' };
      if (ext === 'vue') return vue(text.decode(body), a.path, inst);
      if (ext === 'svelte') return svelte(text.decode(body), a.path);
      if (ext === 'scss' || ext === 'sass') return { contents: await sass(text.decode(body), ext, inst, dirOf(file)), loader: 'css' };
      if (ext === 'less') return { contents: await less(text.decode(body), inst, dirOf(file)), loader: 'css' };
      if (ext === 'json') return { contents: body, loader: 'json' };
      if (ext === 'css') return { contents: text.decode(body).replace(/url\((["']?)\.?\/?[^)"']*\.(eot|ttf|svg)([?#][^)"']*)?\1\)\s*format\((["']?)(embedded-opentype|truetype|svg)\4\)\s*,?/g, (all, ...m) => (/woff2?/.test(text.decode(body)) ? '' : all)).replace(/,\s*;/g, ';'), loader: /\.module\.css$/.test(file) ? 'local-css' : 'css' };
      if (ASSET.test(file) || ext === 'svg') return { contents: body, loader: 'dataurl' };
      let code = text.decode(body).replace(/\brequire\(\s*(?=["'`]\.{1,2}\/[^"'`)]*(?:["']\s*\+|`?\$\{))/g, '((p)=>{throw new Error("no "+p)})(');   // a file chosen while running
      if (/new URL\(/.test(code) && /import\.meta\.url/.test(code)) code = code.replace(/new URL\(\s*(["'])(\.[^"']+)\1\s*,\s*import\.meta\.url\s*\)/g, (all, q, to) => { const f = join(dirOf(file), to), one = inst.files.get(f); return one && one.length < 3e6 ? `new URL(${JSON.stringify(`data:${MIME[extOf(f)] || 'application/octet-stream'};base64,${b64(one)}`)})` : all; });
      return { contents: code, loader: { ts: 'ts', mts: 'ts', cts: 'ts', tsx: 'tsx', jsx: 'jsx' }[ext] || (/^\s*(import|export|const|return)[\s\S]*<[A-Z/]/m.test(code.slice(0, 3e3)) && inst.pkg.name.includes('react') && !/\.min\./.test(file) && code.length < 2e5 ? 'jsx' : 'js') };
    });
    b.onLoad({ filter: /.*/, namespace: 'proxy' }, async (a) => (/^\.prisma/.test(a.path) ? { contents: `const make=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':k==='then'||k===Symbol.iterator?undefined:make(),apply:()=>make()});module.exports={PrismaClient:class{constructor(){return make()}},Prisma:make(),${(await Promise.all(paths.filter((p) => /\.prisma$/.test(p)).map(read))).join('\n').matchAll(/^enum\s+(\w+)\s*\{([^}]*)\}/gm).map(([, n, b]) => `${n}:{${[...b.matchAll(/^\s*(\w+)/gm)].map((m) => `${m[1]}:'${m[1]}'`)}}`).toArray()}}` } : { contents: 'const make=()=>new Proxy(function(){},{get:(t,k)=>k==="__esModule"?false:k===Symbol.toPrimitive?()=>"":k==="then"?undefined:make(),apply:()=>make(),construct:()=>make()});module.exports=make();' }));
    b.onLoad({ filter: /.*/, namespace: 'repo' }, async (a) => {
      const file = a.path.replace(/\?[\w&=.,-]*$/, ''), query = a.path.slice(file.length), ext = extOf(file);
      const js = (contents, loader = 'js') => ({ contents, loader });
      if (/[?&]raw\b/.test(query)) return js(`export default ${JSON.stringify(await read(file))}`);
      if (/[?&](worker|sharedworker)\b/.test(query)) return js(await workerOf(file));
      if (ext === 'svg') {
        if (kind === 'next' && a.pluginData !== 'url-token' && !settings.svgr) return js(`export default {src:${JSON.stringify(raw(file))}}`);
        if (a.pluginData === 'url-token') return { contents: await read(file), loader: 'dataurl' };
        const svg = await read(file), url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
        if (a.pluginData === 'url-token' || !isReact) return /component/.test(query) || (deps['vite-svg-loader'] && !/\?url/.test(query)) ? js(`import{h}from'vue';export default{render(){return ${svgAs('h', svg)}}}`) : settings.svgText ? js(`export default ${JSON.stringify(svg)}`) : { contents: svg, loader: 'dataurl' };
        const comp = `import * as R from 'react';export const ReactComponent=R.forwardRef((p,ref)=>${svgAs('R.createElement', svg, true)});`;
        return js(`${comp}export default ${/\?react|component/.test(query) || settings.svgr ? 'ReactComponent' : JSON.stringify(url)};`);
      }
      if (/[?&]url\b/.test(query) || ASSET.test(file)) return js(`export default ${kind === 'next' && /\.(png|jpe?g|gif|webp|avif|ico|svg)$/i.test(file) ? `{src:${JSON.stringify(raw(file))}}` : JSON.stringify(raw(file))}`);
      if (/\?inline/.test(query) && ext === 'css') return js(`export default ${JSON.stringify(await cssText(await read(file), file))}`);
      let body = await read(file);
      if (ext === 'vue') return vue(body, file, null, query);
      if (ext === 'svelte') return svelte(body, file);
      if (/^(css|scss|sass|less|styl|pcss|postcss)$/.test(ext)) return { contents: await cssText(body, file), loader: /\.module\.\w+$/.test(file) ? 'local-css' : 'css' };
      if (/^ya?ml$/.test(ext)) return js(`export default ${JSON.stringify((await kit()).yaml.load(body))}`);
      if (/^(graphql|gql)$/.test(ext)) return js(`import gql from 'graphql-tag';export default gql\`${body.replace(/`/g, '\\`')}\``);
      if (!loaderOf[ext]) return ext === 'mdx' ? { errors: [{ text: 'MDX pages are not understood yet' }] } : js(`export default ${JSON.stringify(raw(file))}`);
      if (kind === 'next' && /^\s*(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/|\s)*["']use server["']/.test(body)) return js(actions(body));
      if (kind === 'angular' && /^tsx?$/.test(ext)) return js(await angular(body, file));
      if (/^(m?[jt]sx?|cjs|cts)$/.test(ext)) body = await tidy(body, file);
      if (lacks.has(file)) body += `\n${[...lacks.get(file)].map((n) => `export const ${n} = undefined;`).join('')}`;
      if (ext === 'js' && /@flow/.test(body.slice(0, 400))) return { errors: [{ text: 'Flow types are not understood yet' }] };
      return { contents: body, loader: ext === 'js' && !/<[A-Za-z>]/.test(body) ? 'js' : loaderOf[ext] };
    });
  } });
  const MIME = { js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', css: 'text/css', png: 'image/png', svg: 'image/svg+xml', json: 'application/json' };
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
  function svgAs(h, svg, react) {
    const m = svg.match(/<svg\b([^>]*)>([\s\S]*)<\/svg>/i); if (!m) return 'null';
    const attrs = {}; for (const [, k, , v1, v2] of m[1].matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) if (!/^xmlns:|^style$/.test(k)) attrs[react ? k.replace(/^class$/, 'className').replace(/[-:](\w)/g, (_, c) => c.toUpperCase()) : k] = v1 ?? v2;
    return react ? `${h}('svg',{...${JSON.stringify(attrs)},...p,ref,dangerouslySetInnerHTML:{__html:${JSON.stringify(m[2])}}})` : `${h}('svg',{...${JSON.stringify(attrs)},innerHTML:${JSON.stringify(m[2])}})`;
  }

  /** What the real tools do to a source file before it is bundled: import.meta.glob, require.context, addresses of files beside it, workers. */
  async function tidy(code, file) {
    if (kind === 'next' && /next\/font\//.test(code)) code = code.replace(/import\s*\{([^}]+)\}\s*from\s*(["'](?:@?next\/font\/\w+|@next\/font\/\w+)["'])/g, (all, names, from) => `import __font from ${from}; const {${names.replace(/\s+as\s+/g, ': ')}} = __font`);
    const here = dirOf(file); let head = '', n = 0;
    if (/import\.meta\.glob/.test(code)) code = code.replace(/import\.meta\.glob(?:Eager)?(?:<[^(]*>)?\(\s*(\[[^\]]*\]|["'`][^"'`]+["'`])\s*(?:,\s*(\{[\s\S]*?\}))?\s*,?\s*\)/g, (all, what, opts = '') => {
      const pats = [...what.matchAll(/["'`]([^"'`]+)["'`]/g)].map((m) => m[1]), eager = /Eager/.test(all) || /eager\s*:\s*true/.test(opts), one = opts.match(/import\s*:\s*["'](\w+)["']/)?.[1], q = opts.match(/query\s*:\s*["']\??(\w+)["']/)?.[1] || opts.match(/as\s*:\s*["'](\w+)["']/)?.[1];
      const full = (p) => { const neg = p.startsWith('!'), x = neg ? p.slice(1) : p, al = aliased(x); return [neg, al ? al.replace('/@repo/', '') : x.startsWith('/') ? join(dir, x) : join(here, x)]; };
      const pos = pats.map(full), hit = (f) => pos.some(([neg, p]) => !neg && glob(p).test(f)) && !pos.some(([neg, p]) => neg && glob(p).test(f));
      const keyOf = (f) => (pats[0].startsWith('.') ? relative(here, f) : `/${dir ? f.slice(dir.length + 1) : f}`);
      return `{${paths.filter((f) => f !== file && hit(f)).map((f) => { const spec = JSON.stringify(`/@repo/${f}${q ? `?${q}` : ''}`), key = JSON.stringify(keyOf(f)); if (!eager) return `${key}:()=>import(${spec})${one ? `.then(m=>m.${one})` : ''}`; const v = `__g${n += 1}`; head += one === 'default' ? `import ${v} from ${spec};` : one ? `import {${one} as ${v}} from ${spec};` : `import * as ${v} from ${spec};`; return `${key}:${v}`; }).join(',')}}`;
    });
    if (/require\.context\(/.test(code)) code = code.replace(/require\.context\(\s*["']([^"']+)["']\s*(?:,\s*(true|false))?\s*(?:,\s*(\/(?:\\.|[^/])+\/\w*))?\s*\)/g, (all, where, deep, rule) => {
      const base = join(here, where), re = rule ? new RegExp(rule.slice(1, rule.lastIndexOf('/')), rule.slice(rule.lastIndexOf('/') + 1).replace('g', '')) : /./;
      const files = paths.filter((f) => f.startsWith(`${base}/`) && (deep !== 'false' || !f.slice(base.length + 1).includes('/')) && re.test(`./${f.slice(base.length + 1)}`) && f !== file);
      return `((m)=>Object.assign(k=>m[k](),{keys:()=>Object.keys(m)}))({${files.map((f) => `${JSON.stringify(`./${f.slice(base.length + 1)}`)}:()=>require(${JSON.stringify(`/@repo/${f}`)})`).join(',')}})`;
    });
    // A file chosen while running, as in require('./pictures/' + name): all that could be meant are taken along
    code = code.replace(/\b(require|import)\(\s*((["'])((?:\.{1,2}|@|~)\/[^"'`]*)\3\s*\+[^()]*?(?:["']([^"']*)["']\s*)?|`((?:\.{1,2}|@|~)\/[^`$]*)\$\{[^`]*?\}([^`$}]*)`)\s*\)/g, (all, how, expr, q, p1, s1, p2, s2) => {
      const pre = p1 ?? p2, post = (p1 ? (/["']\s*$/.test(expr) ? s1 : '') : s2) || '', al = aliased(pre), full = al ? al.replace('/@repo/', '') : `${join(here, pre)}${pre.endsWith('/') ? '/' : ''}`, base = full.replace(/\/+$/, '/');
      const files = paths.filter((f) => f.startsWith(base) && f.endsWith(post) && f !== file).slice(0, 400); if (!files.length) return all;
      return `((k)=>{const m={${files.map((f) => `${JSON.stringify(pre + f.slice(base.length))}:()=>${how}(${JSON.stringify(`/@repo/${f}`)})`).join(',')}},g=m[k]||m[k+'.js']||m[k+'.vue']||m[k+'.tsx'];if(!g)throw new Error('no '+k);return g()})(${expr})`;
    });
    if (/import\.meta\.url/.test(code)) {
      const jobs = [];
      code = code.replace(/new (Shared)?Worker\(\s*new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url\s*\)[^)]*\)/g, (all, s, to) => { const f = inRepo(aliased(to)?.replace('/@repo/', '') || join(here, to)); if (!f) return all; const v = `__W${n += 1}`; head += `import ${v} from ${JSON.stringify(`/@repo/${f}?worker`)};`; return `new ${v}()`; });
      code = code.replace(/new URL\(\s*(["'`])(\.[^"'`$]+)\1\s*,\s*import\.meta\.url\s*\)/g, (all, q, to) => (has.has(join(here, to)) ? `new URL(${JSON.stringify(raw(join(here, to)))})` : all));
      code = code.replace(/new URL\(\s*`(\.[^`]+)`\s*,\s*import\.meta\.url\s*\)/g, (all, to) => `new URL(\`${raw(`${here}/`)}${to.replace(/^\.\//, '')}\`)`);
      await Promise.all(jobs);
    }
    if (/\bmodule\.hot\b|import\.meta\.hot/.test(code)) code = code.replace(/\bmodule\.hot\b/g, 'undefined').replace(/import\.meta\.hot/g, 'undefined');
    if (kind !== 'vite' && /require\([^)]*\.(png|jpe?g|gif|svg|webp|mp[34])["']\)/.test(code)) code = code.replace(/require\(\s*(["'][^"']*\.(?:png|jpe?g|gif|svg|webp|mp[34]|webm|wav|ogg)["'])\s*\)(\.default)?/g, (all, p) => `require(${p}).default`);
    return head + code;
  }
  const relative = (from, to) => { const a = from.split('/').filter(Boolean), b = to.split('/'); while (a.length && a[0] === b[0]) { a.shift(); b.shift(); } return (a.length ? '../'.repeat(a.length) : './') + b.join('/'); };
  const glob = (p) => new RegExp(`^${p.replace(/[.+^$()|\\]/g, '\\$&').replace(/\{([^}]*)\}/g, (_, x) => `(?:${x.split(',').join('|')})`).replace(/\*\*\//g, '\u0001').replace(/\*\*/g, '\u0002').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0001/g, '(?:.*/)?').replace(/\u0002/g, '.*')}$`);
  const workerOf = async (file) => {
    const r = await bundle(`import ${JSON.stringify(`/@repo/${file}`)};`, { format: 'iife' });
    return `const code=${JSON.stringify(r.js)};export default class{constructor(){return new Worker(URL.createObjectURL(new Blob([code],{type:'text/javascript'})))}}`;
  };

  // ---- Styles
  const once = {}; const tool = (n) => once[n] ||= import(`${KIT}${n}.js`), kit = () => tool('kit');
  async function sheet(url, inst, here, exts) {     // a file that a Sass or Less import means
    const tries = (p) => { const d = dirOf(p), b = p.slice(d ? d.length + 1 : 0); return exts.flatMap((e) => [`${p}${e}`, join(d, `_${b}${e}`), `${p}/index${e}`, `${p}/_index${e}`]).concat(p); };
    let u = url.replace(/^~/, ''); const al = !inst && aliased(u); if (al) u = al;
    if (u.startsWith('/@repo/')) { const f = tries(join(u.slice(7))).find((p) => has.has(p)); return f && { file: f, inst: null, code: await read(f) }; }
    const near = tries(join(here, u)).find((p) => (inst ? inst.files.has(p) : has.has(p)));
    if (near) return { file: near, inst, code: inst ? text.decode(inst.files.get(near)) : await read(near) };
    if (!inst) for (const base of [dir, at('src'), ...(settings.sass.loadPaths || settings.sass.includePaths || []).map((p) => String(p).replace('/@repo/', ''))]) { const f = tries(join(base, u)).find((p) => has.has(p)); if (f) return { file: f, inst: null, code: await read(f) }; }
    u = u.replace(/^(\.\.?\/)*node_modules\//, ''); const [, name, sub = ''] = u.match(HEAD) || []; if (!name || /^\./.test(u)) return null;
    if (!inst && local.has(name)) { const l = local.get(name), pick = (x) => (typeof x === 'string' ? x : x && pick(x.style || x.default || x.import)), to = pick(l.pkg.exports?.[sub ? `./${sub}` : '.']) || sub || l.pkg.style || l.pkg.main || 'index', f = tries(join(l.dir, to)).find((p) => has.has(p)); return f ? { file: f, inst: null, code: await read(f) } : null; }
    let got; try { got = await npm.pack(name, inst); } catch { return null; }
    insts.set(got.id, got);
    const main = sub || got.pkg.sass || got.pkg.style || got.pkg.main || 'index', f = tries(join(main)).find((p) => got.files.has(p));
    return f ? { file: f, inst: got, code: text.decode(got.files.get(f)) } : null;
  }
  async function sass(code, ext, inst, here) {
    const s = await tool('sass'), seen = new Map(), addr = (g) => `r:///${g.inst ? `npm/${encodeURIComponent(g.inst.id)}` : 'repo'}/${g.file}`;
    const back = (u) => { const m = decodeURI(String(u)).match(/^r:\/\/\/(?:npm\/([^/]+)|repo)\/(.*)$/); return m && { inst: m[1] ? insts.get(decodeURIComponent(m[1])) : null, file: m[2] }; };
    const importer = {
      canonicalize: async (u, { containingUrl }) => { const c = containingUrl && back(containingUrl), rel = u.startsWith('r:') ? null : u; if (rel === null) { const b = back(u); const g = b && await sheet(`./${b.file.split('/').pop()}`, b.inst, dirOf(b.file), ['.scss', '.sass', '.css']); if (!g) return null; seen.set(addr(g), g); return new URL(addr(g)); } const g = await sheet(decodeURI(rel), c ? c.inst : inst, c ? dirOf(c.file) : here, ['.scss', '.sass', '.css']); if (!g) return null; const a = addr(g); seen.set(new URL(a).href, g); return new URL(a); },
      load: async (u) => { const g = seen.get(String(u)) || seen.get(decodeURI(String(u))); return g && { contents: g.code, syntax: g.file.endsWith('.sass') ? 'indented' : g.file.endsWith('.css') ? 'css' : 'scss' }; },
    };
    const extra = !inst && settings.sass.additionalData; if (typeof extra === 'string') code = `${extra}\n${code}`;
    try { return (await s.compileStringAsync(code, { syntax: ext === 'sass' ? 'indented' : 'scss', importers: [importer], url: new URL(`r:///${inst ? `npm/${encodeURIComponent(inst.id)}` : 'repo'}/${join(here, 'x.scss')}`), importer, quietDeps: true, logger: s.Logger.silent, silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'mixed-decls', 'legacy-js-api', 'slash-div'] })).css; } catch (e) { throw new Error(`Sass: ${String(e.sassMessage || e.message).slice(0, 200)}`); }
  }
  async function less(code, inst, here) {
    globalThis.__less ||= (async () => { const m = { exports: {} }; const was = globalThis.less; new Function('module', 'exports', 'define', await (await fetch(`${KIT}less.js`)).text())(m, m.exports, undefined); return m.exports.render ? m.exports : globalThis.less || was; })();
    const L = await globalThis.__less, places = new Map([['x', { inst, here }]]);
    const manager = new (class extends L.FileManager { supports() { return true; } supportsSync() { return false; } async loadFile(name, cur, o) { const from = places.get(o?.currentFileInfo?.filename || cur) || places.get(String(cur).replace(/\/$/, '')) || { inst, here }; const g = await sheet(name, from.inst, from.here, ['.less', '.css']); if (!g) throw { type: 'File', message: `no ${name}` }; const id = `/${g.inst ? encodeURIComponent(g.inst.id) : 'repo'}/${g.file}`; places.set(id, { inst: g.inst, here: dirOf(g.file) }); places.set(dirOf(id), { inst: g.inst, here: dirOf(g.file) }); return { filename: id, contents: g.code }; } })();
    try { return (await L.render(code, { javascriptEnabled: true, math: 0, ...settings.less, plugins: [{ install: (l, m) => m.addFileManager(manager) }] })).css; } catch (e) { throw new Error(`Less: ${String(e.message).slice(0, 200)}`); }
  }
  let sourcesAt = null;
  const sources = () => sourcesAt ||= Promise.all([...new Set([...inApp.filter((p) => /\.(html?|m?[jt]sx?|vue|svelte|mdx?|astro)$/.test(p) && !/\.(test|spec)\.|\.d\.ts$|\.config\./.test(p)), ...[...local.values()].flatMap((l) => (Object.keys(deps).includes(l.pkg.name) ? paths.filter((p) => p.startsWith(`${l.dir}/`) && /\.(tsx?|jsx?|vue)$/.test(p) && !/node_modules/.test(p)) : []))])].slice(0, 1200).map(async (p) => [await read(p).catch(() => ''), extOf(p)]));
  async function cssText(code, file, ext = extOf(file)) {
    const here = dirOf(file);
    if (ext === 'scss' || ext === 'sass') code = await sass(code, ext, null, here); else if (ext === 'less') code = await less(code, null, here); else if (ext === 'styl' || ext === 'stylus') throw new Error('Stylus is not understood yet');
    return tail(code, file);
  }
  let twConfig = null;
  async function tail(code, file) {
    const four = /@import\s+(url\()?["']tailwindcss|@theme\b|@reference\b|@plugin\b|@custom-variant\b|@utility\b/.test(code), three = /@tailwind\b|@apply\b|\btheme\(|@screen\b|@layer\b|@import\s+["']tailwindcss\/(base|components|utilities)/.test(code);
    if (!deps.tailwindcss && !four && !/@tailwind\b/.test(code)) return code;
    const major = Number(String((await npm.pack('tailwindcss', null).catch(() => null))?.pkg.version || deps.tailwindcss || '3').match(/\d+/)?.[0]);
    if (four || (major >= 4 && three)) {try {
      const { tailwind4 } = await tool('tw4');
      return await tailwind4(code, dirOf(file), (await sources()).map(([s]) => s), async (k, id, base) => {
        const b = base?.replace(/^npm:.*/, '') ?? here;
        if (k === 'css') { const g = await sheet(id, null, base || dirOf(file), ['.css', '']); if (!g) throw new Error(`no style ${id}`); return { path: g.file, base: dirOf(g.file), content: g.code }; }
        const f = id.startsWith('.') ? inRepo(join(b, id)) : null;
        let module = await runConfig(f ? `/@repo/${f}` : id); while (module && typeof module === 'object' && module.default && !module.handler) module = module.default; return { path: id, base: f ? dirOf(f) : base, module };
      });
    } catch (e) { console.log(String(e.stack).slice(0, 900)); throw new Error(`Tailwind: ${String(e.message).slice(0, 240)}`); } }
    if (!three) return code;
    const { tailwind3 } = await tool('tw3');
    twConfig ||= (async () => { const f = ['tailwind.config.js', 'tailwind.config.ts', 'tailwind.config.cjs', 'tailwind.config.mjs', 'tailwind.js', 'src/tailwind.config.js'].find(hasAt); return f ? runConfig(`/@repo/${at(f)}`) : {}; })();
    const importing = []; // @import inside a Tailwind file: esbuild follows them, except Tailwind's own
    code = code.replace(/@import\s+(?:url\()?["']tailwindcss\/(base|components|utilities)(?:\.css)?["']\)?;?/g, '@tailwind $1;');
    try { return importing.join('') + await tailwind3(code, await twConfig, await sources()); } catch (e) { console.log(e.stack); throw new Error(`Tailwind: ${String(e.message).slice(0, 240)}`); }
  }

  let tsc = null;
  async function angular(body, file) {
    if (!/@(Component|Injectable|NgModule|Directive|Pipe)\s*\(/.test(body)) return (await esbuild.transform(body, { loader: 'ts', tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } } })).code;
    const here = dirOf(file); body = await component(body, { read, css: async (c, f) => (await esbuild.transform(await cssText(c, f), { loader: 'css' })).code, near: (to) => inRepo(join(here, to)) || join(here, to) });
    tsc ||= (async () => { const v = await npm.version('typescript', npm.wants.typescript || '5'), t = await npm.tar('typescript', v, null), m = { exports: {} }; new Function('module', 'exports', 'require', 'process', '__filename', '__dirname', `${text.decode(t.files.get('lib/typescript.js'))};if(!module.exports.transpileModule)module.exports=ts;`)(m, m.exports, () => ({}), undefined, '/ts.js', '/'); return m.exports; })();
    const T = await tsc;
    const out = T.transpileModule(body, { fileName: file, compilerOptions: { target: T.ScriptTarget.ES2022 ?? T.ScriptTarget.ES2015, module: T.ModuleKind.ES2020 ?? T.ModuleKind.ESNext, experimentalDecorators: true, emitDecoratorMetadata: true, useDefineForClassFields: false, removeComments: false } }).outputText;
    // What a constructor asks for is looked up late, so that files which import each other still work; the other notes on types only drag in imports
    const code = out.replace(/__metadata\("design:paramtypes", (\[[\s\S]*?\])\)(?=\s*[,\]])/g, (_, l) => `__late(() => ${l})`).replace(/,?\s*__metadata\("design:(?:type|returntype)",[^\n]*\)(?=,?\s*\n)/g, '');
    return (await esbuild.transform(`const __late = (f) => (t) => { (globalThis.__params ||= new WeakMap()).set(t, f); };\n${code}`, { loader: 'ts', tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } } })).code;
  }

  // ---- Vue and Svelte single files, with the app's own version of the compiler where it has one for browsers
  const evalled = new Map();
  const evalFile = (inst, file) => { const k = `${inst.id}|${file}`; if (!evalled.has(k)) { const m = { exports: {} }; new Function('module', 'exports', 'require', 'define', 'process', `${text.decode(inst.files.get(file))}`).call(globalThis, m, m.exports, () => ({}), undefined, { env: { NODE_ENV: 'production' } }); evalled.set(k, m.exports); } return evalled.get(k); };
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
  let vueTool = null;
  async function vue(body, file, inst, query = '') {
    const v = await npm.pack('vue', null), major = Number(v.pkg.version.split('.')[0]), id = `data-v-${hash(file)}`, here = dirOf(file);
    vueTool ||= (async () => { const c = await npm.pack('@vue/compiler-sfc', v.pkg.dependencies?.['@vue/compiler-sfc'] ? v : null).catch(async () => { const t = await npm.tar('@vue/compiler-sfc', major > 2 ? v.pkg.version : '3.5.13'); return { id: 'sfc', ...t }; }); let use = c; if (!c.files.has('dist/compiler-sfc.esm-browser.js')) use = await npm.tar('@vue/compiler-sfc', '3.5.13'); return import(URL.createObjectURL(new Blob([use.files.get('dist/compiler-sfc.esm-browser.js')], { type: 'text/javascript' }))); })();
    const S = await vueTool;
    if (/\?vue&type=style/.test(query)) { const i = Number(query.match(/i=(\d+)/)[1]), st = S.parse(body, { filename: file }).descriptor.styles[i]; const from = st.src ? inRepo(aliased(st.src)?.replace('/@repo/', '') || join(here, st.src)) || join(here, st.src) : file; let css = st.src ? await read(from) : st.content; css = await cssText(css, from, st.src ? extOf(st.src) : st.lang || 'css'); const r = S.compileStyle({ source: css, filename: file, id, scoped: !!st.scoped }); return { contents: r.code, loader: st.module ? 'local-css' : 'css' }; }
    const { descriptor: d, errors } = S.parse(body, { filename: file }); if (errors.length) return { errors: [{ text: String(errors[0].message || errors[0]) }] };
    if (d.template?.lang && d.template.lang !== 'html') return { errors: [{ text: `templates in ${d.template.lang} are not understood yet` }] };
    if (d.template?.src) d.template.content = await read(join(here, d.template.src));
    if (d.script?.src) { d.script.lang = extOf(d.script.src); d.script.content = await read(inRepo(join(here, d.script.src))); }
    const lang = d.scriptSetup?.lang || d.script?.lang || 'js', self = inst ? file : `/@repo/${file}`, scoped = d.styles.some((s) => s.scoped);
    let out = d.styles.map((s, i) => (inst ? '' : (s.module ? `import __m${i} from ` : 'import ') + `${JSON.stringify(`${self}?vue&type=style&i=${i}`)};`)).join('\n');
    if (major === 2) {
      const T = await npm.pack('vue-template-compiler', null).catch(() => npm.tar('vue-template-compiler', v.pkg.version)), C = evalFile(T.files.has('browser.js') ? T : { id: 'vtc27', ...await npm.tar('vue-template-compiler', '2.7.16') }, 'browser.js');
      if (d.scriptSetup) return { errors: [{ text: 'script setup in Vue 2 is not understood yet' }] };
      const r = C.compile(d.template?.content || '', { transformAssetUrls: true }); if (r.errors.length) return { errors: [{ text: String(r.errors[0]) }] };
      const assets = []; const fix = (c) => c.replace(/(attrs:\{[^}]*?"(?:src|poster|xlink:href)":)"((?:~?@\/|\.\.?\/)[^"]+)"/g, (all, a, u) => { assets.push(u); return `${a}__a[${assets.length - 1}]`; });
      const render = fix(r.render), stat = r.staticRenderFns.map(fix);
      out += `\n${(await tidy(d.script?.content || 'export default {}', file)).replace(/export\s+default/, 'const __c =').replace(/export\s*\{\s*(\w+)\s+as\s+default\s*\}/, 'const __c = $1')}\n${assets.map((u, i) => `import __a${i} from ${JSON.stringify(u.replace(/^~/, ''))};`).join('')}const __a=[${assets.map((_, i) => `__a${i}`)}];
const __o=typeof __c==='function'?__c.options:__c;__o.render=new Function('__a',${JSON.stringify(`return function(){${render}}`)})(__a);__o.staticRenderFns=[${stat.map((s) => `new Function('__a',${JSON.stringify(`return function(){${s}}`)})(__a)`)}];${scoped ? `__o._scopeId=${JSON.stringify(id)};` : ''}${d.styles.map((s, i) => (s.module && !inst ? `{const w=__o.beforeCreate;__o.beforeCreate=function(){this.${typeof s.module === 'string' ? s.module : '$style'}=__m${i};w&&w.call(this)};}` : '')).join('')}export default __c;`;
    } else {
      let script = { content: 'const __c = {}', bindings: undefined };
      const inline = !!d.scriptSetup && !d.styles.some((s) => s.module);
      if (d.scriptSetup) d.scriptSetup.content = d.scriptSetup.content.replace(/import\.meta\.hot/g, 'undefined');
      if (d.script || d.scriptSetup) { const files = new Map(); script = S.compileScript(d, { id, inlineTemplate: inline, genDefaultAs: '__c', templateOptions: { scoped, id, slotted: d.slotted, transformAssetUrls: true }, fs: { fileExists: (p) => has.has(p.replace(/^\//, '')), readFile: (p) => files.get(p) } }); }
      if (/export\s+default|\bas\s+default\b/.test(script.content) && !/\bconst __c\b/.test(script.content)) script = { ...script, content: S.rewriteDefault(script.content, '__c', /ts/.test(lang) ? ['typescript'] : []) };
      out += `\n${await tidy(script.content, file)}`;
      if (d.template && !inline) { const r = S.compileTemplate({ source: d.template.content, filename: file, id, scoped, slotted: d.slotted, compilerOptions: { bindingMetadata: script.bindings, expressionPlugins: /ts/.test(lang) ? ['typescript'] : [] } }); if (r.errors.length) return { errors: [{ text: String(r.errors[0].message || r.errors[0]) }] }; out += `\n${r.code}\n__c.render=render;`; }
      if (scoped) out += `\n__c.__scopeId=${JSON.stringify(id)};`;
      const mods = d.styles.map((s, i) => (s.module && !inst ? `${JSON.stringify(typeof s.module === 'string' ? s.module : '$style')}:__m${i}` : '')).filter(Boolean); if (mods.length) out += `\n__c.__cssModules={${mods}};`;
      out += '\nexport default __c;';
    }
    return { contents: out, loader: lang === 'js' ? 'js' : lang };
  }
  async function svelte(body, file) {
    const s = await npm.pack('svelte', null), major = Number(s.pkg.version.split('.')[0]), C = evalFile(s, ['compiler/index.js', 'compiler.js', 'compiler.cjs'].find((f) => s.files.has(f))), here = dirOf(file), jobs = [];
    body = body.replace(/<style([^>]*)>([\s\S]*?)<\/style>/g, (all, attrs, css) => { const lang = attrs.match(/lang=["']?(\w+)/)?.[1] || attrs.match(/type=["']?text\/(\w+)/)?.[1] || 'css'; jobs.push(cssText(css, `${here}/x`, lang)); return `<style\u0000${jobs.length - 1}></style>`; });
    if (major < 5) body = body.replace(/<script([^>]*lang=["']ts["'][^>]*)>([\s\S]*?)<\/script>/g, (all, attrs, ts) => { jobs.push(esbuild.transform(ts, { loader: 'ts', tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: true } } }).then((r) => r.code)); return `<script${attrs.replace(/lang=["']ts["']/, '')}\u0000${jobs.length - 1}></script>`; });
    const done = await Promise.all(jobs); body = body.replace(/<(style|script[^>]*?)\u0000(\d+)>/g, (all, t, i) => `<${t}>${done[i]}`);
    const r = C.compile(body, major < 5 ? { filename: file, generate: 'dom', css: major < 4 ? true : 'injected' } : { filename: file, generate: 'client', css: 'injected' });
    return { contents: await tidy(typeof r.js === 'string' ? r.js : r.js.code, file), loader: 'js' };
  }

  // ---- Bundling, and running a settings file of the repository in here
  const define = () => {
    const mode = { MODE: 'production', PROD: true, DEV: false, SSR: false, BASE_URL: '/', ...Object.fromEntries(Object.entries(env).filter(([k]) => /^(VITE_|PUBLIC_|NEXT_PUBLIC_)/.test(k))) };
    const proc = { NODE_ENV: 'production', PUBLIC_URL: '', BASE_URL: '/', ...env };
    return { 'import.meta.env': JSON.stringify(mode), 'process.env.NODE_ENV': '"production"', 'process.env': JSON.stringify(proc), 'process.browser': 'true', __filename: '"/index.js"', __dirname: '"/"', global: 'globalThis', __DEV__: 'false', __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false', 'import.meta.url': '"https://app.invalid/index.js"', ...settings.define };
  };
  // The app runs in a frame that has no address of its own; the runner gives it one under these names.
  const PLACE = kind === 'angular' ? { 'window.location': '__w.location', location: '__w.location', 'window.history': '__w.history', history: '__w.history', 'document.location': '__w.location' } : { window: '__w', 'window.location': '__w.location', location: '__w.location', 'window.history': '__w.history', history: '__w.history', 'document.location': '__w.location', 'document.defaultView': '__w', 'globalThis.location': '__w.location', 'self.location': '__w.location', localStorage: '__w.localStorage', sessionStorage: '__w.sessionStorage' };
  async function bundle(contents, more = {}, place = false) {
    const jsxSource = settings.jsxSource || (kind === 'next' ? 'wikiware:jsx' : deps.preact && !deps.react ? 'preact' : undefined), classic = reactMajor < 17 && isReact;
    const r = await esbuild.build({ stdin: { contents, loader: 'jsx', resolveDir: '/' }, bundle: true, write: false, outdir: '/out', format: 'esm', target: 'es2022', platform: 'browser', charset: 'utf8', logLevel: 'silent', treeShaking: true, legalComments: 'none', jsx: (classic && kind !== 'next') || settings.classic ? 'transform' : 'automatic', jsxImportSource: jsxSource, define: { ...define(), ...(place ? PLACE : {}) }, plugins: [plugin(more.light)], ...(({ light, ...m }) => m)(more), supported: { 'top-level-await': (more.format || 'esm') === 'esm' }, tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } } });
    const file = (e) => r.outputFiles.find((f) => f.path.endsWith(e))?.text || '';
    return { js: file('.js'), css: file('.css'), inputs: Object.keys(r.metafile?.inputs || {}) };
  }
  /** Runs a settings file. Real packages are used for Tailwind's; `light` puts stand-ins for those a build tool would need. */
  async function runConfig(id, light = false) {
    const r = await bundle(`import * as m from ${JSON.stringify(id)}; globalThis.__cfg = 'default' in m ? m.default : m;`, { format: 'iife', light, define: { 'process.env.NODE_ENV': '"production"', 'process.env': JSON.stringify(env), global: 'globalThis', __dirname: JSON.stringify(`/@repo/${dir}`), __filename: JSON.stringify(`/@repo/${at('x.js')}`), 'import.meta.url': JSON.stringify(`file:///@repo/${at('x.js')}`), 'import.meta.dirname': JSON.stringify(`/@repo/${dir}`) } });
    new Function('process', 'require', r.js)({ env: { NODE_ENV: 'production', ...env }, cwd: () => `/@repo/${dir}`, argv: [], platform: 'linux', versions: { node: '22.0.0' }, on() {} }, () => ({}));
    const got = globalThis.__cfg; delete globalThis.__cfg; return got;
  }
  /** vite.config and the like: every package they import is a stand-in, since only the plain settings matter. */
  async function runTool(file) {
    const wants = npm.wants; let source = await read(file);
    const code = (await esbuild.transform(source, { loader: extOf(file).includes('ts') ? 'ts' : 'jsx', format: 'cjs', define: { 'import.meta.url': JSON.stringify(`file:///@repo/${file}`), 'import.meta.dirname': JSON.stringify(`/@repo/${dirOf(file)}`) } })).code;
    const make = () => new Proxy(function f() {}, { get: (t, k) => (k === '__esModule' ? false : k === Symbol.toPrimitive ? () => '' : k === 'then' || k === Symbol.iterator ? undefined : make()), apply: () => make(), construct: () => make() });
    const P = { resolve: (...p) => { let o = ''; for (const s of p) o = String(s).startsWith('/') ? String(s) : `${o}/${s}`; return `/${join(o)}`; }, join: (...p) => (String(p[0]).startsWith('/') ? '/' : '') + join(...p), dirname: (p) => p.replace(/\/[^/]*$/, ''), basename: (p) => p.split('/').pop(), relative: (a, b) => relative(a, b), sep: '/' }; P.default = P; P.posix = P;
    const proc = { env: { NODE_ENV: 'production', ...env }, cwd: () => `/@repo/${dir}`, argv: [], platform: 'linux', versions: { node: '22.0.0' }, on() {}, exit() {} };
    const req = (n) => { const b = n.replace(/^node:/, ''); if (b === 'path') return P; if (b === 'url') return { fileURLToPath: (u) => decodeURI(String(u).replace(/^file:\/\//, '')).replace(/\/$/, ''), pathToFileURL: (p) => new URL(`file://${p}`), URL }; if (/^(vite|vitest\/config|rolldown-vite)$/.test(b)) return { defineConfig: (x) => x, loadEnv: () => ({ ...env }), mergeConfig: (a, c) => ({ ...a, ...c }), splitVendorChunkPlugin: make }; if (b === '@vue/cli-service') return { defineConfig: (x) => x }; if (b === 'process') return proc; if (b === 'fs') return { readFileSync: () => '{}', existsSync: (p) => has.has(String(p).replace('/@repo/', '')), default: { readFileSync: () => '{}', existsSync: () => false } }; if (/package\.json$/.test(b)) return pkg; if (b === 'webpack') return Object.assign(make(), { DefinePlugin: class { constructor(d) { this.define = d; } }, ProvidePlugin: class { constructor(d) { this.provide = d; } }, EnvironmentPlugin: class {} }); return make(); };
    const m = { exports: {} }; new Function('module', 'exports', 'require', '__dirname', '__filename', 'process', code)(m, m.exports, req, `/@repo/${dirOf(file)}`.replace(/\/$/, ''), `/@repo/${file}`, proc);
    let got = m.exports.default ?? m.exports; if (typeof got === 'function') got = got({ command: 'build', mode: 'production' }, { mode: 'production' }); got = await got; if (Array.isArray(got)) got = got[0];
    void wants; return got || {};
  }

  // ---- The settings
  const aliasList = (a) => (Array.isArray(a) ? a.filter((x) => x?.find).map((x) => ({ find: x.find, replacement: String(x.replacement) })) : Object.entries(a || {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => ({ find: k.endsWith('$') ? new RegExp(`^${k.slice(0, -1)}$`) : k, replacement: v }))).map((x) => ({ ...x, replacement: /^\.{1,2}\/|^src\//.test(x.replacement) ? `/@repo/${at(x.replacement)}` : /^\/src/.test(x.replacement) ? `/@repo/${at(x.replacement.slice(1))}` : x.replacement }));
  const cfgFile = ['vite.config.ts', 'vite.config.js', 'vite.config.mts', 'vite.config.mjs', 'vite.config.cjs', 'vue.config.js', 'craco.config.js', 'webpack.config.js', 'webpack.config.ts', 'webpack.common.js', 'webpack.config.babel.js', 'webpack/webpack.common.js', 'config/webpack.common.js', 'webpack.prod.js', 'webpack.base.js', 'build/webpack.base.conf.js'].find((f) => hasAt(f) && (kind !== 'cra' || /craco/.test(f)));
  if (cfgFile) try {
    const c = await runTool(at(cfgFile)), source = await read(at(cfgFile)), w = typeof c.configureWebpack === 'object' ? c.configureWebpack : c.webpack && typeof c.webpack === 'object' ? c.webpack : c, plain = (x) => typeof x === 'string';
    settings.alias.push(...aliasList(c.resolve?.alias), ...aliasList(w !== c ? w.resolve?.alias || w.alias : null));
    for (const [k, v] of Object.entries(c.define || {})) if (/^[\w$.]+$/.test(k) && typeof v !== 'function') settings.define[k] = plain(v) ? (() => { try { JSON.parse(v); return v; } catch { return /^[\w$.]+$/.test(v) ? v : JSON.stringify(v); } })() : JSON.stringify(v) ?? 'undefined';
    for (const p of [...(w.plugins || [])]) if (p?.define && typeof p.define === 'object') for (const [k, v] of Object.entries(p.define)) if (/^[\w$.]+$/.test(k) && plain(v)) settings.define[k] = v || '""';
    if (plain(c.root)) settings.root = c.root.replace(/^\/@repo\//, '').replace(dir ? new RegExp(`^${dir}/?`) : /^$/, '');
    if (plain(c.publicDir)) settings.publicDir = c.publicDir.startsWith('/@repo/') ? relative(dir, c.publicDir.slice(7)) : join(settings.root, c.publicDir); else if (settings.root) settings.publicDir = join(settings.root, 'public');
    const pre = c.css?.preprocessorOptions || c.css?.loaderOptions || {}; Object.assign(settings.sass, pre.scss || {}, pre.sass || {}); if (pre.scss?.prependData) settings.sass.additionalData = pre.scss.prependData; settings.less = { modifyVars: pre.less?.modifyVars || pre.less?.lessOptions?.modifyVars };
    settings.jsxSource = source.match(/jsxImportSource:\s*["']([^"']+)/)?.[1];
    settings.svgr = /svgr\(\{[\s\S]*?(exportType:\s*["']default|exportAsDefault:\s*true)/.test(source) || /@svgr\/webpack/.test(source);
    if (kind !== 'vite') settings.entry = w.entry ? [w.entry].flat().flatMap((e) => (typeof e === 'string' ? [e] : Object.values(e || {}).flat())).map((e) => e?.import || e).flat().filter(plain) : c.pages ? Object.values(c.pages).map((p) => p.entry || p).slice(0, 1) : null;
  } catch (e) { warn.push(`${cfgFile} not read: ${e.message}`); }
  for (const f of ['tsconfig.json', 'tsconfig.app.json', 'jsconfig.json', 'tsconfig.base.json', 'tsconfig.paths.json']) if (hasAt(f)) try {
    const o = (new Function(`return (${(await read(at(f))).replace(/("(?:\\.|[^"\\])*")|\/\*[\s\S]*?\*\/|\/\/.*$/gm, (_, s) => s || '')})`)()).compilerOptions || {}, base = join(dir, o.baseUrl || '.');
    if (o.baseUrl) (settings.bases ||= []).push(base);
    if (o.jsxImportSource) settings.jsxSource ||= o.jsxImportSource;
    for (const [k, [v] = []] of Object.entries(o.paths || {})) if (v && k !== '*') { const star = k.endsWith('/*'); if (k.endsWith('*') && !star) { settings.alias.push({ find: new RegExp(`^${k.slice(0, -1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=.)`), replacement: `/@repo/${join(base, v.replace(/\*$/, ''))}/` }); continue; } settings.alias.push(star ? { find: k.slice(0, -2), replacement: `/@repo/${join(base, v.replace(/\/\*$/, '').replace(/\*$/, ''))}` } : { find: new RegExp(`^${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), replacement: `/@repo/${join(base, v)}` }); }
  } catch { warn.push(`${f} not read`); }
  if (kind === 'cra' || env.NODE_PATH) (settings.bases ||= []).push(at('src'));
  if (kind === 'vuecli' || kind === 'webpack' || !settings.alias.some((a) => a.find === '@')) settings.alias.push({ find: '@', replacement: `/@repo/${at('src')}` });
  settings.alias.sort((a, b) => String(b.find).length - String(a.find).length);
  mark('settings');

  // ---- The page, and what it starts
  let ng = null;
  if (kind === 'angular') {
    const f = ['angular.json', '.angular-cli.json', 'angular-cli.json'].find(hasAt); if (!f) throw fail('page', 'It has no angular.json.', { app: { dir, kind } });
    const j = JSON.parse((await read(at(f))).replace(/^\s*\/\/.*$/gm, '')); let o;
    if (j.projects) { const p = j.projects[j.defaultProject] || Object.values(j.projects).find((x) => (x.architect || x.targets)?.build) || {}; o = (p.architect || p.targets)?.build?.options || {}; } else { const a = j.apps[0], s = (x) => `${a.root}/${x}`; o = { main: s(a.main), index: s(a.index), polyfills: a.polyfills && s(a.polyfills), styles: (a.styles || []).map((x) => (typeof x === 'string' ? join(a.root, x) : x)), assets: (a.assets || []).map((x) => (typeof x === 'string' ? s(x) : x)) }; }
    const near = (x) => (/node_modules\//.test(x) ? null : at(x)), polys = [o.polyfills || []].flat();
    ng = { main: at(o.main || o.browser || 'src/main.ts'), page: at((typeof o.index === 'string' ? o.index : o.index?.input) || 'src/index.html'), polyfills: polys.map((p) => (/\.ts$/.test(p) ? `/@repo/${at(p)}` : p)), styles: (o.styles || []).map((x) => (typeof x === 'string' ? x : x.input)).map((x) => (near(x) && has.has(near(x)) ? near(x) : x)).filter(Boolean), assets: o.assets || [] };
    if (!polys.length && deps['zone.js']) ng.polyfills = ['zone.js']; ng.polyfills = ng.polyfills.filter((p) => !/testing/.test(p)); (settings.bases ||= []).push(dir);
  }
  if (kind === 'next') { settings.alias = settings.alias.filter((a) => !/^(react|next)/.test(String(a.find))); if (!settings.alias.some((a) => a.find === '~')) settings.alias.push({ find: '~', replacement: `/@repo/${at('src')}` }); }
  let pagePath = ng ? ng.page : kind === 'next' ? null : [settings.root && join(settings.root, 'index.html'), ...(kind === 'cra' || kind === 'vuecli' ? ['public/index.html', 'index.html'] : ['index.html', 'src/index.html', 'public/index.html', 'client/index.html', 'app/index.html', 'src/template.html', 'src/public/index.html', 'template/index.html', 'src/client/index.html', 'public/index.ejs', 'src/index.ejs'])].filter(Boolean).map((p) => at(p)).find((p) => has.has(p));
  if (ng && !has.has(pagePath)) throw fail('page', 'Its page is missing.', { app: { dir, kind } });
  if (!pagePath && kind !== 'webpack' && kind !== 'next') throw fail('page', 'It has no page for its code to start in.', { app: { dir, kind } });
  let html = pagePath ? await read(pagePath) : '<!DOCTYPE html><html><head></head><body><div id="root"></div><div id="app"></div><div id="__next"></div></body></html>';
  if (kind === 'vite' || kind === 'parcel') { const d = dirOf(pagePath); if (d !== dir && kind === 'vite') settings.root ||= relative(dir, d).replace(/^\.\//, ''); }
  html = html.replace(/%PUBLIC_URL%|<%=\s*BASE_URL\s*%>/g, '').replace(/%(\w+)%/g, (all, k) => env[k] ?? all).replace(/<%=?[\s\S]*?%>/g, (m) => (/title/i.test(m) ? pkg.name || '' : ''));
  const publicDir = at(settings.publicDir), entries = [], inline = [];
  const pageDir = dirOf(pagePath || at('x')), jobs = [];
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (all, attrs, body) => {
    const src = attrs.match(/\bsrc\s*=\s*["']?([^"'\s>]+)/i)?.[1], module = /type\s*=\s*["']?module/i.test(attrs);
    if (src && /^(https?:)?\/\//.test(src)) return all;
    if (!src) { if (module && /\bimport\b/.test(body)) { inline.push(body); return ''; } return all; }
    const p = src.replace(/[?#].*$/, ''), f = p.startsWith('/') ? [join(dir, settings.root, p), at(p), join(pageDir, `.${p}`)].find((x) => has.has(x)) : [join(pageDir, p)].find((x) => has.has(x)), pub = join(publicDir, p);
    if (f && !(f.startsWith(`${publicDir}/`) && !module && kind !== 'parcel')) { entries.push(f); return ''; }
    if (has.has(pub) || f) { jobs.push(read(f || pub)); return `<script${attrs.replace(/\bsrc\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, '')}>\u0000${jobs.length - 1}\u0000</script>`; }
    return '';
  });
  const publicScripts = await Promise.all(jobs); html = html.replace(/\u0000(\d+)\u0000/g, (_, i) => publicScripts[i].replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--'));
  const sheets = [];
  html = html.replace(/<link\b[^>]*>/gi, (all) => { const href = all.match(/href\s*=\s*["']?([^"'\s>]+)/i)?.[1]; if (!href || /^(https?:|data:|\/\/)/.test(href)) return all; const p = href.replace(/[?#].*$/, ''), f = [join(p.startsWith('/') ? join(dir, settings.root) : pageDir, p), join(publicDir, p)].find((x) => has.has(x)); if (/stylesheet/i.test(all)) { if (f) sheets.push(f); return ''; } return f ? all.replace(href, () => raw(f)) : ''; });
  if (kind === 'cra' || kind === 'vuecli') entries.length = 0;   // these start in src, whatever the page says
  if (kind !== 'next' && !ng && !entries.length && !inline.length) {
    const guess = (settings.entry || []).map((e) => inRepo(e.startsWith('/@repo/') ? e.slice(7) : join(dir, e.replace(/^\.\//, '')))).filter(Boolean);
    if (guess.length) entries.push(...guess); else { const g = ['src/index', 'src/main', 'src/client/index', 'client/index', 'src/app', 'index', 'app/index', 'main'].map((e) => fileIn((x) => has.has(x), at(e), ['.tsx', '.ts', '.jsx', '.js'])).find(Boolean); if (g) entries.push(g); }
  }
  if (kind !== 'next' && !ng && !entries.length && !inline.length) throw fail('page', 'Nothing in its page starts the app.', { app: { dir, kind } });
  let fewer = false;
  let stub = kind === 'next' ? nextEntry({ files: inApp, dir, reactMajor }) : ng ? `import 'wikiware:late';import '@angular/compiler';${ng.polyfills.map((p) => `import ${JSON.stringify(p)};`).join('')}${ng.styles.map((p) => `import ${JSON.stringify(has.has(p) && !/node_modules/.test(p) ? `/@repo/${p}` : p.replace(/^.*node_modules\//, ''))};`).join('')}import ${JSON.stringify(`/@repo/${ng.main}`)};` : [...sheets, ...entries].map((e) => `import ${JSON.stringify(`/@repo/${e}`)};`).join('\n') + (inline.length ? `\n${inline.map((s) => s.replace(/(from\s*|import\s*\(?)(["'])(\.{0,2}\/[^"']+)\2/g, (all, l, q, to) => `${l}${q}/@repo/${to.startsWith('/') ? join(dir, settings.root, to) : join(pageDir, to)}${q}`)).join('\n')}` : '');
  if (kind === 'next' && !nextEntry({ files: inApp, dir, reactMajor })) throw fail('page', 'It has no pages.', { app: { dir, kind } });
  // A classic-JSX file without "import React" means the automatic way is wanted, and the other way round.
  const first = entries[0] ? await read(entries[0]) : ''; settings.classic = /@jsx\s|@jsxRuntime classic/.test(first);
  if (kind !== 'vite' && kind !== 'angular') stub = `import 'wikiware:buffer';\n${stub}`;   // webpack and Parcel give this to whoever asks
  let out;
  for (let n = 0; ; n += 1) try { out = await bundle(stub, { metafile: true }, true); break; } catch (e) {
    const bare = (e.errors || []).map((x) => x.text.match(/^No matching export in "repo:([^"?]+)" for import "(\w+)"/));
    if (n < 4 && bare.length && bare.every((m) => m && m[2] !== 'default')) { for (const [, f, name] of bare) { if (!lacks.has(f)) lacks.set(f, new Set()); lacks.get(f).add(name); } warn.push(`${bare.length} names imported that are not there`); continue; }
    if (kind === 'next' && !fewer) { const less = nextEntry({ files: inApp, dir, reactMajor, only: true }); if (less) { fewer = true; warn.push('only the first page'); stub = `import 'wikiware:buffer';\n${less}`; continue; } }
    const errs = (e.errors || []).map((x) => `${x.text}${x.location ? ` (${x.location.file.replace(/^\w+:/, '')}:${x.location.line})` : ''}`);
    throw fail('bundle', [...new Set(errs)].slice(0, 6).join(' | ').slice(0, 1200) || e.message, { app: { dir, kind }, stats: stats() });
  }
  mark('bundle');
  function stats() { return { ms: Math.round(performance.now() - t0), marks, sourceBytes: bytes, sourceFiles: asked, npmBytes: npm.bytes, npmPacks: npm.fetched, npmAsked: npm.asked }; }
  const basename = (await Promise.all(early.filter((p) => /\.(tsx?|jsx?|vue)$/.test(p)).map((p) => read(p)))).join('\n').match(/\bbasename\s*[=:]\s*\{?\s*["'](\/[\w./-]+)["']/)?.[1];
  /** What the app may ask for by an address of its own -> where it is in the repository. */
  const publics = Object.fromEntries(paths.filter((p) => p.startsWith(`${publicDir}/`)).map((p) => [p.slice(publicDir.length + 1), p]));
  for (const a of ng?.assets || []) { const from = at(typeof a === 'string' ? a : a.input || ''), to = typeof a === 'string' ? relative(dirOf(ng.page), from).replace(/^\.\//, '') : join(a.output || ''); for (const p of paths) if (p === from) publics[to] = p; else if (p.startsWith(`${from}/`)) publics[join(to, p.slice(from.length + 1))] = p; }
  if (ng) html = html.replace(/<head[^>]*>/i, (h) => `${h}<base data-keep href="/">`);
  const source = {};
  for (const p of [...new Set([pagePath, ...sheets, ...out.inputs.filter((i) => i.startsWith('repo:')).map((i) => i.slice(5).replace(/\?[\w&=.,-]*$/, ''))])].filter((x) => x && has.has(x) && (CODE.test(x)))) source[p] = await read(p);
  return { source, html, js: out.js, css: out.css, publicBase: rawBase, publics, base: basename || '/', app: { dir, kind, deps: Object.keys(deps).length, react: deps.react, vue: deps.vue }, warn, stats: { ...stats(), js: out.js.length, css: out.css.length } };
}
