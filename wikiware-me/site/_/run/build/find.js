/**
 * find.js: where in a repository the web app is that has to be built, and whether builder.js understands how it is made.
 * check.js asks it before anything is built, builder.js when it starts, so both speak of the same app.
 */
const dirOf = (p) => p.slice(0, p.lastIndexOf('/') + 1).replace(/\/$/, '');
const join = (...p) => p.filter(Boolean).join('/');
const FRAMES = [
  ['next', (d) => d.next], ['nuxt', (d) => d.nuxt || d.nuxt3], ['sveltekit', (d) => d['@sveltejs/kit']], ['angular', (d) => d['@angular/core']], ['astro', (d) => d.astro], ['remix', (d) => d['@remix-run/react'] || d['@react-router/dev']],
  ['gatsby', (d) => d.gatsby], ['native', (d) => d['react-native'] || d.expo], ['electron', (d) => d.electron && !d.vite && !d['react-scripts']], ['cra', (d) => d['react-scripts'] || d['react-app-rewired'] || d['@craco/craco']],
  ['vuecli', (d) => d['@vue/cli-service']], ['vite', (d) => d.vite || d['rolldown-vite']], ['parcel', (d) => d.parcel || d['parcel-bundler']], ['webpack', (d) => d.webpack || d['laravel-mix']], ['rollup', (d) => d.rollup], ['ember', (d) => d['ember-source']],
];
export const UNABLE = { nuxt: 'Nuxt', sveltekit: 'SvelteKit', astro: 'Astro', remix: 'Remix', gatsby: 'Gatsby', native: 'React Native', electron: 'Electron', ember: 'Ember', solid: 'Solid' };
const PAGES = ['index.html', 'src/index.html', 'public/index.html', 'client/index.html', 'app/index.html', 'src/template.html', 'src/public/index.html', 'template/index.html', 'src/client/index.html', 'public/index.ejs', 'src/index.ejs'];
const ASIDE = /(^|\/)(node_modules|examples?|tests?|__tests__|[\w-]*fixtures|templates?|template-[\w-]+|docs?|e2e|playgrounds?|sandbox|[\w-]*bench[\w-]*|[\w-]+-private|dist|build)\//;

/** Every web app in it, the likeliest first: { dir, pkg, kind, page }. */
export async function find(paths, read) {
  const has = new Set(paths), out = [];
  const all = paths.filter((p) => /(^|\/)package\.json$/.test(p) && !ASIDE.test(p) && p.split('/').length < 5).sort((a, b) => a.split('/').length - b.split('/').length).slice(0, 30);
  for (const [p, text] of await Promise.all(all.map(async (x) => [x, await read(x)]))) {
    let pkg; try { pkg = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { continue; }
    if (!pkg || typeof pkg !== 'object') continue;
    const deps = { ...pkg.peerDependencies, ...pkg.devDependencies, ...pkg.dependencies }, dir = dirOf(p);
    let kind = FRAMES.find(([, is]) => is(deps))?.[0];
    if (!kind) continue;
    if (deps['solid-js'] && !UNABLE[kind]) kind = 'solid';
    const page = PAGES.find((f) => has.has(join(dir, f)));
    const server = !page && !['next', 'nuxt', 'sveltekit', 'angular', 'astro', 'remix', 'gatsby', 'native'].includes(kind);
    const web = deps.react || deps.vue || deps.svelte || deps.preact || deps['solid-js'] || deps.lit;
    out.push({ dir, pkg, kind, page: page && join(dir, page), web: !!web, score: (server ? 0 : 10) + (web ? 5 : 0) + (kind === 'native' || kind === 'electron' ? -8 : 0) + (/(^|\/)(client|frontend|web|app|ui|site|www)$/.test(dir) ? 2 : 0) - dir.split('/').filter(Boolean).length });
  }
  return out.sort((a, b) => b.score - a.score);
}
/** Whether builder.js can make something of it: it knows the tool, and there is a page to start in. */
export const able = (app) => !UNABLE[app.kind] && !!(app.page || ['next', 'angular'].includes(app.kind) || (app.web && app.kind === 'webpack'));
export const choose = (found) => found.find(able) || found[0];

const CODE = /\.([cm]?[jt]sx?|vue|svelte|css|s[ac]ss|less|html?)$/i, NOT = /(^|\/)(node_modules|dist|build|coverage|\.[^/]+|public|e2e|__tests__|__mocks__|tests?)\/|\.(test|spec|stories|config|min)\.|\.d\.ts$|(^|\/)\.[^/]*$/i;
/** The files that say what such an app does, for an AI that describes it. */
export function sourcesOf({ dir, page }, paths, most = 120) {
  return [...new Set([page, ...paths.filter((p) => (!dir || p.startsWith(`${dir}/`)) && CODE.test(p) && !NOT.test(p)).sort((a, b) => a.split('/').length - b.split('/').length)])].filter(Boolean).slice(0, most);
}
