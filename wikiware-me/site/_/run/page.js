/**
 * page.js: runs a repository's own web page from its files, in a frame that has no address of its own and can reach nothing of the site or the visitor.
 *
 * The page around it sends { kind: 'run', files, page, raw } once this says 'hello': `files` are the texts the page uses, with the visitor's changes in them,
 * `raw` is where GitHub serves the rest (pictures, sounds). Scripts and styles are written into the page, since GitHub serves them as plain text. Whatever
 * the page asks for later is answered from `files` first. What it says back: 'ran', 'error', 'press', 'spot' (see run.js, which does the same for apps in TypeScript).
 */
{
  const tell = (kind, more) => parent.postMessage({ wikiware: kind, ...more }, '*');
  let job = null, now = '';

  const folder = (path) => path.slice(0, path.lastIndexOf('/') + 1);
  function resolve(from, to) {
    const clean = String(to || '').trim().replace(/[?#].*$/, '');
    if (!clean) return '';
    if (clean.startsWith(job.raw)) return decodeURIComponent(clean.slice(job.raw.length));
    if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(clean)) return '';
    let plain = clean; try { plain = decodeURIComponent(clean); } catch { /* as it is */ }
    const parts = (plain.startsWith('/') ? folder(job.page) : folder(from)).split('/').filter(Boolean);
    for (const p of plain.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
    return parts.join('/');
  }
  const rawOf = (path) => job.raw + path.split('/').map(encodeURIComponent).join('/');
  const svg = (text) => `data:image/svg+xml,${encodeURIComponent(text)}`;
  /** Where a picture, a sound or a font is to be had. */
  const media = (from, to) => { const at = resolve(from, to); return !at ? to : /\.svg$/i.test(at) && at in job.files ? svg(job.files[at]) : rawOf(at); };
  function styles(path, seen = new Set()) {
    if (seen.has(path) || !(path in job.files)) return '';
    seen.add(path);
    return job.files[path].replace(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?([^;]*);/gi, (all, to) => { const at = resolve(path, to); return at ? styles(at, seen) : all; })
      .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, _, to) => (/^(data:|#)/i.test(to) ? all : `url("${media(path, to)}")`)).replace(/<\/style/gi, '<\\/style');
  }
  // A module becomes an address of its own, made in here, after those it needs.
  const modules = new Map();
  function moduleAt(path) {
    if (modules.has(path)) return modules.get(path);
    modules.set(path, '');
    const at = URL.createObjectURL(new Blob([linked(path, job.files[path] || '')], { type: 'text/javascript' }));
    modules.set(path, at);
    return at;
  }
  const linked = (path, code) => code.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.{0,2}\/[^"']+)\2/g, (all, lead, q, to) => { const at = resolve(path, to); return at in job.files ? `${lead}${q}${moduleAt(at)}${q}` : all; });

  function compose(page) {
    const doc = new DOMParser().parseFromString(job.files[page], 'text/html'), late = [];
    for (const old of doc.querySelectorAll('base,meta[http-equiv]')) old.remove();
    for (const l of doc.querySelectorAll('link[href]')) {
      const at = resolve(page, l.getAttribute('href'));
      if (!at) continue;
      if (/stylesheet/i.test(l.rel)) { const s = doc.createElement('style'); s.textContent = styles(at); if (l.media) s.media = l.media; l.replaceWith(s); } else l.remove();
    }
    for (const s of doc.querySelectorAll('style')) if (/url\(|@import/i.test(s.textContent)) s.textContent = s.textContent.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, _, to) => (/^(data:|#)/i.test(to) ? all : `url("${media(page, to)}")`));
    for (const s of doc.querySelectorAll('script')) {
      const src = s.getAttribute('src'), at = src && resolve(page, src), module = s.type === 'module';
      if (src && !at) continue;   // from another site: as it is, where the frame allows that site
      if (at && !(at in job.files)) { s.remove(); tell('error', { text: `${at} is not in the repository`, early: true }); continue; }
      const code = at ? job.files[at] : s.textContent;
      if (module) s.textContent = linked(at || page, code); else if (at) s.textContent = code;
      s.textContent = s.textContent.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
      if (at) { s.removeAttribute('src'); s.removeAttribute('integrity'); if (!module && (s.defer || s.async)) late.push(s); }
    }
    for (const s of late) doc.body.append(s);   // written into the page, they no longer wait by themselves
    for (const e of doc.querySelectorAll('[src],[poster]')) for (const a of ['src', 'poster']) if (e.hasAttribute(a) && e.tagName !== 'SCRIPT' && e.tagName !== 'IFRAME') e.setAttribute(a, media(page, e.getAttribute(a)));
    for (const e of doc.querySelectorAll('[srcset]')) e.setAttribute('srcset', e.getAttribute('srcset').split(',').map((p) => { const [u, ...w] = p.trim().split(/\s+/); return [media(page, u), ...w].join(' '); }).join(', '));
    const base = doc.createElement('base'); base.href = rawOf(folder(page) || '').replace(/\/?$/, '/');
    doc.head.prepend(base);
    return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
  }

  /** What a page expects of a browser and this frame does not have. Set again after each page, since writing a page takes it away. */
  function furnish() {
    const held = () => { const m = new Map(); return { getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
    const kept = globalThis.__kept ||= { localStorage: held(), sessionStorage: held() };
    for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { value: kept[name], configurable: true });
    try { Object.defineProperty(document, 'cookie', { value: '', writable: true, configurable: true }); } catch { /* it has one */ }
    window.alert = (text) => {
      const p = Object.assign(document.createElement('div'), { textContent: String(text) });
      p.setAttribute('role', 'status');
      p.style.cssText = 'all:initial;position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483647;max-width:min(420px,90vw);padding:12px 16px;background:#222;color:#fff;border-radius:8px;font:15px/1.4 system-ui,sans-serif;white-space:pre-wrap;box-shadow:0 4px 20px #0006';
      document.body.append(p); setTimeout(() => p.remove(), 4000);
    };
    window.confirm = () => true;
    window.prompt = (_, usual) => usual ?? '';
    for (const name of ['pushState', 'replaceState']) { const real = history[name].bind(history); history[name] = (state, title) => { try { real(state, title); } catch { /* an address of its own it has none */ } }; }
    const get = window.fetch.bind(window);
    window.fetch = async (what, ...more) => {
      const at = resolve(now, typeof what === 'string' ? what : what?.url || String(what));
      if (!at) return get(what, ...more);
      if (at in job.files) return new Response(job.files[at], { headers: { 'content-type': at.endsWith('.json') ? 'application/json' : 'text/plain' } });
      return get(rawOf(at), ...more);
    };
    const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (!HTMLImageElement.prototype.__held) {
      HTMLImageElement.prototype.__held = true;
      Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(to) { src.set.call(this, media(now, String(to))); } });
      // The same when it is set as an attribute, and the page reads back what it wrote.
      const own = HTMLImageElement.prototype, put = Element.prototype.setAttribute, get = Element.prototype.getAttribute, wrote = new WeakMap(), is = (name) => String(name).toLowerCase() === 'src';
      own.setAttribute = function (name, to) { if (is(name)) wrote.set(this, [String(to), media(now, String(to))]); return put.call(this, name, is(name) ? wrote.get(this)[1] : to); };
      own.getAttribute = function (name) { const at = get.call(this, name), w = is(name) && wrote.get(this); return w && w[1] === at ? w[0] : at; };
    }
    addEventListener('error', (e) => { if (e.message) tell('error', { text: String(e.message).slice(0, 600), early: false }); });
    addEventListener('unhandledrejection', (e) => tell('error', { text: String(e.reason?.message || e.reason).slice(0, 600), early: false }));
    addEventListener('message', hear);
    addEventListener('pointerdown', () => { if (!document.hasFocus()) window.focus(); }, true);   // a game that swallows the press would never get the keys
    addEventListener('click', (e) => {
      const on = e.target.closest?.('button,a,[role=button],summary,input[type=range],input[type=checkbox],input[type=submit]');
      if (on) tell('press', { text: (on.innerText || on.value || on.getAttribute('aria-label') || on.type || '').trim().slice(0, 40) });
    }, true);
    addEventListener('click', (e) => {
      const a = e.target.closest?.('a[href]');
      if (!a || e.defaultPrevented) return;
      const to = a.getAttribute('href');
      if (/^javascript:/i.test(to)) return;
      e.preventDefault();
      if (to.startsWith('#')) { (to === '#' ? document.documentElement : document.getElementById(to.slice(1)) || document.getElementsByName(to.slice(1))[0])?.scrollIntoView({ behavior: 'smooth' }); location.hash = to; return; }
      const at = resolve(now, to);
      if (at in job.files && /\.html?$/i.test(at)) open(at); else if (!at) tell('leave', { to: a.href });
    });
    addEventListener('submit', (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      const at = resolve(now, e.target.getAttribute('action'));
      if (at in job.files && /\.html?$/i.test(at)) open(at);
    });
    // Nobody is to type a password here, whatever the page looks like.
    const shut = () => { for (const i of document.querySelectorAll('input[type=password]')) { i.type = 'text'; i.disabled = true; i.value = ''; i.placeholder = 'No passwords here'; } };
    new MutationObserver(shut).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['type'] });
    addEventListener('load', () => { shut(); tell('ran', { page: now }); });
  }
  function open(page) {
    now = page;
    const html = compose(page);
    document.open();
    furnish();
    document.write(html);
    document.close();
  }
  function hear(e) {
    if (e.source !== parent || !e.data) return;
    if (e.data.kind === 'run') { job = e.data; try { open(job.at && job.at in job.files ? job.at : job.page); } catch (x) { tell('error', { text: String(x.message), early: true }); } }
    if (e.data.kind === 'spot') tell('spot', { ...spot(e.data), page: now });
    if (e.data.kind === 'story') story(e.data);
  }
  /** The part at a point, for "Point at it". */
  function spot({ x, y }) {
    const on = document.elementFromPoint(x, y);
    if (!on) return { text: '' };
    const at = where(on);
    const was = on.style.outline; on.style.outline = '3px solid #2f80ed'; setTimeout(() => { on.style.outline = was; }, 2500);
    return { text: `In ${now}: ${on.outerHTML.replace(/\s+/g, ' ').slice(0, 600)}`, at };
  }
  /** Where an element is, for its question mark later: from the nearest one with a name of its own. '' for the page as a whole. */
  function where(on) {
    const steps = [];
    for (let e = on; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const own = e.id && `#${CSS.escape(e.id)}`;
      if (own && document.querySelectorAll(own).length === 1) return [own, ...steps].join(' > ');
      steps.unshift(`${CSS.escape(e.localName)}:nth-of-type(${[...(e.parentElement?.children || [])].filter((x) => x.localName === e.localName).indexOf(e) + 1})`);
    }
    return steps.length ? ['body', ...steps].join(' > ') : '';
  }
  /** The question marks at the parts that somebody pointed at (came.js), once for each page that is opened. */
  function story({ marks, places }) {
    if (document.querySelector('wikiware-story-marks')) return;
    new Function(`return (${marks})`)()((m) => parent.postMessage({ wikiware: 1, ...m }, '*'), places);
  }
  addEventListener('message', hear);
  tell('hello');
}
