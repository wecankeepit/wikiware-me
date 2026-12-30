/**
 * site.cjs: opens the built site in a browser, on a desktop and on a phone, with a stand-in for GitHub's API (made from clones) and for bloomwinnow's page.
 *   NODE_PATH="$(npm root -g)" node wikiware-me/test/site.cjs <built folder with firebase.json> <folder of clones> <folder for pictures>
 */
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const { existsSync, readFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const [folder, clones, shots] = process.argv.slice(2);
mkdirSync(shots, { recursive: true });
let bad = 0, licensed = false;
const ok = (what, yes, more = '') => { if (!yes) bad += 1; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes ? '' : `  ${more}`}`); };
/** GitHub's answers for "someone/plain", a clone with one static page and no license, and for the known ones. */
function api(path) {
  const m = /^\/repos\/([^/]+\/[^/?]+)(.*)$/.exec(path), git = (...a) => execFileSync('git', a, { cwd: clone, encoding: 'utf8', maxBuffer: 1 << 26 });
  const clone = join(clones, m[1].toLowerCase().replace('/', '--'));
  if (!existsSync(clone)) return [404, {}];
  const full = readFileSync(join(clone, 'full.name'), 'utf8').trim(), branch = git('symbolic-ref', '--short', 'HEAD').trim(), rest = m[2];
  if (!rest) return [200, { full_name: full, description: 'A page for tests', stargazers_count: 13_200, forks_count: 13_900, subscribers_count: 1_234, open_issues_count: 0, default_branch: branch, license: licensed ? { spdx_id: 'MIT', name: 'MIT License' } : null, size: 9, topics: [] }];
  if (rest.startsWith('/git/trees')) return [200, { tree: git('ls-tree', '-r', '-t', '-l', '-z', 'HEAD').split('\0').filter(Boolean).map((l) => { const [, type, size, p] = /^\d+ (\w+) \w+\s+(\S+)\t([\s\S]+)$/.exec(l); return { path: p, type, size: Number(size) || undefined }; }) }];
  if (rest.startsWith('/commits')) return [200, [{ sha: git('rev-parse', 'HEAD').trim(), author: { login: full.split('/')[0] }, commit: { message: git('log', '-1', '--format=%s').trim(), author: { name: 'x', date: git('log', '-1', '--format=%aI').trim() } } }]];
  if (rest.startsWith('/languages')) return [200, { HTML: 900, CSS: 300, JavaScript: 2000 }];
  if (rest.startsWith('/contributors')) return [200, [{ login: full.split('/')[0] }]];
  return [200, [{}]];
}
const AI = `<script>addEventListener('message',(e)=>{const d=e.data,say=(m)=>e.source.postMessage(m,'*');if(d.type==='bw-hello')say({type:'bw-ready',jobs:[]});
  if(d.type==='bw-work'){fetch('https://stand-in.test/answer',{method:'POST',body:JSON.stringify(d)}).then(r=>r.json()).then((r)=>say({id:d.id,...r}))}})</script>Free AI at work`;
(async () => {
  const { serve } = await import('./serve.mjs'), site = await serve(folder), at = `http://127.0.0.1:${site.port}`, browser = await chromium.launch();
  for (const [size, options] of [['desk', { viewport: { width: 1280, height: 860 }, colorScheme: 'dark' }], ['phone', { ...devices['iPhone 14'], defaultBrowserType: undefined }]]) {
    const context = await browser.newContext({ ...options, ignoreHTTPSErrors: true }), page = await context.newPage(), faults = [], answers = [], asked = [], stored = {};
    const TOLD_IT = 'The human or the ai would like a warmer welcome for the evening, and the heading gives one now.\nPART: the heading';
    const paid = [], written = [], looked = [], doubts = []; let github = 'on'; licensed = false;
    page.on('pageerror', (e) => { if (!/_\/run\/|'write'|Unexpected token ';'|Failed to fetch/.test(e.stack || e.message)) faults.push(e.message); }); page.on('console', (m) => { if (m.type() === 'error' && !/ERR_|404|403|Failed to load/.test(m.text()) && !/\/_\/run\/|^about:|^blob:/.test(m.location().url)) faults.push(m.text()); });
    await context.route('https://api.github.com/**', (r) => { const u = new URL(r.request().url()); const [status, body] = github === 'on' || (github === 'mixed' && /someone/.test(u.pathname)) ? api(u.pathname) : [403, {}]; r.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'link' }, json: body }); });
    await context.route('https://raw.githubusercontent.com/**', async (r) => {
      const [, o, n, sha, ...p] = new URL(r.request().url()).pathname.split('/').map(decodeURIComponent), clone = join(clones, `${o}--${n}`.toLowerCase());
      try { r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: /\.jpg$/.test(p.at(-1)) ? 'image/jpeg' : 'text/plain; charset=utf-8', body: execFileSync('git', ['show', `${sha}:${p.join('/')}`], { cwd: clone, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }) }); } catch { r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }); }
    });
    await context.route('https://openrouter.ai/**', async (r) => { const p = new URL(r.request().url()).pathname, cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (p === '/auth') { const q = new URL(r.request().url()).searchParams, to = new URL(q.get('callback_url')); to.searchParams.set('code', 'abc'); to.searchParams.set('state', q.get('state')); return r.fulfill({ status: 302, headers: { location: to.href } }); }
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      if (p.endsWith('/auth/keys')) return r.fulfill({ headers: cors, json: { key: 'sk-or-test' } }); if (p.endsWith('/key')) return r.fulfill({ headers: cors, json: { data: { limit: 5, limit_remaining: 4.5 } } });
      if (/Write a passage for the story/.test(r.request().postData())) return r.fulfill({ headers: cors, json: { model: 'some/model', choices: [{ message: { content: TOLD_IT } }] } });
      paid.push({ auth: r.request().headers().authorization, ...r.request().postDataJSON() }); return r.fulfill({ headers: cors, json: { model: 'some/model', usage: { cost: 0.012 }, choices: [{ message: { content: /Either YES, or NO/.test(JSON.stringify(r.request().postDataJSON())) ? 'YES' : 'Blue.\n<<<<<<< style.css\nbody { color: rgb(200, 0, 0); }\n=======\nbody { color: rgb(0, 0, 200); }\n>>>>>>>' } }] } }); });
    await context.route('https://bloomwinnow.firebaseapp.com/**', (r) => r.fulfill({ contentType: 'text/html', body: AI }));
    await context.route('https://stand-in.test/**', (r) => { const q = r.request().postDataJSON(); if (/^Write a passage for the story/.test(q.wish)) { written.push(q.wish); return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { type: 'bw-done', reply: written.length === 1 ? 'The human types: Say good evening. Now it does.' : TOLD_IT } }); } const second = /Either YES, or NO/.test(q.wish); if (second) looked.push(q); else asked.push(q); r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: second ? { type: 'bw-done', reply: doubts.shift() || 'YES' } : answers.shift() || { type: 'bw-failed', kind: 'none' } }); });
    await context.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false })); const active = {}; let tick = 0;
    await context.route('https://firestore.googleapis.com/**', (r) => { const u = new URL(r.request().url()), cors = { 'access-control-allow-origin': '*' };
      if (u.pathname.endsWith(':commit')) { for (const w of r.request().postDataJSON().writes) active[w.update.name] = { ...w.update, at: tick += 1 }; return r.fulfill({ json: {}, headers: cors }); }
      if (u.pathname.endsWith(':runQuery')) { const from = r.request().postDataJSON().structuredQuery.startAt?.values[0].timestampValue; return r.fulfill({ json: Object.values(active).filter((d) => !from || d.at < Number(from)).sort((a, b) => b.at - a.at).slice(0, 100).map((d) => ({ document: { name: d.name, fields: { ...d.fields, at: { timestampValue: String(d.at) } } } })), headers: cors }); }
      const kind = u.pathname.split('/').pop(); if (r.request().method() === 'POST') { stored[u.searchParams.get('documentId')] = { kind, ...r.request().postDataJSON() }; return r.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } }); } return stored[kind] ? r.fulfill({ json: stored[kind], headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, json: {} }); });
    const shot = (name) => page.screenshot({ path: join(shots, `${name}-${size}.png`) }), wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const calm = (limit = 60_000) => page.waitForFunction(() => document.querySelector('#app')?.dataset.calm, null, { timeout: limit });
    const wish = async (text) => { await page.evaluate(() => { const r = document.querySelector('wikiware-box, body > *')?.shadowRoot; void r; }); const field = page.locator('#wish'); if (!await field.isVisible()) await page.locator('.row').click(); await field.fill(text); await field.press('Enter'); };

    await page.goto(at); await shot('landing');
    ok(`${size}: the landing page is the motto and one field`, (await page.locator('#landing h1').innerText()) === 'open source for everyone' && (await page.locator('#hint').innerText()) === 'paste any link from github | sitemap' && (await page.locator('#landing input').count()) === 1 && !await page.locator('#landing .under').isVisible());
    ok(`${size}: nothing sticks out at the side`, (await wide()) <= 0);
    await page.fill('#stem1', 'https://github.com/someone/nothing-here'); await page.click('.bar button'); await page.waitForFunction(() => /no public repository/.test(document.querySelector('#said').textContent));
    ok(`${size}: a pasted address becomes a stem, and a missing one is said`, (await page.inputValue('#stem1')) === 'someone/nothing-here');
    await page.fill('#stem1', 'someone/server'); await page.click('.bar button'); await page.waitForFunction(() => /can’t run/.test(document.querySelector('#said').textContent)); await shot('refused');
    ok(`${size}: an unsuitable one stays here with the reason`, new URL(page.url()).pathname === '/' && await page.locator('#said a').count() === 1);

    await page.fill('#stem1', 'https://github.com/orgs/someone/repositories'); await page.press('#stem1', 'Enter'); ok(`${size}: a link that leads to no repository is said`, /doesn\u2019t lead to a repository/.test(await page.locator('#said').innerText()));
    await page.fill('#stem1', ''); await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {}); await page.evaluate(() => { const i = document.querySelector('#stem1'); i.focus(); document.execCommand('insertText', false, 'https://github.com/ChickenMedic/world-ar-map/blob/main/README.md?plain=1#L3'); });
    ok(`${size}: a link deep into a repository isn't doubled`, (await page.inputValue('#stem1')) === 'ChickenMedic/world-ar-map' && !await page.locator('#hint').isVisible() && (await page.locator('#said').innerText()) === ''); await shot('pasted');

    await page.goto(at); await page.focus('#stem1'); await page.keyboard.press('Shift+Tab'); const back = await page.inputValue('#stem1'); await page.focus('#stem1'); await page.keyboard.press('Tab');
    const taken = await page.inputValue('#stem1'), here = await page.evaluate(() => document.activeElement.id); await page.keyboard.press('Tab');
    ok(`${size}: Tab takes the example, once, and then moves on to Go`, back === '' && taken === 'ChickenMedic/world-ar-map' && here === 'stem1' && await page.evaluate(() => document.activeElement.className === 'go'));
    await page.focus('#stem1'); await page.fill('#stem1', ''); await page.keyboard.press('Tab'); ok(`${size}: after clearing the bar, Tab moves on`, (await page.inputValue('#stem1')) === '' && await page.evaluate(() => document.activeElement.id !== 'stem1'));
    await page.goto(at);

    // Without a license: no twin, a newly written app instead
    const DRAFT = ['Purpose', 'What it does', 'What must keep working', 'Where it may grow', 'What it should never become'].map((h) => `## ${h}\n\n- Greets whoever opens it, in a [friendly](https://example.com) way: ${h}`).join('\n\n');
    const TOLD = `A greeting page with one button\n\n${'It shows a short friendly greeting and a button that puts a number in the title of the window. '.repeat(4)}`, NEW = '<!DOCTYPE html>\n<html lang="en"><head><title>Welcome</title><style>\np { color: navy }\n</style></head><body>\n<p id="hi">Welcome in</p>\n<script>\nlet n = 0;\n</script></body></html>';
    answers.push({ type: 'bw-done', reply: `A page\n\n${readFileSync(join(clones, 'someone--plain/index.html'), 'utf8')}` }, { type: 'bw-done', reply: TOLD }, { type: 'bw-done', reply: '<!DOCTYPE html><html><body><script>let = = 1</script></body></html>' }, { type: 'bw-done', reply: `\`\`\`html\n${NEW.replace('Welcome in</p>', 'Welcome in</p>\n<button>One</button><button>Two</button><button>Three</button>')}\n\`\`\`` }, { type: 'bw-done', reply: 'They are gone.\n\n<<<<<<< index.html\n<button>One</button><button>Two</button><button>Three</button>\n=======\n\n>>>>>>>' }, { type: 'bw-done', reply: 'no headings' }, { type: 'bw-done', by: { model: 'some/model' }, reply: DRAFT });
    await page.fill('#stem1', 'someone/PLAIN'); await page.press('#stem1', 'Enter'); await page.waitForSelector('#unwritten'); await shot('unwritten');
    ok(`${size}: without a license the address becomes -inspired`, new URL(page.url()).pathname === '/someone/plain-inspired', page.url());
    await page.waitForSelector('#repo .files', { timeout: 25_000 }).catch(async () => { console.log('STUCK', page.url(), await page.locator('body').innerText(), asked.length, faults); await shot('stuck'); process.exit(1); }); await shot('inspired');
    ok(`${size}: a description that quotes is asked again, and a broken app too`, asked.length >= 4, String(asked.length));
    ok(`${size}: who writes never sees the original`, asked[0].wish.includes('const greeting') && !asked.slice(2, 4).some((q) => /greeting = 1|app\.js|someone/.test(q.wish)));
    ok(`${size}: the new app is used, and what does nothing goes back to be mended`, /3 of <button>, and pressing one does nothing/.test(asked[4]?.wish), String(asked[4]?.wish.slice(-900)));
    if (size === 'desk') { const use = (f) => page.evaluate(async (html) => { const { used } = await import('/_/js/inspired.js'); return [...await used(html), ...await used(html, 390)]; }, readFileSync(join(__dirname, f), 'utf8')); const before = faults.length, dead = await use('tried-dead.html'); faults.length = before; const good = await use('tried-good.html'); ok('two games that free AI wrote: the dead one is found out, the good one is not blamed', dead.length === 4 && /does nothing/.test(dead[0]) && /cut off/.test(dead[1]) && !good.length, JSON.stringify([dead, good])); }
    ok(`${size}: its page says what it is`, /Checked for copied text/.test(await page.locator('aside').innerText()) && (await wide()) <= 0);
    await page.waitForFunction(() => localStorage.getItem('wiki:someone/plain-inspired')); ok(`${size}: Go also gets the wiki page drafted, asked again once`, asked.length === 7 && !await page.locator('#drafting').count(), String(asked.length));
    await page.click('.badge'); await calm(); const made = () => page.frames().find((f) => /\/_\/run\//.test(f.url())); ok(`${size}: it runs`, (await made().locator('#hi').innerText()) === 'Welcome in'); await shot('inspired-ware');
    await page.locator('.row').click(); await page.getByRole('button', { name: 'Share' }).click(); await page.waitForTimeout(500);
    const whole = Object.entries(stored).find(([, v]) => v.kind === 'branches'); delete stored[whole[0]]; const kept = whole[1];
    await page.evaluate(() => localStorage.clear()); stored[whole[0]] = kept; await page.goto(`${at}/someone/plain-inspired/ware?version=${whole[0]}`); await calm(); ok(`${size}: its link opens it for somebody else`, (await made().locator('#hi').innerText()) === 'Welcome in'); delete stored[whole[0]];
    await page.goto(`${at}/someone/plain-inspired/wiki`); await page.waitForSelector('.article'); ok(`${size}: its wiki page`, /newly written/i.test(await page.locator('.article').innerText()));
    answers.push({ type: 'bw-done', by: { model: 'some/model' }, reply: DRAFT }); await page.click('.notice button'); await page.getByRole('heading', { name: 'Where it may grow' }).waitFor(); await shot('inspired-wiki'); ok(`${size}: a draft can be asked for there, without its links`, !await page.locator('.article a[href*="example.com"]').count());
    // Two repositories become one app, with a name that an AI gives
    await page.goto(at); asked.length = 0; await page.fill('#stem1', 'someone/plain'); await page.getByRole('button', { name: 'Add another repository' }).click(); await page.fill('#stem2', 'z-zn-nh/Project-Blueprint'); await shot('several'); ok(`${size}: several fit beside each other`, (await wide()) <= 0);
    answers.push({ type: 'bw-done', reply: TOLD }, { type: 'bw-done', reply: TOLD.replace('greeting page', 'folder page') }, { type: 'bw-done', reply: `The one purpose is to greet. ${'From description 1: a greeting stands on top, and pressing it folds the tree below. '.repeat(5)}` }, { type: 'bw-done', reply: NEW }, { type: 'bw-done', reply: NEW.replace('<html', '<!-- ABOUT: It greets you and draws your folders in one place. -->\n<html') }, { type: 'bw-done', reply: 'The address: greeting+folders/hello-tree' }, { type: 'bw-done', reply: DRAFT });
    doubts.push('YES', 'NO: the folders of the second description are nowhere in it.'); github = 'mixed'; await page.locator('#landing .go').click(); await page.waitForSelector('#repo .files', { timeout: 25_000 }).catch(async () => { console.log('STUCK', page.url(), await page.locator('body').innerText(), asked.length, faults); await shot('stuck'); process.exit(1); }); await page.waitForTimeout(500); await shot('combined'); await page.locator('#top .menu summary').click(); await shot('originals'); ok(`${size}: a combination leads to each of its originals`, (await page.locator('#top .menu a').evaluateAll((all) => all.map((a) => a.href).join())) === 'https://github.com/someone/plain,https://github.com/z-zn-nh/Project-Blueprint' && (await wide()) <= 0);
    ok(`${size}: two become one, at a name of its own`, new URL(page.url()).pathname === '/greeting+folders/hello-tree' && /someone\/plain and z-zn-nh\/Project-Blueprint/.test(await page.locator('aside').innerText()), page.url());
    ok(`${size}: an app that leaves one out is written again`, /folders of the second description are nowhere/.test(asked[4].wish) && /folds the tree below/.test(asked[4].wish) && looked.length === 5);
    await page.goto(`${at}/other+words/unknown`); await page.waitForSelector('#landing'); ok(`${size}: a combination from elsewhere is explained`, /kept in the browser/.test(await page.locator('#said').innerText()));

    github = 'on'; asked.length = 0; licensed = true; await page.evaluate(() => localStorage.clear()); await page.goto(at);

    // A plain page with an open license, straight from GitHub
    await page.evaluate(() => localStorage.setItem('wiki:someone/plain', JSON.stringify({ text: '## Purpose\n\nTo greet.' })));
    await page.fill('#stem1', 'someone/PLAIN'); await page.press('#stem1', 'Enter'); await page.waitForSelector('#repo .files'); await page.waitForSelector('aside .langs'); await shot('plain');
    ok(`${size}: the address takes GitHub's spelling`, new URL(page.url()).pathname === '/someone/plain', page.url());
    ok(`${size}: its license status is shown`, /MIT license/i.test(await page.locator('aside').innerText())); ok(`${size}: nothing sticks out`, (await wide()) <= 0, String(await wide()));
    await page.locator('.files a', { hasText: 'index.html' }).click(); await page.waitForSelector('.code'); await shot('file'); ok(`${size}: a file opens`, /<html/i.test(await page.locator('.code').innerText()));
    await page.goBack(); await page.waitForSelector('.files'); await page.click('.badge'); await calm(); await shot('plain-ware');
    const app = () => page.frames().find((f) => /\/_\/run\//.test(f.url())) || page.frames()[1];
    ok(`${size}: the badge opens the app`, /\/ware$/.test(page.url()) && (await app().locator('body').innerText()).includes('Hello'));
    ok(`${size}: its keys go to the app at once`, await page.evaluate(() => document.activeElement?.id) === 'app');
    answers.push({ type: 'bw-done', reply: 'It says Good evening now.\n<<<<<<< index.html\n        <h1>Hello</h1>\n=======\n        <h1>Good evening</h1>\n>>>>>>>' });
    const marks = () => page.locator('wikiware-story-marks').count(), seen = () => page.evaluate(() => document.documentElement.hasAttribute('data-story')), inApp = () => app().locator('wikiware-story-marks').count();
    ok(`${size}: an app without a change has no question mark`, !await seen());
    // The heading is pointed at first
    if (!await page.locator('#wish').isVisible()) await page.locator('.row').click(); await page.locator('.point').click(); const h = await app().locator('h1').boundingBox(); await page.mouse.click(h.x + 10, h.y + h.height / 2); await page.waitForTimeout(400);
    await wish('Say good evening'); await page.waitForFunction(() => /1 change/.test(document.querySelector('#stage') && [...document.querySelectorAll('*')].map((e) => e.shadowRoot?.textContent || '').join('')), null, { timeout: 30_000 });
    ok(`${size}: a change runs`, (await app().locator('h1').innerText()) === 'Good evening'); await shot('changed');
    await page.waitForFunction(() => /"story"/.test(localStorage.getItem('ware:someone/plain'))); const first = JSON.parse(await page.evaluate(() => localStorage.getItem('ware:someone/plain'))).changes[0].story;
    ok(`${size}: its passage is written afterwards, again when it copies the words, and belongs to the part`, written.length === 2 && /Use other words/.test(written[1]) && /^The human or the ai/.test(first.text) && first.name === 'the heading' && /h1/.test(first.at), JSON.stringify(first));
    ok(`${size}: then there is a question mark, and one in the app`, await seen() && await marks() === 1 && await inApp() === 1);
    { // The marks are in closed shadow roots, so they are pressed where they are
      const beside = async () => { const b = await page.evaluate(() => { const e = document.querySelector('wikiware-box .spot').getBoundingClientRect(); return { x: e.right + 12, y: e.top + e.height / 2 }; }); await page.mouse.click(b.x, b.y); await page.waitForTimeout(600); };
      if (await page.locator('.open').first().isVisible()) await page.locator('.fold').click(); await page.waitForTimeout(600); await shot('story-hidden'); await beside(); await shot('story-shown');
      const b = await app().locator('h1').boundingBox(); await page.mouse.click(await app().evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('h1')); return r.getBoundingClientRect().right; }) + 12, b.y + b.height / 2); await page.waitForTimeout(400); const panel = page.locator('wikiware-story'); let text = await panel.locator('aside').innerText().catch(() => '');
      await shot('story'); ok(`${size}: pressed, it tells how that part came to be`, /How the heading came to be/.test(text) && /warmer welcome/.test(text), text);
      if (size === 'desk') ok('desk: the box and the app make room for the panel', await page.evaluate(() => { const left = document.querySelector('wikiware-story').shadowRoot.querySelector('aside').getBoundingClientRect().left; return ['wikiware-box', '#app'].every((s) => document.querySelector(s).getBoundingClientRect().right <= left + 1); }));
      await panel.getByRole('button', { name: 'The whole story' }).click(); ok(`${size}: and leads to the whole story`, /How this app came to be/.test(await panel.locator('aside').innerText()));
      await panel.locator('.close').click(); await page.waitForTimeout(300); await beside(); await shot('story-hidden-again'); ok(`${size}: the one beside the box hides them again`, !await page.locator('#whole').isVisible()); }
    ok(`${size}: one question without tools, with the source in it`, asked[0].job === 'answer' && asked[0].tools === 'none' && asked[0].wish.includes('<h1>Hello</h1>'));
    answers.push({ type: 'bw-done', reply: 'Broken.\n<<<<<<< app.js\nconst greeting = 1;\n=======\nconst greeting = ;\n>>>>>>>' }, { type: 'bw-done', reply: 'Half.\n<<<<<<< app.js\nconst greeting = 1;' }, { type: 'bw-done', reply: 'Red.\n<<<<<<< style.css\nbody { color: black; }\n=======\nbody { color: rgb(200, 0, 0); }\n>>>>>>>' });
    doubts.push('YES');
    await wish('Make it red'); await page.waitForFunction(() => /2 changes/.test([...document.querySelectorAll('*')].map((e) => e.shadowRoot?.textContent || '').join('')), null, { timeout: 60_000 });
    ok(`${size}: broken and cut answers are asked again`, asked.length === 4 && /cut short/.test(asked[3].wish) && await app().evaluate(() => getComputedStyle(document.body).color) === 'rgb(200, 0, 0)', `${asked.length}`);
    // A change that runs and doesn't do it is tried once more, and a second doubt is told
    const had = asked.length, red = (say) => ({ type: 'bw-done', reply: `${say}\n<<<<<<< style.css\nbody { color: rgb(200, 0, 0); }\n=======\nbody { color: rgb(200, 0, 0); margin: ${say.length}px; }\n>>>>>>>` });
    doubts.push('NO: the margin that it names is used nowhere in the page.', 'NO: it still changes only the margin of the page.'); answers.push(red('One.'), red('Second.'));
    await wish('Add a wide margin'); await page.waitForFunction(() => /3 changes/.test([...document.querySelectorAll('*')].map((e) => e.shadowRoot?.textContent || '').join('')), null, { timeout: 60_000 }); await page.waitForTimeout(500); await shot('doubted'); ok(`${size}: a doubt that stays is told, and the first one is kept`, await page.getByText(/Please look whether this is what you wanted/).count() === 1 && await app().evaluate(() => getComputedStyle(document.body).margin) === '4px');
    ok(`${size}: a change that doesn't do it is tried once more`, asked.length === had + 2 && /used nowhere/.test(asked[had + 1].wish) && looked.at(-1).wish.includes('margin: 7px'), String(asked.length - had));
    await page.getByRole('button', { name: 'Undo the last change' }).click(); await page.waitForTimeout(3000);
    await context.grantPermissions(['clipboard-write']).catch(() => {}); if (!await page.locator('#wish').isVisible()) await page.locator('.row').click();
    await page.getByRole('button', { name: 'Share' }).click(); await page.waitForTimeout(500);
    const branch = Object.entries(stored).find(([, v]) => v.kind === 'branches'); ok(`${size}: a version can be shared`, !!branch);
    await page.evaluate(() => localStorage.clear()); await page.goto(`${at}/someone/plain/ware?version=${branch?.[0]}`); await calm(); await page.waitForTimeout(3000);
    ok(`${size}: and opened from its link`, (await app().locator('h1').innerText()) === 'Good evening'); await page.waitForTimeout(500); ok(`${size}: with its story`, await seen() && await inApp() === 1);
    // The visitor's own OpenRouter account, with no server in between
    if (!await page.locator('#wish').isVisible()) await page.locator('.row').click(); await page.locator('#wish').fill('Make it blue'); await page.locator('.which').click(); await shot('own');
    ok(`${size}: OpenRouter and onebrowser are offered`, await page.getByRole('button', { name: 'Continue with OpenRouter' }).isVisible() && await page.getByRole('button', { name: /Continue with onebrowser/ }).isVisible());
    await page.getByRole('button', { name: 'Continue with OpenRouter' }).click(); await page.waitForURL(/\/ware$/); await calm(); await page.getByText(/Using your OpenRouter account, \$4\.50 left/).waitFor();
    ok(`${size}: the words are still there after the sign-in`, (await page.locator('#wish').inputValue()) === 'Make it blue' && !/code=/.test(page.url())); await page.waitForTimeout(3000);
    const before = asked.length; await page.locator('#wish').press('Enter'); await page.waitForFunction(() => /3 changes/.test([...document.querySelectorAll('*')].map((e) => e.shadowRoot?.textContent || '').join('')), null, { timeout: 40_000 });
    ok(`${size}: the change runs on it, and free AI isn't asked`, paid.length === 2 && paid[0].auth === 'Bearer sk-or-test' && asked.length === before && await app().evaluate(() => getComputedStyle(document.body).color) === 'rgb(0, 0, 200)'); await shot('own-done');
    if (!await page.locator('#wish').isVisible()) await page.locator('.row').click(); await page.locator('.which').click(); await page.getByText(/Using free AI/).waitFor(); ok(`${size}: signing out forgets the key`, await page.evaluate(() => !localStorage.getItem('own:openrouter')));
    ok(`${size}: the app can't reach the site or the network`, await app().evaluate(async () => { let n = 0; try { void parent.document.title; } catch { n += 1; } try { await fetch('https://example.com/'); } catch { n += 1; } return n; }) === 2);

    // The two prepared ones, with GitHub's questions used up
    github = 'off';
    for (const how of ['Go', 'Enter']) { await page.goto(at); if (how === 'Go') await page.click('#landing .go'); else await page.press('#stem1', 'Enter'); await page.waitForSelector('#repo .files'); ok(`${size}: ${how} on an empty bar opens the example`, new URL(page.url()).pathname === '/ChickenMedic/world-ar-map'); }
    await page.goto(`${at}/ChickenMedic/world-ar-map`); await page.waitForSelector('.pointer'); await page.waitForTimeout(1800);
    ok(`${size}: a slash and a note stand with the badge, and the note leads where it does`, (await page.locator('.title .slash').innerText()) === '/' && await page.evaluate(() => { const [n, b] = ['.pointer', '.badge'].map((q) => document.querySelector(q)); const r = n.getBoundingClientRect(), s = b.getBoundingClientRect(); return n.href === b.href && r.right <= innerWidth && (r.left >= s.right - 4 || r.top >= s.bottom - 4); }));
    // The row at the foot of every layer, one line high, with the way back in it
    const row = () => page.evaluate(() => { const h = [...document.querySelectorAll('*')].filter((e) => e.shadowRoot?.querySelector('.row')), r = h[0]?.shadowRoot, line = r?.querySelector('.row').getBoundingClientRect(); return { rows: h.length, high: h[0]?.offsetHeight, foot: h[0] && Math.round(innerHeight - h[0].getBoundingClientRect().bottom), way: [...(r?.querySelectorAll('nav.way a') || [])].filter((a) => a.getClientRects().length).map((a) => a.getAttribute('href')), clear: [...(r?.querySelectorAll('nav.way a') || [])].every((a) => !a.getClientRects().length || a.getBoundingClientRect().right <= line.left), room: getComputedStyle(document.documentElement).getPropertyValue('--wikiware-room') }; });
    const globe = '/ChickenMedic/world-ar-map', small = !/desk/.test(size);
    for (const [path, way, there] of [['/', [], '#landing'], [globe, ['/'], '#repo'], [`${globe}/blob/main/LICENSE`, ['/', globe], '#repo'], [`${globe}/wiki`, ['/', globe], '.article'], ['/wiki', ['/'], '.article'], ['/sitemap', ['/'], '#sitemap'], [`${globe}/ware`, ['/', globe], '#app']]) {
      await page.goto(`${at}${path}`); await page.waitForSelector(there); if (path.endsWith('/ware')) await calm(); await page.waitForTimeout(700); const r = await row(), want = small ? way.slice(-1) : way;
      ok(`${size}: one row at the foot of ${path}, with its way back`, r.rows === 1 && r.high <= 50 && r.foot === 0 && r.clear && r.way.join() === want.join() && (await wide()) <= 0, JSON.stringify(r));
    }
    await page.locator('nav.way a:visible').last().click(); await page.waitForSelector('#repo .files'); await page.waitForTimeout(300); ok(`${size}: the way back leads out of the app, and the row stays`, new URL(page.url()).pathname === globe && (await row()).rows === 1 && (await row()).high > 30, JSON.stringify(await row()));
    { const n = asked.length; answers.unshift({ type: 'bw-done', reply: '{"say":"The names are green now.","css":"#repo h1{color:rgb(0,128,0)}"}' }); await page.locator('.row').click(); await page.locator('#wish').fill('Make the name green'); await page.locator('#wish').press('Enter');
      await page.getByText('The names are green now.').waitFor({ timeout: 15_000 }).catch(() => {}); await shot('foot'); ok(`${size}: the row changes how the site looks`, asked.length > n && await page.evaluate(() => getComputedStyle(document.querySelector('#repo h1')).color) === 'rgb(0, 128, 0)', `${asked.length - n} asked`); }
    await page.evaluate(() => localStorage.clear()); await page.goto(at); { const a = page.locator('#hint a').first(); ok(`${size}: "github" is a quiet link to a list`, /^https:\/\/github\.com\/search\?/.test(await a.getAttribute('href')) && (await a.getAttribute('target')) === '_blank' && await a.evaluate((x) => { const s = getComputedStyle(x), p = getComputedStyle(x.parentElement); return s.color === p.color && s.textDecorationLine === 'none'; })); }
    await page.goto(`${at}${globe}/wiki`); await page.waitForSelector('.article'); ok(`${size}: the one motto stands over a wiki page`, (await page.locator('#wiki header').innerText()).trim() === 'open source for everyone');
    await page.goto(`${at}${globe}`); await page.waitForSelector('#repo .files');
    await page.click('.crumbs .home'); await page.waitForSelector('#landing'); ok(`${size}: the badge at the top leads home`, new URL(page.url()).pathname === '/');
    const stems = ['ChickenMedic/world-ar-map', 'z-zn-nh/Project-Blueprint'];
    for (const stem of stems) {
      const short = stem.split('/')[1]; await page.goto(`${at}/${stem}`); await page.waitForSelector('.markdown, .files'); await page.waitForTimeout(800); await shot(short); ok(`${size}: ${short} shows without GitHub's answers`, (await page.locator('.files tbody tr').count()) > 3 && (await wide()) <= 0, String(await wide()));
      await page.click('.badge'); await calm(); await page.waitForTimeout(2500); await shot(`${short}-ware`); ok(`${size}: ${short} runs`, !await page.locator('#app').getAttribute('data-fault'), await page.locator('#app').getAttribute('data-fault'));
      ok(`${size}: the phone line waits until the box is open`, !await page.locator('.ps').isVisible()); await page.locator('.row').click(); await page.waitForTimeout(500); await shot(`${short}-box`); ok(`${size}: then it shows`, await page.locator('.ps').isVisible());
      await page.goto(`${at}/${stem}/wiki`); await page.waitForSelector('.article'); await shot(`${short}-wiki`); ok(`${size}: ${short} has its wiki page`, /wikipr/.test(await page.locator('.article').innerText()) && (await wide()) <= 0);
    }
    await page.click('.wikitabs a:has-text("Edit")'); await page.fill('#words', 'Another text'); await page.click('.publish'); await page.waitForFunction(() => /Sent\./.test(document.body.innerText)); await shot('wiki-edit'); ok(`${size}: an edit is a proposal`, Object.values(stored).some((v) => v.kind === 'proposals'));
    await page.click('.wikitabs a:has-text("View history")'); await page.waitForSelector('ol'); ok(`${size}: its history shows upkeep's changes`, (await page.locator('.article ol > li').count()) === 3);
    await page.goto(`${at}/wiki`); await page.waitForSelector('.article h2'); await shot('site-wiki'); ok(`${size}: the site's own constitution`, /permanent/.test(await page.locator('.article').innerText()) && !/\*Decided/.test(await page.locator('.article').innerText()) && (await wide()) <= 0);
    await page.click('.wikitabs a:has-text("Edit")'); await page.fill('#words', 'Another rule'); await page.click('.publish'); await page.waitForFunction(() => /Sent\./.test(document.body.innerText)); ok(`${size}: its edit is a proposal`, Object.values(stored).some((v) => v.kind === 'proposals' && JSON.stringify(v).includes('wikiware-me/wiki')));
    for (let i = 0; i < 130; i += 1) active[`x${i}`] = { name: `x${i}`, fields: { app: { stringValue: `someone/old-${i}` } }, at: -i };
    await page.goto(at); await page.click('#hint a[href="/sitemap"]'); await page.waitForSelector('#sitemap li'); const names = () => page.locator('#sitemap li').allInnerTexts(), top = await names(); await shot('sitemap');
    ok(`${size}: the sitemap lists what was opened, the latest first, and nothing else`, top[0] === stems.at(-1) && top[1] === stems[0] && top.includes('someone/plain') && new Set(top).size === top.length && (await page.locator('#view').innerText()).split('\n').filter(Boolean).length === top.length && (await wide()) <= 0, top.slice(0, 5).join());
    await page.evaluate(() => scrollTo(0, 1e6)); await page.waitForFunction(() => document.querySelectorAll('#sitemap li').length > 130, null, { timeout: 5000 }).catch(() => {}); ok(`${size}: and goes on to its end`, (await names()).at(-1) === 'someone/old-129', String((await names()).length));
    await page.goto(`${at}/wecankeepit/bitsin`); await page.waitForSelector('.markdown'); await shot('bitsin'); ok(`${size}: bitsin's page`, /feed your mind/.test(await page.locator('aside').innerText()));
    ok(`${size}: no faults`, !faults.length, faults.slice(0, 6).join('\n     ')); await context.close();
  }
  await browser.close(); site.close(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
