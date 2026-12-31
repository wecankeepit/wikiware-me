/**
 * main.js: which page an address asks for. wikiware.me/<owner>/<repo> follows GitHub's own addresses, so that swapping the two names is all there is to learn:
 *   /                                the motto and the address bar, for one repository or several
 *   /wiki                            the site's own constitution (wiki.js)
 *   /owner/repo[/tree|blob/...]      the repository's page (repo.js)
 *   /owner/repo/ware                 the app, with the wikiware box (ware.js)
 *   /owner/repo/wiki                 what guides its upkeep (wiki.js)
 * Without a clear open license there is no twin: the address becomes /owner/repo-inspired, a newly written app (inspired.js).
 * Several repositories become one newly written app, at /words+words/name.
 * A repository that can't run here has none of these: the bar says why.
 */
import { el, link, away, motto } from './dom.js';
import { check } from './check.js';
import { isLink, stemOf, textOf, twin } from './twin.js';
import { ENDING, combined, keepFiles, offer, open, write, written } from './inspired.js';
import { draft } from './drafts.js';
import { ownAI } from './own.js';
import { foot, noFoot } from './foot.js';
import { active, openBranch } from './store.js';
import { visited } from './wikiware/visited.js';

const view = document.getElementById('view');
let leave = null, turn = 0, last = null;

/** A repository and whether it can run here. Remembered while the page is open. */
async function look(stem) {
  if (stem.toLowerCase().endsWith(ENDING) || combined(stem)) {
    const asked = new URLSearchParams(location.search).get('version'), had = written(stem);
    if (asked && !had) { const b = await openBranch(asked).catch(() => null), files = b?.changes[0]?.files; if (files && b.app.toLowerCase() === stem.toLowerCase()) keepFiles(b.app, files, b.changes[0].from); }
    const t = written(stem);
    if (t) return (last = { name: stem.toLowerCase(), t, how: { how: 'page', page: 'index.html' } });
    if (combined(stem)) throw Object.assign(new Error('That app is kept in the browser it was written in. Ask for the link that \u201cShare\u201d gives there, or write a new one here.'), { kind: 'none' });
    // Somebody may have a repository of that very name.
    try { return await look2(stem); } catch (e) { if (e.kind !== 'none') throw e; }
    const x = await look2(stem.slice(0, -ENDING.length));
    return { ...x, wanted: true };
  }
  return look2(stem);
}
async function look2(stem) {
  if (last?.name === stem.toLowerCase()) return last;
  const t = await twin(stem);
  const how = t.tree.length ? await check({ paths: t.tree.filter((f) => !f.dir).map((f) => f.path), read: async (p) => (await textOf(t, p)) || '', known: t.known }) : { how: null, why: 'The repository is empty.' };
  return (last = { name: stem.toLowerCase(), t, how });
}

// GitHub's own list of openly licensed projects that need no building, most starred first. On 2026-12-30, 17 of its first 20 opened here; no other list measured did better without junk near its top.
const SHELF = 'https://github.com/search?q=topic%3Ano-build+language%3AHTML+license%3Amit+license%3Aapache-2.0+license%3Agpl-3.0&type=repositories&s=stars&o=desc';
const HOME = ['/', 'wikiware.me'];   // the first step of the way back, in the row at the foot
const MOST = 4;   // repositories in one app
function landing(typed = '', said = null) {
  document.title = 'wikiware.me: open source for everyone'; foot([]);
  const words = el('p', { id: 'said', role: 'status' }, ...(said || [])), go = el('button', { className: 'go' }, 'Go'), rows = el('div', { className: 'rows' }), seat = el('div', { className: 'seat', hidden: true });
  const say = (...what) => { words.replaceChildren(...what); };
  const more = el('button', { type: 'button', className: 'plain-link', onclick: () => { add('').focus(); draw(); } }, 'Add another repository'), line = el('span'), other = el('button', { type: 'button', className: 'plain-link', onclick: () => ai.act() });
  const fields = () => [...rows.querySelectorAll('input')], stems = () => fields().map((f) => f.value.trim()).filter(Boolean);
  function add(value) {
    const n = fields().length + 1, field = el('input', { id: `stem${n}`, value, placeholder: n === 1 ? 'ChickenMedic/world-ar-map' : 'z-zn-nh/Project-Blueprint', spellcheck: false, autocomplete: 'off', autocapitalize: 'off', inputmode: 'url', 'aria-label': n === 1 ? 'Any link from GitHub, or owner/name' : 'Another link from GitHub, or owner/name', 'aria-describedby': 'hint said' });
    field.addEventListener('input', () => { const s = isLink(field.value) && stemOf(field.value); if (s) field.value = s; say(); draw(); });
    // Tab takes the gray example, once: with something in the bar, or after clearing it, Tab moves on as everywhere.
    let offered = false;
    field.addEventListener('keydown', (e) => { if (e.key !== 'Tab' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || offered || field.value) return; offered = true; e.preventDefault(); field.value = field.placeholder; draw(); });
    const row = el('div', { className: 'bar' }, el('label', { for: field.id }, 'github.com/'), field, n === 1 ? null : el('button', { type: 'button', className: 'less', 'aria-label': 'Take this one out', onclick: () => { row.remove(); draw(); fields()[0].focus(); } }, '\u00d7'));
    rows.append(row); return field;
  }
  /** The bar alone, until something is typed. Then what else can be done: another repository, and whose AI does the work. */
  function draw() {
    const one = fields().length === 1, some = stems().length > 0;
    if (one) fields()[0].parentElement.append(go); else form.append(go);
    form.classList.toggle('many', !one);
    under.hidden = !some && one; hint.hidden = !under.hidden; more.hidden = fields().length >= MOST;
    line.textContent = ai.line.text; other.textContent = ai.line.button; other.disabled = !!ai.line.busy;
  }
  const hint = el('p', { id: 'hint' }, 'paste any link from ', away(SHELF, { className: 'quiet' }, 'github'), ' | ', el('a', { href: '/sitemap', className: 'quiet' }, 'sitemap'));
  const under = el('div', { className: 'under' }, more, el('p', {}, line, ' ', other)), form = el('form', {}, rows);
  const ai = ownAI({ takes: 'stems', changed: () => draw(), problem: (x) => say(x), luggage: () => ({ stems: stems() }) });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!fields().some((f) => f.value.trim())) { fields()[0].value = fields()[0].placeholder; draw(); }   // Go alone opens the example
    const asked = [...new Map(stems().map((s) => [stemOf(s).toLowerCase(), stemOf(s)])).values()], mine = turn;
    if (!asked.length || asked.includes('')) { say(stems().some((s) => isLink(s) && !stemOf(s)) ? 'That link doesn\u2019t lead to a repository. Open the software\u2019s own page on GitHub and paste its link.' : 'Paste any link from GitHub that leads to a piece of software, such as github.com/ChickenMedic/world-ar-map.'); return; }
    go.disabled = more.disabled = true; say('Checking whether it can run here');
    const free = () => { if (mine === turn) go.disabled = more.disabled = false; };
    const ones = [];
    for (const stem of asked) {
      const no = await look(stem).then((x) => { ones.push(x); return x.how.how ? null : refusal(x); }, (x) => trouble(x, stem));
      if (mine !== turn) return;
      if (no) { say(...no); return free(); }
    }
    if (ones.length === 1) {
      const { t, how } = ones[0], twin = open(t) || t.files;
      if (twin) { visit(`/${t.stem}`); draft({ t, how }).catch(() => {}); } else { started = t.stem; visit(`/${t.stem}${ENDING}`); }
      return;
    }
    try {
      const stem = await write(ones, seat, (x) => { if (mine === turn) say(x); });
      if (mine !== turn) return;
      visit(`/${stem}`); draft({ t: written(stem), how: { how: 'page', page: 'index.html' } }).catch(() => {});
    } catch (x) { if (mine === turn) { say(x.message); free(); } }
  });
  const brought = ai.brought?.stems || [];
  add(typed || brought[0] || ''); brought.slice(1).forEach(add);
  view.replaceChildren(el('main', { id: 'landing' }, el('h1', {}, motto()), form, hint, under, words, seat));
  draw();
  if (matchMedia('(pointer: fine)').matches) fields()[0].focus();
  leave = () => ai.close();
}
let started = '';   // Go was pressed for it, so its app is written without another question
const github = (stem) => away(`https://github.com/${stem}`, {}, 'Open it on GitHub');
const refusal = ({ t, how }) => [`${t.stem} can\u2019t run on wikiware.me. ${how.why} `, github(t.stem)];
const trouble = (e, stem) => (e.refused ? refusal({ t: { stem }, how: e.refused }) : e.kind ? [`${e.message} `, ...(e.kind === 'none' ? [] : [github(stem)])] : (console.error(e), [`Something went wrong here with ${stem}. `, github(stem)]));

async function show() {
  const mine = ++turn;
  leave?.(); leave = null;
  const path = location.pathname.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  if (path.length === 1 && path[0].toLowerCase() === 'wiki') { document.title = 'The constitution of wikiware.me'; foot([HOME]); const { siteWiki } = await import('./wiki.js'); if (mine === turn) await siteWiki(view, () => mine === turn); return; }
  if (path.length === 1 && path[0].toLowerCase() === 'sitemap') { document.title = 'Sitemap: wikiware.me'; foot([HOME]); const { sitemap } = await import('./sitemap.js'); if (mine === turn) await sitemap(view, () => mine === turn); return; }
  if (/^https?:$|^(www\.)?github\.com$/i.test(path[0])) { const s = stemOf(path.join('/')); history.replaceState(null, '', s ? `/${s}` : '/'); return s ? show() : landing(); }   // a whole link after our own name
  const stem = path.length >= 2 ? stemOf(path.slice(0, 2).join('/')) : '';
  if (!stem) { if (path.length) history.replaceState(null, '', '/'); return landing(); }
  if (last?.name !== stem.toLowerCase()) view.replaceChildren(el('main', { className: 'wait', role: 'status' }, `Looking at ${stem}`));
  try {
    const { t, how, wanted } = await look(stem);
    if (mine !== turn) return;
    if (!how.how) return landing(t.stem, refusal({ t, how }));
    if (!t.files && !open(t)) {
      if (!wanted || path.slice(0, 2).join('/') !== `${t.stem}${ENDING}`) { history.replaceState(null, '', `/${t.stem}${ENDING}`); return show(); }
      foot([HOME]); leave = offer(view, t, how, visit, started === t.stem); started = ''; return;
    }
    if (wanted) { history.replaceState(null, '', `/${t.stem}`); return show(); }   // openly licensed: the twin itself
    active(t.from || [t.stem]);
    const [part, ...rest] = path.slice(2);
    if (t.stem !== path.slice(0, 2).join('/')) history.replaceState(null, '', `/${[t.stem, ...path.slice(2).map(encodeURIComponent)].join('/')}${location.search}${location.hash}`);
    document.title = `${part === 'ware' || part === 'wiki' ? `${part} \u00b7 ` : ''}${t.stem}: wikiware`;
    if (part === 'ware') {
      if (how.how === 'live') { view.replaceChildren(el('main', { className: 'wait' }, 'Opening ', link(how.at, new URL(how.at).hostname))); location.replace(how.at); return; }
      const { ware } = await import('./ware.js'); if (mine !== turn) return;
      noFoot();
      const end = await ware(view, t, how); if (mine === turn) leave = end; else end();
    } else if (part === 'wiki') { foot([HOME, [`/${t.stem}`, t.stem]], `/${t.stem}/wiki`); const { wiki } = await import('./wiki.js'); if (mine === turn) await wiki(view, t, how, () => mine === turn); }
    else { foot(rest.length ? [HOME, [`/${t.stem}`, t.stem]] : [HOME], `/${t.stem}/wiki`); const { repo } = await import('./repo.js'); if (mine === turn) await repo(view, t, how, part === 'tree' || part === 'blob' ? { kind: part, path: rest.join('/') } : { kind: 'tree', path: '' }, () => mine === turn); }
  } catch (e) { if (mine !== turn) return; if (e.refused) remember(stem, e.refused); landing(stem, trouble(e, stem)); }
}
/** What a build showed is as good as what the check says, so the next visit gets the answer at once. Unless another try may help. */
function remember(stem, { again, ...how }) { if (!again && last?.name === stem.toLowerCase()) last.how = { how: null, ...how }; }
addEventListener('refused', ({ detail: { stem, ...how } }) => { turn += 1; leave?.(); leave = null; remember(stem, how); landing(stem, refusal({ t: { stem }, how })); });
function visit(to) { if (to !== location.pathname + location.search) history.pushState(null, '', to); scrollTo(0, 0); show(); }
addEventListener('go', (e) => visit(e.detail));
let was = location.pathname + location.search;
addEventListener('popstate', () => { const now = location.pathname + location.search; if (now !== was) { was = now; show(); } });
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.origin !== location.origin) return;
  if (a.getAttribute('href').startsWith('#')) return;
  e.preventDefault(); visit(a.pathname + a.search); was = location.pathname + location.search;
});
show();
visited('wikiware-me', ['wikiware.me', 'www.wikiware.me', 'wikiware-me.web.app']);
