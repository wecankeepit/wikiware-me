// Makes the site: node wikiware-me/build.mjs <work folder> <output folder> [folder of the mirrors' state, usually mirror/]
// The output is what Firebase Hosting serves. It holds no repository's code: a visitor's browser gets that from GitHub. Of the repositories in apps.json it holds
// facts (twins: names of files, newest commits), and for the prepared ones the patches on top of the maker's code. Clones are read; none of their scripts run.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { make, makeServer } from './kit/build/make.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [work, out, state = join(here, 'mirror')] = process.argv.slice(2).map((p) => resolve(p));
const sh = (cmd, args, cwd = work) => execFileSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] });
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
mkdirSync(work, { recursive: true });
rmSync(out, { recursive: true, force: true });
cpSync(join(here, 'site'), out, { recursive: true });
const o = join(out, '_');
for (const d of ['vendor', 'apps', 'twins', 'wiki', 'js/wikiware', 'run/chickenmedic-world-ar-map']) mkdirSync(join(o, d), { recursive: true });

const PACKAGES = ['esbuild@0.25.0', 'sucrase@3.35.0', 'world-countries@5.1.0', 'three-conic-polygon-geometry@2.1.2', 'topojson-client@3.1.0', 'three@0.170.0', 'diff@8.0.2', 'marked@18.4.5', 'highlight.js@11.13.0', '@primer/octicons@19.44.0'];
if (PACKAGES.some((p) => !existsSync(join(work, 'node_modules', p.slice(0, p.lastIndexOf('@')))))) {
  writeFileSync(join(work, 'package.json'), '{"private":true}');
  sh('npm', ['i', '--ignore-scripts', '--no-audit', '--no-fund', ...PACKAGES]);
}
const need = createRequire(join(work, 'x.js'));
const { buildSync } = need('esbuild');
const bundle = (code, to, more = {}) => buildSync({ stdin: { contents: code, resolveDir: work }, bundle: true, minify: true, format: 'iife', outfile: join(o, to), logLevel: 'error', ...more });
const esm = { format: 'esm' };

bundle("import { transform } from 'sucrase'; globalThis.Sucrase = { transform };", 'run/kit/sucrase.js');
bundle("export { createTwoFilesPatch, parsePatch, applyPatch } from 'diff';", 'vendor/diff.js', esm);
bundle("export { marked } from 'marked';", 'vendor/marked.js', esm);
bundle("export { default } from 'highlight.js/lib/common';", 'vendor/highlight.js', esm);
// The builder in the visitor's browser, for apps that have to be built from their source first
const kit = join(work, 'kit-build'), held = join(here, 'kit/build/package-lock.json');
if (!existsSync(join(kit, 'package-lock.json')) || readFileSync(join(kit, 'package-lock.json'), 'utf8') !== readFileSync(held, 'utf8')) {
  mkdirSync(kit, { recursive: true }); for (const f of ['package.json', 'package-lock.json']) cpSync(join(here, 'kit/build', f), join(kit, f));
  sh('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], kit);
}
await make(kit, join(o, 'run/build/kit')); await makeServer(kit, join(o, 'run/serve/kit'));
const account = readFileSync(join(here, '../wikiware/browser/account.js'), 'utf8');
writeFileSync(join(o, 'js/wikiware/account.js'), /^export /m.test(account) ? account : `${account}\nexport { BLOOMWINNOW, accountWindow, ownAccount };\n`);
for (const f of ['box.js', 'look.js', 'pictures.js', 'tally.js', 'visited.js']) cpSync(join(here, '../wikiware/browser', f), join(o, 'js/wikiware', f));
// What the shared server tells a model about the box and about style rules, and how its JSON is read. Here the browser does both.
const turn = readFileSync(join(here, '../wikiware/server/turn.js'), 'utf8'), words = (name) => new RegExp(`^const ${name} = (\`[\\s\\S]*?\`);`, 'm').exec(turn)[0];
writeFileSync(join(o, 'js/wikiware/words.js'), `const FILES = 0;\n${words('CSS')}\n${words('THE_BOX')}\nexport { CSS, THE_BOX };\n`);
writeFileSync(join(o, 'js/wikiware/json.js'), readFileSync(join(here, '../wikiware/server/json.js'), 'utf8').replace(/module\.exports = \{([^}]*)\}/, 'export {$1}'));
// The question marks of a story, which here is an app's.
writeFileSync(join(o, 'js/wikiware/story.js'), `${readFileSync(join(here, '../wikiware/browser/story.js'), 'utf8').replaceAll('this site came', 'this app came')}\nexport { storyMarks, storyPanel };\n`);
// The three-color mark is the box's own.
const letters = /const LETTERS = (['`])(.*?)\1/s.exec(readFileSync(join(here, '../wikiware/browser/box.js'), 'utf8'))[2];
const brand = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 150"><rect width="540" height="150" rx="12"/>${letters}</svg>`;
writeFileSync(join(o, 'wikiware.svg'), brand);
writeFileSync(join(o, 'icon.svg'), brand.replace('0 0 540 150', '0 0 150 150').replace('width="540"', 'width="150"'));
const icons = json(join(dirname(need.resolve('@primer/octicons/package.json')), 'build/data.json'));
const used = [...new Set(['repo.js', 'wiki.js', 'main.js'].flatMap((f) => [...readFileSync(join(here, 'site/_/js', f), 'utf8').matchAll(/(?:icon|item|tab|act)\(([^()]*)/g)].flatMap((m) => [...m[1].matchAll(/'([a-z][a-z-]*)'/g)].map((x) => x[1]))))].filter((n) => icons[n]);
for (const n of ['file-directory-fill', 'file']) if (!used.includes(n)) used.push(n);
writeFileSync(join(o, 'js/icons.js'), `// From GitHub's Octicons, MIT, https://github.com/primer/octicons\nexport const ICONS = ${JSON.stringify(Object.fromEntries(used.map((n) => [n, [...JSON.stringify(icons[n].heights['16']).matchAll(/ d=\\"([^\\]+)\\"|"d":"([^"]+)"/g)].map((m) => m[1] || m[2]).filter((d, i, all) => all.indexOf(d) === i)])))};\n`);

// ---- What was prepared by hand
const apps = json(join(here, 'apps.json'));
writeFileSync(join(o, 'apps.json'), JSON.stringify(apps));
for (const f of ['_every', '_site', ...Object.keys(apps).map((s) => s.replace('/', '--'))]) if (existsSync(join(here, 'wiki', `${f}.md`))) cpSync(join(here, 'wiki', `${f}.md`), join(o, 'wiki', `${f}.md`));
for (const r of json(join(here, 'repos.json'))) {
  // The commit that the copy stands on, and the upkeep run's changes on top of it.
  const mirror = json(join(state, r.id, 'mirror.json')), clone = join(work, r.id);
  if (!existsSync(clone)) sh('git', ['clone', '-q', `https://github.com/${r.repo}`, clone]);
  sh('git', ['checkout', '-q', mirror.commit], clone);
  for (const [f, from] of r.repairs || []) if (readFileSync(join(clone, f), 'utf8').split(from).length !== 2) throw new Error(`${r.repo}: a repair of ${f} no longer fits`);
  const { copy, id, ...told } = r;
  writeFileSync(join(o, 'apps', `${id}.json`), JSON.stringify({ ...told, commit: mirror.commit, log: mirror.log, series: mirror.series.map(({ file, ...c }) => ({ ...c, patch: readFileSync(join(state, id, file), 'utf8') })) }));
  for (const [from, name] of copy || []) cpSync(join(clone, from), join(o, 'run', id, name));
}
// What the globe takes from npm, with three.js taken from the runtime that the repository carries under a license that lets it be passed on.
bundle("import * as conic from 'three-conic-polygon-geometry'; import * as topojson from 'topojson-client'; globalThis.VENDOR = { conic, topojson };", 'run/chickenmedic-world-ar-map/vendor.js', { alias: { three: join(here, 'kit/three-of-the-page.cjs') } });
const countries = need('world-countries').map((c) => ({ id: c.ccn3,
  names: [...new Set([c.name.common, c.name.official, ...c.altSpellings].map((n) => n.toLowerCase()))], name: { common: c.name.common }, capital: c.capital, currencies: c.currencies,
  languages: c.languages, region: c.region, subregion: c.subregion, latlng: c.latlng }));
writeFileSync(join(o, 'run/chickenmedic-world-ar-map/countries.js'), `// From github.com/mledoze/countries, Open Database License 1.0\nglobalThis.COUNTRIES=${JSON.stringify(countries)};`);

// ---- Twins: what GitHub's page shows of these repositories, so that it is there when a visitor's 60 questions are used up
const KIND = { ts: 'TypeScript', tsx: 'TypeScript', mts: 'TypeScript', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', html: 'HTML', htm: 'HTML', css: 'CSS', scss: 'SCSS', py: 'Python', sh: 'Shell', vue: 'Vue', svelte: 'Svelte', java: 'Java', rs: 'Rust', go: 'Go', c: 'C', h: 'C', cpp: 'C++', cs: 'C#', rb: 'Ruby', php: 'PHP', swift: 'Swift', kt: 'Kotlin', dart: 'Dart' };
const LICENCE = [[/CC0 1\.0 Universal/, 'CC0-1.0', 'CC0 1.0 Universal'], [/MIT License|Permission is hereby granted, free of charge/, 'MIT', 'MIT License'], [/Apache License/, 'Apache-2.0', 'Apache License 2.0'], [/GNU AFFERO/i, 'AGPL-3.0', 'GNU Affero General Public License v3.0'], [/GNU GENERAL PUBLIC LICENSE/i, 'GPL-3.0', 'GNU General Public License v3.0'], [/Redistribution and use in source and binary forms/, 'BSD', 'BSD License'], [/Mozilla Public License/, 'MPL-2.0', 'Mozilla Public License 2.0']];
const listed = join(here, '../public.json');   // only in the private repository; the facts are taken without it too
const cards = Object.fromEntries((existsSync(listed) ? json(listed).projects : []).filter((p) => p.twin?.url).map((p) => [p.twin.url.split('github.com/')[1].toLowerCase(), p]));
const asOf = process.env.WIKIWARE_DAY || new Date().toISOString().slice(0, 10);
for (const [low, what] of process.env.TWINS === 'no' ? [] : Object.entries(apps)) {
  const card = cards[low], full = card ? card.twin.url.split('github.com/')[1] : what.repo || json(join(here, 'repos.json')).find((r) => r.id === what.id)?.repo || low, bare = join(work, 'twins', low.replace('/', '--'));
  if (existsSync(bare)) sh('git', ['fetch', '-q', '--prune', 'origin', '+refs/heads/*:refs/heads/*', '+refs/tags/*:refs/tags/*'], bare);
  else sh('git', ['clone', '-q', '--bare', `https://github.com/${full}`, bare]);
  const git = (...a) => sh('git', a, bare), branch = git('symbolic-ref', '--short', 'HEAD').trim(), sha = git('rev-parse', 'HEAD').trim(), log = {}, tree = [], dirs = new Set();
  for (const line of git('ls-tree', '-r', '-l', '-z', 'HEAD').split('\0').filter(Boolean)) {
    const [, type, size, path] = /^\d+ (\w+) \w+\s+(\S+)\t([\s\S]+)$/.exec(line);
    path.split('/').slice(0, -1).reduce((at, p) => { const d = at ? `${at}/${p}` : p; if (!dirs.has(d)) { dirs.add(d); tree.push({ path: d, dir: true }); } return d; }, '');
    tree.push({ path, dir: false, size: Number(size) || 0, ...(type === 'commit' ? { link: true } : {}) });
  }
  // The newest commit that touched each file, and each folder. On GitHub, wecankeepit's commits show its account's name.
  const owner = full.split('/')[0], who = (n) => (card ? owner : n);
  let c = null;
  for (const line of git('log', '-m', '--first-parent', '--name-only', '-z', '--format=%x01%H%x02%an%x02%aI%x02%s').split(/\0|\n/)) {
    if (line.startsWith('\x01')) { const [h, , at, s] = line.slice(1).split('\x02'); c = { sha: h.slice(0, 7), what: s.slice(0, 120), at }; continue; }
    for (let p = line; p && c; p = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') if (!log[p]) log[p] = c;
  }
  const there = new Set(tree.map((f) => f.path)); for (const p of Object.keys(log)) if (!there.has(p)) delete log[p];
  const [by, at, s] = git('log', '-1', '--format=%an%x02%aI%x02%s').trim().split('\x02'), languages = {};
  for (const f of tree) { const k = !f.dir && !/(^|\/)(node_modules|vendor|external|dist)\/|\.min\./.test(f.path) && KIND[extname(f.path).slice(1).toLowerCase()]; if (k) languages[k] = (languages[k] || 0) + f.size; }
  const licence = tree.find((f) => /^(licen[cs]e|copying)(\.\w+)?$/i.test(f.path)), text = licence ? git('show', `HEAD:${licence.path}`) : '', l = LICENCE.find(([rule]) => rule.test(text));
  const people = [...new Set(git('log', '--format=%an').trim().split('\n').map(who))].filter((p) => p === owner || card);
  writeFileSync(join(o, 'twins', `${low.replace('/', '--')}.json`), JSON.stringify({ sha, asOf, tree, log, commits: Number(git('rev-list', '--count', 'HEAD')), last: { sha, by: card ? owner : by === owner ? by : owner, what: s, at },
    meta: { full, about: card?.site?.tagline || what.motto || '', home: card?.site?.try_url || what.at || '', branch, licence: l ? { id: l[1], name: l[2] } : licence ? { id: 'NOASSERTION', name: 'Other' } : null, topics: [] },
    more: { languages, people: people.length ? people : [owner], peopleCount: people.length || 1, branches: git('for-each-ref', '--format=x', 'refs/heads').trim().split('\n').length, tags: git('tag').split('\n').filter(Boolean).length } }));
}
cpSync(join(here, 'firebase.json'), join(out, '../firebase.json')); cpSync(join(here, 'firestore.rules'), join(out, '../firestore.rules'));
// Everything here is public, under wecankeepit's name alone.
const names = join(here, '../release/names.txt');   // only in the private repository
if (existsSync(names)) {
  const words = readFileSync(names, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !/^[#=]/.test(l)), named = execFileSync('sh', ['-c', 'out="$1"; shift; grep -rilE "$0" "$out" || true', words.join('|'), out], { encoding: 'utf8' });
  if (words.length && named.trim()) throw new Error(`A name that stays private is in ${named}`);
}
console.log(`built ${out}: ${Object.keys(apps).length} known, ${used.length} icons, ${Math.round(Number(sh('du', ['-sk', out]).split('\t')[0]))} KB`);
