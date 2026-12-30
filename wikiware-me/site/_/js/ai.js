/**
 * ai.js: one question to free AI, asked in the visitor's own browser. Bloomwinnow's page stands in a small frame, picks the day's best free model and asks it on the free
 * calls of the visitor's own internet address, so wikiware.me's visitors never use what other sites are given (ALLOWANCE.md). Its run contract describes the messages.
 */
const ADDRESS = 'https://bloomwinnow.firebaseapp.com/work-on.html', PLACE = new URL(ADDRESS).origin;
const MOST_MS = 9 * 60_000;   // three models, three minutes each
let count = 0;
const frames = new Map(), waiting = new Map();   // by the place on the page where each stands
const tell = (one, m) => one.frame.contentWindow?.postMessage(m, PLACE);
addEventListener('message', ({ source, origin, data }) => {
  if (origin !== PLACE || !data || typeof data !== 'object') return;
  const one = [...frames.values()].find((f) => f.frame.contentWindow === source);
  if (!one) return;
  if (data.type === 'bw-ready') one.yes(true);
  waiting.get(data.id)?.(data);
});
/** Puts a frame in `home`, or finds the one that is there. */
function begin(home) {
  for (const [at, one] of frames) if (!one.frame.isConnected) frames.delete(at);
  if (frames.has(home)) return frames.get(home);
  const one = { frame: Object.assign(document.createElement('iframe'), { title: 'Free AI at work in your browser', src: ADDRESS }) };
  one.frame.style.cssText = 'display:block;width:100%;height:44px;border:0';
  one.ready = new Promise((yes) => { one.yes = yes; });
  frames.set(home, one); home.append(one.frame);
  let tries = 0;
  const knock = setInterval(() => { if (++tries > 60) one.yes(false); else tell(one, { type: 'bw-hello' }); }, 250);
  one.ready.then(() => clearInterval(knock));
  return one;
}
export async function ask(prompt, home, { signal } = {}) {
  if (prompt.length > 245_000) throw Object.assign(new Error('This app is too large for free AI to read in one go.'), { final: true });
  home.hidden = false;
  try {
    const one = begin(home);
    if (!await one.ready) { one.frame.remove(); throw Object.assign(new Error('Free AI could not be reached. Try again in a minute.'), { again: true }); }
    const id = `m${++count}`;
    const got = await new Promise((yes) => {
      const late = setTimeout(() => { tell(one, { type: 'bw-stop', id }); yes({ type: 'late' }); }, MOST_MS);
      signal?.addEventListener('abort', () => { tell(one, { type: 'bw-stop', id }); yes({ type: 'stopped' }); });
      waiting.set(id, (m) => { if (m.type === 'bw-done' || m.type === 'bw-failed') { clearTimeout(late); yes(m); } });
      tell(one, { type: 'bw-work', id, job: 'answer', tools: 'none', wish: prompt });
    });
    waiting.delete(id);
    if (got.type === 'bw-done' && String(got.reply || '').trim()) return { text: String(got.reply), cut: got.cut === true, by: got.by?.model || '' };
    if (got.kind === 'allowance') throw Object.assign(new Error('Your free AI is used up for now. It comes back within the hour.'), { final: true });
    throw Object.assign(new Error(got.type === 'late' ? 'Free AI took too long. Try again.' : 'Free AI gave no answer. Try again.'), { again: got.type !== 'stopped' });
  } finally { home.hidden = true; }
}
