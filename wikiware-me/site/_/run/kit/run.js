/**
 * run.js: compiles a repository's own source in the visitor's browser and runs it, inside a frame that can reach nothing else.
 *
 * The page around it sends { kind: 'run', files, assets } once this says 'hello'. Every file is turned from TypeScript into plain
 * JavaScript and linked as CommonJS, so a visitor's change is a change of the repository's code and not a layer over it.
 * `globalThis.WIKIWARE` is set by the repository's page: { entry(files), outside: { name: module }, aliases }.
 */
{
  const tell = (kind, more) => parent.postMessage({ wikiware: kind, ...more }, '*');
  const clean = (e) => String((e && e.message) || e).slice(0, 600);
  let ran = false;
  addEventListener('error', (e) => tell('error', { text: `${clean(e.error || e.message)}${e.lineno && !ran ? ` (line ${e.lineno})` : ''}`, early: !ran }));
  addEventListener('unhandledrejection', (e) => tell('error', { text: clean(e.reason), early: false }));
  // An app that catches its own faults only complains of them in the console: a change that adds such a complaint is a broken one too.
  for (const kind of ['error', 'warn']) {
    const real = console[kind];
    console[kind] = (...all) => { real.apply(console, all); tell('error', { text: all.map(clean).join(' ').slice(0, 600), early: false }); };
  }
  // What was pressed, by the words on it, for the record of the visit. Never what was typed.
  addEventListener('click', (e) => {
    const on = e.target.closest && e.target.closest('button,a,[role=button],summary,input[type=range],input[type=checkbox]');
    if (on) tell('press', { text: (on.innerText || on.getAttribute('aria-label') || on.type || '').trim().slice(0, 40) });
  }, true);

  const join = (from, to) => {
    const parts = from.split('/').slice(0, -1);
    for (const p of to.split('/')) { if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); }
    return parts.join('/');
  };

  function run({ files, assets }) {
    const { entry, outside = {} } = globalThis.WIKIWARE;
    const code = {};
    const wanted = [...entry(files)], seen = new Set();
    const find = (path) => [path, `${path}.ts`, `${path}.js`, `${path}/index.ts`].find((p) => p in files || p in assets);
    while (wanted.length) {
      const path = wanted.pop();
      if (seen.has(path) || path in assets) continue;
      seen.add(path);
      if (path.endsWith('.json')) { code[path] = `module.exports=${files[path]}`; continue; }
      try {
        code[path] = Sucrase.transform(files[path], { transforms: ['typescript', 'imports'], filePath: path }).code;
      } catch (e) { return tell('error', { text: `${path} does not compile: ${clean(e)}`, early: true }); }
      for (const [, , name] of code[path].matchAll(/require\(\s*(['"])([^'"]+)\1\s*\)/g)) {
        if (!name.startsWith('.')) continue;
        const at = find(join(path, name));
        if (at) wanted.push(at);
      }
    }
    const modules = {}, loaded = {};
    const load = (path) => {
      if (loaded[path]) return loaded[path].exports;
      const module = loaded[path] = { exports: {} };
      modules[path](module, module.exports, (name) => {
        if (!name.startsWith('.')) { if (name in outside) return 'default' in outside[name] ? { __esModule: true, ...outside[name] } : outside[name]; throw new Error(`${path} needs ${name}, which is not here`); }
        const at = find(join(path, name));
        if (!at) throw new Error(`${path} needs ${name}, which is not in the repository`);
        return at in assets ? assets[at] : load(at);
      });
      return module.exports;
    };
    globalThis.__linked = (path, make) => { modules[path] = make; };
    for (const [path, text] of Object.entries(code)) {
      const script = document.createElement('script');
      script.textContent = `__linked(${JSON.stringify(path)},function(module,exports,require){${text}\n})`;
      document.body.append(script);
      script.remove();
      if (!modules[path]) return;   // the browser has told what is wrong, above
    }
    try {
      const out = entry(files).map(load);
      Promise.resolve(globalThis.WIKIWARE.start?.(out, files)).then(() => { ran = true; tell('ran'); }, (e) => tell('error', { text: clean(e), early: true }));
    } catch (e) { tell('error', { text: clean(e), early: true }); }
  }
  addEventListener('message', (e) => { if (e.source === parent && e.data && e.data.kind === 'run') run(e.data); if (e.source === parent && e.data && e.data.kind === 'spot') tell('spot', spot(e.data)); if (e.source === parent && e.data && e.data.kind === 'story') story(e.data); });
  /** The part at a point, for "Point at it". A drawing has no parts, so for one it is only the place. */
  function spot({ x, y }) {
    const on = document.elementFromPoint(x, y);
    if (!on) return { text: '' };
    const place = `${Math.round((100 * x) / innerWidth)}% from the left and ${Math.round((100 * y) / innerHeight)}% from the top of the app`;
    if (on.tagName === 'CANVAS' || on.tagName === 'IFRAME') return { text: `What is drawn at ${place}.` };
    const at = where(on);
    const was = on.style.outline; on.style.outline = '3px solid #2f80ed'; setTimeout(() => { on.style.outline = was; }, 2500);
    return { text: `${on.outerHTML.replace(/\s+/g, ' ').slice(0, 600)}, at ${place}.`, at };
  }
  /** Where an element is, for its question mark later: from the nearest one with a name of its own. '' for the page as a whole. */
  function where(on) {
    const steps = [];
    for (let e = on; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const own = e.id && `#${CSS.escape(e.id)}`;
      if (own && document.querySelectorAll(own).length === 1) return [own, ...steps].join(' > ');
      steps.unshift(`${CSS.escape(e.localName)}:nth-of-type(${[...(e.parentElement?.children || [])].filter((x) => x.localName === e.localName).indexOf(e) + 1})`);
    }
    return steps.length ? ['body', ...steps].join(' > ') : '';
  }
  /** The question marks at the parts that somebody pointed at (came.js), once for each page that is opened. */
  function story({ marks, places }) {
    if (document.querySelector('wikiware-story-marks')) return;
    new Function(`return (${marks})`)()((m) => parent.postMessage({ wikiware: 1, ...m }, '*'), places);
  }
  tell('hello');
}
