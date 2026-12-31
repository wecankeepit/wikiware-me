import { compile } from 'tailwindcss4';
import index from 'tailwindcss4/index.css';
import preflight from 'tailwindcss4/preflight.css';
import theme from 'tailwindcss4/theme.css';
import utilities from 'tailwindcss4/utilities.css';
const own = { tailwindcss: index, 'tailwindcss/index.css': index, 'tailwindcss/preflight': preflight, 'tailwindcss/preflight.css': preflight, 'tailwindcss/theme': theme, 'tailwindcss/theme.css': theme, 'tailwindcss/utilities': utilities, 'tailwindcss/utilities.css': utilities };
/** load(kind, id, base) gives { path, base, content | module } for what isn't Tailwind's own. */
export async function tailwind4(css, base, sources, load) {
  const c = await compile(css, { base, loadStylesheet: async (id, b) => (own[id] ? { path: id, base: '', content: own[id] } : load('css', id, b)), loadModule: async (id, b) => load('js', id, b) });
  const words = new Set();
  for (const s of sources) for (const w of s.split(/[\s"'`<>{}=;]+/)) if (w && w.length < 200) { words.add(w); words.add(w.replace(/^[([,]+|[)\],.:]+$/g, '')); for (const p of w.split(/[,()]/)) if (p && p.length < 100) words.add(p); }
  return c.build([...words]);
}
