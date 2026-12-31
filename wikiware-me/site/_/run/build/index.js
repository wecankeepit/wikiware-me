/**
 * index.js: the builder, in a sealed frame of its own. Settings files of a stranger's repository run in here, so it has no address, and it reaches only GitHub's
 * files and npm (firebase.json). The page around it sends { kind: 'build', job } once this says 'hello'; back come 'log', then 'built' or 'failed'.
 */
import { url, integrity } from './kit/esbuild.js';
import { build } from './builder.js';
import { untar } from './npm.js';

const tell = (m) => parent.postMessage(m, '*');
async function tool() {
  let files;
  try { files = await untar(await (await fetch(url, { integrity })).arrayBuffer()); } catch (e) { throw Object.assign(new Error('The tool that builds it could not be fetched.'), { stage: 'fetch', cause: e }); }
  const at = URL.createObjectURL(new Blob([files.get('esm/browser.min.js')], { type: 'text/javascript' })), esbuild = await import(at);
  await esbuild.initialize({ wasmModule: await WebAssembly.compile(files.get('esbuild.wasm')) });
  return esbuild;
}
addEventListener('message', async (e) => {
  if (e.source !== parent || e.data?.kind !== 'build') return;
  try {
    const ready = tool(); ready.catch(() => {});
    // The tool and the source come side by side; only what puts things together waits for it
    const esbuild = { build: async (o) => (await ready).build(o), transform: async (c, o) => (await ready).transform(c, o) };
    tell({ kind: 'built', got: await build({ ...e.data.job, esbuild, log: (text) => tell({ kind: 'log', text }) }) });
  } catch (x) { console.warn(x); tell({ kind: 'failed', stage: x.stage || 'other', text: String(x.message).slice(0, 1200) }); }
});
tell({ kind: 'hello' });
