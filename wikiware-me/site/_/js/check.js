/**
 * check.js: whether a repository can run on wikiware.me, and how. Technical grounds only; a missing licence fails nobody.
 * The page asks it in the visitor's browser, and test/judge.mjs asks it about the random draw, so both give the same answer.
 *
 *   await check({ repo, paths, read, known })  ->  { how: 'page', page } | { how: 'recipe' | 'live', ...known } | { how: null, why }
 *
 *   paths   every file of the repository
 *   read    async (path) -> its text
 *   known   what somebody already prepared for this repository (apps.json), if anything
 */
const NOT_ITS_OWN = /(^|\/)(node_modules|vendor|bower_components|\.venv\w*|venv|site-packages|\.git)\//;
const HOMES = ['', 'docs/', 'dist/', 'build/', 'public/', 'www/', 'site/', 'html/', 'web/', 'app/', 'src/'];
const OFF = '.nowikiware';

/** A path that a page names, seen from the folder the page is in; from `root`, the first page's folder, when it begins with a slash. '' for an address elsewhere. */
export function resolve(from, to, root = '') {
  const clean = String(to || '').trim().replace(/[?#].*$/, '');
  if (!clean || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(clean)) return '';
  let plain = clean; try { plain = decodeURIComponent(clean); } catch { /* as it is */ }
  const parts = plain.startsWith('/') ? root.split('/').filter(Boolean) : from.split('/').slice(0, -1);
  for (const p of plain.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
  return parts.join('/');
}
export const folderOf = (path) => path.slice(0, path.lastIndexOf('/') + 1);
const scriptsOf = (html) => [...html.matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/gi)].map((m) => m[1]);

/** What keeps this page from running as it stands, or ''. */
function hitch(page, html, has) {
  const at = (to) => resolve(page, to, folderOf(page));
  if (/<\?php|<%[=\s@]|\{%\s*\w|\{\{\s*[\w.]+.*?\}\}/.test(html) && !/ng-app|vue|alpine|handlebars|mustache/i.test(html)) return 'template';
  if (/%PUBLIC_URL%|<app-root/.test(html)) return 'build';
  if (/<input\b[^>]*type\s*=\s*["']?password/i.test(html)) return 'signin';   // and nobody should be shown a look-alike sign-in here
  const own = scriptsOf(html).filter((s) => at(s));
  if (own.some((s) => /\.(tsx?|jsx|vue|svelte)$/i.test(at(s)))) return 'build';
  if (own.some((s) => /socket\.io/.test(s))) return 'server';
  if (own.length && own.every((s) => !has.has(at(s)))) return 'missing';
  const text = html.replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<head\b[\s\S]*?<\/head>/gi, ' ').replace(/<(img|canvas|svg|video|input|button|iframe)\b/gi, ' x ').replace(/<[^>]*>/g, ' ').trim();
  if (!text && !/<script\b/i.test(html)) return 'empty';
  return '';
}

const KINDS = [
  [/(^|\/)(ProjectSettings\/|.*\.unity$)/, 'It is a Unity game, which needs the Unity editor to become something that a browser can run.'],
  [/\.(uproject|uasset)$/, 'It is an Unreal Engine project, which runs on a computer and not in a browser.'],
  [/(^|\/)(AndroidManifest\.xml|build\.gradle(\.kts)?)$/, 'It is an Android app, which runs on a phone and not in a browser.'],
  [/\.(xcodeproj\/|storyboard$)/, 'It is an app for iPhone or Mac, which does not run in a browser.'],
  [/\.php$/, 'Its pages are made by a server with PHP. wikiware.me runs only what a browser can.'],
  [/\.ipynb$/, 'It is a notebook, to be run with Python. There is no page to open.'],
  [/\.py$/, 'It is written in Python and has no page that a browser could open by itself.'],
  [/\.(java|kt|cs|cpp|cc|c|h|go|rs|cr|rb|swift|m|scala)$/, 'It is a program for a computer or a server, with no page to open in a browser.'],
  [/\.(ya?ml|tf|toml|lock|tgz)$/, 'It holds settings for other software, with no page to open in a browser.'],
];
const WHY = {
  template: 'Its page is filled in by a server. wikiware.me runs only what a browser can.',
  signin: 'It opens with a password field. A sign-in needs a server of its own, and wikiware.me never asks anybody for a password.',
  server: 'Its page talks to a server of its own, which is not running here.',
  build: 'It is a web app that has to be built from its source first. wikiware.me can\u2019t do that yet.',
  missing: 'Its page needs scripts that are not in the repository.',
  empty: 'Its page is empty.',
};

export async function check({ paths, read, known }) {
  if (paths.some((p) => p === OFF)) return { how: null, off: true, why: 'Its maker has asked wikiware.me to leave it out.' };
  if (known) return known;
  const own = paths.filter((p) => !NOT_ITS_OWN.test(p));
  if (!own.length) return { how: null, why: 'The repository is empty.' };
  const has = new Set(paths), pages = own.filter((p) => /\.html?$/i.test(p));
  const first = HOMES.map((h) => `${h}index.html`).filter((p) => has.has(p));
  // Without an index, any page at the top will do, the fullest first; but beside a program it is only a report or a template.
  const program = own.some((p) => /\.(py|java|kt|cs|cpp|cc|go|rs|rb|php|swift|m)$/.test(p));
  const top = first.length || program ? [] : await Promise.all(pages.filter((p) => !p.includes('/') && !/^404\.html?$/i.test(p)).slice(0, 8).map(async (p) => [p, (await read(p)).length]));
  let worst = '';
  for (const page of [...first, ...top.sort((a, b) => b[1] - a[1]).map(([p]) => p)].slice(0, 8)) {
    const html = await read(page), found = html.trim() ? hitch(page, html, has) : 'empty';
    if (!found) return { how: 'page', page };
    worst ||= found;
  }
  if (worst) return { how: null, why: WHY[worst] };
  if (own.some((p) => /(^|\/)manifest\.json$/.test(p)) && pages.some((p) => /popup/.test(p))) return { how: null, why: 'It is a browser extension, which works only inside another site.' };
  if (own.every((p) => /(^|\/)(readme|licen[cs]e|\.git\w+)[^/]*$/i.test(p) || /\.(md|txt|png|jpe?g|zip|pdf)$/i.test(p))) return { how: null, why: 'There is no software in it, only text or pictures.' };
  if (has.has('package.json')) return { how: null, why: 'It is a program for Node.js, with no page that a browser could open by itself.' };
  // The first four say it with one file. Of the languages, the one with the most files is what the repository is.
  const sure = KINDS.slice(0, 4).find(([rule]) => own.some((p) => rule.test(p))), most = KINDS.slice(4).map(([rule, why]) => [own.filter((p) => rule.test(p)).length, why]).sort((a, b) => b[0] - a[0])[0];
  return { how: null, why: sure?.[1] || (most[0] ? most[1] : 'There is no page in it that a browser could open.') };
}

/** The text files that a page uses, itself first: what runs, and what a visitor may change. `read` gives undefined for a file that isn't there. */
export async function reach(page, paths, read, most = 60) {
  const has = new Set(paths), files = {}, wanted = [page], root = folderOf(page);
  while (wanted.length && Object.keys(files).length < most) {
    const path = wanted.shift();
    if (path in files || !has.has(path)) continue;
    const text = await read(path);
    if (typeof text !== 'string') continue;
    files[path] = text;
    const add = (to, kinds) => { const at = resolve(path, to, root); if (at && kinds.test(at)) wanted.push(at); };
    if (/\.html?$/i.test(path)) {
      for (const [, , to] of text.matchAll(/<(?:script|link|img|source|object|a|iframe)\b[^>]*?\b(src|href|data)\s*=\s*["']?([^"'\s>]+)/gi)) add(to, /\.(m?js|css|svg|html?)$/i);
    } else if (/\.css$/i.test(path)) {
      for (const [, to] of text.matchAll(/(?:@import\s+(?:url\()?|url\()\s*["']?([^"')\s]+)/gi)) add(to, /\.(css|svg)$/i);
    } else if (/\.m?js$/i.test(path)) {
      for (const [, to] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{0,2}\/[^"']+)["']/g)) add(to, /\.m?js$/i);
      for (const [, to] of text.matchAll(/["'`]([\w./-]+\.(?:svg|json))["'`]/g)) { const at = resolve(page, to, root); if (has.has(at)) wanted.push(at); }
    }
  }
  return files;
}
