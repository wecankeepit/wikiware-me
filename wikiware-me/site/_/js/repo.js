/** repo.js: a repository's page, as near to GitHub's as can be, with the wikiware badge where GitHub writes "Public". What GitHub keeps for its members (stars, issues, forks) leads there. */
import { crossed, el, icon, link, away, brand, ago } from './dom.js';
import { render } from './md.js';
import { pointer } from './pointer.js';
import { more, rawOf, textOf } from './twin.js';

const COLORS = { TypeScript: '#3178c6', JavaScript: '#f1e05a', HTML: '#e34c26', CSS: '#663399', SCSS: '#c6538c', Python: '#3572A5', Shell: '#89e051', Vue: '#41b883', Svelte: '#ff3e00', Java: '#b07219', Rust: '#dea584', Go: '#00ADD8', C: '#555555', 'C++': '#f34b7d', 'C#': '#178600', Ruby: '#701516', PHP: '#4F5D95', Swift: '#F05138', Kotlin: '#A97BFF', Dart: '#00B4AB', 'Jupyter Notebook': '#DA5B0B', Makefile: '#427819', Dockerfile: '#384d54' };
const CONTACT = 'ionoff.com@proton.me';
const many = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n ?? 0));
const enc = (path) => path.split('/').map(encodeURIComponent).join('/');
const day = (at) => new Date(at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
const time = (at) => el('time', { datetime: at, title: day(at) }, ago(at));
const PICTURE = /\.(png|jpe?g|gif|webp|svg|ico|avif)$/i, BINARY = /\.(zip|gz|tgz|pdf|mp[34]|mov|webm|wav|ogg|woff2?|ttf|otf|eot|exe|dll|so|dylib|class|jar|pyc|bin|dat|db|sqlite|psd|glb|wasm|docx?|xlsx?|pptx?)$/i;

export function drawPatch(patch, title) {
  const pre = el('pre');
  if (title) pre.append(el('span', { className: 'at' }, title));
  for (const l of patch.split('\n')) if (l && !/^(diff |index |--- )/.test(l)) pre.append(el('span', { className: /^(\+\+\+|@@)/.test(l) ? 'at' : l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : 'same' }, l.replace(/^\+\+\+ b\//, '')));
  return pre;
}
/** The top that the repository's page and nothing else has: whose it is, and GitHub's row of tabs. */
function top(t) {
  const [owner, name] = t.stem.split('/'), at = `https://github.com/${t.from?.[0] || t.stem}`, tab = (to, i, text, n) => away(`${at}/${to}`, { className: 'tab' }, icon(i), text, n ? el('span', { className: 'count' }, many(n)) : null);
  return el('header', { id: 'top' },
    el('div', { className: 'crumbs' }, el('a', { href: '/', 'aria-label': 'wikiware.me', className: 'home' }, brand(26)), el('nav', { 'aria-label': 'Repository' }, t.from ? el('span', {}, owner) : away(`https://github.com/${owner}`, {}, owner), el('span', {}, '/'), link(`/${t.stem}`, el('b', {}, name))),
      t.from?.length > 1 ? menu([el('span', { className: 'wide' }, 'Originals on '), 'GitHub'], '', ...t.from.map((x) => away(`https://github.com/${x}`, {}, icon('link-external'), x))) : away(at, { className: 'btn' }, el('span', { className: 'wide' }, t.from ? 'What inspired it, on ' : 'Original on '), 'GitHub', icon('link-external'))),
    el('nav', { className: 'tabs', 'aria-label': 'Repository parts' }, el('a', { href: `/${t.stem}`, className: 'tab', 'aria-current': 'page' }, icon('code'), 'Code'), ...(t.from ? [] : [tab('issues', 'issue-opened', 'Issues', t.meta.issues), tab('pulls', 'git-pull-request', 'Pull requests'),
      tab('actions', 'play', 'Actions'), tab('projects', 'table', 'Projects'), tab('security', 'shield', 'Security'), tab('pulse', 'graph', 'Insights')])));
}
/** What stands in a folder: folders first, one alone in another written as one line, as GitHub does. */
function rows(t, folder) {
  const inside = (f) => t.tree.filter((x) => x.path.startsWith(f) && x.path !== f && !x.path.slice(f.length).includes('/'));
  return inside(folder).map((x) => {
    let path = x.path;
    if (x.dir) for (let next = inside(`${path}/`); next.length === 1 && next[0].dir; next = inside(`${path}/`)) path = next[0].path;
    return { ...x, path, name: path.slice(folder.length) };
  }).sort((a, b) => (b.dir || b.link || 0) - (a.dir || a.link || 0) || (a.path < b.path ? -1 : 1));
}
function table(t, folder) {
  const log = t.log || {}, newest = folder ? log[folder.slice(0, -1)] || t.last : t.last, up = folder.split('/').slice(0, -2).join('/');
  const face = newest && !t.from && el('img', { src: `https://avatars.githubusercontent.com/${encodeURIComponent(t.last.by)}?s=40`, alt: '', width: '20', height: '20', className: 'face' });
  if (face) face.onerror = () => face.remove();
  return el('table', { className: 'files' }, el('caption', { className: 'sr' }, 'Folders and files'), el('colgroup', {}, el('col', { className: 'c1' }), el('col', { className: 'c2' }), el('col', { className: 'c3' })),
    el('thead', {}, el('tr', {}, el('td', { colspan: '3' }, el('div', { className: 'newest' }, face, el('b', {}, newest?.by || t.last?.by || ''), el('span', { className: 'what' }, newest?.what || ''),
      newest ? el('span', { className: 'when' }, el('code', {}, (newest.sha || '').slice(0, 7)), ' \u00b7 ', time(newest.at)) : null,
      folder || t.from ? null : away(`https://github.com/${t.stem}/commits`, { className: 'commits' }, icon('history'), el('b', {}, `${(t.commits || 0).toLocaleString('en-US')} Commit${t.commits === 1 ? '' : 's'}`)))))),
    el('tbody', {}, folder ? el('tr', {}, el('td', { colspan: '3' }, link(`/${t.stem}${up ? `/tree/${enc(t.meta.branch)}/${enc(up)}` : ''}`, icon('file-directory-fill', 'dir'), '..'))) : null,
      ...rows(t, folder).map((f) => {
        const c = log[f.path], to = `/${t.stem}/${f.dir ? 'tree' : 'blob'}/${enc(t.meta.branch)}/${enc(f.path)}`, cut = f.name.lastIndexOf('/') + 1;
        return el('tr', {}, el('td', {}, f.link ? away(`https://github.com/${t.stem}/tree/${t.meta.branch}/${f.path}`, {}, icon('file-submodule', 'dir'), f.name) : link(to, icon(f.dir ? 'file-directory-fill' : 'file', f.dir ? 'dir' : ''), cut ? el('span', { className: 'soft' }, f.name.slice(0, cut)) : null, f.name.slice(cut))),
          el('td', { className: 'what' }, c?.what || ''), el('td', { className: 'when' }, c ? time(c.at) : ''));
      })));
}
function menu(label, className, ...inside) {
  const d = el('details', { className: 'menu' }, el('summary', { className: `btn ${className}` }, ...label, icon('triangle-down')), el('div', { className: 'pop' }, ...inside));
  document.addEventListener('click', function shut(e) { if (!d.isConnected) document.removeEventListener('click', shut); else if (!d.contains(e.target)) d.open = false; });
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { d.open = false; d.firstChild.focus(); } });
  return d;
}
function tools(t, side) {
  const at = `https://github.com/${t.stem}`, all = t.tree.filter((f) => !f.dir).map((f) => f.path);
  const find = el('input', { type: 'search', placeholder: 'Go to file', 'aria-label': 'Go to file', autocomplete: 'off' }), found = el('div', { className: 'pop', hidden: true });
  find.addEventListener('input', () => {
    const q = find.value.trim().toLowerCase(), hits = q ? all.filter((p) => p.toLowerCase().includes(q)).sort((a, b) => a.length - b.length).slice(0, 10) : [];
    found.hidden = !q; found.replaceChildren(...(hits.length ? hits.map((p) => link(`/${t.stem}/blob/${enc(t.meta.branch)}/${enc(p)}`, icon('file'), p)) : [el('p', {}, 'No file with that name.')]));
  });
  find.addEventListener('keydown', (e) => { if (e.key === 'Enter') found.querySelector('a')?.click(); if (e.key === 'Escape') { find.value = ''; found.hidden = true; } });
  const address = el('input', { readOnly: true, value: `${at}.git`, 'aria-label': 'Address to clone' });
  const copy = el('button', { type: 'button', className: 'btn', onclick: async () => { address.select(); try { await navigator.clipboard.writeText(address.value); copy.textContent = 'Copied'; } catch { /* it is selected */ } } }, 'Copy');
  if (t.from) return el('div', { className: 'tools' }, el('span', { className: 'btn' }, icon('git-branch'), 'main'), el('div', { className: 'find' }, icon('search'), find, found));
  return el('div', { className: 'tools' }, away(`${at}/branches`, { className: 'btn' }, icon('git-branch'), t.meta.branch), side,
    el('div', { className: 'find' }, icon('search'), find, found), away(`${at}/new/${t.meta.branch}`, { className: 'btn wide' }, 'Add file'),
    menu([icon('code', 'wide'), 'Code'], 'green', el('b', {}, 'Clone'), el('div', { className: 'clone' }, address, copy), away(`${at}/archive/refs/heads/${t.meta.branch}.zip`, {}, icon('file-zip'), 'Download ZIP from GitHub')));
}
function about(t, facts) {
  const m = t.meta, at = `https://github.com/${t.from?.[0] || t.stem}`, files = t.tree.filter((f) => !f.dir && !f.path.includes('/')), named = (r) => files.find((f) => r.test(f.path))?.path;
  const readme = named(/^readme(\.|$)/i), licence = named(/^(licen[cs]e|copying)/i), item = (i, ...inside) => el('p', {}, icon(i), el('span', {}, ...inside));
  const home = /^https?:\/\//.test(m.home || '') ? m.home : m.home ? `https://${m.home}` : '';
  const sum = Object.values(facts.languages || {}).reduce((a, b) => a + b, 0), shares = Object.entries(facts.languages || {}).sort((a, b) => b[1] - a[1]).map(([n, b]) => [n, (100 * b) / sum]).filter(([, p]) => p >= 0.1);
  const seen = shares.slice(0, 6), rest = shares.slice(6).reduce((a, [, p]) => a + p, 0); if (rest >= 0.1) seen.push(['Other', rest]);
  return el('aside', {},
    el('section', {}, el('h2', {}, 'About'), el('p', { className: m.about ? 'about' : 'about none' }, m.about ? crossed(m.about) : 'No description, website, or topics provided.'),
      home ? item('link', away(home, { className: 'strong' }, home.replace(/^https?:\/\/|\/$/g, ''))) : null,
      m.topics?.length ? el('p', { className: 'topics' }, ...m.topics.map((x) => away(`https://github.com/topics/${x}`, {}, x))) : null,
      readme ? item('book', link(`/${t.stem}/blob/${enc(m.branch)}/${enc(readme)}`, 'Readme')) : null,
      t.from ? item('law', 'Newly written by an AI that saw only a description of ', ...t.from.flatMap((x, i) => [i ? (i === t.from.length - 1 ? ' and ' : ', ') : '', away(`https://github.com/${x}`, {}, x)]), '. Checked for copied text: none.') : t.stem.startsWith('wecankeepit/') && !m.licence ? null : m.licence ? item('law', licence ? link(`/${t.stem}/blob/${enc(m.branch)}/${enc(licence)}`, m.licence.id && m.licence.id !== 'NOASSERTION' ? `${m.licence.id} license` : 'License of its own') : m.licence.name)
        : null,
      t.from ? null : item('pulse', away(`${at}/activity`, {}, 'Activity')), m.stars === undefined ? null : item('star', el('b', {}, many(m.stars)), m.stars === 1 ? ' star' : ' stars'), m.watching === undefined ? null : item('eye', el('b', {}, many(m.watching)), ' watching'), m.forks === undefined ? null : item('repo-forked', el('b', {}, many(m.forks)), m.forks === 1 ? ' fork' : ' forks')),
    facts.people?.length ? el('section', {}, el('h2', {}, 'Contributors', facts.peopleCount > 1 ? el('span', { className: 'count' }, String(facts.peopleCount)) : null),
      el('div', { className: 'people' }, ...facts.people.map((p) => { const face = el('img', { src: `https://avatars.githubusercontent.com/${encodeURIComponent(p)}?s=64`, alt: '', width: '32', height: '32', className: 'face' }); face.onerror = () => { face.hidden = true; }; return away(`https://github.com/${encodeURIComponent(p)}`, { title: p }, face, el('b', { className: facts.people.length > 4 ? 'sr' : '' }, p)); }))) : null,
    seen.length ? el('section', {}, el('h2', {}, 'Languages'), el('div', { className: 'shares', 'aria-hidden': 'true' }, ...seen.map(([n, p]) => { const s = el('span'); s.style.cssText = `width:${p}%;background:${COLORS[n] || '#8b949e'}`; return s; })),
      el('ul', { className: 'langs' }, ...seen.map(([n, p]) => { const dot = el('i'); dot.style.background = COLORS[n] || '#8b949e'; return el('li', {}, dot, el('b', {}, n), ` ${p.toFixed(1)}%`); }))) : null,
    el('section', {}, el('h2', {}, 'wikiware'), item('pencil', link(`/${t.stem}/ware`, 'Open the app and change it')), item('book', link(`/${t.stem}/wiki`, 'What guides its upkeep')),
      el('p', { className: 'fine' }, t.from ? 'Written by AI and kept in this browser. Is what it was written after yours, and you\u2019d rather not have this here? Put an empty file named .nowikiware in it, or write to ' : `As on GitHub ${t.asOf ? `on ${day(t.asOf)}` : 'now'}. Is this yours, and you\u2019d rather not have it here? Put an empty file named .nowikiware in it, or write to `, el('a', { href: `mailto:${CONTACT}?subject=${encodeURIComponent(`Leave out ${t.stem}`)}` }, CONTACT), '.')));
}
const path = (t, p) => { const parts = p.split('/').filter(Boolean); return el('nav', { className: 'path', 'aria-label': 'Path' }, link(`/${t.stem}`, el('b', {}, t.stem.split('/')[1])), ...parts.flatMap((x, i) => [' / ', i === parts.length - 1 ? el('span', {}, x) : link(`/${t.stem}/tree/${enc(t.meta.branch)}/${enc(parts.slice(0, i + 1).join('/'))}`, x)])); };
const where = (t, p) => ({ stem: t.stem, branch: enc(t.meta.branch), raw: rawOf(t), path: p });

async function file(t, p) {
  const f = t.tree.find((x) => x.path === p), size = f.size < 1024 ? `${f.size} Bytes` : f.size < 1048576 ? `${(f.size / 1024).toFixed(1)} KB` : `${(f.size / 1048576).toFixed(1)} MB`, raw = rawOf(t) + enc(p);
  const box = (info, ...inside) => el('section', { className: 'panel' }, el('div', { className: 'bar2' }, el('span', { className: 'soft' }, info), t.files ? null : away(raw, { className: 'btn' }, 'Raw')), ...inside);
  if (PICTURE.test(p)) return box(size, el('div', { className: 'picture' }, el('img', { src: raw, alt: p.split('/').pop() })));
  if (BINARY.test(p) || f.size > 1_500_000) return box(size, el('p', { className: 'picture' }, away(raw, {}, 'View raw')));
  const text = await textOf(t, p);
  if (text === undefined) return box(size, el('p', { className: 'picture' }, 'GitHub gave no answer for this file.'));
  if (/\.(md|markdown)$/i.test(p)) return box(size, el('div', { className: 'pad' }, render(text, where(t, p))));
  const lines = text.replace(/\n$/, '').split('\n'), code = el('code');
  const { default: hljs } = await import('../vendor/highlight.js'), kind = { mjs: 'js', cjs: 'js', tsx: 'ts', jsx: 'js', htm: 'xml', html: 'xml', vue: 'xml', svg: 'xml' }[p.split('.').pop().toLowerCase()] || p.split('.').pop().toLowerCase();
  // highlight.js escapes the text and adds only its own spans.
  if (text.length < 300_000 && hljs.getLanguage(kind)) code.innerHTML = hljs.highlight(lines.join('\n'), { language: kind, ignoreIllegals: true }).value; else code.textContent = lines.join('\n');
  return box(`${lines.length} line${lines.length === 1 ? '' : 's'} \u00b7 ${size}`, el('div', { className: 'code' }, el('pre', { className: 'numbers', 'aria-hidden': 'true' }, lines.map((_, i) => i + 1).join('\n')), el('pre', { tabindex: '0' }, code)));
}

/** `on`: { kind, path }, the path with the branch's name in front. */
export async function repo(view, t, how, on, still) {
  const p = on.path === t.meta.branch ? '' : on.path.startsWith(`${t.meta.branch}/`) ? on.path.slice(t.meta.branch.length + 1).replace(/\/$/, '') : on.path && null;
  const here = p && t.tree.find((x) => x.path === p), missing = p === null || (p && !here), [, name] = t.stem.split('/'), at = `https://github.com/${t.stem}`;
  const badge = el('a', { href: `/${t.stem}/ware`, className: 'badge', title: 'Open the app and change it', 'aria-label': 'wikiware: open the app and change it' }, brand(22)), main = el('div', { className: 'content' });
  const act = (to, i, text, n) => away(to, { className: 'btn' }, icon(i), text, n === undefined ? null : el('span', { className: 'count' }, many(n)));
  const face = el('img', { src: `https://avatars.githubusercontent.com/${encodeURIComponent(t.stem.split('/')[0])}?s=48`, hidden: !!t.from, alt: '', width: '24', height: '24', className: 'face' }); face.onerror = () => face.remove();
  const branches = el('span', { className: 'soft counts' });
  if (missing) main.append(el('p', { className: 'panel pad' }, 'There is no such file or folder on this branch. ', link(`/${t.stem}`, 'Back to the repository')));
  else if (here && !here.dir) { main.append(path(t, p), await file(t, p)); if (!still()) return; }
  else {
    const folder = p ? `${p}/` : '';
    main.append(p ? path(t, p) : tools(t, branches), table(t, folder));
    const readme = t.tree.find((f) => !f.dir && f.path.startsWith(folder) && /^readme(\.(md|markdown|txt|rst))?$/i.test(f.path.slice(folder.length)));
    if (readme) {
      const seat = el('div', { className: 'pad' }, 'Fetching it from GitHub'); main.append(el('section', { className: 'panel' }, el('div', { className: 'bar2' }, el('b', {}, icon('book'), readme.path.slice(folder.length).replace(/\.\w+$/, '').toUpperCase())), seat));
      textOf(t, readme.path).then((x) => seat.replaceChildren(x === undefined ? 'GitHub gave no answer for this file.' : /\.(txt|rst)$|readme$/i.test(readme.path) ? el('pre', { className: 'plain' }, x) : render(x, where(t, readme.path))));
    }
  }
  const layout = el('div', { className: p || missing ? 'layout one' : 'layout' }, main);
  view.replaceChildren(top(t), el('main', { id: 'repo' }, el('div', { className: 'title' }, face, el('h1', {}, link(`/${t.stem}`, name), el('span', { className: 'slash', 'aria-hidden': 'true' }, '/')), el('div', { className: 'open' }, badge, !on.path && how?.how ? pointer(badge.getAttribute('href')) : null), t.from ? null : el('div', { className: 'acts' }, act(`${at}/subscription`, 'eye', 'Watch', t.meta.watching), act(`${at}/fork`, 'repo-forked', 'Fork', t.meta.forks), act(at, 'star', 'Star', t.meta.stars))),
    t.meta.fork ? el('p', { className: 'soft from' }, 'forked from ', away(`https://github.com/${t.meta.fork}`, {}, t.meta.fork)) : null, t.meta.archived ? el('p', { className: 'panel pad' }, 'Its maker has archived this repository. It is read-only on GitHub.') : null, layout));
  if (p || missing) return;
  const draw = (facts) => { const a = about(t, facts); layout.querySelector('aside')?.remove(); layout.append(a); if (facts.branches !== undefined) branches.replaceChildren(icon('git-branch'), el('b', {}, String(facts.branches)), ` Branch${facts.branches === 1 ? '' : 'es'}`, icon('tag'), el('b', {}, String(facts.tags ?? 0)), ` Tag${facts.tags === 1 ? '' : 's'}`); };
  draw(t.more || {}); more(t).then((facts) => { if (still()) draw(facts); });
}
