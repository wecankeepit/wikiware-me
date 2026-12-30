/**
 * twin.js: what is known of a repository. The visitor's browser asks GitHub itself, so wikiware.me keeps no copy of anybody's code.
 * GitHub lets each internet address ask 60 times an hour without signing in, so answers are kept for an hour, and for the
 * repositories in /_/twins/ (openly licensed, or wecankeepit's own) the facts were gathered beforehand (twins.mjs), without their code.
 */
const API = 'https://api.github.com', RAW = 'https://raw.githubusercontent.com';
const HOUR = 3_600_000;
export class Trouble extends Error { constructor(kind, words) { super(words); this.kind = kind; } }

const recall = (key) => { try { const x = JSON.parse(localStorage.getItem(key)); return x && Date.now() - x.at < HOUR ? x.got : null; } catch { return null; } };
const store = (key, got) => {
  const put = () => localStorage.setItem(key, JSON.stringify({ at: Date.now(), got }));
  try { put(); } catch { try { for (const k of Object.keys(localStorage)) if (k.startsWith('gh:')) localStorage.removeItem(k); put(); } catch { /* asked again next time */ } }
};
/** One question to GitHub. `count` reads how many there are from its paging. */
async function ask(path, { count = false } = {}) {
  const key = `gh:${path}`, had = recall(key);
  if (had !== null) return had;
  let res;
  try { res = await fetch(API + path, { headers: { Accept: 'application/vnd.github+json' } }); } catch { throw new Trouble('offline', 'GitHub could not be reached. Try again.'); }
  if (res.status === 404 || res.status === 451) throw new Trouble('none', 'There is no public repository at that address.');
  if (res.status === 409) return count ? { n: 0, list: [] } : null;   // an empty repository
  if (res.status === 403 || res.status === 429) {
    const back = Number(res.headers.get('x-ratelimit-reset')) * 1000;
    throw new Trouble('limit', `GitHub answers each address 60 times an hour, and yours are used up${back ? ` until ${new Date(back).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}.`);
  }
  if (!res.ok) throw new Trouble('odd', 'GitHub gave no answer. Try again.');
  let got = await res.json();
  if (count) got = { n: Number(/[?&]page=(\d+)>; rel="last"/.exec(res.headers.get('link') || '')?.[1]) || got.length, list: got.slice(0, 30) };
  store(key, got);
  return got;
}
const own = (path) => fetch(path).then((r) => (r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : null), () => null);

const OWNER = '([a-z0-9][a-z0-9-]{0,38})', REPO = '([\\w.-]{1,100})', link = (host, more = '') => new RegExp(`(?:^|[^\\w.-])${host}${more}`, 'i');
/** Where GitHub's links say which repository they are about: pages, files, issues, clone addresses, raw files, downloads, published pages. */
const LINKS = [
  link('(?:www\\.|m\\.)?github\\.(?:com|dev)(?::\\d+)?[/:]+', `${OWNER}/+${REPO}`), link('(?:raw|media)\\.githubusercontent\\.com/+', `(?:media/)?${OWNER}/+${REPO}`),
  link('codeload\\.github\\.com/+', `${OWNER}/+${REPO}`), link('api\\.github\\.com/repos/+', `${OWNER}/+${REPO}`),
  link(OWNER, `\\.github\\.io(?:/+${REPO})?`),
  /(?:^|[^\w.-])(?:www\.)?wikiware\.me\/+([a-z0-9][a-z0-9-]{0,38}|[a-z0-9]+(?:\+[a-z0-9]+)+)\/+([\w.-]{1,100})/i,
];
// Addresses of GitHub itself, which nobody can have as a name.
const ITS_OWN = new Set('about account apps articles codespaces collections contact customer-stories dashboard discussions enterprise events explore features gist issues join login logout marketplace mobile new notifications organizations orgs pricing pulls readme search security sessions settings showcases site solutions sponsors stars team topics trending users watching'.split(' '));
export const isLink = (typed) => /github\.(com|dev|io)\b|githubusercontent\.com|wikiware\.me\//i.test(typed);
/** "owner/repo" out of whatever was typed or pasted: any link of GitHub's to a repository or something in it, one of ours, or the two names alone. '' if there is none. */
export function stemOf(typed) {
  const text = String(typed).trim();
  const names = /^\/*([a-z0-9][a-z0-9-]{0,38}|[a-z0-9]+(?:\+[a-z0-9]+)+)\/([\w.-]{1,100})/i.exec(text), alone = names && /^\/?$/.test(text.slice(names[0].length));
  const m = isLink(text) && !alone ? LINKS.map((l) => l.exec(text)).find(Boolean) : names;
  if (!m || ITS_OWN.has(m[1].toLowerCase())) return '';
  const repo = (m[2] && !/\.html?$/i.test(m[2]) ? m[2] : `${m[1]}.github.io`).replace(/\.+$/, '').replace(/(\.wiki)?\.git$/i, '');
  return repo ? `${m[1]}/${repo}` : '';
}
const plainMeta = (m) => ({ full: m.full_name, about: m.description, stars: m.stargazers_count, forks: m.forks_count, watching: m.subscribers_count, issues: m.open_issues_count, home: m.homepage, branch: m.default_branch,
  licence: m.license ? { id: m.license.spdx_id, name: m.license.name } : null, archived: m.archived, topics: m.topics || [], fork: m.parent?.full_name || '', pushed: m.pushed_at });

/** The letters of the whole license, however it is laid out. GitHub gives up on one that was turned into Markdown; with anything added or left out, it stays unknown here too. */
const WHOLE = [['GPL-3.0', 'GNU General Public License v3.0', /^gnugeneralpubliclicenseversion329june2007/, 27_523], ['GPL-2.0', 'GNU General Public License v2.0', /^(the)?gnugeneralpubliclicense.{0,40}version2june1991/, 14_057], ['Apache-2.0', 'Apache License 2.0', /^apachelicenseversion20january2004/, 8_291]];
export function licenceOf(text) {
  const plain = text.replace(/&\w+;|<[^>]*>/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''), long = plain.replace(/\d/g, '').length;
  const found = WHOLE.find(([, , starts, letters]) => starts.test(plain) && Math.abs(long - letters) < 60);
  return found ? { id: found[0], name: found[1] } : null;
}

let apps = null;
export const known = async (stem) => (await (apps ||= own('/_/apps.json')))?.[stem.toLowerCase()];

/** The facts needed to judge a repository: { stem, sha, meta, tree, known, first }. */
export async function twin(stem) {
  const what = await known(stem), kept = what && await own(`/_/twins/${stem.toLowerCase().replace('/', '--')}.json`);
  // What was gathered beforehand serves when GitHub doesn't answer. It also has each file's newest commit, which would take GitHub one question a file.
  try { return await fresh(stem, what, kept); } catch (e) { if (kept && e.kind !== 'none') return { ...kept, stem: kept.meta.full, known: what }; throw e; }
}
async function fresh(stem, what, kept) {
  const m = await ask(`/repos/${stem}`);
  if (m.private) throw new Trouble('none', 'There is no public repository at that address.');
  const meta = plainMeta(m);
  if (kept) { const [now] = (await ask(`/repos/${meta.full}/commits?per_page=1`, { count: true })).list; if (now?.sha === kept.sha) return { ...kept, meta, stem: meta.full, known: what, asOf: '' }; }
  const found = m.size === 0 ? null : await ask(`/repos/${meta.full}/git/trees/${encodeURIComponent(meta.branch)}?recursive=1`).catch((e) => { if (e.kind === 'none') return null; throw e; });
  if (!found) return { stem: meta.full, sha: '', meta, tree: [], known: what };
  // The tree's own name is not a commit's: the newest commit is asked for, so that files are read as of one moment.
  const newest = await ask(`/repos/${meta.full}/commits?per_page=1`, { count: true });
  const sha = newest.list[0]?.sha || meta.branch, law = meta.licence?.id === 'NOASSERTION' && found.tree.find((f) => f.type === 'blob' && /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f.path));
  if (law) meta.licence = licenceOf(await textOf({ stem: meta.full, sha }, law.path) || '') || meta.licence;
  return { stem: meta.full, sha, meta, known: what, cut: found.truncated,
    tree: found.tree.map((f) => ({ path: f.path, dir: f.type === 'tree', size: f.size, link: f.type === 'commit' })),
    commits: newest.n, last: newest.list[0] && { sha: newest.list[0].sha, by: newest.list[0].author?.login || newest.list[0].commit.author.name, what: newest.list[0].commit.message.split('\n')[0], at: newest.list[0].commit.author.date } };
}
/** What only the repository page shows. Each part comes when it comes; what GitHub doesn't answer stays out. */
export async function more(t) {
  if (t.more) return t.more;
  const [languages, people, branches, tags] = await Promise.all([ask(`/repos/${t.stem}/languages`), ask(`/repos/${t.stem}/contributors?per_page=14`, { count: true }),
    ask(`/repos/${t.stem}/branches?per_page=1`, { count: true }), ask(`/repos/${t.stem}/tags?per_page=1`, { count: true })].map((p) => p.catch(() => null)));
  return { languages, people: people && people.list.map((p) => p.login), peopleCount: people?.n, branches: branches?.n, tags: tags?.n };
}
export const rawOf = (t) => `${RAW}/${t.stem}/${t.sha}/`;
const texts = new Map();
/** A file's text, or undefined. */
export function textOf(t, path) {
  if (t.files) return Promise.resolve(t.files[path]);   // newly written (inspired.js), not on GitHub
  const at = rawOf(t) + path.split('/').map(encodeURIComponent).join('/');
  if (!texts.has(at)) texts.set(at, fetch(at).then((r) => (r.ok ? r.text() : undefined), () => { texts.delete(at); return undefined; }));
  return texts.get(at);
}
