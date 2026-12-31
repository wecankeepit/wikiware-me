/** github.cjs: plays GitHub to a page of the finished site from a clone, and npm from the real one, kept in a folder. Nothing else is reached; what was asked for is written down. */
const fs = require('fs'), path = require('path'), { createHash } = require('crypto'), { execFileSync } = require('child_process');
const KEEP = process.env.NPM_KEPT || '/tmp/npmc'; fs.mkdirSync(KEEP, { recursive: true });
async function npm(url, accept) {
  const file = path.join(KEEP, createHash('sha1').update(url + (accept || '')).digest('hex'));
  if (!fs.existsSync(file)) {
    let r; for (let n = 0; n < 4; n += 1) { r = await fetch(url, { headers: accept ? { accept } : {} }).catch(() => null); if (r && r.status < 500 && r.status !== 429) break; await new Promise((x) => { setTimeout(x, 800 * (n + 1)); }); }
    if (!r) return { status: 502, body: Buffer.alloc(0), headers: {} };
    if (r.status !== 200) return { status: r.status, body: Buffer.alloc(0), headers: { 'access-control-allow-origin': '*' } };
    fs.writeFileSync(`${file}.${process.pid}`, Buffer.from(await r.arrayBuffer())); fs.writeFileSync(`${file}.t`, r.headers.get('access-control-allow-origin') || ''); fs.renameSync(`${file}.${process.pid}`, file);
  }
  const cors = fs.readFileSync(`${file}.t`, 'utf8');
  return { status: 200, body: fs.readFileSync(file), headers: { 'content-type': 'application/octet-stream', ...(cors ? { 'access-control-allow-origin': cors } : {}) } };
}
const files = (dir) => execFileSync('git', ['-C', dir, '-c', 'core.quotepath=off', 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\0').filter(Boolean), sha = 'a'.repeat(40);
/** What GitHub or npm would say to the address `u`, or null for any other address. */
exports.answer = async ({ stem, dir, u, accept = '', license = { spdx_id: 'MIT', name: 'MIT' } }) => {
  const open = { 'access-control-allow-origin': '*' }, json = (o, status = 200) => ({ status, headers: { ...open, 'content-type': 'application/json' }, body: JSON.stringify(o) });
  if (u.startsWith('https://api.github.com/')) {
    if (!new RegExp(`^https://api\\.github\\.com/repos/${stem}([/?]|$)`, 'i').test(u)) return json({}, 404);
    if (/\/git\/trees\//.test(u)) return json({ truncated: false, tree: files(dir).map((p) => ({ path: p, type: 'blob', size: 1 })) });
    if (/\/commits\?/.test(u)) return json([{ sha, author: { login: 'x' }, commit: { message: 'x', author: { name: 'x', date: '2026-01-01T00:00:00Z' } } }]);
    return json({ full_name: stem, description: '', stargazers_count: 1, default_branch: 'main', size: 9, license, topics: [], pushed_at: '2026-01-01T00:00:00Z' });
  }
  const raw = `https://raw.githubusercontent.com/${stem}/${sha}/`;
  if (u.startsWith(raw)) { const f = path.join(dir, decodeURIComponent(u.slice(raw.length).split('?')[0])), there = f.startsWith(dir + path.sep) && fs.existsSync(f) && fs.lstatSync(f).isFile(); return { status: there ? 200 : 404, headers: { ...open, 'content-type': 'text/plain; charset=utf-8' }, body: there ? fs.readFileSync(f) : '' }; }
  return u.startsWith('https://registry.npmjs.org/') ? npm(u, /vnd\.npm/.test(accept) ? accept : '') : null;
};
exports.github = ({ page, S, stem, dir, outside = new Set(), license }) => page.route((u) => !u.href.startsWith(S), async (x) => {
  const u = x.request().url();
  if (/^(data|blob):/.test(u)) return x.continue();
  const got = await exports.answer({ stem, dir, u, license, accept: x.request().headers().accept });
  if (got) return x.fulfill(got);
  outside.add(u.slice(0, 140)); return x.abort();
});
