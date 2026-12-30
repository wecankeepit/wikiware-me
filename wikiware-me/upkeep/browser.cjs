// Opens a built copy of the site in Chromium, as a visitor would. Used by upkeep.mjs; needs Playwright on NODE_PATH.
// GitHub is answered from the clones in the work folder, so that a commit can be tried that only a rehearsal has.
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { chromium, devices } = require('playwright');
const repos = require('../repos.json');

/** The two ways an app has to work: a window on a desk, and a phone, which says that it is one. */
const WAYS = { 'on a desk': { viewport: { width: 1200, height: 800 } }, 'on a phone': devices['iPhone 15'] };
const free = { 'access-control-allow-origin': '*' };

/** Runs `work(open)`; open(id, { way }) gives a page on which that app has finished its first run. `folder` holds public/ and firebase.json. */
async function visit(folder, clones, work) {
  const { serve } = await import('../test/serve.mjs'), site = await serve(folder), git = (id, ...a) => execFileSync('git', a, { cwd: join(clones, id), maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  try {
    return await work(async (id, { way = 'on a desk' } = {}) => {
      const context = await browser.newContext(WAYS[way]), page = await context.newPage(), { repo } = repos.find((r) => r.id === id);
      await context.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
      await context.route('https://api.github.com/**', (r) => {
        const part = new URL(r.request().url()).pathname.split('/')[4] || '';
        r.fulfill({ headers: free, json: part === '' ? { full_name: repo, default_branch: 'main', license: { spdx_id: 'MIT', name: 'MIT License' }, size: 1 }
          : part === 'git' ? { tree: git(id, 'ls-tree', '-r', '--name-only', '-z', 'HEAD').toString().split('\0').filter(Boolean).map((path) => ({ path, type: 'blob' })) }
            : part === 'commits' ? [{ sha: git(id, 'rev-parse', 'HEAD').toString().trim(), commit: { message: 'x', author: { name: 'x', date: '2026-01-01' } } }] : [] });
      });
      await context.route('https://raw.githubusercontent.com/**', (r) => {
        const [, , , sha, ...path] = new URL(r.request().url()).pathname.split('/').map(decodeURIComponent);
        try { r.fulfill({ headers: free, contentType: /\.jpg$/.test(path.at(-1)) ? 'image/jpeg' : 'text/plain; charset=utf-8', body: git(id, 'show', `${sha}:${path.join('/')}`) }); } catch { r.fulfill({ status: 404, headers: free, body: '' }); }
      });
      await page.goto(`http://127.0.0.1:${site.port}/${repo}/ware`);
      await page.waitForFunction(() => document.querySelector('#app')?.dataset.calm === 'yes', null, { timeout: 120000 });
      return page;
    });
  } finally { await browser.close(); site.close(); }
}
module.exports = { visit, WAYS };
