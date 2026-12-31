/**
 * check.js: whether a repository can run on wikiware.me, and how. Technical grounds only; a missing licence fails nobody.
 * The page asks it in the visitor's browser, and test/judge.mjs asks it about the random draw, so both give the same answer.
 *
 *   await check({ repo, paths, read, known })  ->  { how: 'page', page } | { how: 'build', app } | { how: 'server', or }
 *                                                | { how: 'recipe' | 'live', ...known } | { how: null, kind, why }
 *
 *   paths   every file of the repository
 *   read    async (path) -> its text
 *   kind    the reason in one word, a key of WHY
 *   app     { dir, kind, page }: what run/build/builder.js is to build. Whether that works shows only when it is tried (made.js).
 *   or      what it is without its server, in case that doesn't start: any of the other answers. server.js tries it.
 *   known   what somebody already prepared for this repository (apps.json), if anything
 */
import { UNABLE, able, choose, find } from '../run/build/find.js';
import { asksServer, findServer, works } from '../run/serve/find.js';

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
  const maps = /<script\b[^>]*type\s*=\s*["']?importmap[^>]*>([\s\S]*?)<\/script>/i.exec(html)?.[1] || '';
  if ([...maps.matchAll(/:\s*"([^"]*node_modules\/[^"]*[^"/])"/g)].some(([, to]) => at(to) && !has.has(at(to)))) return 'missing';
  const gone = own.filter((s) => !has.has(at(s)));
  if (gone.length && (gone.length === own.length || gone.some((s) => /(^|\/)(lib|dist|build|node_modules|bower_components)\//.test(at(s))))) return 'missing';   // the second: made by a build, or fetched by one
  const text = html.replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<head\b[\s\S]*?<\/head>/gi, ' ').replace(/<(img|canvas|svg|video|input|button|iframe)\b/gi, ' x ').replace(/<[^>]*>/g, ' ').trim();
  if (!text && !/<script\b/i.test(html)) return 'empty';
  return '';
}

// Beside what a repository is for: these folders say nothing about what it is.
const ASIDE = /(^|\/)(\.[^/]+|[\w-]*tests?|__\w+__|spec|e2e|[\w-]*fixtures?|docs?|examples?|samples?|demos?|templates?|template-[\w-]+|playgrounds?|sandbox|[\w-]*bench[\w-]*|perf|deps|third[_-]party|external|tools|scripts|build|[\w-]*dev|dev-[\w-]+|devtools|[\w-]+-private)\//i;
// The language with the most files is what the repository is written in.
const TONGUES = [['JavaScript', /\.([cm]?jsx?|vue|svelte)$/], ['TypeScript', /\.[cm]?tsx?$/], ['Python', /\.py$/], ['PHP', /\.php$/], ['Java', /\.java$/], ['Kotlin', /\.kt$/], ['C#', /\.cs$/], ['C++', /\.(cpp|cc|cxx|hpp)$/], ['C', /\.c$/],
  ['Go', /\.go$/], ['Rust', /\.rs$/], ['Ruby', /\.rb$/], ['Swift', /\.swift$/], ['Objective-C', /\.mm?$/], ['Scala', /\.scala$/], ['Dart', /\.dart$/], ['Crystal', /\.cr$/], ['shell script', /\.(sh|bash|zsh|ps1|bat)$/]];
const most = (paths) => TONGUES.map(([name, rule]) => [paths.filter((p) => rule.test(p)).length, name]).sort((a, b) => b[0] - a[0])[0];

export const WHY = {
  template: 'Its page is filled in by a server. wikiware.me runs only what a browser can.',
  signin: 'It opens with a password field, and wikiware.me never asks anybody for a password.',
  server: 'Its page talks to a server of its own, which is not running here.',
  build: 'It is a web app that has to be built from its source first, in a way that wikiware.me can\u2019t do yet.',
  missing: 'Its page needs scripts that are not in the repository.',
  empty: 'Its page is empty.',
  extension: 'It is a browser extension, which works only inside a browser\u2019s own window.',
  words: 'It is something to read or to look at, with no app in it.',
  folders: 'It has pages in several places, and wikiware.me can\u2019t tell which of them to open.',
  desktop: 'It is a program for a computer, which opens a window of its own and not a page in a browser.',
  program: 'It is a server that only other programs talk to. It has no page of its own.',
  parts: 'It is code for other programs to use, with no page of its own.',
  source: 'It has to be built from its source first, and wikiware.me found no page in it to start from.',
  unity: 'It is a Unity game, which needs the Unity editor to become something that a browser can run.',
  unreal: 'It is an Unreal Engine project, which runs on a computer and not in a browser.',
  android: 'It is an Android app, which runs on a phone and not in a browser.',
  apple: 'It is an app for iPhone or Mac, which does not run in a browser.',
  php: 'It is written in PHP, which runs on a server. wikiware.me runs only what a browser can.',
  notebook: 'It is a notebook, to be run with Python. There is no page to open.',
  settings: 'It holds settings for other software, with no page to open in a browser.',
  none: 'There is no page in it that a browser could open.',
};

/** Whether the page's modules, followed a few files deep, ask for what only a build gives them: a package by its name, or a file that is no JavaScript. */
async function unbuilt(page, html, has, read) {
  if (/<script\b[^>]*type\s*=\s*["']?importmap/i.test(html)) return false;
  const root = folderOf(page), wanted = [...html.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]).filter((tag) => /type\s*=\s*["']?module/i.test(tag)).flatMap(scriptsOf).map((to) => resolve(page, to, root)), seen = new Set();
  // The modules written in the page itself come first, under the page's own name.
  const inside = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(([, tag]) => /type\s*=\s*["']?module/i.test(tag) && !/\bsrc\s*=/i.test(tag)).map((m) => m[2]).join('\n');
  if (inside.trim()) wanted.unshift(page);
  while (wanted.length && seen.size < 12) {
    const path = wanted.shift();
    if (!has.has(path) || seen.has(path)) continue;
    seen.add(path);
    const code = (path === page ? inside : await read(path)).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
    for (const [, to, how] of code.matchAll(/^\s*(?:import|export)\b(?:[\w\s{},*$]*?\bfrom)?\s*["']([^"'\n]+)["'](\s*with\b)?/gm)) {
      if (/^(https?:)?\/\//.test(to)) continue;
      if (!/^\.{0,2}\//.test(to) || /\.(tsx?|jsx|vue|svelte|css|s[ac]ss|less|svg|png)$/i.test(to) || (/\.json$/i.test(to) && !how)) return true;
      const at = resolve(path, to, root);
      if (!has.has(at)) return true;   // "./app" for app.js is a build's shorthand too
      wanted.push(at);
    }
  }
  return false;
}

/** Why a repository without a page to open has none. Says only what its files show; where they show little, only the language. */
async function reason(own, has, read) {
  const main = own.filter((p) => !ASIDE.test(p)), files = main.length ? main : own, near = (rule, deep) => files.filter((p) => rule.test(p) && p.split('/').length <= deep);
  const json = async (p) => { try { return JSON.parse(await read(p)) || {}; } catch { return {}; } };
  for (const p of own.filter((p) => /^((src|source|app|extension|chrome|public|dist|platform\/\w+)\/)?manifest\.json$/.test(p)).slice(0, 4)) if ((await json(p)).manifest_version) return 'extension';
  if (near(/(^|\/)ProjectSettings\/|\.unity$/, 9).length) return 'unity';
  if (near(/\.(uproject|uasset)$/, 9).length) return 'unreal';
  const [n, tongue] = most(files)[0] ? most(files) : most(own), books = files.filter((p) => /\.ipynb$/.test(p)).length;
  const words = (list) => list.every((p) => /(^|\/)\./.test(p) || /(^|\/)(readme|licen[cs]e|copying|authors|contributing)[^/]*$/i.test(p) || /\.(md|rst|txt|png|jpe?g|gif|svg|webp|ai|sketch|zip|pdf|docx?)$/i.test(p));
  // A long list to read stays one when a few scripts look after it.
  if (words(own) || (main.length && words(main) && (await read(own.find((p) => /^readme\.md$/i.test(p)) || '')).length > 40_000)) return 'words';
  if (books && books >= n) return 'notebook';
  if (/^(Java|Kotlin)$/.test(tongue) && n && near(/(^|\/)AndroidManifest\.xml$/, 9).length) return 'android';
  if (/^(Swift|Objective-C)$/.test(tongue) && n && own.some((p) => /\.(xcodeproj\/|storyboard$)/.test(p))) return 'apple';
  if (n && tongue === 'PHP') return 'php';
  if (/Script$/.test(tongue)) {
    const pages = files.filter((p) => /(^|\/)index\.html?$/i.test(p) && p.split('/').length <= 6).sort((a, b) => a.split('/').length - b.split('/').length).slice(0, 4), found = [];
    for (const p of pages) { const html = await read(p); found.push(hitch(p, html, has) || (await unbuilt(p, html, has, read) ? 'build' : '')); }
    const pack = has.has('package.json') ? await json('package.json') : null;
    if (pack) {
      if (Object.values(pack.scripts || {}).some((line) => /^electron\b|electron-(builder|forge|packager)/.test(line))) return 'desktop';
      if (!pages.length && !pack.private && !pack.bin && ['files', 'exports', 'module', 'types', 'typings', 'publishConfig'].some((k) => pack[k])) return 'parts';
      if (found.includes('build')) return 'build';
      if (pack.scripts?.build || tongue === 'TypeScript') return 'source';
    } else if (found.includes('build')) return 'build';
    if (n && found.includes('')) return 'folders';
  }
  if (n) return `It is written in ${tongue} and has no page that a browser could open by itself.`;
  return own.some((p) => /\.(ya?ml|tf|toml|lock|tgz)$/.test(p)) ? 'settings' : 'none';
}

const no = (kind) => ({ how: null, kind: WHY[kind] ? kind : 'program', why: WHY[kind] || kind });

// What a page without its scripts, or a repository without a page, may still be: an app whose page a build makes.
const MAY_BUILD = new Set(['build', 'source', 'missing', 'template', 'empty', 'folders']);
async function build(own, read, kind) {
  if (!MAY_BUILD.has(kind) && !/written in \w+Script /.test(kind)) return no(kind);
  const found = await find(own, read), app = choose(found);
  if (!app) return no(kind);
  if (able(app)) return { how: 'build', app: { dir: app.dir, kind: app.kind, page: app.page || '' } };
  return UNABLE[app.kind] ? { how: null, kind: 'build', why: `It is made with ${UNABLE[app.kind]}, which wikiware.me can\u2019t build yet.` } : no(kind);
}

// Its page alone shows less than its server would, or nothing.
const MAY_SERVE = new Set(['build', 'server', 'source', 'missing', 'template', 'empty', 'folders', 'none', 'parts']);
/** With a small server of its own that does more than hand out files, the repository runs with it (js/server.js). Nobody knows yet whether it starts. */
async function serve(paths, read, or) {
  if (or.how ? !/^(page|build)$/.test(or.how) : !MAY_SERVE.has(or.kind) && !/written in \w+Script /.test(or.why)) return or;
  const own = paths.filter((p) => !NOT_ITS_OWN.test(p)), text = async (p) => (await read(p)) || '', [found] = await findServer(own, text);
  if (!found || !await works(found, own, text)) return or;
  if (or.how === 'page' && !asksServer(Object.values(await reach(or.page, paths, text, 20)))) return or;
  return { how: 'server', or };
}

export async function check({ paths, read, known }) {
  if (paths.some((p) => p === OFF)) return { how: null, off: true, why: 'Its maker has asked wikiware.me to leave it out.' };
  if (known) return known;
  return serve(paths, read, await still({ paths, read }));
}
/** What it is without a server. */
async function still({ paths, read }) {
  const own = paths.filter((p) => !NOT_ITS_OWN.test(p));
  if (!own.length) return { how: null, why: 'The repository is empty.' };
  const has = new Set(paths), pages = own.filter((p) => /\.html?$/i.test(p));
  const first = HOMES.map((h) => `${h}index.html`).filter((p) => has.has(p));
  // Without an index, any page at the top will do, the fullest first; but beside a program it is only a report or a template.
  const program = own.some((p) => /\.(py|java|kt|cs|cpp|cc|go|rs|rb|php|swift|m)$/.test(p));
  const top = first.length || program ? [] : await Promise.all(pages.filter((p) => !p.includes('/') && !/^404\.html?$/i.test(p)).slice(0, 8).map(async (p) => [p, (await read(p)).length]));
  let worst = '';
  for (const page of [...first, ...top.sort((a, b) => b[1] - a[1]).map(([p]) => p)].slice(0, 8)) {
    const html = await read(page), found = !html.trim() ? 'empty' : hitch(page, html, has) || (await unbuilt(page, html, has, read) ? 'build' : '');
    if (!found) return { how: 'page', page };
    worst ||= found;
  }
  return build(own, read, worst || await reason(own, has, read));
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
