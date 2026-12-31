// tool.js: esbuild, which puts source together, as npm publishes it. For the builder (index.js) and for servers (../serve/index.js).
import { url, integrity } from './kit/esbuild.js';
import { untar } from './npm.js';

async function start() {
  let files;
  try { files = await untar(await (await fetch(url, { integrity })).arrayBuffer()); } catch (e) { throw Object.assign(new Error('The tool that builds it could not be fetched.'), { stage: 'fetch', cause: e }); }
  const at = URL.createObjectURL(new Blob([files.get('esm/browser.min.js')], { type: 'text/javascript' })), esbuild = await import(at);
  await esbuild.initialize({ wasmModule: await WebAssembly.compile(files.get('esbuild.wasm')) });
  return esbuild;
}
let ready = null;
/** Comes side by side with the source: only what puts things together waits for it. */
export function tool() {
  ready ||= start(); ready.catch(() => {});
  return { build: async (o) => (await ready).build(o), transform: async (c, o) => (await ready).transform(c, o) };
}
