/**
 * made.js: asks the builder (/_/run/build/) for the app that a repository's source becomes. Each build has a sealed frame of its own, which is taken away afterwards with
 * the memory it used. Nothing that was built is kept or sent anywhere.
 */
import { el } from './dom.js';
import { WHY } from './check.js';
import { rawOf } from './twin.js';

const NPM = 'https://registry.npmjs.org', LONGEST = 150_000;
const short = (text) => { const line = (text.split(/\n| \| /).map((l) => l.trim()).find(Boolean) || '').replace(/^(\d+ errors?: )?(repo|npm|kit):/, '').replace(/\brepo:/g, ''); return line.length > 200 ? `${line.slice(0, 200)}\u2026` : line; };
/** What a visitor is told when it doesn't work, by how far it came. `kind` as in check.js; `again` when another try may help. */
const words = {
  kind: (t) => ({ kind: 'source', why: t }), page: () => ({ kind: 'source', why: WHY.source }), find: () => ({ kind: 'source', why: WHY.source }),
  fetch: (t) => ({ kind: 'build', again: true, why: `It has to be built first, and something needed for that could not be fetched: ${short(t)} Trying again may help.` }),
  long: () => ({ kind: 'build', again: true, why: 'It has to be built first, and that was not done after two and a half minutes, so it was stopped. A faster computer may manage it.' }),
  blank: () => ({ kind: 'build', why: 'It was built from its source, but its page stays empty here. Often that means it needs a server or a key of its own.' }),
  signin: () => ({ kind: 'signin', why: WHY.signin }),
};
words.program = () => ({ kind: 'server', why: WHY.program });
words.start = (t) => ({ kind: 'server', why: `It has a server of its own, which did not start here: ${short(t)}` });
export const refused = (stage, text = '') => (words[stage] || ((x) => ({ kind: 'build', why: `It has to be built first, and that did not work: ${short(x)}` })))(text);

/** `over`: texts that are here already, a visitor's changes among them. Gives what built.js runs, and in `source` the texts it is made of. A failure has .stage and the builder's words. */
export function make({ t, paths, over = {}, say = () => {} }) {
  const frame = el('iframe', { src: '/_/run/build/index.html', title: 'The builder', sandbox: 'allow-scripts', hidden: true, 'aria-hidden': 'true' });
  return new Promise((done, fail) => {
    const no = (stage, text) => fail(Object.assign(new Error(text), { stage }));
    const late = setTimeout(() => no('long', 'It took longer than two and a half minutes.'), LONGEST);
    const hear = ({ source, data: m }) => {
      if (source !== frame.contentWindow || !m) return;
      if (m.kind === 'hello') frame.contentWindow.postMessage({ kind: 'build', job: { paths, over, rawBase: rawOf(t), registry: NPM } }, '*');
      if (m.kind === 'log') say(String(m.text).slice(0, 80));
      if (m.kind === 'built') done(m.got);
      if (m.kind === 'failed') no(String(m.stage), String(m.text));
    };
    addEventListener('message', hear);
    frame.end = () => { clearTimeout(late); removeEventListener('message', hear); frame.remove(); };
    document.body.append(frame);
  }).finally(() => frame.end());
}
