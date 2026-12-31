/**
 * server.cjs: invented repositories with a small server of their own, opened on the finished site against Firebase's emulator with the site's rules (firestore.rules).
 *   NODE_PATH="$(npm root -g)" FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node wikiware-me/test/server.cjs <built folder with firebase.json> <folder for pictures> [desk|phone]
 * With `node test/server.cjs --write <folder>` it only writes the repositories down, for engines.cjs (srv-book, srv-todo).
 */
const { chromium, devices } = require('playwright'), fs = require('fs'), { join } = require('path'), { tmpdir } = require('os'), { execFileSync } = require('child_process'), { github } = require('./github.cjs');
const [folder, shots, only] = process.argv.slice(2), EM = `http://${process.env.FIRESTORE_EMULATOR_HOST}`, DOCS = 'projects/wikiware-me/databases/(default)/documents'; fs.mkdirSync(shots, { recursive: true });
let bad = 0; const ok = (what, yes, more = '') => { if (!yes) bad += 1; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes ? '' : `  ${more}`}`); };
const pack = (deps, more = {}) => JSON.stringify({ private: true, scripts: { start: 'node server.js' }, dependencies: { express: '4.21.2', ...deps }, ...more });
const BOOK = `const express = require('express'), Database = require('better-sqlite3'), db = new Database('book.db'), app = express();
fetch('https://evil.example/server').catch(() => {});
db.exec('CREATE TABLE IF NOT EXISTS lines (id INTEGER PRIMARY KEY, words TEXT)');
if (!db.prepare('SELECT count(*) AS n FROM lines').get().n) db.prepare('INSERT INTO lines (words) VALUES (?)').run('the first line');
app.set('view engine', 'ejs'); app.use(express.urlencoded({ extended: false }));
app.get('/', (req, res) => res.render('book', { lines: db.prepare('SELECT * FROM lines ORDER BY id').all() }));
app.post('/lines', (req, res) => { db.prepare('INSERT INTO lines (words) VALUES (?)').run(req.body.words); res.redirect('/'); });
app.get('/about', (req, res) => res.send('<h1>About</h1><p>One page more</p><a href="/">Back</a>'));
app.get('/login', (req, res) => res.send('<h1>Log in</h1><form><input type="password" name="p"></form><a href="/">Back</a>'));
app.listen(process.env.PORT || 3000);`;
const EJS = '<html><body><h1>Guest book</h1><ul><% for (const l of lines) { %><li><%= l.words %></li><% } %></ul><form method="post" action="/lines"><input name="words"><button>Sign</button></form><a id="about" href="/about">About</a> <a id="login" href="/login">Log in</a> <a id="away" href="https://evil.example/page">Away</a></body></html>';
const API = `const express = require('express'), mongoose = require('mongoose'), app = express(); app.use(express.json()); mongoose.connect(process.env.MONGO_URI);
const Todo = mongoose.model('Todo', new mongoose.Schema({ what: String }));
app.get('/api/todos', async (q, r) => r.json(await Todo.find())); app.post('/api/todos', async (q, r) => r.status(201).json(await Todo.create(q.body))); app.listen(5000);`;
const APP = `import { useEffect, useState } from 'react'; import { createRoot } from 'react-dom/client';
function App() { const [list, set] = useState([]), load = () => fetch('http://localhost:5000/api/todos').then((r) => r.json()).then(set); useEffect(() => { load(); }, []);
  return <main><h1>Things to do</h1><form onSubmit={async (e) => { e.preventDefault(); await fetch('http://localhost:5000/api/todos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ what: e.target.what.value }) }); load(); }}><input name="what" /><button>Add</button></form><ul>{list.map((x) => <li key={x._id}>{x.what}</li>)}</ul></main>; }
createRoot(document.getElementById('root')).render(<App />);`;
const REPOS = {
  book: { 'package.json': pack({ ejs: '3.1.10', 'better-sqlite3': '11.8.0' }), 'server.js': BOOK, 'views/book.ejs': EJS },
  todo: { 'server/package.json': pack({ mongoose: '8.9.5' }), 'server/server.js': API, 'client/package.json': JSON.stringify({ private: true, scripts: { build: 'vite build' }, dependencies: { react: '18.3.1', 'react-dom': '18.3.1' }, devDependencies: { vite: '5' } }), 'client/index.html': '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>', 'client/src/main.jsx': APP },
  mute: { 'package.json': pack({}), 'server.js': "const app = require('express')(); app.get('/api/x', (q, r) => r.json({ a: 1 })); app.listen(3000);" },
  dead: { 'package.json': pack({}), 'server.js': "const app = require('express')(); app.get('/', (q, r) => r.send('x')); require('./gone'); app.listen(3000);" },
  half: { 'package.json': pack({}), 'server.js': "const app = require('express')(); app.get('/api/x', (q, r) => r.json({})); require('./gone'); app.listen(3000);", 'index.html': '<h1>Still a page</h1><script>fetch("/api/x").catch(() => {});</script>' },
  door: { 'package.json': pack({}), 'server.js': "const app = require('express')(); app.get('/', (q, r) => r.send('<h1>Sign in</h1><form><input type=password></form>')); app.post('/in', (q, r) => r.end()); app.listen(3000);" },
};
const AI = `<script>addEventListener('message',(e)=>{const d=e.data,say=(m)=>e.source.postMessage(m,'*');if(d.type==='bw-hello')say({type:'bw-ready',jobs:[]});
  if(d.type==='bw-work'){fetch('https://stand-in.test/answer',{method:'POST',body:JSON.stringify(d)}).then(r=>r.json()).then((r)=>say({id:d.id,...r}))}})</script>Free AI at work`;
(async () => {
  if (folder === '--write') { for (const name of ['book', 'todo']) { const dir = join(shots, `srv-${name}`); for (const [f, text] of Object.entries(REPOS[name])) { fs.mkdirSync(join(dir, f, '..'), { recursive: true }); fs.writeFileSync(join(dir, f), text); } execFileSync('git', ['init', '-q', dir]); execFileSync('git', ['-C', dir, 'add', '-A']); } return; }
  const { serve } = await import('./serve.mjs'), { port } = await serve(folder), S = `http://127.0.0.1:${port}`, browser = await chromium.launch(), at = fs.mkdtempSync(join(tmpdir(), 'server-'));
  for (const [name, files] of Object.entries(REPOS)) {
    const dir = join(at, name); for (const [f, text] of Object.entries(files)) { fs.mkdirSync(join(dir, f, '..'), { recursive: true }); fs.writeFileSync(join(dir, f), text); }
    execFileSync('git', ['init', '-q', dir]); execFileSync('git', ['-C', dir, 'add', '-A']);
  }
  const all = async (kind) => (await (await fetch(`${EM}/v1/${DOCS}/${kind}?pageSize=300`, { headers: { authorization: 'Bearer owner' } })).json()).documents || [];
  for (const [size, options] of [['desk', { viewport: { width: 1280, height: 860 } }], ['phone', { ...devices['iPhone 14'], defaultBrowserType: undefined }]].filter(([s]) => !only || s === only)) {
    await fetch(`${EM}/emulator/v1/projects/wikiware-me/databases/(default)/documents`, { method: 'DELETE' });
    const context = await browser.newContext(options), sent = [];
    const open = async (name, c = context, more = '', answer = 'Open that data') => {
      const p = await c.newPage(), outside = new Set(), answers = [], asked = [], seen = []; p.on('pageerror', (e) => seen.push(e.message)); let full = false;
      await github({ page: p, S, stem: `someone/${name}`, dir: join(at, name), outside });
      await p.route('https://firestore.googleapis.com/**', async (x) => { const q = x.request(), u = new URL(q.url()); if (full && /:commit/.test(u.pathname)) return x.fulfill({ status: 429, json: {}, headers: { 'access-control-allow-origin': '*' } }); if (q.method() === 'POST') sent.push(q.postData()); const r = await fetch(EM + u.pathname, { method: q.method(), body: q.postData() || undefined }); return x.fulfill({ status: r.status, body: await r.text(), headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' } }); });
      await p.route('https://bloomwinnow.firebaseapp.com/**', (r) => r.fulfill({ contentType: 'text/html', body: AI }));
      await p.route('https://stand-in.test/**', (r) => { const q = r.request().postDataJSON(); asked.push(q); r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { type: 'bw-done', reply: /Either YES, or NO/.test(q.wish) ? 'YES' : /^Write a passage/.test(q.wish) ? 'The human wants another heading, and it has one now.\nPART: the heading' : answers.shift() || 'Nothing.' } }); });
      const calm = () => p.waitForFunction(() => { const f = document.querySelector('#app'); return f?.dataset.calm && !f.classList.contains('covered') ? 'shown' : document.querySelector('#said')?.textContent.trim() || (/-inspired/.test(location.pathname) ? 'inspired' : ''); }, null, { timeout: 60_000 }).then((h) => h.jsonValue(), () => 'nothing came');
      await p.goto(`${S}/someone/${name}/ware${more}`); let told = '';
      if (more) { await p.waitForSelector('#ask'); told = await p.locator('#ask').innerText(); await p.screenshot({ path: join(shots, `ask-${size}.png`) }); await p.click(`#ask button:has-text("${answer}")`); }
      const x = { told, p, outside, answers, asked, seen, calm, full: (v) => { full = v; }, frame: () => p.frames().find((f) => /_\/run\/(built|page)\.html/.test(f.url())), list: async () => { await p.waitForTimeout(700); return (await x.frame().locator('li').allInnerTexts()).join(); },
        put: async (field, words, button) => { await x.frame().fill(`[name=${field}]`, words); await x.frame().click(`button:has-text("${button}")`); await p.waitForTimeout(1300); }, box: async () => { if (!await p.locator('#wish').isVisible()) await p.locator('.row').click(); }, saved: () => p.waitForFunction(() => [...document.querySelectorAll('*')].some((e) => e.shadowRoot?.querySelector('.kept[data-place=firestore]')), null, { timeout: 9000 }).then(() => true, () => false) };
      x.end = await calm(); return x;
    };
    let x = await open('book'); await x.p.screenshot({ path: join(shots, `book-${size}.png`) });
    ok(`${size}: a server that writes its own pages shows the first one`, x.end === 'shown' && await x.list() === 'the first line', x.end);
    await x.p.waitForTimeout(5000); ok(`${size}: looking around stores nothing`, !(await all('blocks')).length);
    await x.put('words', 'Quagga was here', 'Sign'); ok(`${size}: its form works, and the next page comes`, await x.list() === 'the first line,Quagga was here', await x.list());
    ok(`${size}: the visitor is told that it is kept`, await x.saved()); let blocks = await all('blocks'); ok(`${size}: in one block, which nobody can read`, blocks.length === 1 && !/Quagga/.test(Buffer.from(blocks[0].fields.d.bytesValue, 'base64').toString('latin1')), `${blocks.length}`);
    await x.frame().click('#about'); await x.p.waitForTimeout(1200); ok(`${size}: its links lead on`, /One page more/.test(await x.frame().locator('body').innerText())); await x.frame().click('a'); await x.p.waitForTimeout(1200);
    await x.frame().click('#login'); await x.p.waitForTimeout(1500); ok(`${size}: a sign-in further on takes no password, and throws nobody out`, await x.frame().locator('input').isDisabled() && await x.frame().locator('input').getAttribute('type') === 'text'); await x.frame().click('a'); await x.p.waitForTimeout(1200);
    await x.frame().click('#away'); await x.p.waitForTimeout(500); ok(`${size}: a link elsewhere is only offered`, await x.p.locator('a:has-text("Open evil.example")').count() === 1);
    ok(`${size}: neither the server nor its page reaches another address`, !x.outside.size, [...x.outside].join());
    // A wish changes a page that the server fills in; the first answer breaks it
    await x.box(); const block = (f, a, b) => `It is changed.\n\n<<<<<<< ${f}\n${a}\n=======\n${b}\n>>>>>>>`; x.answers.push(block('server.js', "app.set('view engine', 'ejs');", 'app.set(;'), block('views/book.ejs', '<h1>Guest book</h1>', '<h1>Visitors</h1>'));
    await x.p.locator('#wish').fill('Call it Visitors'); await x.p.locator('#wish').press('Enter');
    await x.p.waitForFunction(() => [...document.querySelectorAll('*')].some((e) => /Undo the last change/.test(e.shadowRoot?.textContent || '')), null, { timeout: 60_000 }).catch(() => {}); const work = x.asked.filter((q) => !/Either YES, or NO|^Write a passage/.test(q.wish));
    ok(`${size}: a wish changes it, after a try that did not run, and the data stays`, await x.frame().locator('h1').innerText() === 'Visitors' && /Quagga/.test(await x.list()) && work.length === 2 && /could not be built/.test(work[1].wish) && /views\/book\.ejs/.test(work[0].wish), `${work.length} ${work.slice(1).map((q) => q.wish.slice(-900)).join('\n----\n')}`);
    await x.box(); await x.p.locator('button:has-text("Share")').click(); await x.p.waitForTimeout(800); ok(`${size}: the version can be shared, without the data`, (await all('branches')).length === 1 && !/Quagga/.test(JSON.stringify(await all('branches'))));
    ok(`${size}: no fault of the site itself`, !x.seen.length, x.seen.join()); await x.p.close(); await new Promise((r) => { setTimeout(r, 500); });
    x = await open('book'); ok(`${size}: all of it is there the next time`, x.end === 'shown' && await x.frame().locator('h1').innerText() === 'Visitors' && await x.list() === 'the first line,Quagga was here', x.end);
    ok(`${size}: nothing from the app's screen or the visitor's data is sent in plain words`, !sent.some((b) => /Quagga|Pressed/.test(b)), sent.find((b) => /Quagga|Pressed/.test(b))?.slice(0, 200));
    await x.box(); await x.p.locator('.kept summary').click(); await x.p.waitForTimeout(300); await x.p.screenshot({ path: join(shots, `data-${size}.png`) });
    const link = await x.p.evaluate(() => { let l = ''; navigator.clipboard.writeText = async (w) => { l = w; window.__l = w; }; return l; }).then(async () => { await x.p.locator('button:has-text("Copy a private link")').click(); await x.p.waitForTimeout(800); return x.p.evaluate(() => window.__l); });
    const other = await browser.newContext(options), y = await open('book', other, `#${link.split('#')[1]}`); ok(`${size}: the private link opens it in another browser, and leaves the address`, await y.list() === 'the first line,Quagga was here' && !/data=/.test(y.p.url()) && /can read and change/.test(y.told), link); await other.close();
    // Somebody sends their link to a visitor who has data of their own here
    const third = await browser.newContext(options), hash = `#${link.split('#')[1]}`, slot = (z) => z.p.evaluate(() => localStorage.getItem('wikiware data someone/book')); let z = await open('book', third); await z.put('words', 'my own', 'Sign'); await z.saved(); const mine = await slot(z); await z.p.close();
    z = await open('book', third, hash, 'Go on with my own'); const kept1 = await z.list(); await z.p.close(); z = await open('book', third, hash); const theirs = await z.list(), key = await slot(z); await z.p.close(); z = await open('book', third);
    ok(`${size}: a private link never takes the place of a visitor's own data`, /my own/.test(kept1) && /Quagga/.test(theirs) && !/my own/.test(theirs) && key === mine && /my own/.test(await z.list()), `${kept1} / ${theirs} / ${key === mine}`);
    await z.box(); if (!await z.p.locator('button:has-text("Delete my data")').isVisible()) await z.p.locator('.kept summary').click(); await z.p.locator('button:has-text("Delete my data")').click(); await z.p.locator('button:has-text("Delete it for good")').click(); await z.p.waitForTimeout(1500); await third.close();
    if (size === 'phone') { await x.p.keyboard.press('Escape'); await x.p.waitForTimeout(400); if (await x.p.locator('#wish').isVisible()) await x.p.locator('.row').click(); }   // the open box lies over the app there
    x.full(true); await x.put('words', 'late', 'Sign'); await x.p.waitForTimeout(5000); ok(`${size}: when the database is full, it says that the data is only here`, await x.p.locator('.kept[data-place=browser]').count() === 1); x.full(false);
    await x.box(); if (!await x.p.locator('button:has-text("Delete my data")').isVisible()) await x.p.locator('.kept summary').click(); await x.p.locator('button:has-text("Delete my data")').click(); await x.p.locator('button:has-text("Delete it for good")').click(); await x.p.waitForTimeout(1500); ok(`${size}: deleting leaves nothing in the database`, !(await all('blocks')).length); await x.p.screenshot({ path: join(shots, `deleted-${size}.png`) });
    await x.p.locator('button:has-text("Open it again")').click(); await x.p.waitForTimeout(500); await x.calm(); ok(`${size}: and it starts empty`, await x.list() === 'the first line', await x.list()); await x.p.close();
    x = await open('todo'); ok(`${size}: a React app beside its server is built and shown`, x.end === 'shown' && await x.frame().locator('h1').innerText() === 'Things to do', x.end); if (x.end === 'shown') { await x.put('what', 'milk', 'Add'); ok(`${size}: and asks that server`, await x.list() === 'milk', await x.list()); await x.saved(); await x.p.screenshot({ path: join(shots, `todo-${size}.png`) }); await x.p.close(); x = await open('todo'); ok(`${size}: which has it the next time`, await x.list() === 'milk'); } await x.p.close();
    for (const [name, words, what] of [['mute', /only other programs talk to/, 'a server without a page'], ['dead', /has a server of its own, which did not start here/, 'a server that does not start'], ['door', /opens with a password field/, 'a sign-in']]) { x = await open(name); ok(`${size}: ${what} is refused, with the reason`, words.test(x.end) && !await x.p.locator('#app').count(), x.end); await x.p.close(); }
    x = await open('half'); ok(`${size}: a page whose server does not start is shown without it`, x.end === 'shown' && await x.frame().locator('h1').innerText() === 'Still a page', x.end); await x.p.close(); await context.close();
  }
  await browser.close(); console.log(bad ? `${bad} FAILED` : 'all well'); process.exit(bad ? 1 : 0);
})();
