/**
 * engines.cjs: opens repositories on the finished site in Safari's engine (WebKitGTK) or Firefox, through WebDriver, since the browser that Playwright has here is Chromium only.
 *   node test/engines.cjs <webkit|firefox> <site folder> <folder of clones> <out> <id>=<owner/name>...
 * Neither lets a script answer for GitHub, so a copy of the site is served in which GitHub and npm have addresses on this machine; the rules of firebase.json are kept.
 * Needs WebKitWebDriver with MiniBrowser, or geckodriver with FIREFOX set, and a display (xvfb-run). Only for a throwaway machine: strangers' code runs in it.
 */
const fs = require('fs'), path = require('path'), http = require('http'), { spawn, execFileSync } = require('child_process'), { answer } = require('./github.cjs');
const [engine, site, clones, out, ...jobs] = process.argv.slice(2), HERE = 'http://127.0.0.1:' + (process.argv[2] === 'webkit' ? 8791 : 8793);
const NAMES = [['https://api.github.com', `${HERE}/api`], ['https://raw.githubusercontent.com', `${HERE}/raw`], ['https://registry.npmjs.org', `${HERE}/npm`], ['https://firestore.googleapis.com', `${HERE}/store`]];
const DRIVER = `http://127.0.0.1:${engine === 'webkit' ? 8792 : 8794}`, sleep = (ms) => new Promise((x) => { setTimeout(x, ms); });
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const copy = `/tmp/engines-${engine}`; fs.rmSync(copy, { recursive: true, force: true }); fs.cpSync(site, copy, { recursive: true });
  for (const f of execFileSync('grep', ['-rlE', NAMES.map(([a]) => a.replaceAll('.', '\\.')).join('|'), copy], { encoding: 'utf8', maxBuffer: 1e8 }).trim().split('\n')) { let s = fs.readFileSync(f, 'utf8'); for (const [a, b] of NAMES) s = s.replaceAll(a, /firebase\.json$/.test(f) ? HERE : b); fs.writeFileSync(f, s); }
  let now = null;
  http.createServer(async (q, r) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (q.method === 'OPTIONS') { r.writeHead(204, cors); return r.end(); }
    const [a, b] = NAMES.find(([, x]) => (HERE + q.url).startsWith(x)) || [];
    // The database is Firebase's emulator, if there is one (FIRESTORE_EMULATOR_HOST), and never the real one
    if (/firestore/.test(a)) { const parts = []; for await (const c of q) parts.push(c); const f = process.env.FIRESTORE_EMULATOR_HOST && await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}${(HERE + q.url).slice(b.length)}`, { method: q.method, body: parts.length ? Buffer.concat(parts) : undefined }); r.writeHead(f ? f.status : 404, cors); return r.end(f ? await f.text() : ''); }
    const got = a && await answer({ ...now, u: a + (HERE + q.url).slice(b.length), accept: q.headers.accept || '' });
    r.writeHead(got ? got.status : 404, got ? got.headers : cors); r.end(got ? got.body : '');
  }).listen(Number(new URL(HERE).port), '127.0.0.1');
  const { serve } = await import('./serve.mjs'), { port } = await serve(copy), S = `http://127.0.0.1:${port}`, wd = DRIVER;
  const driver = engine === 'webkit' ? spawn('WebKitWebDriver', [`--port=${new URL(DRIVER).port}`]) : spawn('geckodriver', ['--port', new URL(DRIVER).port]); await sleep(1500);
  const ask = async (method, at, body) => { const r = await fetch(wd + at, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j.value).slice(0, 300)); return j.value; };
  const caps = engine === 'webkit' ? { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: process.env.MINIBROWSER || '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } : { browserName: 'firefox', 'moz:firefoxOptions': { binary: process.env.FIREFOX, args: ['-headless'] } };
  for (const job of jobs) {
    const [id, stem] = job.split('='); now = { stem, dir: path.join(clones, id) }; const r = { id, engine }; let s;
    try {
      const { sessionId, capabilities } = await ask('POST', '/session', { capabilities: { alwaysMatch: caps } }); s = `/session/${sessionId}`; r.version = capabilities.browserVersion;
      await ask('POST', `${s}/window/rect`, { width: 1280, height: 860 }).catch(() => {});
      const js = (script) => ask('POST', `${s}/execute/sync`, { script, args: [] }), from = Date.now();
      await ask('POST', `${s}/url`, { url: `${S}/${stem}/ware` });
      while (Date.now() - from < Number(process.env.LIMIT || 200) * 1000 && !(r.end = await js("const f = document.querySelector('#app'); return f && f.dataset.calm && !f.classList.contains('covered') ? 'shown' : (document.querySelector('#said') || {}).textContent || ''"))) await sleep(300);
      r.ms = Date.now() - from; await sleep(1500);
      if (!r.end) { r.state = await js("return location.href + ' ' + document.body.innerText.slice(0, 300) + ' frames ' + [...document.querySelectorAll('iframe')].map((f) => f.src)"); fs.writeFileSync(path.join(out, `${id}-${engine}.png`), Buffer.from(await ask('GET', `${s}/screenshot`), 'base64')); }
      if (r.end === 'shown') {
        fs.writeFileSync(path.join(out, `${id}-${engine}.png`), Buffer.from(await ask('GET', `${s}/screenshot`), 'base64'));
        await ask('POST', `${s}/frame`, { id: 0 }).catch(() => {}); r.text = await js("return document.body.innerText.replace(/\\s+/g, ' ').slice(0, 200)");
        if (/^own-/.test(id)) r.form = await js("const f = document.querySelector('#own'); if (!f) return ''; f.querySelector('input').value = 'milk'; f.querySelector('button').click(); return 'pressed'").then(async (x) => { await sleep(500); return x && js("return [...document.querySelectorAll('li')].map((l) => l.textContent).join()"); });
        if (/^srv-/.test(id)) {   // with a small server: something is saved, and is there again after the page is loaded once more
          const list = "return [...document.querySelectorAll('li')].map((l) => l.textContent).join()", inside = async () => { await ask('POST', `${s}/frame`, { id: null }); await ask('POST', `${s}/frame`, { id: 0 }); return js(list); };
          await js("document.querySelector('input').value = 'milk'; document.querySelector('form button').click()"); await sleep(1500); r.form = await inside(); await ask('POST', `${s}/frame`, { id: null }); await sleep(5500);
          const place = "return [...document.querySelectorAll('*')].map((e) => e.shadowRoot && e.shadowRoot.querySelector('.kept')).filter(Boolean).map((k) => k.dataset.place).join()"; r.place = await js(place); await ask('POST', `${s}/refresh`, {}); for (let i = 0; i < 200 && !await js("const f = document.querySelector('#app'); return !!(f && f.dataset.calm)"); i += 1) await sleep(300); await sleep(1000); r.again = await inside();
        }
      }
    } catch (e) { r.end = `harness: ${e.message}`; }
    if (s) await ask('DELETE', s).catch(() => {});
    fs.writeFileSync(path.join(out, `${id}-${engine}.json`), JSON.stringify(r, null, 1)); console.log(id, r.version, r.ms, r.end === 'shown' ? `SHOWN "${(r.text || '').slice(0, 60)}"${r.form === undefined ? '' : ` form: ${r.form}`}${r.again === undefined ? '' : ` kept in: ${r.place}, again: ${r.again}`}` : `NO ${r.end || `nothing came: ${r.state}`}`);
  }
  driver.kill(); process.exit(0);
})();
