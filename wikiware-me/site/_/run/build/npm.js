/**
 * npm.js: npm packages for a build inside a browser. Only packages that the app's code really imports are fetched, as tarballs from the npm registry.
 * Versions come from the repository's lock file where there is one, else the newest that fits.
 */
import { semver, exportsOf, yaml } from './kit/kit.js';

const text = new TextDecoder();
/** The files of a .tgz: path without the first folder -> bytes. */
export async function untar(gz) {
  const buf = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const files = new Map(), str = (o, n) => { let e = o; while (e < o + n && buf[e]) e += 1; return text.decode(buf.subarray(o, e)); };
  let at = 0, long = '';
  while (at + 512 <= buf.length && buf[at]) {
    const size = parseInt(str(at + 124, 12).trim() || '0', 8), kind = String.fromCharCode(buf[at + 156]), pre = str(at + 257, 5) === 'ustar' ? str(at + 345, 155) : '';
    const body = buf.subarray(at + 512, at + 512 + size);
    let name = long || (pre ? `${pre}/` : '') + str(at, 100); long = '';
    if (kind === 'L') long = text.decode(body).replace(/\0.*$/, '');
    else if (kind === 'x') { const m = text.decode(body).match(/\d+ path=(.*)\n/); if (m) long = m[1]; } else if (kind === '0' || kind === '\0') files.set(name.replace(/^\.?\/?[^/]+\//, ''), body);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

export class Npm {
  constructor({ registry, root, lock, lockKind, overrides, log }) {
    Object.assign(this, { registry, root, log, overrides: overrides || {}, bytes: 0, fetched: 0, asked: 0, instances: new Map(), packs: new Map(), docs: new Map(), picked: new Map() });
    this.wants = { ...root.peerDependencies, ...root.optionalDependencies, ...root.devDependencies, ...root.dependencies };
    this.places = null; this.pins = new Map(); this.any = new Map();
    try { this.readLock(lock, lockKind); } catch (e) { log(`lock file not understood: ${e.message}`); }
  }
  readLock(lock, kind) {
    const pin = (key, v) => { this.pins.set(key, v); const n = key.slice(0, key.indexOf('@', 1)); if (!this.any.has(n)) this.any.set(n, v); };
    if (kind === 'npm') {
      const l = JSON.parse(lock); this.places = new Map();
      if (l.packages) { for (const [p, v] of Object.entries(l.packages)) if (p && v.version && !v.link) this.places.set(p, v); } else {
        const walk = (deps, pre) => { for (const [n, v] of Object.entries(deps || {})) { const p = `${pre}node_modules/${n}`; this.places.set(p, v); walk(v.dependencies, `${p}/`); } };
        walk(l.dependencies, '');
      }
    } else if (kind === 'yarn') {
      if (/^__metadata:/m.test(lock)) { for (const [k, v] of Object.entries(yaml.load(lock))) if (v.version && !/workspace|patch:/.test(k)) for (const one of k.split(/,\s*/)) pin(one.replace('@npm:', '@'), v.version); } else {
        let keys = [];
        for (const line of lock.split('\n')) {
          if (/^[^\s#].*:$/.test(line)) keys = line.slice(0, -1).split(/,\s*/).map((k) => k.replace(/^"|"$/g, ''));
          const m = line.match(/^ {2}version "?([^"\s]+)/); if (m) for (const k of keys) pin(k, m[1]);
        }
      }
    } else if (kind === 'pnpm') {
      const l = yaml.load(lock);
      for (const k of Object.keys(l.packages || {})) { const m = k.replace(/^\//, '').match(/^(@?[^@]+?)[@/](\d[^(_]*)/); if (m && !this.any.has(m[1])) this.any.set(m[1], m[2]); }
      const imp = l.importers?.['.'] || l;
      for (const group of ['dependencies', 'devDependencies', 'optionalDependencies']) for (const [n, v] of Object.entries(imp[group] || {})) { const ver = String(v.version || v).replace(/[(_].*$/, ''); if (/^\d/.test(ver)) { this.any.set(n, ver); this.pins.set(`${n}@${this.wants[n]}`, ver); } }
    }
  }
  async get(url, as) {
    this.asked += 1;
    for (let n = 0; ; n += 1) {
      try { const r = await fetch(url, as === 'json' ? { headers: { accept: 'application/vnd.npm.install-v1+json' } } : {}); if (r.status === 404) return null; if (!r.ok) throw new Error(`${r.status}`); const b = await r.arrayBuffer(); this.bytes += Number(r.headers.get('x-wire') || b.byteLength); return as === 'json' ? JSON.parse(text.decode(b)) : b; } catch (e) { if (n > 1) throw new Error(`npm did not answer for ${url}: ${e.message}`); }
    }
  }
  /** A version for name@range: the lock's, one that is here already, else the newest that fits. */
  async version(name, range) {
    const pinned = this.pins.get(`${name}@${range}`); if (pinned) return pinned;
    const here = [...(this.picked.get(name) || []), this.any.get(name)].filter(Boolean);
    const plain = !range || range === '*' || !semver.validRange(range, { loose: true });
    if (plain && here.length) return here[0];
    const fit = here.find((v) => semver.satisfies(v, range, { loose: true })); if (fit) return fit;
    if (semver.valid(range)) return semver.valid(range);
    // The short list of tags would be smaller, but npm lets no other site's page read it
    if (!this.docs.has(name)) this.docs.set(name, this.get(`${this.registry}/${name.replace('/', '%2f')}`, 'json'));
    const tags = (await this.docs.get(name))?.['dist-tags'];
    if (!tags) throw new Error(`${name} is not on npm`);
    if (tags[range]) return tags[range];
    if (plain || semver.satisfies(tags.latest, range, { loose: true })) return tags.latest;
    const doc = await this.docs.get(name), v = semver.maxSatisfying(Object.keys(doc?.versions || {}), range, { loose: true });
    if (!v) throw new Error(`no version of ${name} fits ${range}`);
    return v;
  }
  tar(name, version, url) {
    const id = `${name}@${version}`;
    if (!this.packs.has(id)) this.packs.set(id, (async () => {
      const at = url && /^https:\/\/registry\.(npmjs\.org|yarnpkg\.com)\//.test(url) ? url.replace(/^https:\/\/[^/]+/, this.registry) : `${this.registry}/${name}/-/${name.split('/').pop()}-${version}.tgz`;
      const gz = await this.get(at); if (!gz) throw new Error(`${id} is not on npm`);
      this.fetched += 1;
      const files = await untar(gz), pkg = JSON.parse(text.decode(files.get('package.json')).replace(/^\uFEFF/, ''));
      return { files, pkg };
    })());
    return this.packs.get(id);
  }
  /** The package `name` as seen from `from` (an instance, or null for the app itself). */
  async pack(name, from) {
    let place = null;
    if (this.places) for (let at = from?.place || ''; ;) {
      const p = `${at ? `${at}/` : ''}node_modules/${name}`;
      if (this.places.has(p)) { place = p; break; }
      if (!at) break;
      const cut = at.lastIndexOf('/node_modules/'); at = cut < 0 ? '' : at.slice(0, cut);
    }
    let real = name, version, url;
    if (place) { const v = this.places.get(place); version = v.version; url = v.resolved; if (v.name) real = v.name; const m = /^npm:(.+)@([^@]+)$/.exec(version); if (m) [, real, version] = m; if (!semver.valid(version)) place = null; }
    if (!place) {
      const peer = from?.pkg.peerDependencies?.[name], own = from && !peer ? { ...from.pkg.dependencies, ...from.pkg.optionalDependencies }[name] : undefined;
      if (from && !own && !peer && from.pkg.name !== name && !this.wants[name] && !this.any.has(name) && !this.picked.has(name)) throw new Error(`${from.pkg.name} imports ${name} without naming it`);
      if (!from && !this.wants[name] && !this.any.has(name) && !this.picked.has(name)) throw Object.assign(new Error(`${name} is not in package.json`), { undeclared: true });
      let above; for (let p = from?.parent; peer && p && !above; p = p.parent) above = p.pkg.dependencies?.[name];   // a peer is the one that whoever asked for this package has
      let range = own || above || this.wants[name] || peer; range = this.overrides[name] && typeof this.overrides[name] === 'string' ? this.overrides[name] : range;
      const alias = /^npm:(@?[^@]+)(?:@(.+))?$/.exec(range || ''); if (alias) { [, real] = alias; range = alias[2]; }
      if (/^(git|github:|https?:|file:|[\w-]+\/[\w-]+)/.test(range || '')) throw new Error(`${name} comes from ${range}, not from npm`);
      const key = `${real}@${range}`; this.asking ||= new Map();
      if (!this.asking.has(key)) this.asking.set(key, this.version(real, range).then((v) => { this.picked.set(real, [...new Set([...(this.picked.get(real) || []), v])]); return v; }));
      version = await this.asking.get(key);
    }
    const id = place || `${real}@${version}`;
    if (!this.instances.has(id)) this.instances.set(id, this.tar(real, version, url).then((t) => ({ id: `${this.places ? `${id}#` : ''}${real}@${version}`, place, parent: from, ...t })));
    return this.instances.get(id);
  }
}

const TRY = ['', '.mjs', '.js', '.cjs', '.jsx', '.ts', '.tsx', '.json', '.css', '/index.mjs', '/index.js', '/index.cjs', '/index.ts', '/index.json'];
const clean = (p) => { const out = []; for (const s of p.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };
export const fileIn = (has, path, more = TRY) => { const p = clean(path); for (const t of more) if (has(p + t)) return p + t; if (/\.js$/.test(p)) for (const t of ['.ts', '.tsx']) if (has(p.slice(0, -3) + t)) return p.slice(0, -3) + t; return null; };

/** A file of a package named from inside it; a folder with a package.json of its own is entered by that. */
export function inside({ files }, path) {
  const has = (p) => files.has(p), p = clean(path), inner = `${p}/package.json`;
  if (!has(p) && has(inner)) { const j = JSON.parse(text.decode(files.get(inner))), f = fileIn(has, `${p}/${(typeof j.browser === 'string' && j.browser) || j.module || j.main || 'index'}`); if (f) return f; }
  return fileIn(has, p);
}
/** The file that `sub` ('' for the main one) of a package means, with its exports, module, browser and main fields. false: the package wants it empty in a browser. */
export function entryOf(inst, sub, kind) {
  const { pkg, files } = inst, has = (p) => files.has(p), css = kind === 'import-rule';
  let got = pkg.name === 'tslib' && !sub && has('tslib.es6.js') ? 'tslib.es6.js' : null;
  if (!got && pkg.exports && !css) {
    const cond = { browser: true, require: kind === 'require-call' || kind === 'require-resolve', conditions: ['module', 'production'] };
    try { got = exportsOf(pkg, sub ? `./${sub}` : '.', cond)?.[0]; } catch { /* below, as if it had none */ }
  }
  if (css && pkg.exports) { try { got = exportsOf(pkg, sub ? `./${sub}` : '.', { unsafe: true, conditions: ['style', 'default'] })?.[0]; } catch { /* below */ } }
  if (!got && sub && has(`${clean(sub)}/package.json`)) {
    const inner = JSON.parse(text.decode(files.get(`${clean(sub)}/package.json`)));
    got = `${sub}/${(typeof inner.browser === 'string' && inner.browser) || inner.module || inner.main || 'index'}`;
  }
  if (!got) got = sub || (css && pkg.style) || (typeof pkg.browser === 'string' && (css || !/\.css$/.test(pkg.browser)) && pkg.browser) || pkg.module || pkg.main || 'index';
  let file = fileIn(has, got) || (!sub && fileIn(has, pkg.main || 'index')) || null;
  return mapped(inst, file);
}
/** What the package's own "browser" table puts in place of one of its files. */
export function mapped({ pkg, files }, file) {
  if (file && pkg.browser && typeof pkg.browser === 'object') for (const [from, to] of Object.entries(pkg.browser)) if (from.startsWith('.') && fileIn((p) => files.has(p), from) === file) return to === false ? false : fileIn((p) => files.has(p), to);
  return file;
}
