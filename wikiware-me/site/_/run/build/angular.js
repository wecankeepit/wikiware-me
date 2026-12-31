/** angular.js: what Angular's own tool does to a file before it can be compiled in the browser: templates and styles written into it, types kept for its dependency injection. */
const js = JSON.stringify;
export async function component(code, { read, css, near }) {
  const jobs = [];
  const put = (make) => { jobs.push(make); return `\u0000${jobs.length - 1}\u0000`; };
  code = code.replace(/\btemplateUrl\s*:\s*(["'`])([^"'`]+)\1/g, (_, q, to) => `template: ${put(async () => js(await read(near(to))))}`)
    .replace(/\bstyleUrls\s*:\s*\[([^\]]*)\]/g, (_, list) => `styles: ${put(async () => js(await Promise.all([...list.matchAll(/["'`]([^"'`]+)["'`]/g)].map(async (m) => css(await read(near(m[1])), near(m[1]))))))}`)
    .replace(/\bstyleUrl\s*:\s*(["'`])([^"'`]+)\1/g, (_, q, to) => `styles: ${put(async () => js([await css(await read(near(to)), near(to))]))}`);
  // Signals as inputs, outputs and queries carry a decorator in this way of compiling
  code = code.replace(/^([ \t]*)((?:(?:public|protected|private|readonly|override)\s+)*)(\w+)(\s*(?::[^=\n]+)?=\s*)(input|output|model|viewChild|viewChildren|contentChild|contentChildren)(\.required)?\s*(<[^(]*>)?\(([^\n]*)/gm, (all, pad, mods, name, eq, kind, req = '', gen = '', rest) => {
    const alias = rest.match(/alias\s*:\s*["'](\w+)["']/)?.[1] || name, what = rest.match(/^\s*(["'][^"']*["']|\w+)/)?.[1];
    const d = kind === 'input' ? `@__ng.Input({isSignal:true,alias:${js(alias)},required:${!!req}})` : kind === 'output' ? `@__ng.Output(${js(alias)})` : kind === 'model' ? `@__ng.Input({isSignal:true,alias:${js(alias)},required:${!!req}}) @__ng.Output(${js(`${alias}Change`)})` : `@__ng.${kind[0].toUpperCase()}${kind.slice(1)}(${what},{isSignal:true})`;
    return `${pad}${d} ${mods}${name}${eq}${kind}${req}${gen}(${rest}`;
  });
  if (/@__ng\./.test(code)) code = `import * as __ng from '@angular/core';\n${code}`;
  const done = await Promise.all(jobs.map((j) => j()));
  return code.replace(/\u0000(\d+)\u0000/g, (_, i) => done[i]);
}
