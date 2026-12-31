/**
 * next.js: stand-ins for Next.js, so that an app made with it can run as a plain page. Pages and layouts run in the browser; what needs its server (API routes, databases, sign-ins) stays unanswered.
 */
const ROUTER = `import * as R from 'react';
let at = 0; const subs = new Set();
export const go = (to, how = 'pushState') => { const u = new URL(typeof to === 'string' ? to : (to.pathname || location.pathname) + (to.query ? '?' + new URLSearchParams(to.query) : ''), location.href); if (u.origin !== location.origin) { location.href = u.href; return; } history[how](null, '', u.href); at += 1; subs.forEach((f) => f()); window.scrollTo(0, 0); };
addEventListener('popstate', () => { at += 1; subs.forEach((f) => f()); });
export const usePlace = () => { const [, set] = R.useState(0); R.useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => subs.delete(f); }, []); return location; };
export const now = { params: {}, route: '/' };
const events = { on() {}, off() {}, emit() {} };
export const router = { push: async (to) => (go(to), true), replace: async (to) => (go(to, 'replaceState'), true), back: () => history.back(), forward: () => history.forward(), refresh() {}, reload() {}, prefetch: async () => {}, beforePopState() {}, events, isReady: true, isFallback: false, isPreview: false, basePath: '', locale: undefined, locales: undefined, defaultLocale: undefined,
  get pathname() { return now.route; }, get route() { return now.route; }, get asPath() { return location.pathname + location.search + location.hash; }, get query() { return { ...Object.fromEntries(new URLSearchParams(location.search)), ...now.params }; } };
`;
const LINK = `import * as R from 'react'; import { go } from 'wikiware:router';
const Link = R.forwardRef(function Link({ href, as, replace, scroll, shallow, passHref, prefetch, locale, legacyBehavior, onNavigate, children, ...p }, ref) {
  const to = typeof (as || href) === 'string' ? as || href : ((href || {}).pathname || '') + ((href || {}).query ? '?' + new URLSearchParams(href.query) : '');
  const click = (e) => { p.onClick && p.onClick(e); if (e.defaultPrevented || p.target === '_blank' || /^(\\w+:|#)/.test(to)) return; e.preventDefault(); go(to, replace ? 'replaceState' : 'pushState'); };
  const only = R.Children.count(children) === 1 && R.isValidElement(children) ? children : null;
  if (only && (legacyBehavior || only.type === 'a')) return R.cloneElement(only, { ref, href: to, onClick: (e) => { only.props.onClick && only.props.onClick(e); click(e); } });
  return R.createElement('a', { ...p, ref, href: to, onClick: click }, children);
});
export default Link; export const useLinkStatus = () => ({ pending: false });`;
const IMAGE = `import * as R from 'react';
const Image = R.forwardRef(function Image({ src, alt, width, height, fill, layout, objectFit, objectPosition, priority, preload, quality, placeholder, blurDataURL, loader, unoptimized, onLoadingComplete, sizes, overrideSrc, style, ...p }, ref) {
  const s = src && typeof src === 'object' ? (src.default || src) : src, url = s && typeof s === 'object' ? s.src : s, whole = fill || layout === 'fill';
  const st = whole ? { position: 'absolute', height: '100%', width: '100%', left: 0, top: 0, right: 0, bottom: 0, objectFit, objectPosition, ...style } : layout === 'responsive' ? { width: '100%', height: 'auto', ...style } : { objectFit, objectPosition, ...style };
  return R.createElement('img', { ...p, ref, alt: alt || '', src: url, width: whole ? undefined : width, height: whole ? undefined : height, style: st });
});
export default Image; export const getImageProps = (props) => ({ props });`;
export const NEXT = {
  'wikiware:router': ROUTER,
  'next/link': LINK, 'next/image': IMAGE, 'next/legacy/image': IMAGE, 'next/future/image': IMAGE,
  'next/router': `import * as R from 'react'; import { router, usePlace } from 'wikiware:router'; export const useRouter = () => { usePlace(); return Object.create(router); }; export const withRouter = (C) => (p) => R.createElement(C, { ...p, router: useRouter() }); export const Router = router; export default router;`,
  'next/navigation': `import { router, usePlace, now, go } from 'wikiware:router'; import * as R from 'react';
export const useRouter = () => router, usePathname = () => usePlace().pathname, useSearchParams = () => { const s = usePlace().search; return R.useMemo(() => new URLSearchParams(s), [s]); }, useParams = () => { usePlace(); return now.params; };
export const redirect = (to) => { throw Object.assign(new Error('redirect'), { __to: to }); }, permanentRedirect = redirect, notFound = () => { throw Object.assign(new Error('not found'), { __lost: true }); }, forbidden = notFound, unauthorized = notFound, unstable_rethrow = () => {};
export const useSelectedLayoutSegment = () => usePlace().pathname.split('/')[1] || null, useSelectedLayoutSegments = () => usePlace().pathname.split('/').filter(Boolean), useServerInsertedHTML = () => {}; export const RedirectType = { push: 'push', replace: 'replace' };`,
  'next/head': `import * as R from 'react'; const Head = ({ children }) => { R.useEffect(() => { R.Children.forEach(children, (c) => { if (c && c.type === 'title') document.title = [].concat(c.props.children).join(''); if (c && c.type === 'link' && c.props.rel === 'stylesheet') { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = c.props.href; document.head.append(l); } }); }); return null; }; export default Head;`,
  'next/dynamic': `import * as R from 'react'; export default function dynamic(load, o = {}) { if (typeof load !== 'function') { o = load; load = o.loader; } const L = R.lazy(async () => { const m = await load(); return { default: m && m.default ? m.default : m }; }); const W = o.loading; return function D(p) { return R.createElement(R.Suspense, { fallback: W ? R.createElement(W, { isLoading: true }) : null }, R.createElement(L, p)); }; }`,
  'next/script': `import * as R from 'react'; const S = ({ src, children, dangerouslySetInnerHTML, onLoad, id }) => { R.useEffect(() => { const s = document.createElement('script'); if (id) s.id = id; if (src) { s.src = src; s.onload = onLoad; } else s.textContent = dangerouslySetInnerHTML ? dangerouslySetInnerHTML.__html : [].concat(children).join(''); document.body.append(s); }, []); return null; }; export default S;`,
  'next/headers': `const jar = { get: () => undefined, getAll: () => [], has: () => false, set() {}, delete() {}, toString: () => '' }; const p = Object.assign(Promise.resolve(jar), jar); export const cookies = () => p, headers = () => p, draftMode = () => Object.assign(Promise.resolve({ isEnabled: false }), { isEnabled: false });`,
  'next/cache': `export const revalidatePath = () => {}, revalidateTag = () => {}, updateTag = () => {}, unstable_cache = (f) => f, cache = (f) => f, unstable_noStore = () => {}, noStore = () => {}, cacheLife = () => {}, cacheTag = () => {}, refresh = () => {};`,
  'next/server': `export class NextResponse extends Response { static json(b, i) { return new Response(JSON.stringify(b), i); } static next() {} static redirect() {} static rewrite() {} } export const NextRequest = Request, after = () => {}, connection = async () => {}, userAgent = () => ({});`,
  'next/web-vitals': `export const useReportWebVitals = () => {};`,
  'next/document': `export default class {} export const Html = () => null, Head = () => null, Main = () => null, NextScript = () => null;`,
  'next/app': `export default function App({ Component, pageProps }) { return null; }`,
  'next/error': `import * as R from 'react'; export default ({ statusCode }) => R.createElement('h1', null, String(statusCode));`,
  'next/config': `export default () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} });`,
  'next/og': `export class ImageResponse {}`,
  next: `export default {};`, 'server-only': '', 'client-only': '',
  // A server part of the page is an async function: it is awaited once, then shown
  'wikiware:jsx': `import * as R from 'react'; import * as J from 'react/jsx-runtime';
const kept = new WeakMap(); const Async = (async () => {}).constructor;
const wait = (F) => { if (!kept.has(F)) { const W = (p) => { const [s, set] = R.useState(null); const key = (() => { try { return JSON.stringify(p, (k, v) => (k === 'children' ? undefined : v)); } catch { return ''; } })(); R.useEffect(() => { let on = true; F(p).then((el) => on && set({ el }), (e) => { if (on) set({ e }); }); return () => { on = false; }; }, [key]); if (s && s.e) throw s.e; return s ? s.el : null; }; W.displayName = F.name; kept.set(F, W); } return kept.get(F); };
const type = (t) => (typeof t === 'function' && t instanceof Async ? wait(t) : t === 'html' || t === 'body' ? 'div' : t === 'head' ? 'template' : t);
export const createElement = (t, ...a) => R.createElement(type(t), ...a), Fragment = J.Fragment, jsx = (t, p, k) => J.jsx(type(t), p, k), jsxs = (t, p, k) => J.jsxs(type(t), p, k); export const asyncly = type;`,
  'wikiware:buffer': `import { Buffer } from 'buffer'; globalThis.Buffer ||= Buffer;`,
  'wikiware:late': `const get = (k, t) => (k === 'design:paramtypes' ? (globalThis.__params && globalThis.__params.get(t) || (() => undefined))() : undefined); Object.defineProperty(Reflect, 'getOwnMetadata', { configurable: true, get: () => get, set() {} });`,
};

/** The code that starts the app: every page with its layouts, and which address leads to which. `only` leaves all but the first page out. */
export function nextEntry({ files, dir, reactMajor, only }) {
  const own = files.map((f) => (dir ? f.slice(dir.length + 1) : f)), full = (f) => JSON.stringify(`/@repo/${dir ? `${dir}/` : ''}${f}`), src = own.some((f) => /^src\/(app|pages)\//.test(f)) && !own.some((f) => /^(app|pages)\//.test(f)) ? 'src/' : '';
  const inApp = own.filter((f) => f.startsWith(`${src}app/`)), imports = [], routes = [], name = new Map();
  const use = (f) => { if (!name.has(f)) { const v = `M${name.size}`; name.set(f, v); imports.push(`import * as ${v} from ${full(f)};`); } return name.get(f); };
  const pattern = (parts) => parts.map((p) => { let m; if ((m = p.match(/^\[\[\.\.\.(.+)\]\]$/))) return { rest: m[1], may: true }; if ((m = p.match(/^\[\.\.\.(.+)\]$/))) return { rest: m[1] }; if ((m = p.match(/^\[(.+)\]$/))) return { name: m[1] }; return p; });
  for (const f of inApp.filter((x) => /(^|\/)page\.(tsx|jsx|ts|js)$/.test(x) && !/\/@|\/\(\.+\)|\/_/.test(x))) {
    const at = f.slice(src.length + 4).split('/').slice(0, -1), wraps = [];
    const parts = pattern(at.filter((p) => !/^\(.*\)$/.test(p))); if (only && parts.length) continue;
    for (let i = 0; i <= at.length; i += 1) for (const what of ['layout', 'template']) { const base = `${src}app/${at.slice(0, i).map((p) => `${p}/`).join('')}${what}.`, l = inApp.find((x) => x.startsWith(base) && /\.(tsx|jsx|ts|js)$/.test(x.slice(base.length - 1)) && !x.slice(base.length).includes('/')); if (l) wraps.push(use(l)); }
    routes.push(`{ app: true, parts: ${JSON.stringify(parts)}, page: ${use(f)}, wraps: [${wraps}] }`);
  }
  const pages = own.filter((f) => f.startsWith(`${src}pages/`) && /\.(tsx|jsx|ts|js)$/.test(f) && !/\/api\/|\.(test|spec)\.|\.d\.ts$/.test(f)), appFile = pages.find((f) => /pages\/_app\.\w+$/.test(f));
  for (const f of pages.filter((x) => !/pages\/_/.test(x))) { const parts = pattern(f.slice(src.length + 6).replace(/\.\w+$/, '').split('/').filter((p, i, a) => !(p === 'index' && i === a.length - 1))); if (only && parts.length) continue; routes.push(`{ parts: ${JSON.stringify(parts)}, page: ${use(f)}, wraps: [] }`); }
  if (!routes.length) return null;
  const start = appFile ? `${use(appFile)}.default` : 'null';
  return `import * as R from 'react'; import { usePlace, now, go } from 'wikiware:router'; import { asyncly } from 'wikiware:jsx'; ${reactMajor >= 18 ? "import { createRoot } from 'react-dom/client';" : "import * as D from 'react-dom';"}
${imports.join('\n')}
const routes = [${routes.join(',\n')}], App = ${start};
const weight = (r) => r.parts.map((p) => (typeof p === 'string' ? 0 : p.name ? 1 : 2)).join('');
routes.sort((a, b) => (weight(a) < weight(b) ? -1 : 1));
function match(path) { const at = path.split('/').filter(Boolean).map(decodeURIComponent); for (const r of routes) { const params = {}; let ok = true, i = 0; for (const p of r.parts) { if (typeof p === 'string') { if (at[i] !== p) { ok = false; break; } i += 1; } else if (p.name) { if (at[i] == null) { ok = false; break; } params[p.name] = at[i]; i += 1; } else { if (i >= at.length && !p.may) { ok = false; break; } params[p.rest] = at.slice(i); i = at.length; } } if (ok && i === at.length) return { r, params }; } return null; }
class Edge extends R.Component { state = {}; static getDerivedStateFromError(e) { return { e }; } componentDidCatch(e) { if (e.__to) go(e.__to, 'replaceState'); else if (!e.__lost) setTimeout(() => { throw e; }); } render() { const { e } = this.state; return e ? (e.__to ? null : R.createElement('p', { style: { padding: 24 }, 'data-lost': '' }, e.__lost ? 'This page could not be found.' : 'This page needs something that is not running here.')) : this.props.children; } }
const thenable = (o) => Object.assign(Promise.resolve(o), o);
function Page({ r, params }) {
  const query = Object.fromEntries(new URLSearchParams(location.search)), [data, set] = R.useState(r.app ? {} : null);
  R.useEffect(() => { if (r.app) return; const f = r.page.getStaticProps || r.page.getServerSideProps || (r.page.default || {}).getInitialProps; if (!f) { set({}); return; } Promise.resolve().then(() => f({ params, query: { ...query, ...params }, req: { headers: {}, cookies: {} }, res: { setHeader() {} } })).then((x) => { if (x && x.redirect) go(x.redirect.destination, 'replaceState'); else set((x && x.props) || (r.page.default.getInitialProps && x) || {}); }, () => set({})); }, []);
  if (!data) return null;
  const C = r.page.default;
  if (!r.app) return App ? R.createElement(App, { Component: C, pageProps: data, router: now }) : R.createElement(C, data);
  const p = { params: thenable(params), searchParams: thenable(query) }; let el = R.createElement(asyncly(C), p);
  for (const w of [...r.wraps].reverse()) el = R.createElement(asyncly(w.default), { params: p.params, children: el });
  const md = r.page.metadata || (r.wraps[0] || {}).metadata; if (md && md.title) document.title = typeof md.title === 'string' ? md.title : md.title.default || '';
  return R.createElement(R.Suspense, { fallback: null }, el);
}
function Root() { const path = usePlace().pathname, m = match(path); if (!m) return R.createElement('p', { style: { padding: 24 } }, 'This page could not be found.'); now.params = m.params; now.route = '/' + m.r.parts.map((p) => (typeof p === 'string' ? p : '[' + (p.name || '...' + p.rest) + ']')).join('/'); return R.createElement(Edge, { key: path }, R.createElement(Page, { ...m, key: path })); }
${reactMajor >= 18 ? "createRoot(document.getElementById('__next')).render(R.createElement(Root));" : "D.render(R.createElement(Root), document.getElementById('__next'));"}`;
}
/** A file of actions that only run on the server: each export answers nothing. */
export const actions = (code) => [...code.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let)\s+(\w+)/g)].map((m) => `export const ${m[1]}=async()=>undefined;`).join('') + (/export\s+default/.test(code) ? 'export default async()=>undefined;' : '');
