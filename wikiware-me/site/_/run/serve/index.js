/**
 * index.js: a repository's small server, in a sealed frame of its own. It is put together here and runs in a Web Worker, which has no address, so nobody but the page around
 * this frame can ask it for anything. The page (js/served.js) sends { kind: 'start', job, rows } once this says 'hello'; back come 'listening' or 'failed', then
 * 'answer' for each 'ask', and 'saved' for each row that the server saves, which the page keeps (js/keep.js).
 */
import { tool } from '../build/tool.js';
import { untar } from '../build/npm.js';
import { url as postgres, integrity } from './kit/postgres.js';
import { buildServer } from './server.js';

const esbuild = tool();
const tell = (m) => parent.postMessage(m, '*'), kit = new URL('./kit/', import.meta.url).href; let worker = null, n = 0; const open = new Map();
const PLACE = { 'window.location': '__own.location', location: '__own.location', 'window.history': '__own.history', history: '__own.history', 'document.location': '__own.location', localStorage: '__own.localStorage', sessionStorage: '__own.sessionStorage', 'window.localStorage': '__own.localStorage', 'window.sessionStorage': '__own.sessionStorage' };
const ask = (m) => new Promise((done) => { n += 1; open.set(n, done); worker.postMessage({ kind: 'ask', n, ...m }); }), text = new TextDecoder(), typeOf = (r) => r.headers.find(([k]) => /^content-type$/i.test(k))?.[1] || '';
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
const HERE = /^(https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?|https:\/\/app\.invalid)/;
/** A page of the server, with its own scripts, styles and pictures put inside it, since a sealed frame can't ask a worker for them. */
async function page(html, at) {
  // Old addresses of well-known libraries, some of them without https, become jsdelivr's, which a sealed page may reach
  html = html.replace(/(?:https?:)?\/\/code\.jquery\.com\/jquery-([\d.]+?)(\.slim)?(\.min)?\.js/g, 'https://cdn.jsdelivr.net/npm/jquery@$1/dist/jquery$2.min.js').replace(/(?:https?:)?\/\/(?:maxcdn|stackpath|netdna)\.bootstrapcdn\.com\/bootstrap\/([\w.-]+)\//g, 'https://cdn.jsdelivr.net/npm/bootstrap@$1/dist/').replace(/(?:https?:)?\/\/(?:maxcdn|stackpath|netdna)\.bootstrapcdn\.com\/font-awesome\/([\w.-]+)\//g, 'https://cdn.jsdelivr.net/npm/font-awesome@$1/').replace(/(?:https?:)?\/\/ajax\.googleapis\.com\/ajax\/libs\/jquery\/([\d.]+)\//g, 'https://cdn.jsdelivr.net/npm/jquery@$1/dist/');
  html = html.replace(/\sintegrity=("[^"]*"|'[^']*')/g, '');
  const doc = new DOMParser().parseFromString(html, 'text/html'), base = new URL(doc.querySelector('base[href]')?.getAttribute('href') || at, `https://app.invalid${at}`), own = (u) => { try { const x = new URL(u, base); return HERE.test(x.origin) ? x.pathname + x.search : null; } catch { return null; } };
  const lost = [], get = async (u) => { const r = await ask({ method: 'GET', url: u, headers: { accept: '*/*' } }); if (r.status >= 400) { lost.push(`${r.status} ${u}`); return null; } return r; };
  const css = async (body, from) => { const l = [...new Set([...body.matchAll(/url\(\s*(["']?)([^)"']+)\1\s*\)|@import\s+(["'])([^"']+)\3/g)].map((m) => m[2] || m[4]))].filter((u) => !/^(data:|#|https?:|\/\/)/.test(u)); for (const u of l) { const x = new URL(u, `https://app.invalid${from}`), r = await get(x.pathname + x.search); if (!r) continue; const to = /\.css$/.test(x.pathname) ? `data:text/css,${encodeURIComponent(await css(text.decode(r.body), x.pathname))}` : `data:${typeOf(r)};base64,${b64(r.body)}`; body = body.split(u).join(to); } return body; };
  const mend = async (c, type) => { try { return (await esbuild.transform(c, { define: PLACE, loader: 'js', charset: 'utf8', minify: false, treeShaking: false, format: type === 'module' ? 'esm' : undefined })).code; } catch { return c; } };
  await Promise.all([...doc.querySelectorAll('link[rel~=stylesheet][href]')].map(async (l) => { const u = own(l.getAttribute('href')); if (!u) return; const r = await get(u); const s = doc.createElement('style'); if (l.media) s.media = l.media; s.textContent = r ? (await css(text.decode(r.body), u)).replace(/<\/style/gi, '<\\/style') : ''; l.replaceWith(s); }));
  await Promise.all([...doc.querySelectorAll('script')].map(async (s) => {
    const src = s.getAttribute('src'), type = s.type; if (type && !/javascript|module|babel|jsx/i.test(type)) return; let c = s.textContent;
    if (src) { const u = own(src); if (!u) return; if (/\/socket\.io\/socket\.io(\.min)?\.js/.test(u)) { s.textContent = 'window.io=function(){const o={on(){return o},emit(){return o},off(){return o},once(){return o},connect(){return o},id:"x"};return o};'; s.removeAttribute('src'); return; } const r = await get(u); s.removeAttribute('src'); s.removeAttribute('integrity'); c = r ? text.decode(r.body) : '';
      if (type === 'module' && r) try { const out = await esbuild.build({ stdin: { contents: c, sourcefile: u, resolveDir: '/' }, bundle: true, write: false, format: 'esm', define: PLACE, logLevel: 'silent', plugins: [{ name: 'w', setup(b) { b.onResolve({ filter: /.*/ }, (a) => (/^(https?:|data:)/.test(a.path) ? { path: a.path, external: true } : { path: new URL(a.path, `https://app.invalid${a.importer === '<stdin>' || a.importer === u ? u : a.importer}`).pathname, namespace: 'w' })); b.onLoad({ filter: /.*/, namespace: 'w' }, async (a) => { const g = await get(a.path); return g ? { contents: g.body, loader: 'js' } : { contents: '' }; }); } }] }); s.textContent = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'); return; } catch { /* as it is */ }
      if (s.defer || s.async) { s.removeAttribute('defer'); s.removeAttribute('async'); doc.body.append(s); } }
    s.textContent = (await mend(c, type)).replace(/<\/script/gi, '<\\/script');
  }));
  await Promise.all([...doc.querySelectorAll('img[src],source[src],video[src],audio[src]')].slice(0, 60).map(async (i) => { const u = own(i.getAttribute('src')); if (!u || /^data:/.test(i.getAttribute('src'))) return; const r = await get(u); if (r && r.body.length < 5e6) i.setAttribute('src', `data:${typeOf(r)};base64,${b64(r.body)}`); }));
  for (const e of doc.querySelectorAll('*')) for (const a of [...e.attributes]) if (/^on/.test(a.name)) e.setAttribute(a.name, a.value.replace(/\b(?:window\.|document\.)?location\b/g, '__own.location')); else if (a.name === 'style' && /url\(/.test(a.value)) e.setAttribute('style', (await css(a.value, at)));
  return { html: `<!DOCTYPE html>${doc.documentElement.outerHTML}`, lost };
}
/** PostgreSQL's three parts, from npm. */
async function database() {
  tell({ kind: 'log', text: 'Fetching PostgreSQL' });
  let files; try { files = await untar(await (await fetch(postgres, { integrity })).arrayBuffer()); } catch (x) { throw Object.assign(new Error('PostgreSQL could not be fetched.'), { stage: 'fetch', cause: x }); }
  return Object.fromEntries(['pglite.wasm', 'initdb.wasm', 'pglite.data'].map((f) => [f, files.get(`dist/${f}`)?.slice().buffer]));
}
async function start({ job: asked, rows }) {
  const job = await buildServer({ ...asked, esbuild, log: (t) => tell({ kind: 'log', text: t }) }), { source, uses, asks, entry } = job, parts = uses.includes('pg') ? await database() : null;
  tell({ kind: 'bundled', source, uses, asks, entry });
  const src = await (await fetch(new URL('./worker.js', import.meta.url))).text(); worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  worker.onmessage = ({ data: d }) => { if (d.kind === 'answer') { open.get(d.n)?.(d); open.delete(d.n); } else tell(d); };
  worker.onerror = (x) => tell({ kind: 'failed', stage: 'start', text: x.message });
  worker.postMessage({ kind: 'start', job, kit, rows, late: 6000, parts });
}
addEventListener('message', async (e) => {
  if (e.source !== parent) return; const m = e.data;
  if (m.kind === 'start') start(m).catch((x) => { console.warn(x); tell({ kind: 'failed', stage: x.stage || 'other', text: String(x.message).slice(0, 1200) }); });
  else if (m.kind === 'routes') worker.postMessage(m);
  else if (m.kind === 'ask') {
    const r = await ask(m.ask), p = m.visit && /html/.test(typeOf(r)) ? await page(text.decode(r.body), r.url) : null;
    tell({ ...r, kind: 'answer', n: m.n, ...(p ? { page: p.html } : {}), ...(m.visit && !p ? { plain: text.decode(r.body.subarray(0, 20000)) } : {}) });
  }
});
tell({ kind: 'hello' });
