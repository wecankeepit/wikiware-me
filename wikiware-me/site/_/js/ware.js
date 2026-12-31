/**
 * ware.js: wikiware.me/<owner>/<repo>/ware, the app itself, with the wikiware box at its foot. The app's files come from GitHub into this browser, are put together in a
 * sealed frame, and run there. A wish goes to free AI or the visitor's own with that source (own.js); the answer becomes a patch that has to run before it is kept, in this browser only.
 */
import { el, link, away } from './dom.js';
import { mount } from './wikiware/box.js';
import { ownAI } from './own.js';
import { wayBack } from './foot.js';
import { came, telling, told } from './came.js';
import { diff, doubt, parse, patched, question, reason, replace, withAll } from './changes.js';
import { drawPatch } from './repo.js';
import { reach } from './check.js';
import { rawOf, textOf } from './twin.js';
import { make, refused } from './made.js';
import { server } from './server.js';
import { keeper } from './keep.js';
import { askLink, keptLine } from './kept.js';
import { DATA, active, openBranch, shareBranch, visited } from './store.js';

const json = (path) => fetch(path).then((r) => r.json());

/** Runs `t` in `view`. `how` is what check.js said. Gives a function that takes it all away again. */
export async function ware(view, t, how) {
  const serves = how.how === 'server', built = how.how === 'build' || serves;   // both show what built.js runs, and are covered until something is to be seen
  const frame = el('iframe', { id: 'app', className: built ? 'covered' : '', title: t.meta.about || t.stem, sandbox: 'allow-scripts allow-forms' }), wait = el('p', { id: 'wait', role: 'status' }, t.files ? 'Starting' : 'Fetching the app from GitHub');
  view.replaceChildren(el('main', { id: 'stage' }, frame, wait));
  const gone = new AbortController(), here = { signal: gone.signal };
  const listen = (on, type, go, more = {}) => on.addEventListener(type, go, { ...here, ...more });

  // ---- The files, and the versions they come in
  const recipe = how.how === 'recipe' ? await json(`/_/apps/${how.id}.json`) : null;
  const at = recipe ? { ...t, sha: recipe.commit } : t, paths = t.tree.filter((f) => !f.dir).map((f) => f.path);
  // An app that has to be built is built once before anything else shows, since that says whether it can be, and which files it is made of.
  const no = (stage, text) => Object.assign(new Error(text), { refused: refused(stage, text) });
  const say = (words) => { wait.textContent = `${words}. The first time takes 5 to 60 seconds.`; };
  let made = null, back = null, kept = null;
  if (serves) {
    say('Putting its server together');
    const given = /^#data=(\d+\.[0-9a-f]{64})$/.exec(location.hash)?.[1]; if (given) history.replaceState(null, '', location.pathname + location.search);
    if (given) wait.hidden = true;
    const link = given && await askLink(view, t.stem) ? given : undefined; wait.hidden = false;
    kept = keeper({ ...DATA, app: t.stem.toLowerCase(), link }); await kept.load();
    back = server({ t: at, paths, client: how.or.how === 'build', data: kept, say });
    try { made = { all: null, got: await back.make() }; } catch (e) { back.end(); gone.abort(); if (how.or.how) return ware(view, t, how.or); throw no(e.stage, e.message); }
    listen(document, 'visibilitychange', () => { if (document.hidden) void kept.flush(); });
  }
  if (how.how === 'build') { say('Building the app from its source'); made = { all: null, got: await make({ t: at, paths, say }).catch((e) => { throw no(e.stage, e.message); }) }; }
  const files = recipe ? {} : built ? made.got.source : await reach(how.page, paths, (p) => textOf(t, p));
  if (built) made.all = files;
  const same = (a, b) => a === b || (Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((f) => a[f] === b[f]));
  for (const f of recipe?.files || []) {
    let text = await textOf(at, f);
    if (text === undefined) throw new Error('GitHub did not give all of its files.');
    for (const [, from, into] of (recipe.repairs || []).filter((r) => r[0] === f)) text = text.replace(from, () => into);
    files[f] = text;
  }
  const series = recipe?.series || [], fixed = recipe ? Object.keys(files).filter((f) => !recipe.shown.includes(f)) : [];
  const shown = (all) => Object.fromEntries(Object.entries(all).filter(([f]) => !fixed.includes(f)));
  const assets = Object.fromEntries((recipe?.assets || []).map((f) => [f, rawOf(at) + f]));
  const mainOf = (n = series.length) => withAll(files, series.slice(0, n));
  let from = { commit: at.sha, main: series.length }, below = mainOf(), branch = [], sharedAs = '';
  const filesNow = () => withAll(below, branch);
  const key = `ware:${t.stem.toLowerCase()}`;
  const keep = () => { try { localStorage.setItem(key, JSON.stringify({ from, sharedAs, changes: branch })); } catch { /* lasts for this visit */ } };

  // ---- Running it
  let waiting = null, moved = false, learning = true,   // `moved`: the visitor went on to another page of the server's
     page = '', spotted = null;
  const usual = new Set(), steps = [];
  // With a server of its own, what stands on the app's screen may be the visitor's data, which nobody else gets: no words from there go into a visit.
  const note = (text) => { if (steps[steps.length - 1] !== text) steps.push(text); };
  listen(document, 'visibilitychange', () => { if (document.hidden && steps.length) { visited(t.stem, steps.splice(0)).catch(() => {}); } });
  /** Runs these files afresh. Gives the first fault that the untouched code does not have, or '' after a quiet spell. */
  let asked = 0;
  async function run(all, quiet = 2000) {
    waiting?.('stopped'); wait.hidden = false; const mine = ++asked; if (moved && back) { moved = false; made.all = {}; }
    if (built && !same(made.all, all)) {
      wait.textContent = 'Building it again';
      try { const got = await (back ? back.make({ over: all }) : make({ t: at, paths, over: all })); if (mine !== asked) return 'stopped'; made = { all, got }; } catch (e) { if (mine !== asked) return 'stopped'; wait.hidden = true; return `It could not be built: ${e.message.slice(0, 900)}`; }
    }
    return new Promise((done) => {
      let calm;
      const late = setTimeout(() => end('It did not start within 40 seconds.'), 40_000);
      const end = (fault) => { clearTimeout(late); clearTimeout(calm); if (waiting === end) waiting = null; wait.hidden = true; if (!learning && fault !== 'stopped') { frame.dataset.calm = 'yes'; if (fault) frame.dataset.fault = fault; } done(fault); };
      waiting = end; end.files = all;
      end.ran = () => { wait.hidden = true; clearTimeout(calm); calm = setTimeout(() => end(''), quiet); };
      frame.classList.toggle('covered', built); delete frame.dataset.calm; delete frame.dataset.fault;
      frame.src = `/_/run/${recipe ? how.id : built ? 'built' : 'page'}.html?${Date.now()}`;
    });
  }
  listen(window, 'message', (e) => {
    if (e.source !== frame.contentWindow || !e.data) return;
    const { wikiware: kind, text } = e.data;
    if (kind === 1) story?.hear(e.data);
    if (back && kind === 'ask') { const from = frame.contentWindow; void back.ask(e.data.ask).then((r) => { if (from === frame.contentWindow) from.postMessage({ ...r, kind: 'answer', n: e.data.n }, '*'); }); return; }
    if (back && kind === 'visit') { void back.visit(e.data.ask).then((r) => { if (r.away) { away_(r.away); return; } if (gone.signal.aborted) return; made.got = { ...r.job, source: made.got.source }; moved = true; frame.src = `/_/run/built.html?${Date.now()}`; }); return; }
    if (kind === 'hello' && built && (waiting?.files || moved)) { const { source, stats, warn, ...job } = made.got; frame.contentWindow.postMessage({ kind: 'run', job }, '*'); } else if (kind === 'hello' && waiting?.files) frame.contentWindow.postMessage({ kind: 'run', files: waiting.files, assets, page: how.page, at: page, raw: rawOf(at) }, '*');
    // The keys go to the app from the start, unless the visitor is already writing somewhere.
    if (kind === 'ran' && (!document.activeElement || document.activeElement === document.body)) frame.focus({ preventScroll: true });
    // A built page has something to show only a while after it has loaded, and it stays covered until it is known that this is no sign-in.
    if (built && kind === 'shown') { frame.classList.remove('covered'); if (waiting) waiting.ran?.(); else tell(); }
    if (built && !moved && (kind === 'blank' || kind === 'signin')) {
      if (made.all === files) giveUp(kind);
      else { if (kind === 'signin') frame.classList.add('covered'); waiting?.(kind === 'blank' ? 'Its page stays empty.' : 'It opens with a password field, which no page here may have.'); }
    }
    if (kind === 'ran' && !built) { if (e.data.page) page = String(e.data.page); if (waiting) waiting.ran?.(); else tell(); }
    if (kind === 'press' && text && !serves) note(`Pressed "${String(text).slice(0, 40)}"`);
    if (kind === 'spot') spotted?.(e.data);
    if (kind === 'leave') away_(String(e.data.to));
    if (kind === 'error') {
      const said = String(text).slice(0, 600);
      if (learning) { usual.add(said); if (e.data.early && recipe) waiting?.(said); } else if (!usual.has(said)) { if (waiting) waiting(said); else if (!serves) note(`Fault: ${said.slice(0, 120)}`); }
    }
  });
  /** The app as its maker left it shows nothing, or a sign-in: the first page says so instead (main.js). */
  function giveUp(stage) { if (!gone.signal.aborted) dispatchEvent(new CustomEvent('refused', { detail: { stem: t.stem, ...refused(stage) } })); }
  // A link of the app that leads elsewhere is offered, never followed by itself: the app is a stranger's.
  function away_(to) { let u; try { u = new URL(to); } catch { return; } if (!/^https?:$/.test(u.protocol)) return; box.tell(`That link leads to ${u.hostname}, outside this app.`); offer.replaceChildren(away(u.href, {}, `Open ${u.hostname}`)); }

  // ---- The box: the same one as on every wikiware site
  let aimed = null;   // { text, at, page }: the part that was pointed at
  listen(window, 'click', (e) => {   // before the box takes the click: where in the app it was
    if (box.host.shadowRoot.querySelector('.aim').hidden || e.composedPath().includes(box.host)) return;
    const r = frame.getBoundingClientRect(); aimed = null;
    spotted = (m) => { aimed = m.text ? { text: String(m.text).slice(0, 800), at: String(m.at || ''), page: String(m.page || '') } : null; };
    frame.contentWindow.postMessage({ kind: 'spot', x: e.clientX - r.left, y: e.clientY - r.top }, '*');
  }, { capture: true });
  const app = { stem: t.stem, what: recipe?.what || t.meta.about, notes: recipe?.changed, facts: recipe?.facts }, data = Object.fromEntries(fixed.map((f) => [f, files[f]]));
  // How it came to be: the passages of the changes that are in it. Nothing while a wish is worked on, since what runs then may not stay.
  let story = null, busy = 0;
  const tell = () => { if (!busy) story?.show([...series.slice(0, from.main), ...branch], page); };
  /** Writes the passage of a change that was kept, after the visitor has the answer. Without one the change simply has no passage. */
  async function writeUp(change, spot) {
    for (const again of [false, true]) {
      const got = await ai.ask(telling({ app, wish: change.wish, spot: spot?.text, say: change.say.split('\n\nPlease look')[0], again }), seat, here).then((x) => told(x.text, change.wish), () => null);
      if (gone.signal.aborted || !branch.includes(change)) return;
      if (!got) continue;
      change.story = { text: got.text, ...(spot?.at ? { at: spot.at, page: spot.page, name: got.name || 'this part' } : {}) };
      sharedAs = ''; keep(); draw(); tell(); return;
    }
  }
  const wish = async (what) => { busy += 1; back?.try(true); try { return await change(what); } finally { busy -= 1; if (!busy) back?.try(false); tell(); } };
  async function change({ target, messages }) {
    const say = (words) => Object.assign(new Error(words), { say: words });
    const wanted = messages[messages.length - 1].content;
    if (learning) await ready;
    note(`Asked: ${wanted.slice(0, 600)}`);
    const before = filesNow(), faults = [];
    let first = null;   // the first change that ran, though a second AI doubted it
    const take = ({ got, patch, why }) => {
const words = `${got.say || 'Done.'}${why ? '\n\nPlease look whether this is what you wanted: a second AI isn\u2019t sure. If it isn\u2019t, say what is different.' : ''}`;
      const made = { wish: wanted.slice(0, 1000), say: words.slice(0, 1000), patch };
      branch.push(made); active(t.from || [t.stem], true); sharedAs = ''; keep(); draw(); void writeUp(made, target && aimed); aimed = null;
      note(`Answered: ${words.slice(0, 200)}`); note(why ? 'It ran and was kept, with a doubt' : 'It ran and was kept');
      return { say: words, css: '', later: false };
    };
    for (let turn = 0; turn < 4; turn += 1) {
      let text, got;
      try { ({ text } = await ai.ask(question({ app, files: shown(before), data, earlier: branch, talk: messages, spot: target && aimed?.text, faults }), seat, here)); } catch (e) { if (first) break; if (faults.length) await run(before); throw say(e.message); }
      let fault = '';
      try {
        got = parse(text);
        if (!got.edits.length) { if (first) break; if (faults.length) await run(before); note(`Answered: ${got.say.slice(0, 200)}`); return { say: got.say || 'No change was made.', css: '', later: false }; }
        const next = replace(shown(before), got.edits), patch = diff(before, { ...before, ...next });
        fault = await run({ ...before, ...next });
        if (!fault) {
          const why = reason(await ai.ask(doubt({ app, files: { ...before, ...next }, data, wish: wanted, spot: target && aimed?.text, say: got.say, patch }), seat, here).then((x) => x.text, () => ''));
          if (!why) return take({ got, patch, why });
          if (first) break;   // two that ran and were doubted: the first one stays, since later tries tend to be worse
          first = { got, patch, why, all: { ...before, ...next } };
          fault = `It ran, but a check found: ${why}\nIf that is right, answer with a change that does it. If the check is wrong, give the same change again.`;
        }
      } catch (e) { fault = e.message; }
      if (fault === 'stopped') throw say('Stopped.');
      note(`Did not work: ${fault.slice(0, 120)}`);
      faults.push(fault);
    }
    if (first) { await run(first.all); return take(first); }
    await run(before);
    return { say: 'No change came out that runs, after four tries, so nothing was kept. Other words may help, or a smaller step.', css: '', later: false };
  }
  let box = null;
  const ai = ownAI({ takes: 'wish', changed: () => account.changed?.(), problem: (words) => box?.tell(words), luggage: () => { keep(); return { wish: draft }; } });
  let draft = '';
  const account = { get line() { return ai.line; }, act(typed) { draft = typed; ai.act(); } };
  box = mount({ home: false, mark: true,
    name: key, site: t.stem, ask: wish, room: 'site', answers: 'box', suggestions: recipe?.tries || ['Make the text larger', 'Use other colors', 'How does this work?'],
    note: `Changes you ask for apply only to your copy of this app, kept in this browser. What you ask${serves ? '' : ' and press'} is saved without your name to help improve it, and goes to AI models, some of them free services that may keep it.`,
    account, code: t.files ? '' : `https://github.com/${t.stem}`,   // an app written or combined here has no repository of its own
    onEvent: (kind) => { if (kind === 'opened') note('Opened the box'); },
  });
  if (ai.brought) { box.host.shadowRoot.querySelector('#wish').value = ai.brought.wish || ''; box.open(); }
  const inside = box.host.shadowRoot, slot = inside.querySelector('slot.mark');
  slot?.classList.remove('mark'); story = came(frame, box.host, slot);
  inside.append(el('style', {}, `.open[hidden]~.under{display:none}
    .more{display:flex;flex-wrap:wrap;gap:2px 14px;align-items:center;color:var(--soft);font-size:12.5px;margin-top:2px}.more a,.more button{color:var(--ink);text-decoration:underline;padding:5px 0}
    select{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--edge);border-radius:8px;height:30px;max-width:230px;padding:0 6px}
    details{flex-basis:100%}summary{cursor:pointer;padding:5px 0;color:var(--ink)}.kept p{margin:4px 0}.kept button{margin-right:16px}pre{max-height:32vh;overflow:auto;margin:4px 0;padding:8px 0;border:1px solid var(--edge);border-radius:8px;font:12px/1.5 ui-monospace,Menlo,monospace;color:var(--ink)}
    pre span{display:block;padding:0 10px;white-space:pre;width:max-content;min-width:100%}pre .add{background:#2ea04333}pre .del{background:#f8514933}pre .at{color:var(--soft)}`));
  wayBack(box, [['/', 'wikiware.me'], [`/${t.stem}`, t.stem]], `/${t.stem}/wiki`);
  const go = (to) => dispatchEvent(new CustomEvent('go', { detail: to }));
  const seat = el('div', { hidden: true }), offer = el('span'), tools = el('div', { className: 'more' });
  box.under.append(seat, tools, ...(kept ? [el('div', { className: 'more' }, keptLine(kept, `/${t.stem}/ware`, (words) => box.tell(words)))] : []));
  listen(box.under, 'click', (e) => { const a = e.target.closest('a[href^="/"]'); if (a) { e.preventDefault(); go(a.getAttribute('href')); } });

  const button = (text, onclick) => el('button', { type: 'button', onclick }, text);
  async function stand(version) {
    if (learning || box.host.shadowRoot.querySelector('.box').getAttribute('aria-busy') === 'true') return draw();
    branch = []; sharedAs = ''; from = { commit: at.sha, main: version === 'main' ? series.length : 0 }; below = mainOf(from.main);
    keep(); draw(); note(version === 'main' ? 'Opened the main version' : 'Opened the original'); await run(below); tell();
  }
  function draw() {
    const n = series.length, pick = el('select', { 'aria-label': 'Version' }, ...(branch.length ? [el('option', { value: 'mine' }, `Your version, ${branch.length} change${branch.length > 1 ? 's' : ''}`)] : []),
      n ? el('option', { value: 'main' }, `wikiware's version, ${n} change${n > 1 ? 's' : ''}`) : null, el('option', { value: 'original' }, t.files ? 'As first written' : 'Original from GitHub'));
    pick.value = branch.length ? 'mine' : from.main ? 'main' : 'original';
    pick.onchange = () => { if (pick.value !== 'mine') stand(pick.value); };
    const share = button(sharedAs ? 'Copy the link' : 'Share', async () => {
      try {
        if (!sharedAs) { sharedAs = await shareBranch({ app: t.stem, name: (branch[0]?.wish || t.stem).split('\n')[0], from, changes: t.files ? [{ files: t.files, from: t.from }, ...branch] : branch }); keep(); note('Shared the version'); }
        const to = `${location.origin}/${t.stem}/ware?version=${sharedAs}`;
        try { await navigator.clipboard.writeText(to); box.tell('The link to your version is copied.'); } catch { box.tell(to); }
        draw();
      } catch { box.tell('It could not be shared. Try again.'); }
    });
    tools.replaceChildren(...[pick, ...(branch.length ? [button('Undo the last change', async () => { branch = branch.slice(0, -1); sharedAs = ''; keep(); draw(); note('Undid the last change'); await run(filesNow()); tell(); })] : []), branch.length || t.files ? share : null,
      link(`/${t.stem}`, 'Code'), link(`/${t.stem}/wiki`, 'What guides upkeep'), offer,
      ...(branch.length ? [el('details', {}, el('summary', {}, 'Read the code that changed'), ...branch.map((c) => drawPatch(c.patch, c.wish.split('\n')[0])))] : [])].filter(Boolean));
  }

  // ---- The untouched code first, to learn which faults it has by itself. Then the version that is shown.
  async function place(changes, on) {
    for (const n of [...new Set([series.length, on.commit === at.sha ? on.main : 0])]) {
      try { const base = mainOf(Math.min(n, series.length)), all = withAll(base, changes); if (await run(all, 1200)) continue; from = { commit: at.sha, main: n }; below = base; branch = changes; return true; } catch { /* the next */ }
    }
    return false;
  }
  const changed = () => { try { const b = JSON.parse(localStorage.getItem(key)); return b?.changes?.length ? b : null; } catch { return null; } };
  const ready = (async () => {
    draw();
    wait.textContent = 'Starting';
    const wrong = await run(files, 1200);
    if (wrong === 'stopped') return;
    learning = false;
    const asked = new URLSearchParams(location.search).get('version'), other = asked && await openBranch(asked).catch(() => null);
    if (other) other.changes = other.changes.filter((c) => c.patch);
    const mine = other && other.app.toLowerCase() === t.stem.toLowerCase() ? other : changed();
    if (asked && mine !== other) box.tell('That shared version was not found, so this is the usual one.');
    if (mine && await place(mine.changes, mine.from)) { sharedAs = other === mine ? asked : mine.sharedAs || ''; if (other !== mine) keep(); else box.tell(`This is a version somebody shared: ${other.name}`); draw(); return; }
    if (mine) box.tell('The changes don\u2019t fit the newest version of the app, so this is the main one.');
    if (series.length) await run(below); else { frame.dataset.calm = 'yes'; }
  })();
  void ready.then(tell);
  return () => {
    story.end();
    if (steps.length) visited(t.stem, steps.splice(0)).catch(() => {});
    waiting?.('stopped'); gone.abort(); back?.end(); void kept?.flush(); ai.close(); box.host.remove(); document.querySelectorAll('wikiware-answers').forEach((x) => x.remove());
    document.documentElement.style.removeProperty('--wikiware-room');
  };
}
