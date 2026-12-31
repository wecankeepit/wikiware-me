/**
 * server.js: the small server that a repository brings along, run in this browser (/_/run/serve/), for one visitor. Its page is one that the server writes, or the repository's
 * web app, built (made.js), which then asks this server. What the server saves goes to `data` (keep.js), and comes back the next time.
 */
import { el } from './dom.js';
import { WHY } from './check.js';
import { make as build } from './made.js';
import { rawOf, textOf } from './twin.js';

const NPM = 'https://registry.npmjs.org', LONGEST = 150_000;
const TEMPLATE = /\.(ejs|pug|jade|hbs|handlebars|mustache|njk|html?|css)$/i, ASIDE = /(^|\/)(node_modules|client|frontend|dist|build|tests?|docs?|coverage)\/|\.min\./;

/** `client`: whether the repository also holds a web app that has to be built. Gives { make, ask, visit, keepNow, end }. */
export function server({ t, paths, client, data, say = () => {} }) {
  let frame = null, over = null, serving = null, app = null, page = null, count = 0, live = Object.values(data.rows).some((x) => Object.keys(x).length), trying = false, held = [];
  const open = new Map(), post = (m) => frame.contentWindow.postMessage(m, '*');
  const asked = (m) => new Promise((done) => { count += 1; open.set(count, done); post({ kind: 'ask', n: count, ...m }); });
  const keepNow = () => { for (const x of held.splice(0)) data.put(...x); };
  // A server fills its tables when it starts. That is kept only once the visitor has sent it something, so that looking around stores nothing.
  const touched = (ask) => { if (live || /^(GET|HEAD|OPTIONS)$/.test(ask.method)) return; live = true; if (!trying) keepNow(); };
  function stop() { frame?.end(); frame = null; for (const done of open.values()) done({ status: 503, headers: [], body: new Uint8Array(), url: '/' }); open.clear(); }

  /** Starts it afresh with these texts and with what is kept. */
  function start(texts) {
    stop(); held = [];
    const mine = el('iframe', { src: '/_/run/serve/index.html', title: 'The server', sandbox: 'allow-scripts', hidden: true, 'aria-hidden': 'true' }); frame = mine;
    return new Promise((done, fail) => {
      let quiet; const no = (stage, text) => { clearTimeout(late); clearTimeout(quiet); fail(Object.assign(new Error(text), { stage })); };
      const late = setTimeout(() => no('long', 'It took longer than two and a half minutes.'), LONGEST), out = {};
      const hear = ({ source, data: m }) => {
        if (source !== mine.contentWindow || !m) return;
        if (m.kind === 'hello') mine.contentWindow.postMessage({ kind: 'start', job: { paths, over: texts, rawBase: rawOf(t), registry: NPM }, rows: data.rows }, '*');
        if (m.kind === 'log') say(String(m.text).slice(0, 80));
        if (m.kind === 'bundled') { out.source = m.source; say('Starting its server'); quiet = setTimeout(() => no('start', 'It did not start within 40 seconds.'), 40_000); }
        if (m.kind === 'listening') { clearTimeout(late); clearTimeout(quiet); done(out); }
        if (m.kind === 'failed') no(String(m.stage), String(m.text));
        if (m.kind === 'answer') { open.get(m.n)?.(m); open.delete(m.n); }
        if (m.kind === 'routes') open.get('routes')?.(m.list);
        if (m.kind === 'saved') { const row = [String(m.what), String(m.key), m.value]; if (live && !trying) data.put(...row); else held.push(row); }
      };
      addEventListener('message', hear);
      mine.end = () => { clearTimeout(late); clearTimeout(quiet); removeEventListener('message', hear); mine.remove(); };
      document.body.append(mine);
    });
  }
  const routes = () => new Promise((done) => { open.set('routes', done); post({ kind: 'routes' }); setTimeout(() => done([]), 1500); });
  const written = (r) => ({ html: r.page || `<html><body><pre>${(r.plain || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre></body></html>`, js: '', css: '', publics: {}, publicBase: '', base: '/', server: true, visited: true, at: r.url, cookie: r.cookie });
  /** The next page that the server writes, or null and the address when it leads elsewhere. */
  async function visit(ask) { touched(ask); const r = await asked({ visit: true, ask }); return r.away ? { away: r.away } : { job: (page = written(r)) }; }
  /** Text files that the server hands out or fills in: they are its source too. */
  async function templates(source) {
    const more = paths.filter((p) => !(p in source) && !ASIDE.test(p) && (TEMPLATE.test(p) || /(^|\/)(public|static|views)\/.*\.js$/.test(p))).slice(0, 40), got = await Promise.all(more.map((p) => textOf(t, p).catch(() => '')));
    return Object.fromEntries(more.map((p, i) => [p, got[i]]).filter(([, c]) => typeof c === 'string' && c && c.length < 60_000));
  }
  const differ = (a, b, has) => Object.keys({ ...a, ...b }).some((p) => p in has && a?.[p] !== b?.[p]);

  return {
    /** Runs these texts. Gives what built.js shows, and in `source` the texts that it is all made of. A failure has .stage. */
    async make({ over: texts = {} } = {}) {
      const before = over || {}, first = !serving; let r;
      const making = client && (!app || differ(before, texts, app.source)) ? build({ t, paths, over: texts, say: first ? () => {} : say }) : null; making?.catch(() => {});
      if (first || !frame || differ(before, texts, serving.source)) { const got = await start(texts), extra = serving?.extra || await templates(got.source); serving = { extra, source: { ...got.source, ...extra }, routes: await routes() }; }
      over = texts;
      r = await Promise.race([asked({ visit: true, ask: { method: 'GET', url: '/', headers: { accept: 'text/html' } } }), new Promise((done) => { setTimeout(done, 30_000); })]);
      if (!r) throw Object.assign(new Error('It gave no answer for 30 seconds.'), { stage: 'start' });
      const page0 = r.page && r.status < 400 ? new DOMParser().parseFromString(r.page, 'text/html') : null, full = page0?.querySelectorAll('body *:not(script,style)').length > 2;
      const words = page0 && (full || !/^\s*[[{]/.test(page0.body.textContent));   // data for programs, sent as if it were a page, is none
      if (client && !full) { if (making) app = await making; page = { ...app, server: true, routes: serving.routes }; } else if (words) page = written(r); else throw Object.assign(new Error(WHY.program), { stage: 'program' });
      return { ...page, source: { ...serving.source, ...(page.visited ? {} : app.source) } };
    },
    ask: (ask) => { touched(ask); return asked({ ask }); },
    visit,
    /** While a wish is tried, what the server saves waits; what the last run saved is kept in the end. */
    try: (on) => { trying = on; if (!on && live) keepNow(); },
    end: stop,
  };
}
