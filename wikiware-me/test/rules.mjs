/** What a browser may do in the database, asked of Firebase's own emulator:  firebase emulators:exec --only firestore --project demo-wikiware 'node test/rules.mjs' */
import { createHash, randomBytes } from 'node:crypto';
const base = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-wikiware/databases/(default)/documents`, doc = 'projects/demo-wikiware/databases/(default)/documents';
const ask = async (path, body, method = 'POST') => (await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }));
const put = (id, fields, time = true) => ask(':commit', { writes: [{ update: { name: `${doc}/apps/${id}`, fields }, ...(time ? { updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] } : {}) }] });
const list = (from, limit) => ask(':runQuery', { structuredQuery: { from: [{ collectionId: from }], ...(from === 'apps' ? { orderBy: [{ field: { fieldPath: 'at' }, direction: 'DESCENDING' }, { field: { fieldPath: '__name__' }, direction: 'DESCENDING' }] } : {}), limit } });
const s = (stringValue) => ({ stringValue }); let bad = 0;
const ok = async (what, want, res) => { const r = await res; const good = r.ok === want; if (!good) bad += 1; console.log(`${good ? 'ok  ' : 'FAIL'} ${what}${good ? '' : ` (${r.status} ${(await r.text()).slice(0, 300)})`}`); return r; };
await ok('a repository can be listed', true, put('some~repo.js', { app: s('Some/Repo.js') }));
await ok('and again', true, put('some~repo.js', { app: s('Some/Repo.js') }));
await ok('not under another name', false, put('some~other', { app: s('Some/Repo.js') }));
await ok('not a combination', false, put('a+b~c', { app: s('a+b/c') }));
await ok('not with more in it', false, put('some~repo', { app: s('some/repo'), who: s('me') }));
await ok('not at a time of one\'s own', false, put('some~repo', { app: s('some/repo'), at: { timestampValue: '2030-01-01T00:00:00Z' } }, false));
await ok('not without a time', false, put('some~repo', { app: s('some/repo') }, false));
await ok('not words', false, put('buy~this now', { app: s('buy/this now') }));
const r = await ok('the list can be read', true, list('apps', 100)); const rows = await r.json();
if (rows.filter((x) => x.document).length !== 1) { bad += 1; console.log('FAIL one line', JSON.stringify(rows)); }
await ok('but not all at once', false, list('apps', 1000));
await ok('a line can\'t be deleted', false, ask('/apps/some~repo.js', undefined, 'DELETE'));
// What is left comes with a numbered place (store.js)
const leave = (kind, id, n, fields, at = `${kind}-${n}`, more = []) => ask(':commit', { writes: [{ update: { name: `${doc}/${kind}/${id}`, fields: { ...fields, n: s(String(n)) } } }, { update: { name: `${doc}/places/${at}`, fields: { id: s(id) } } }, ...more] }), I = (c) => c.repeat(15), V = { app: s('a/b'), steps: s('[]') }, B = { app: s('a/b'), name: s('x'), from: s('{}'), changes: s('[]') };
const owner = (path, method, body) => fetch(base + path, { method, headers: { authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
const P = { app: s('a/b'), text: s('x'), why: s('y') };
await ok('a proposal can be left', true, leave('proposals', I('a'), 7, P)); await ok('not in a place that is taken', false, leave('proposals', I('b'), 7, P)); await ok('but in the next', true, leave('proposals', I('b'), 8, P));
await ok('not without a place', false, ask('/proposals?documentId=ccccccccccccccc', { fields: P })); await ok('nor by naming one that is somebody else\'s', false, ask('/proposals?documentId=ccccccccccccccc', { fields: { ...P, n: s('7') } }));
await ok('nor two in one place', false, leave('proposals', I('c'), 9, P, 'proposals-9', [{ update: { name: `${doc}/proposals/${I('d')}`, fields: { ...P, n: s('9') } } }]));
await ok('nor one in two places', false, leave('proposals', I('c'), 9, P, 'proposals-9', [{ update: { name: `${doc}/places/proposals-10`, fields: { id: s(I('e')) } } }]));
await ok('nor a place alone', false, ask('/places?documentId=proposals-11', { fields: { id: s(I('a')) } }));
for (const [kind, n] of [['branches', 1000], ['branches', '007'], ['branches', '-1'], ['proposals', 1000], ['visits', 5]]) await ok(`there is no place ${n} for ${kind}`, false, leave(kind, I('f'), n, kind === 'visits' ? V : kind === 'branches' ? B : P));
await ok('there is a last one', true, leave('proposals', I('g'), 999, P));
await ok('a branch can be shared', true, leave('branches', I('h'), 7, B)); await ok('and opened by its number', true, ask(`/branches/${I('h')}`, undefined, 'GET')); await ok('and nobody can write over it', false, leave('branches', I('h'), 8, B));
await ok('one of 300,000 letters fits', true, leave('branches', I('i'), 9, { ...B, changes: s('x'.repeat(300_000)) })); await ok('a larger one doesn\'t, counted in bytes', false, leave('branches', I('j'), 10, { ...B, changes: s('\u00e9'.repeat(150_001)) }));
await owner(`/branches/${I('k')}`, 'PATCH', { fields: B }); await ok('one from before there were places still opens', true, ask(`/branches/${I('k')}`, undefined, 'GET'));
await owner(`/proposals/${I('a')}`, 'DELETE'); await ok('when a proposal is taken away, its place is free again', true, leave('proposals', I('l'), 7, P)); await ok('nobody reads the places', false, ask('/places/proposals-7', undefined, 'GET'));
// Visits are numbered, and a number is used again after 14 days
const visit = (n, more = {}, time = true) => ask(':commit', { writes: [{ update: { name: `${doc}/visits/${n}`, fields: { ...V, ...more } }, ...(time ? { updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] } : {}) }] });
const aged = (n, days, project = base) => fetch(`${project}/visits/${n}`, { method: 'PATCH', headers: { authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { ...V, at: { timestampValue: new Date(Date.now() - days * 864e5).toISOString() } } }) });
await ok('a visit can be left', true, visit(7)); await ok('not over a new one', false, visit(7)); await ok('the last visit', true, visit(1999));
for (const n of ['2000', '007', '-1', I('a')]) await ok(`there is no visit ${n}`, false, visit(n));
await aged(8, 13); await aged(9, 15); await ok('one of 13 days is safe', false, visit(8)); await ok('one of 15 days makes room', true, visit(9)); await ok('and is then safe itself', false, visit(9));
await ok('not without the time', false, visit(10, {}, false)); await ok('not at a time of one\'s own', false, visit(10, { at: { timestampValue: '2020-01-01T00:00:00Z' } }, false)); await ok('not with more in it', false, visit(10, { who: s('me') })); await ok('nobody reads a visit', false, ask('/visits/7', undefined, 'GET')); await ok('nor deletes it', false, ask('/visits/9', undefined, 'DELETE'));
// The site's own code with every number taken: new visits still come in, and only over old ones
const real = globalThis.fetch, site = base.replace('demo-wikiware', 'wikiware-me'); globalThis.fetch = (u, o) => real(String(u).replace('https://firestore.googleapis.com', `http://${process.env.FIRESTORE_EMULATOR_HOST}`), o);
await Promise.all(Array.from({ length: 2000 }, (_, n) => aged(n, n % 2 ? 1 : 20, site))); const { visited } = await import('../site/_/js/store.js');
let in_ = 0; for (let k = 0; k < 40; k += 1) await visited('new/one', [`Step ${k}`]).then(() => { in_ += 1; }, () => {});
const all = []; for (let page = ''; page !== undefined;) { const g = await (await real(`${site}/visits?pageSize=300&pageToken=${page}`, { headers: { authorization: 'Bearer owner' } })).json(); all.push(...(g.documents || [])); page = g.nextPageToken; }
const fresh = all.filter((d) => d.fields.app.stringValue === 'new/one'), good = in_ >= 38 && fresh.length === in_ && all.length === 2000 && fresh.every((d) => Number(d.name.split('/').pop()) % 2 === 0 && Date.now() - Date.parse(d.updateTime) < 6e4);
if (!good) bad += 1; console.log(`${good ? 'ok  ' : 'FAIL'} with every number taken, new visits still come in, over old ones only (${in_} of 40, ${all.length} in all)`); globalThis.fetch = real;
for (const kind of ['visits', 'branches', 'proposals', 'places', 'blocks']) await ok(`nobody can list ${kind}`, false, list(kind, 10));
// Blocks: what visitors' small servers save (keep.js)
const sha = (x) => createHash('sha256').update(x).digest('hex'), W = () => randomBytes(32).toString('hex'), block = ({ size = 10, lock = sha('x'), open = '0'.repeat(64), ...more }) => ({ d: { bytesValue: Buffer.alloc(size, 7).toString('base64') }, s: s('a'.repeat(32)), lock: s(lock), open: s(open), ...more });
const write = (n, o = {}, time = true) => ask(':commit', { writes: [{ update: { name: `${doc}/blocks/${n}`, fields: block(o) }, ...(time ? { updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] } : {}) }] });
const old = (n, days, lock) => owner(`/blocks/${n}`, 'PATCH', { fields: { ...block({ lock }), at: { timestampValue: new Date(Date.now() - days * 864e5).toISOString() } } }), a = W(), b = W(), c = W();
await ok('a free block can be taken', true, write(5, { lock: sha(a) })); await ok('the last block, full', true, write(7999, { size: 64000 })); await ok('not with a byte too much', false, write(6, { size: 64001 }));
for (const n of ['8000', '007', '-1', '99999', 'abc']) await ok(`there is no block ${n}`, false, write(n));
await ok('not with another field', false, write(6, { y: s('z') })); await ok('not without the time', false, write(6, {}, false)); await ok('not with a lock that is no hash', false, write(6, { lock: 'x' })); await ok('nothing below a block', false, write('5/more/1'));
await ok('a stranger can\'t write over it', false, write(5, { open: b, lock: sha(b) })); await ok('nor with the lock itself', false, write(5, { open: sha(a), lock: sha(b) })); await ok('its owner can', true, write(5, { open: a, lock: sha(b) })); await ok('a word already shown is worth nothing', false, write(5, { open: a, lock: sha(c) }));
await ok('nobody can delete a full block', false, ask('/blocks/5', undefined, 'DELETE')); await ok('a stranger can\'t empty it', false, write(5, { size: 0 })); await ok('its owner can empty it', true, write(5, { size: 0, open: b, lock: sha(c) })); await ok('and then take it away', true, ask('/blocks/5', undefined, 'DELETE'));
await old(8, 59, sha(a)); await old(9, 61, sha(a)); await ok('a block unused for 59 days is safe', false, write(8)); await ok('one unused for 61 days is free', true, write(9)); await ok('a block can be fetched', true, ask('/blocks/7999', undefined, 'GET'));
process.exit(bad ? 1 : 0);
