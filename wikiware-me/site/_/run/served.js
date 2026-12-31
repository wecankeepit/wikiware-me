/**
 * served.js: for a page whose repository has a small server, which runs beside it (serve/). What the page asks its server for goes to the page around this frame, which passes it on.
 * Gives { cookies, visit }: the cookies the server set, and for pages that the server writes itself, the way to the next one.
 */
window.SERVED = ({ job, real, tell, place, HOME }) => {
  const waiting = new Map(); let asked = 0, cookies = job.cookie || '';
  const ask = (m) => new Promise((done) => { asked += 1; waiting.set(asked, done); tell('ask', { n: asked, ask: m }); });
  // A page may name the address where its server once was: what the server here answers to, is asked of the one here
  const fits = (r, p) => r.length > 1 && !/[*(]/.test(r) && new RegExp(`^${r.replace(/\/$/, '').replace(/[.+^$|\\?]/g, '\\$&').replace(/:\w+/g, '[^/]+')}/?$`).test(p);
  const theirs = (u) => { try { const x = new URL(String(u), place().href); if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(x.hostname) || (x.origin === HOME && real(x.href) === x.href)) return x; const r = job.routes?.find((o) => fits(o.replace(/^\w+ /, ''), x.pathname)); if (r && x.origin !== HOME) return x; } catch { /* not one */ } return null; };
  const bytesOf = async (b, h) => { if (b == null) return undefined; const r = new Response(b), t = r.headers.get('content-type'); if (t && !Object.keys(h).some((k) => /^content-type$/i.test(k))) h['content-type'] = t; return new Uint8Array(await r.arrayBuffer()); };
  addEventListener('message', (e) => { if (e.source === parent && e.data?.kind === 'answer') { if (e.data.cookie !== undefined) cookies = e.data.cookie; waiting.get(e.data.n)?.(e.data); waiting.delete(e.data.n); } });
  const get = window.fetch;
  window.fetch = async (what, o = {}) => { const q = what instanceof Request ? what : null, u = theirs(q ? q.url : what); if (!u) return get(what, o); const headers = Object.fromEntries(new Headers(o.headers || q?.headers || {})), body = await bytesOf(o.body ?? (q && !/^(GET|HEAD)$/.test(q.method) ? await q.arrayBuffer() : null), headers); const r = await ask({ method: (o.method || q?.method || 'GET').toUpperCase(), url: u.pathname + u.search, headers: { accept: '*/*', ...headers }, body }); const a = new Response([204, 304].includes(r.status) || r.status < 200 ? null : r.body, { status: Math.max(200, r.status), headers: r.headers.filter(([k]) => !/^set-cookie$/i.test(k)) }); Object.defineProperty(a, 'url', { value: HOME + r.url }); return a; };
  const X = window.XMLHttpRequest;
  window.XMLHttpRequest = class extends X {
    open(m, u, ...r) { this.__u = theirs(u); if (!this.__u) return super.open(m, u, ...r); this.__m = m.toUpperCase(); this.__q = {}; this.__s = { readyState: 1, status: 0, response: '', responseText: '', h: [] }; for (const k of ['readyState', 'status', 'statusText', 'response', 'responseText', 'responseURL']) Object.defineProperty(this, k, { configurable: true, get: () => this.__s[k] ?? '' }); return undefined; }
    setRequestHeader(k, v) { if (this.__u) this.__q[k.toLowerCase()] = v; else super.setRequestHeader(k, v); }
    getAllResponseHeaders() { return this.__u ? this.__s.h.map(([k, v]) => `${k.toLowerCase()}: ${v}`).join('\r\n') : super.getAllResponseHeaders(); } getResponseHeader(k) { return this.__u ? this.__s.h.find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1] ?? null : super.getResponseHeader(k); }
    abort() { if (!this.__u) super.abort(); }
    send(b) { if (!this.__u) { super.send(b); return; } (async () => { const body = await bytesOf(b, this.__q), r = await ask({ method: this.__m, url: this.__u.pathname + this.__u.search, headers: this.__q, body }), t = new TextDecoder().decode(r.body); Object.assign(this.__s, { readyState: 4, status: r.status, statusText: r.status < 400 ? 'OK' : 'Error', responseURL: HOME + r.url, h: r.headers, responseText: t, response: this.responseType === 'json' ? (() => { try { return JSON.parse(t); } catch { return null; } })() : this.responseType === 'arraybuffer' ? r.body.buffer : this.responseType === 'blob' ? new Blob([r.body]) : t }); for (const k of ['readystatechange', 'load', 'loadend']) this.dispatchEvent(new ProgressEvent(k)); })(); }
  };
  if (!job.visited) return { cookies: () => cookies };
  // A page that the server writes: links and forms ask it for the next one
  const visit = (method, u, headers, body) => tell('visit', { ask: { method, url: u.pathname + u.search, headers: { accept: 'text/html,*/*', referer: place().href, ...headers }, body } });
  const go = (href) => { const u = new URL(href, place().href); if (u.origin === HOME || /^(localhost|127\.0\.0\.1)$/.test(u.hostname)) visit('GET', u); else tell('leave', { to: u.href }); };
  const send = async (f, by) => { const m = (by?.getAttribute?.('formmethod') || f.getAttribute('method') || 'get').toUpperCase(), u = new URL(by?.getAttribute?.('formaction') || f.getAttribute('action') || place().href, place().href), d = new FormData(f); if (by?.name) d.append(by.name, by.value); if (u.origin !== HOME && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) { tell('leave', { to: u.href }); return; } if (m !== 'POST') { u.search = new URLSearchParams([...d].map(([k, v]) => [k, String(v)])); visit('GET', u); return; } const h = {}, multi = /multipart/i.test(f.enctype), body = await bytesOf(multi ? d : new URLSearchParams([...d].map(([k, v]) => [k, typeof v === 'string' ? v : v.name])), h); visit('POST', u, h, body); };
  HTMLFormElement.prototype.submit = function s() { send(this); };
  addEventListener('submit', (e) => { if (e.defaultPrevented) return; e.preventDefault(); send(e.target, e.submitter); });
  return { cookies: () => cookies, visit: (href) => go(href) };
};
