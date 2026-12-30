/**
 * wiki.js: wikiware.me/<owner>/<repo>/wiki, laid out like an encyclopedia's article: the constitution that the upkeep run (wikipr) works from, its talk, its history,
 * and a way to propose another wording. No line is locked (Limits that nobody may lift are in the site's code). Until edits can be backed by an account that pays for upkeep, they wait as proposals.
 */
import { el, link, away, brand, crossed, motto } from './dom.js';
import { render } from './md.js';
import { drawPatch } from './repo.js';
import { propose } from './store.js';
import { draft, draftOf, drafting } from './drafts.js';

const get = (path, as) => fetch(path).then((r) => (r.ok && !/html/.test(r.headers.get('content-type')) ? r[as]() : null), () => null);
const go = (to, text, here) => el('a', { href: to, 'aria-current': here ? 'page' : null }, text);
const tabNow = () => ['talk', 'edit', 'history'].find((x) => new URLSearchParams(location.search).get('show') === x) || 'read';
const contents = (article) => el('nav', { className: 'toc', 'aria-label': 'Contents' }, el('b', {}, 'Contents'), go('#title', '(Top)'), ...[...article.querySelectorAll('h2')].map((h) => go(`#${h.id}`, h.textContent)));
const titles = (name) => ({ read: name, edit: `Proposing an edit to ${name}`, talk: `Talk: ${name}`, history: `${name}: history` });
/** What stands around every wiki page. */
const sheet = (view, { at, tab, heading, sub, body, toc, foot }) => view.replaceChildren(el('div', { id: 'wiki' }, el('header', {}, el('a', { href: '/', 'aria-label': 'wikiware.me' }, brand(30)), el('span', {}, motto())),
  el('div', { className: 'sheet' }, toc || null, el('main', {}, el('h1', { id: 'title' }, heading),
    el('nav', { className: 'wikitabs', 'aria-label': 'Page' }, go(at, 'Article', tab !== 'talk'), go(`${at}?show=talk`, 'Talk', tab === 'talk'), el('span', {}), go(at, 'Read', tab === 'read'), go(`${at}?show=edit`, 'Edit', tab === 'edit'), go(`${at}?show=history`, 'View history', tab === 'history')),
    el('p', { className: 'fine sub' }, ...sub), body)),
  el('footer', {}, ...foot)));
function editing(app, source, at) {
  const words = el('textarea', { id: 'words', rows: '24', maxLength: 30000, spellcheck: true }), why = el('input', { id: 'why', maxLength: 1000 }), said = el('p', { role: 'status' }), send = el('button', { className: 'publish' }, 'Send the proposal');
  words.value = source;
  return [el('p', {}, 'Write what this page should say. Every line is open. For now an edit waits as a proposal, because edits backed by an account that pays for upkeep are not switched on yet.'),
    el('form', { onsubmit: async (e) => {
      e.preventDefault();
      if (words.value.trim() === source.trim()) { said.textContent = 'Nothing is different yet.'; return; }
      send.disabled = true; said.textContent = 'Sending';
      try { await propose({ app, text: words.value, why: why.value }); said.textContent = 'Sent. The next upkeep run will read it.'; } catch { send.disabled = false; said.textContent = 'It could not be sent. Your words are still here, so try again.'; }
    } }, el('label', { for: 'words' }, 'Text of the page'), words, el('label', { for: 'why' }, 'Edit summary: what you changed, and why'), why, el('p', { className: 'fine' }, 'It is kept without your name. Please leave out names and private details, of others too.'), send, link(at, 'Cancel'), said)];
}
const talking = (at) => [el('p', {}, 'For now every edit is a proposal. The upkeep run reads it without knowing who sent it, weighs it against the page as it stands, and writes its decision and the reason here, in neutral words.'),
  el('h2', {}, 'Decided'), el('p', {}, 'Nothing has been decided yet.'), el('h2', {}, 'Open'), el('p', {}, 'What waits is not shown, because it has not been checked for names and private details. ', link(`${at}?show=edit`, 'Propose an edit'))];

/** wikiware.me/wiki: the constitution of the site itself. Its proposals are kept under a name that no repository's page uses. */
export async function siteWiki(view, still) {
  const source = await get('/_/wiki/_site.md', 'text'), tab = tabNow(), at = '/wiki', body = el('div', { className: 'article' });
  if (!still()) return;
  let toc;
  if (!source) body.append(el('p', {}, 'This page could not be loaded. Try again.'));
  else if (tab === 'read') { const article = render(source, null); toc = contents(article); body.append(article); }
  else if (tab === 'edit') body.append(...editing('wikiware-me/wiki', source, at));
  else if (tab === 'talk') body.append(...talking(at));
  else body.append(el('ul', {}, el('li', {}, '29 December 2026: first version.')));
  sheet(view, { at, tab, heading: titles('wikiware.me')[tab], sub: ['The constitution of the whole site'], body, toc, foot: [link('/', 'wikiware.me')] });
}
export async function wiki(view, t, how, still) {
  const id = t.stem.toLowerCase().replace('/', '--'), [every, own, app] = await Promise.all([get('/_/wiki/_every.md', 'text'), how.how === 'recipe' ? get(`/_/wiki/${id}.md`, 'text') : null, how.how === 'recipe' ? get(`/_/apps/${how.id}.json`, 'json') : null]);
  if (!still()) return;
  const name = t.stem.split('/')[1], tab = tabNow(), at = `/${t.stem}/wiki`;
  const from = t.from || [t.stem], origin = from.map((x) => `[${x}](https://github.com/${x})`).join(' and '), had = draftOf(t.stem);
  const purpose = `${own?.trim() || (how.motto ? `Its motto: \u201c${how.motto}\u201d.` : t.from ? t.meta.about : t.meta.about ? `In its maker\u2019s words: \u201c${t.meta.about}\u201d` : 'Its maker gave no description. Until this page says more, the purpose is what the original does when it is opened.')}`;
  const written = `${t.from ? '\n\nIt was newly written from a description. None of the code, names or pictures of what inspired it may enter it.' : ''}`;
  const source = (every || '').replace(/\{\{(\w+)\}\}/g, (_, k) => ({ name, origin, draft: (had ? had.text : `## Purpose\n\n${purpose}`) + written })[k] ?? '');
  const series = app?.series || [], heading = titles(name)[tab];
  const body = el('div', { className: 'article' });
  let toc;
  if (tab === 'read') {
    const article = render(source, null), said = el('span', { role: 'status' }), write = el('button', { type: 'button', className: 'plain-link' }, 'Write the first draft with AI');
    const wait = (work) => { write.hidden = true; said.textContent = 'An AI is writing the first draft of this page.'; work.then(() => { if (still()) wiki(view, t, how, still); }, (e) => { said.textContent = `${e.message} `; write.hidden = false; }); };
    write.onclick = () => wait(draft({ t, how }));
    if (had) said.textContent = `The first five sections are a first draft by an AI${had.by ? ` (${had.by})` : ''}, kept in this browser. They are open to edits like all the rest.`;
    else { said.textContent = 'Nobody has drafted this page for this software yet. '; if (drafting(t.stem)) wait(drafting(t.stem)); }
    body.append(el('p', { className: 'notice' }, said, write)); write.hidden ||= !!had;
    const row = (k, ...v) => el('tr', {}, el('th', { scope: 'row' }, k), el('td', {}, ...v));
    const box = el('table', { className: 'infobox' }, el('caption', {}, name), el('tbody', {},
      t.meta.about ? el('tr', {}, el('td', { colspan: '2' }, crossed(t.meta.about))) : null, row(t.from ? 'Written by' : 'Maker', t.from ? 'AI, for one visitor' : away(`https://github.com/${t.stem.split('/')[0]}`, {}, t.stem.split('/')[0])), row(t.from ? 'Inspired by' : 'Original', ...from.flatMap((x, i) => [i ? ', ' : '', away(`https://github.com/${x}`, {}, t.from ? x : 'GitHub')])), t.from ? null : row('License', t.meta.licence?.name || 'None given'),
      row('Runs here', link(`/${t.stem}/ware`, 'Open the app')), row('Changes by upkeep', String(series.length)), row('Nightly upkeep', series.length ? 'Started by hand so far' : 'Not started yet')));
    body.append(box, article);
    toc = contents(article);
  } else if (tab === 'edit') body.append(...editing(t.stem, source, at));
  else if (tab === 'talk') body.append(...talking(at));
  else {
    body.append(el('h2', {}, 'This page'), el('ul', {}, el('li', {}, '29 December 2026: first version, the same for every repository.')), el('h2', {}, 'The software'));
    body.append(series.length ? el('ol', {}, ...series.map((c) => el('li', {}, c.say, el('p', { className: 'fine' }, c.why), el('details', {}, el('summary', {}, 'Read the code'), drawPatch(c.patch))))) : el('p', {}, 'Upkeep has made no change here yet.'));
    if (app?.log?.length) body.append(el('h2', {}, 'Upkeep runs'), el('ul', {}, ...app.log.map((l) => el('li', {}, l))));
  }
  sheet(view, { at, tab, heading, body, toc, sub: ['From ', link('/', 'wikiware.me'), ', the constitution of ', link(`/${t.stem}`, t.stem)],
    foot: [link(`/${t.stem}/ware`, 'Open the app'), link(`/${t.stem}`, 'Code'), link('/wiki', 'The site\u2019s own constitution'), ...from.map((x) => away(`https://github.com/${x}`, {}, t.from ? x : 'Original on GitHub'))] });
}
