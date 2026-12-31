/**
 * live.cjs: a look at the live site after a release. An app of our own goes through its builder and its frame, then two ordinary pages open.
 *   NODE_PATH=<folder with playwright> node test/live.cjs [https://wikiware.me] [owner/name] [clone of it, to play GitHub from]
 */
const { chromium } = require('playwright');
(async () => {
  const S = process.argv[2] || 'https://wikiware.me', own = process.argv[3] || 'wecankeepit/bloomwinnow', local = process.argv[4];
  const b = await chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}), p = await b.newPage({ viewport: { width: 1280, height: 860 } }), said = [];
  p.on('console', (m) => { if (m.type() === 'error') said.push(m.text().slice(0, 300)); });
  if (local) await require('./github.cjs').github({ page: p, S, stem: own, dir: local });
  await p.goto(`${S}/wiki`);
  const r = await p.evaluate(async (stem) => {
    const get = (u) => fetch(`https://api.github.com/repos/${stem}${u}`).then((x) => x.json()), [c] = await get('/commits?per_page=1'), { tree } = await get('/git/trees/main?recursive=1');
    const { make } = await import('/_/js/made.js'), from = performance.now(), log = [];
    let got; try { got = await make({ t: { stem, sha: c.sha }, paths: tree.filter((f) => f.type === 'blob').map((f) => f.path), say: (x) => log.push(x) }); } catch (e) { return { failed: `${e.stage}: ${e.message}`.slice(0, 500), log }; }
    const ms = Math.round(performance.now() - from), f = document.createElement('iframe'); f.sandbox = 'allow-scripts allow-forms'; f.style = 'position:fixed;inset:0;width:100%;height:100%;z-index:9;background:#fff'; f.src = '/_/run/built.html';
    const end = await new Promise((done) => { addEventListener('message', (e) => { if (e.source !== f.contentWindow) return; const k = e.data.wikiware; if (k === 'hello') { const { source, stats, warn, ...job } = got; f.contentWindow.postMessage({ kind: 'run', job }, '*'); } if (/^(shown|blank|signin)$/.test(k)) done(k); }); setTimeout(() => done('nothing in 40 s'), 40000); document.body.append(f); });
    return { ms, js: got.js.length, files: Object.keys(got.source).length, end, log };
  }, own);
  console.log('own app through the builder:', JSON.stringify(r)); await p.screenshot({ path: `${process.env.OUT || '/tmp'}/live-own.png` });
  if (!local) for (const [stem, want] of [['gabrielecirulli/2048', 'shown'], ['ChickenMedic/world-ar-map', 'shown']]) {
    await p.goto(`${S}/${stem}/ware`);
    const end = await p.waitForFunction(() => (document.querySelector('#app')?.dataset.calm ? 'shown' : document.querySelector('#said')?.textContent), null, { timeout: 60000 }).then((h) => h.jsonValue(), () => 'nothing'); console.log(stem, end, end === want ? 'ok' : 'WRONG'); await p.screenshot({ path: `${process.env.OUT || '/tmp'}/live-${stem.split('/')[1]}.png` });
  }
  console.log('console errors', JSON.stringify([...new Set(said)].slice(0, 12))); await b.close();
})();
