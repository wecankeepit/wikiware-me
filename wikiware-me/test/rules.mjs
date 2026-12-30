/** What a browser may do in the database, asked of Firebase's own emulator:  firebase emulators:exec --only firestore --project demo-wikiware 'node test/rules.mjs' */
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
await ok('a visit can be left', true, ask('/visits?documentId=abcdefghijkmnpq', { fields: { app: s('a/b'), steps: s('[]') } }));
for (const kind of ['visits', 'branches', 'proposals']) await ok(`nobody can list ${kind}`, false, list(kind, 10));
process.exit(bad ? 1 : 0);
