/**
 * store.js: what is left at wikiware.me: shared branches, proposals for a wiki page, and what a visit looked like. Kept in the site's own Firestore, whose rules
 * (firestore.rules) let anybody add, open a branch by its number, and read the list of opened repositories, and nothing else. No visitor's name or address is sent.
 */
const PROJECT = 'wikiware-me', DOCS = `projects/${PROJECT}/databases/(default)/documents`, PLACE = `https://firestore.googleapis.com/v1/${DOCS}`, KEY = 'your-firebase-web-key';   // public by design
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(15)), (n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');
async function add(kind, fields, leaving = false) {
  const name = id();
  const body = JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { stringValue: String(v) }])) });
  const res = await fetch(`${PLACE}/${kind}?documentId=${name}&key=${KEY}`, { method: 'POST', keepalive: leaving && body.length < 60_000, headers: { 'Content-Type': 'application/json' }, body });
  if (!res.ok) throw new Error(`${kind}: ${res.status}`);
  return name;
}
export const shareBranch = ({ app, name, from, changes }) => add('branches', { app, name: name.slice(0, 100), from: JSON.stringify(from), changes: JSON.stringify(changes) });
export async function openBranch(name) {
  if (!/^[a-z0-9]{15}$/.test(name)) return null;
  const res = await fetch(`${PLACE}/branches/${name}?key=${KEY}`);
  if (!res.ok) return null;
  const { fields: f } = await res.json();
  return { id: name, app: f.app.stringValue, name: f.name.stringValue, from: JSON.parse(f.from.stringValue), changes: JSON.parse(f.changes.stringValue) };
}
export const propose = ({ app, text, why }) => add('proposals', { app, text: text.slice(0, 30_000), why: why.slice(0, 1000) });
export const visited = (app, steps) => add('visits', { app, steps: JSON.stringify(steps.slice(-200)).slice(0, 60_000) }, true);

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
