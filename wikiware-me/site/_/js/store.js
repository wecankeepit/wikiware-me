/**
 * store.js: what is left at wikiware.me: shared branches, proposals for a wiki page, and what a visit looked like. Kept in the site's own Firestore, whose rules
 * (firestore.rules) let anybody add, open a branch by its number, and read the list of opened repositories, and nothing else. No visitor's name or address is sent.
 */
const PROJECT = 'wikiware-me', DOCS = `projects/${PROJECT}/databases/(default)/documents`, PLACE = `https://firestore.googleapis.com/v1/${DOCS}`, KEY = 'your-firebase-web-key';   // public by design
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(15)), (n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');
/** Where the data of apps with a small server is kept (keep.js). */
export const DATA = { base: PLACE, tail: `?key=${KEY}` };
// There is room for so many of each and no more, so that nobody can fill the free gigabyte (firestore.rules). A branch or a proposal takes a numbered place, any that is free.
// A visit is itself numbered, and takes any number that is free or whose visit is over 14 days old. One write, because the browser may be closing.
const ROOM = { branches: 1000, visits: 2000, proposals: 1000 };
async function add(kind, fields) {
  for (let tries = 0; ; tries += 1) {
    const name = id(), n = String(Math.floor(Math.random() * ROOM[kind])), texts = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: String(v) }]));
    const visit = kind === 'visits', body = JSON.stringify({ writes: visit ? [{ update: { name: `${DOCS}/visits/${n}`, fields: texts(fields) }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }]
      : [{ update: { name: `${DOCS}/${kind}/${name}`, fields: texts({ ...fields, n }) } }, { update: { name: `${DOCS}/places/${kind}-${n}`, fields: texts({ id: name }) } }] });
    const res = await fetch(`${PLACE}:commit?key=${KEY}`, { method: 'POST', keepalive: visit && body.length < 60_000, headers: { 'Content-Type': 'application/json' }, body });
    if (res.ok) return name;
    if (res.status !== 403 || tries > 8) throw new Error(`${kind}: ${res.status}`);
  }
}
const cut = (text, most) => new TextDecoder().decode(new TextEncoder().encode(text).subarray(0, most)).replace(/\uFFFD+$/, '');   // the rules count bytes
export const shareBranch = ({ app, name, from, changes }) => add('branches', { app, name: name.slice(0, 100), from: JSON.stringify(from), changes: JSON.stringify(changes) });
export async function openBranch(name) {
  if (!/^[a-z0-9]{15}$/.test(name)) return null;
  const res = await fetch(`${PLACE}/branches/${name}?key=${KEY}`);
  if (!res.ok) return null;
  const { fields: f } = await res.json();
  return { id: name, app: f.app.stringValue, name: f.name.stringValue, from: JSON.parse(f.from.stringValue), changes: JSON.parse(f.changes.stringValue) };
}
export const propose = ({ app, text, why }) => add('proposals', { app, text: cut(text, 30_000), why: cut(why, 4000) });
/** A browser run by a program leaves no visit: the nightly run would take a test's wish for a person's. */
export const visited = async (app, steps) => !globalThis.navigator?.webdriver && add('visits', { app, steps: cut(JSON.stringify(steps.slice(-200)), 60_000) });

/** The sitemap's list: the repositories opened here, latest activity first. */
const post = async (what, body) => { const res = await fetch(`${PLACE}:${what}?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!res.ok) throw new Error(`${what}: ${res.status}`); return res.json(); };
const told = new Set();   // one line per visit is enough, until something is changed
/** Says that these repositories were opened or changed just now. A robot's look isn't activity. */
export function active(stems, changed = false) {
  if (navigator.webdriver) return;
  const now = stems.filter((s) => /^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(s) && (changed || !told.has(s))); if (!now.length) return;
  now.forEach((s) => told.add(s));
  post('commit', { writes: now.map((s) => ({ update: { name: `${DOCS}/apps/${s.toLowerCase().replace('/', '~')}`, fields: { app: { stringValue: s } } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] })) }).catch(() => {});
}
/** Up to a hundred of the list, after `last`, the final entry of the part before. */
export async function opened(last) {
  const got = await post('runQuery', { structuredQuery: { from: [{ collectionId: 'apps' }], orderBy: [{ field: { fieldPath: 'at' }, direction: 'DESCENDING' }, { field: { fieldPath: '__name__' }, direction: 'DESCENDING' }], limit: 100, ...(last ? { startAt: { values: [last.at, { referenceValue: last.name }], before: false } } : {}) } });
  return got.filter((x) => x.document).map(({ document: d }) => ({ name: d.name, at: d.fields.at, app: d.fields.app.stringValue }));
}
