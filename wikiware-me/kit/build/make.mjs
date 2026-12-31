// make.mjs: bundles the tools that the builder in the visitor's browser needs (site/_/run/build/). build.mjs calls it.
//   make(<folder with node_modules>, <output folder>)
import { createRequire } from 'node:module'; import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
export async function make(mods, out) {
const req = createRequire(join(mods, 'x.js')), esbuild = req('esbuild'), here = dirname(fileURLToPath(import.meta.url));
mkdirSync(out, { recursive: true });
const nm = join(mods, 'node_modules'), pre = JSON.stringify(readFileSync(join(nm, 'tailwindcss3/src/css/preflight.css'), 'utf8'));
const FAKE = {
  fs: `const no=()=>{throw new Error('no files here')};export const readFileSync=(p)=>/preflight/.test(p)?${pre}:no(),existsSync=()=>false,statSync=no,promises={},readFile=no,realpathSync=(p)=>p,lstatSync=no,mkdirSync=no,writeFileSync=no;export default {readFileSync,existsSync,statSync,promises,readFile,realpathSync,lstatSync,mkdirSync,writeFileSync};`,
  'fast-glob': `const sync=()=>[];export {sync};export default {sync,generateTasks:()=>[]};`, jiti: 'export default ()=>()=>({})', chokidar: 'export default {}', os: 'module.exports={platform:()=>"linux",cpus:()=>[],tmpdir:()=>"/tmp",type:()=>"Linux",homedir:()=>"/",arch:()=>"x64",release:()=>""}',
};
const fake = { name: 'fake', setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => { const id = a.path.replace(/^node:/, '');
    if (FAKE[id]) return { path: id, namespace: 'fake' };
    if (id === 'path') return { path: req.resolve('path-browserify') };
    if (id === 'url') return { path: 'url', namespace: 'empty' };
    if (['crypto', 'module', 'tty', 'util', 'v8', 'vm', 'perf_hooks', 'worker_threads', 'child_process', 'source-map-js', 'stream', 'http', 'https', 'zlib', 'assert', 'constants'].includes(id) && !/^\./.test(id)) return { path: id, namespace: 'empty' }; });
  b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ contents: FAKE[a.path] }));
  b.onLoad({ filter: /.*/, namespace: 'empty' }, (a) => ({ contents: a.path === 'url' ? 'module.exports={pathToFileURL:(p)=>({href:"file://"+p}),fileURLToPath:(p)=>String(p).replace(/^file:\\/\\//,"")}' : a.path === 'util' ? 'module.exports={inspect:(x)=>String(x),deprecate:(f)=>f}' : 'module.exports={}' }));
} };
const shared = { bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, nodePaths: [nm], loader: { '.css': 'text' }, plugins: [fake], logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"', __OXIDE__: 'undefined', __dirname: '"/tw"', __filename: '"/tw/x"' }, banner: { js: 'globalThis.process??={env:{},versions:{},platform:"linux",cwd:()=>"/",argv:[],stdout:{},stderr:{},nextTick:(f,...a)=>queueMicrotask(()=>f(...a)),emitWarning(){}};globalThis.global??=globalThis;' } };
for (const [name, entry] of [['kit', 'kit.entry.js'], ['tw3', 'tw3.entry.js'], ['tw4', 'tw4.entry.js']]) await esbuild.build({ ...shared, entryPoints: [join(here, entry)], outfile: join(out, `${name}.js`) });
await esbuild.build({ ...shared, stdin: { contents: `export * from 'sass'`, resolveDir: mods }, outfile: join(out, 'sass.js'), plugins: [] });
copyFileSync(join(nm, 'less/dist/less.min.js'), join(out, 'less.js'));   // a plain script, made a module by its user
await esbuild.build({ ...shared, format: 'iife', plugins: [], stdin: { contents: `import * as idb from 'fake-indexeddb'; for (const [k, v] of Object.entries(idb)) if (/^IDB/.test(k)) Object.defineProperty(window, k, { value: v, configurable: true, writable: true }); Object.defineProperty(window, 'indexedDB', { value: idb.indexedDB || idb.default, configurable: true, writable: true });`, resolveDir: mods }, outfile: join(out, 'idb.js') });   // a sealed frame has no IndexedDB
// esbuild itself (4 MB) comes to the visitor from npm, as published, and is taken only if it is that very file
const lock = JSON.parse(readFileSync(join(mods, 'package-lock.json'), 'utf8')).packages['node_modules/esbuild-wasm'];
writeFileSync(join(out, 'esbuild.js'), `export const url = ${JSON.stringify(lock.resolved)}, integrity = ${JSON.stringify(lock.integrity)};
`);
// Node's own modules that packages may ask for in a browser, as webpack 4 and Parcel give them
const POLY = { buffer: 'buffer/', process: 'process/browser.js', events: 'events/', util: 'util/', url: 'url/', querystring: 'querystring-es3', stream: 'stream-browserify', assert: 'assert/', crypto: 'crypto-browserify', string_decoder: 'string_decoder/', os: 'os-browserify/browser.js', punycode: 'punycode/', path: 'path-browserify' };
for (const [name, from] of Object.entries(POLY)) await esbuild.build({ bundle: true, format: 'cjs', minify: true, platform: 'browser', target: 'es2020', nodePaths: [nm], define: { global: 'globalThis' }, stdin: { contents: `module.exports=require(${JSON.stringify(from)})`, resolveDir: mods }, outfile: join(out, `node/${name}.js`), logLevel: 'error',
  plugins: [{ name: 'n', setup(b) { b.onResolve({ filter: /^(stream|util|buffer|events|assert|string_decoder|process|vm)$/ }, (a) => (a.path === 'vm' ? { path: 'vm', namespace: 'e' } : { path: req.resolve(POLY[a.path]) })); b.onLoad({ filter: /.*/, namespace: 'e' }, () => ({ contents: '' })); } }], inject: [] });
}
