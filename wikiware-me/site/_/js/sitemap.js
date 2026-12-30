/** sitemap.js: wikiware.me/sitemap, every repository that was opened here, by latest activity. Nothing else stands on it. */
import { el, link } from './dom.js';
import { opened } from './store.js';

export async function sitemap(view, current) {
  const list = el('ul', {}), end = el('p', { role: 'status' }), main = el('main', { id: 'sitemap', 'aria-label': 'Sitemap' }, list, end), seen = new Set();
  let last, busy = false, watch;
  const more = async () => {
    if (busy) return; busy = true;
    try {
      const got = await opened(last); if (!current()) return watch?.disconnect();
      for (const { app } of got) if (!seen.has(app.toLowerCase())) { seen.add(app.toLowerCase()); list.append(el('li', {}, link(`/${app}`, app))); }
      last = got[got.length - 1]; busy = got.length < 100; if (busy) watch?.disconnect();
      end.textContent = '';
    } catch { if (current()) end.textContent = 'The list can\u2019t be reached right now.'; }
  };
  view.replaceChildren(main); await more();
  if (busy || !last) return;
  watch = new IntersectionObserver((e) => { if (!current()) watch.disconnect(); else if (e.some((x) => x.isIntersecting)) void more().then(() => { watch.unobserve(end); if (!busy) watch.observe(end); }); }, { rootMargin: '600px' }); watch.observe(end);
}
