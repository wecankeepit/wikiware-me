// dom.js: small helpers that every page uses. Words from GitHub or from people only ever become text here, never HTML.
import { ICONS } from './icons.js';

export const el = (tag, more = {}, ...inside) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(more || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k === 'className' ? 'class' : k, v === true ? '' : v);
  }
  e.append(...inside.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
};
/** One of GitHub's open icons (Octicons, MIT), by name. */
export function icon(name, className = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('class', `icon ${className}`); svg.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name]) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); svg.append(p); }
  return svg;
}
export const link = (href, ...inside) => el('a', { href }, ...inside);
/** A link that leaves for GitHub or another site. */
export const away = (href, more, ...inside) => el('a', { href, target: '_blank', rel: 'noopener', ...more }, ...inside);
export const brand = (height = 20) => el('img', { src: '/_/wikiware.svg', alt: 'wikiware', className: 'brand', height: String(height), width: String(Math.round(height * 3.6)) });
export function ago(date) {
  const s = (Date.now() - new Date(date)) / 1000;
  for (const [unit, size] of [['year', 31536000], ['month', 2629800], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    const n = Math.floor(s / size);
    if (n >= 1) return n === 1 ? (unit === 'day' ? 'yesterday' : unit === 'hour' ? '1 hour ago' : `last ${unit}`) : `${n} ${unit}s ago`;
  }
  return 'now';
}

/** The one motto of wikiware, with its pen stroke. No page carries another line of that kind. */
export const motto = () => crossed('open ~~source~~ for everyone');
/** Words between double tildes are crossed out with that stroke. */
export const crossed = (text) => text.split('~~').length < 3 ? text : el('span', { className: 'motto' }, ...text.split('~~').map((x, i, all) => (i % 2 && i < all.length - 1 ? el('s', {}, x) : x)));
