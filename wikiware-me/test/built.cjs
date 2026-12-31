/**
 * built.cjs: opens repositories on the finished site, in Chromium, as a visitor would, and tells what comes: shown, or refused with which words.
 *   node test/built.cjs <site folder> <folder of clones> <out> [--phone] [--at 3] [--cpu 1] <id>=<owner/name>...
 * Only for a throwaway machine: strangers' code runs in that browser. GitHub is played by the clones, npm is the real one, kept in /tmp/npmc.
 */
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path'), { github } = require('./github.cjs');
const args = process.argv.slice(2), flag = (f) => { const i = args.indexOf(f); if (i < 0) return false; args.splice(i, 1); return true; }, val = (f, d) => { const i = args.indexOf(f); return i < 0 ? d : args.splice(i, 2)[1]; };
const phone = flag('--phone'), side = Number(val('--at', 3)), cpu = Number(val('--cpu', 1)), [site, clones, out, ...jobs] = args;
fs.mkdirSync(out, { recursive: true });
(async () => {
  const { serve } = await import('./serve.mjs'), { port } = await serve(site), S = `http://127.0.0.1:${port}`, queue = [...jobs];
  await Promise.all(Array.from({ length: side }, async () => {
    while (queue.length) {
      const [id, stem] = queue.shift().split('='), dir = path.join(clones, id); let r = { id }, browser;
      try {
        browser = await chromium.launch();
        const page = await (await browser.newContext(phone ? { ...devices['iPhone 13'], defaultBrowserType: undefined } : { viewport: { width: 1280, height: 800 } })).newPage();
        const outside = new Set(), said = [];
        await github({ page, S, stem, dir, outside });
        if (cpu > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu });
        page.on('console', (m) => { if (/error|warning/.test(m.type())) said.push(m.text().slice(0, 400)); });
        const from = Date.now(); await page.goto(`${S}/${stem}/ware`);
        const end = await page.waitForFunction(() => { const f = document.querySelector('#app'); if (f && f.dataset.calm && !f.classList.contains('covered')) return 'shown'; const w = document.querySelector('#said'); return w && w.textContent.trim() ? w.textContent : false; }, null, { timeout: 200_000 }).then((h) => h.jsonValue(), () => 'nothing came in 200 s');
        r.ms = Date.now() - from; r.end = end;
        await page.waitForTimeout(1500);
        const later = await page.evaluate(() => document.querySelector('#said')?.textContent || ''); if (later) r.end = later;
        const f = page.frames().find((y) => /\/run\/(built|page)\.html/.test(y.url()));
        if (r.end === 'shown' && f) Object.assign(r, await f.evaluate(() => ({ text: (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 300), nodes: document.body?.querySelectorAll('*:not(script,style)').length, wide: document.documentElement.scrollWidth - innerWidth, password: document.querySelectorAll('input[type=password],input[data-password]').length })).catch(() => ({ odd: true })), { how: /built/.test(f.url()) ? 'built' : 'page' });
        r.makers = await page.evaluate(() => document.querySelectorAll('iframe[title="The builder"]').length);
        await page.screenshot({ path: path.join(out, `${id}.png`), timeout: 15000 }).catch(() => {});
        Object.assign(r, { outside: [...outside].slice(0, 12), said: said.slice(0, 12) });
      } catch (e) { r.end = `harness: ${String(e).slice(0, 300)}`; }
      await browser?.close().catch(() => {}); fs.writeFileSync(path.join(out, `${id}.json`), JSON.stringify(r, null, 1));
      console.log(id, r.ms, r.end === 'shown' ? `SHOWN ${r.how} ${r.nodes} "${(r.text || '').slice(0, 50)}"` : `NO ${r.end.slice(0, 330)}`);
    }
  }));
  process.exit(0);
})();
