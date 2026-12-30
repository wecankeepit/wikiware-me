/** md.js: a repository's README as a page. What marked makes of it is untrusted, so it is only read, and rebuilt from the tags and attributes named here. */
import { marked } from '../vendor/marked.js';
import { folderOf, resolve } from './check.js';
const TAGS = new Set('A B BLOCKQUOTE BR CODE DD DEL DETAILS DIV DL DT EM H1 H2 H3 H4 H5 H6 HR I IMG INS KBD LI OL P PRE S SAMP SPAN STRIKE STRONG SUB SUMMARY SUP TABLE TBODY TD TFOOT TH THEAD TR UL VAR PICTURE FIGURE FIGCAPTION CENTER'.split(' '));
const GONE = new Set('SCRIPT STYLE IFRAME OBJECT EMBED FORM TEXTAREA SELECT BUTTON SVG MATH TEMPLATE NOSCRIPT LINK META TITLE'.split(' '));
const KEEP = { align: /^(left|right|center)$/i, width: /^\d+%?$/, height: /^\d+%?$/, colspan: /^\d+$/, rowspan: /^\d+$/, open: /^/, start: /^\d+$/, alt: /^/, title: /^/ };
const slug = (text) => text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');

/** `at`: { stem, branch, raw, path }, where the file stands, so that its links and pictures lead somewhere. Without it, links stay as they are. */
export function render(text, at) {
  const doc = new DOMParser().parseFromString(marked.parse(text.replace(/^---\n[\s\S]*?\n---\n/, ''), { gfm: true, async: false }), 'text/html'), out = document.createElement('div'), seen = new Map();
  out.className = 'markdown';
  const where = (to) => { const p = at ? resolve(at.path, to) : ''; return p.split('/').map(encodeURIComponent).join('/'); };
  const copy = (from, into) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { into.append(n.data); continue; }
      if (n.nodeType !== 1 || GONE.has(n.tagName.toUpperCase())) continue;
      if (n.tagName === 'INPUT' && n.type === 'checkbox') { into.append(Object.assign(document.createElement('input'), { type: 'checkbox', disabled: true, checked: n.hasAttribute('checked') })); continue; }
      if (!TAGS.has(n.tagName)) { copy(n, into); continue; }
      const e = document.createElement(n.tagName);
      for (const [k, ok] of Object.entries(KEEP)) if (n.hasAttribute(k) && ok.test(n.getAttribute(k))) e.setAttribute(k, n.getAttribute(k));
      if (n.tagName === 'A') {
        const to = (n.getAttribute('href') || '').trim();
        if (/^(https?:|mailto:)/i.test(to)) Object.assign(e, { href: to, target: '_blank', rel: 'noopener nofollow' });
        else if (to.startsWith('#')) e.setAttribute('href', to);
        else if (to.startsWith('/') && !at) e.setAttribute('href', to);
        else if (to && at && !/^[a-z][\w+.-]*:|^\/\//i.test(to)) e.setAttribute('href', `/${at.stem}/blob/${at.branch}/${where(to)}`);
      }
      if (n.tagName === 'IMG') {
        const to = (n.getAttribute('src') || '').trim(), blob = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)$/.exec(to);
        e.loading = 'lazy'; e.referrerPolicy = 'no-referrer';
        e.src = blob ? `https://raw.githubusercontent.com/${blob[1]}/${blob[2].replace(/\?.*$/, '')}` : /^https:/i.test(to) ? to : at ? at.raw + where(to) : '';
        e.onerror = () => { e.replaceWith(e.alt || ''); };   // a picture that this page may not load leaves its words
      }
      copy(n, e);
      if (/^H[1-6]$/.test(n.tagName)) { const s = slug(e.textContent), times = seen.get(s) || 0; seen.set(s, times + 1); e.id = times ? `${s}-${times}` : s; }
      if (n.tagName === 'BLOCKQUOTE') { const kind = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/.exec(e.textContent); if (kind) { e.className = `alert ${kind[1].toLowerCase()}`; const first = document.createTreeWalker(e, 4); let t; while ((t = first.nextNode())) if (t.data.includes(`[!${kind[1]}]`)) { t.data = t.data.replace(`[!${kind[1]}]`, ''); break; } const b = document.createElement('strong'); b.textContent = kind[1][0] + kind[1].slice(1).toLowerCase(); e.prepend(b); } }
      into.append(e);
    }
  };
  copy(doc.body, out);
  return out;
}
export { folderOf };
