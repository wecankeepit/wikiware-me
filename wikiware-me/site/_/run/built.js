/**
 * built.js: shows a built app in a sealed frame. The app is told that it lives at https://app.invalid<base>, and gets storage that lasts as long as the frame.
 * Files of its public folder come from GitHub, whichever way it asks for them. If the repository has a small server too, `job.server` is set, and served.js passes on what the app
 * asks it for; with `job.visited` the page itself came from that server, `job.at` being its address.
 */
{
  const tell = (kind, more) => parent.postMessage({ wikiware: kind, ...more }, '*');
  let job = null, publics = null, served = null;
  const held = () => { const m = new Map(); const o = { getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null }; return new Proxy(o, { get: (t, k) => (k === 'length' ? m.size : k in t ? t[k] : m.get(k)), set: (t, k, v) => { m.set(k, String(v)); return true; }, deleteProperty: (t, k) => { m.delete(k); return true; }, ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (t, k) => (m.has(k) ? { value: m.get(k), enumerable: true, configurable: true } : undefined) }); };
  const HOME = 'https://app.invalid';
  /** The address on GitHub of something the app asks for, or the same again. */
  function real(to) {
    if (typeof to !== 'string' && !(to instanceof URL)) return to;
    const s = String(to); if (/^(data:|blob:|#|javascript:|about:)/i.test(s)) return to;
    let u; try { u = new URL(s, place.href); } catch { return to; }
    if (u.origin !== HOME) return to;
    let p = decodeURIComponent(u.pathname); if (job.base !== '/' && p.startsWith(job.base)) p = p.slice(job.base.length);
    p = p.replace(/^\/+/, '');
    const at = (x) => job.publicBase + job.publics[x].split('/').map(encodeURIComponent).join('/'); if (publics.has(p)) return at(p);
    const tail = [...publics].find((x) => p.endsWith(`/${x}`)); if (tail && /\.\w+$/.test(p)) return at(tail);
    return to;
  }
  let place, trail = [], now = 0;
  function world() {
    place = new URL(HOME + job.base); trail = [{ href: place.href, state: null }]; now = 0;
    const go = (href, state, fresh) => { if (fresh) { trail.splice(now + 1); trail.push({ href, state }); now += 1; } else trail[now] = { href, state }; place = new URL(href); };
    const move = (n) => { const to = now + n; if (to < 0 || to >= trail.length) return; const was = place.href; now = to; place = new URL(trail[to].href); setTimeout(() => { dispatchEvent(new PopStateEvent('popstate', { state: trail[to].state })); if (was.split('#')[0] === place.href.split('#')[0] && was !== place.href) dispatchEvent(new HashChangeEvent('hashchange')); }); };
    const leave = (to, fresh = true) => { const u = new URL(String(to), place.href); if (u.origin !== HOME && !(served?.visit && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) { tell('leave', { to: u.href }); return; } if (served?.visit && u.href.split('#')[0] !== place.href.split('#')[0]) { served.visit(u.href); return; } const hash = u.href.split('#')[0] === place.href.split('#')[0] && u.hash !== place.hash; go(u.href, null, fresh); setTimeout(() => { if (hash) dispatchEvent(new HashChangeEvent('hashchange')); dispatchEvent(new PopStateEvent('popstate', { state: null })); }); };
    const history = { pushState: (s, _, to) => go(to == null ? place.href : new URL(String(to), place.href).href, s, true), replaceState: (s, _, to) => go(to == null ? place.href : new URL(String(to), place.href).href, s, false), back: () => move(-1), forward: () => move(1), go: (n) => (n ? move(n) : 0), get length() { return trail.length; }, get state() { return trail[now].state; }, scrollRestoration: 'auto' };
    const location = { assign: (to) => leave(to), replace: (to) => leave(to, false), reload: () => { served?.visit?.(place.href); }, toString: () => place.href, ancestorOrigins: [] };
    for (const k of ['href', 'pathname', 'search', 'hash', 'host', 'hostname', 'port', 'protocol', 'origin']) Object.defineProperty(location, k, { enumerable: true, get: () => place[k], set: (v) => { if (k === 'href') leave(v); else { const u = new URL(place.href); u[k] = v; leave(u.href); } } });
    const own = { location, history, localStorage: held(), sessionStorage: held() }, bound = new Map();
    const w = new Proxy(window, {
      get(t, k) {
        if (k in own) return own[k]; if (k === 'window' || k === 'self' || k === 'globalThis' || k === 'top' || k === 'parent') return w;
        const v = Reflect.get(t, k, t);
        if (typeof v !== 'function' || !/\[native code\]/.test(Function.prototype.toString.call(v)) || v.prototype || !(k in Window.prototype || Object.hasOwn(t, k))) return v;
        if (!bound.has(v)) { const b = v.bind(t); bound.set(v, b); } return bound.get(v);
      },
      set(t, k, v) { if (k === 'location') { leave(v); return true; } if (k in own) return true; t[k] = v; return true; },
      has: (t, k) => k in own || k in t,
      getOwnPropertyDescriptor: (t, k) => { const d = Reflect.getOwnPropertyDescriptor(t, k); return d && { ...d, configurable: true }; },
      defineProperty: (t, k, d) => Reflect.defineProperty(t, k, { ...d, configurable: true }),
    });
    window.__w = w; window.__own = own;
  }
  function furnish() {
    world(); if (job.at) { place = new URL(job.at, HOME); trail[0].href = place.href; }
    for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { value: window.__own[k], configurable: true });
    window.process ||= { env: { NODE_ENV: 'production' }, browser: true, version: '', versions: {}, argv: [], platform: 'browser', cwd: () => '/', nextTick: (f, ...a) => queueMicrotask(() => f(...a)), on() {}, emitWarning() {} };
    try { const none = () => new Promise(() => {}); Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: none, ready: none(), getRegistration: async () => undefined, getRegistrations: async () => [], addEventListener() {}, removeEventListener() {}, controller: null } }); } catch { /* it has none */ }
    try { Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: async (n, o, f) => (f || o)({ name: n, mode: 'exclusive' }), query: async () => ({ held: [], pending: [] }) } }); } catch { /* it has one */ }
    const db = window.__idb ||= Object.fromEntries(Object.getOwnPropertyNames(window).filter((k) => /^IDB|^indexedDB$/.test(k)).map((k) => [k, window[k]])); for (const [k, v] of Object.entries(db)) Object.defineProperty(window, k, { value: v, configurable: true, writable: true });
    let cookie = ''; try { Object.defineProperty(document, 'cookie', { get: () => [served?.cookies(), cookie].filter(Boolean).join('; '), set: (v) => { const [kv] = String(v).split(';'); cookie = [...cookie.split('; ').filter((c) => c && c.split('=')[0] !== kv.split('=')[0]), kv].join('; '); }, configurable: true }); } catch { /* it has one */ }
    window.PARTS.furnish(tell);
    const Rq = window.Request; window.Request = class Request extends Rq { constructor(u, o) { let to = u; if (!(u instanceof Rq)) { to = real(u); if (to === u) try { to = new URL(String(u), place.href).href; } catch { /* as it is */ } } super(to, o); } }; Object.defineProperty(window.Request, Symbol.hasInstance, { value: (x) => x instanceof Rq });
    const get = window.fetch.bind(window);
    window.fetch = async (what, ...more) => { const url = what instanceof Request ? what.url : String(what), to = real(url); if (to !== url) return get(to); let u; try { u = new URL(url, place.href); } catch { /* as is */ } if (u?.origin === HOME) return new Response(/\.\w+$/.test(u.pathname) ? '' : job.html, { status: /\.\w+$/.test(u.pathname) || /\/api\//.test(u.pathname) ? 404 : 200, headers: { 'content-type': 'text/html' } }); return get(what, ...more); };
    if (job.server) served = window.SERVED({ job, real, tell, place: () => place, HOME });
    const open = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function o(m, u, ...r) { return open.call(this, m, real(u), ...(r.length ? r : [true])); };
    for (const [C, k] of [[HTMLImageElement, 'src'], [HTMLMediaElement, 'src'], [HTMLSourceElement, 'src'], [HTMLVideoElement, 'poster'], [HTMLLinkElement, 'href'], [HTMLObjectElement, 'data'], [HTMLEmbedElement, 'src']]) { const d = Object.getOwnPropertyDescriptor(C.prototype, k); Object.defineProperty(C.prototype, k, { ...d, set(v) { d.set.call(this, real(v)); } }); }
    const set = Element.prototype.setAttribute, HOLD = /^(IMG|VIDEO|AUDIO|SOURCE|OBJECT|EMBED|LINK|IFRAME|TRACK)$/;
    Element.prototype.setAttribute = function s(k, v) { return set.call(this, k, HOLD.test(this.tagName) && /^(src|href|data|poster)$/i.test(k) ? real(v) : v); };
    const mend = (n) => { if (n.nodeType !== 1) return; for (const e of [n, ...n.querySelectorAll('img,video,audio,source,object')]) for (const k of ['src', 'poster', 'data']) { const v = e.getAttribute?.(k); if (v && HOLD.test(e.tagName)) { const to = real(v); if (to !== v) set.call(e, k, to); } if (e.style?.backgroundImage) { const b = e.style.backgroundImage, c = b.replace(/url\("(\/[^"]+)"\)/g, (_, u) => `url("${real(u)}")`); if (c !== b) e.style.backgroundImage = c; } } };
    new MutationObserver((l) => { for (const m of l) { m.addedNodes.forEach(mend); if (m.type === 'attributes') mend(m.target); } }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'style'] });
    if (window.FontFace) { const F = window.FontFace; window.FontFace = class extends F { constructor(n, s, d) { super(n, typeof s === 'string' ? s.replace(/url\((["']?)([^)"']+)\1\)/g, (_, q, u) => `url("${real(u)}")`) : s, d); } }; }
    addEventListener('error', (e) => { if (e.message) tell('error', { text: String(e.message).slice(0, 400) }); else if (e.target?.src || e.target?.href) tell('lost', { text: String(e.target.src || e.target.href).slice(0, 200) }); }, true);
    addEventListener('unhandledrejection', (e) => tell('error', { text: `promise: ${String(e.reason?.message || e.reason).slice(0, 400)}` }));
    addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (!a || e.defaultPrevented) return; const to = a.getAttribute('href'); if (/^(javascript|mailto|tel):/i.test(to)) return; e.preventDefault(); const u = new URL(to, place.href); if (u.origin !== HOME && !(job.server && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) { tell('leave', { to: u.href }); return; } if (to.startsWith('#') && !/^#[!/]/.test(to)) document.getElementById(to.slice(1))?.scrollIntoView(); window.__own.location.href = u.href; });
    if (!job.visited) addEventListener('submit', (e) => { if (!e.defaultPrevented) e.preventDefault(); });
    addEventListener('message', hear);
    addEventListener('load', () => { tell('ran'); look(); });
  }
  /** Whether anything is to be seen, which a built page tells only once its code has run, and whether it opens as a sign-in: 'shown', 'blank' or 'signin'. */
  function look() {
    const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden'; };
    const asks = () => [...document.querySelectorAll('input[type=password],input[data-password]')].some(seen);
    const drawn = (e) => { const c = getComputedStyle(e); return seen(e) && (parseFloat(c.borderTopWidth) > 0 || parseFloat(c.borderBottomWidth) > 0 || c.backgroundImage !== 'none'); };
    const some = () => !document.querySelector('p[data-lost]') && (!!document.body?.innerText.trim() || [...document.querySelectorAll('canvas,svg,img,video,input,button')].some(seen) || [...document.body?.children || []].some((e) => e.shadowRoot && seen(e)) || [...document.querySelectorAll('body *')].slice(0, 400).some(drawn));
    const from = performance.now(); let since = 0, touched = false, said = false;
    addEventListener('pointerdown', () => { touched = true; }, true); addEventListener('keydown', () => { touched = true; }, true);
    const again = setInterval(() => {
      const now = performance.now();
      if (!touched && asks()) { clearInterval(again); tell('signin'); return; }
      since = some() ? since || now : 0;
      if (!said && since && now - since > 900) { said = true; tell('shown'); }
      if (!said && now - from > 12_000) { clearInterval(again); tell('blank'); }
      if (said && (touched || now - from > 9000)) clearInterval(again);
    }, 150);
  }
  function hear(e) {
    if (e.source !== parent || !e.data) return;
    if (e.data.kind === 'spot') tell('spot', window.PARTS.spot(e.data));
    if (e.data.kind === 'story') window.PARTS.story(e.data);
  }
  addEventListener('message', (e) => {
    if (e.source !== parent || e.data?.kind !== 'run') return;
    job = e.data.job; publics = new Set(Object.keys(job.publics));
    const css = job.css.replace(/url\((["']?)(\/[^/)"'][^)"']*)\1\)/g, (all, q, u) => { place ||= new URL(HOME + job.base); return `url("${real(u)}")`; });
    const doc = new DOMParser().parseFromString(job.html, 'text/html');
    for (const m of doc.querySelectorAll('base:not([data-keep]),meta[http-equiv]')) m.remove();
    const st = doc.createElement('style'); st.textContent = css.replace(/<\/style/gi, '<\\/style'); doc.head.append(st);
    place ||= new URL(HOME + job.base);
    for (const i of doc.querySelectorAll('img[src],source[src],video[src],video[poster],link[href]')) for (const k of ['src', 'poster', 'href']) if (i.hasAttribute(k)) i.setAttribute(k, real(i.getAttribute(k)));
    if (job.js) { const s = doc.createElement('script'); s.type = 'module'; s.textContent = job.js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '\\x3c!--'); doc.body.append(s); }
    document.open(); furnish(); document.write(`<!DOCTYPE html>${doc.documentElement.outerHTML}`); document.close();
  });
  tell('hello');
}
