/**
 * index.js: the builder, in a sealed frame of its own. Settings files of a stranger's repository run in here, so it has no address, and it reaches only GitHub's
 * files and npm (firebase.json). The page around it sends { kind: 'build', job } once this says 'hello'; back come 'log', then 'built' or 'failed'.
 */
import { build } from './builder.js';
import { tool } from './tool.js';

const tell = (m) => parent.postMessage(m, '*');
addEventListener('message', async (e) => {
  if (e.source !== parent || e.data?.kind !== 'build') return;
  try {
    tell({ kind: 'built', got: await build({ ...e.data.job, esbuild: tool(), log: (text) => tell({ kind: 'log', text }) }) });
  } catch (x) { console.warn(x); tell({ kind: 'failed', stage: x.stage || 'other', text: String(x.message).slice(0, 1200) }); }
});
tell({ kind: 'hello' });
