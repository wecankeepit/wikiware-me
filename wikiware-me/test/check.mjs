// node wikiware-me/test/check.mjs: invented repositories, one for each kind of answer that check.js gives.
import { existsSync, readFileSync } from 'node:fs';
import { licenceOf } from '../site/_/js/twin.js';
import { check } from '../site/_/js/check.js';
const page = (more) => `<html><body><h1>Hi</h1>${more}</body></html>`, module = '<script type="module" src="/src/main.js"></script>';
const VITE = '{"dependencies":{"react":"18"},"devDependencies":{"vite":"5"}}';
const CASES = [
  ['a plain page', 'page', { 'index.html': page('<script src="a.js"></script>'), 'a.js': '' }],
  ['modules that a browser can follow', 'page', { 'index.html': page(module), 'src/main.js': "import { a } from './a.js';\nimport 'https://cdn.example/x.js';", 'src/a.js': 'export const a = 1;' }],
  ['a package by its name, with an import map', 'page', { 'index.html': page(`<script type="importmap">{"imports":{"three":"https://cdn.example/three.js"}}</script>${module}`), 'src/main.js': "import * as T from 'three';" }],
  ['a commented import', 'page', { 'index.html': page(module), 'src/main.js': "// import x from 'vue';\n/* \nimport y from 'vue'; */" }],
  ['a package by its name', 'build', { 'index.html': page(module), 'src/main.js': "import 'bootstrap';\nimport { createApp } from 'vue';" }],
  ['the same, one file deeper', 'build', { 'index.html': page(module), 'src/main.js': "import {\n  a,\n} from './a.js';", 'src/a.js': "import App from './App.vue';", 'src/App.vue': '' }],
  ['the same, inside the page', 'build', { 'index.html': page('<script type="module">\nimport * as T from \'three\';\n</script>') }],
  ['a map to packages that are not there', 'missing', { 'index.html': page(`<script type="importmap">{"imports":{"three":"/node_modules/three/three.js"}}</script>${module}`), 'src/main.js': "import 'three';" }],
  ['its main script is made by a build', 'missing', { 'index.html': page('<script src="lib/x.js"></script><script src="more.js"></script>'), 'more.js': '' }],
  ['parts for other programs', 'parts', { 'package.json': '{"name":"x","exports":"./x.js"}', 'x.js': '', 'test/index.html': page('') }],
  ['a set of packages, with an extension among them', 'source', { 'package.json': '{"private":true,"scripts":{"build":"x"}}', 'packages/x/a.js': '', 'packages/x-tools/chrome/manifest.json': '{"manifest_version":3}' }],
  ['a web app beside its server', 'build', { 'package.json': '{"private":true}', 'web/x/index.html': page('<script type="module" src="./m.tsx"></script>'), 'web/x/m.tsx': '' }],
  ['a window of its own', 'desktop', { 'package.json': '{"scripts":{"start":"electron ."}}', 'main.js': '' }],
  ['a browser extension', 'extension', { 'src/manifest.json': '{"manifest_version":3}', 'src/a.js': '', 'package.json': '{}' }],
  ['an app\u2019s manifest is no extension', 'program', { 'public/manifest.json': '{"name":"x"}', 'a.js': '' }],
  ['a page a folder', 'folders', { 'one/index.html': page(''), 'two/index.html': page(''), 'two/a.js': '' }],
  ['Python with a web part\u2019s package.json', 'Python', { 'package.json': '{}', 'a.py': '', 'b.py': '', 'c.js': '' }],
  ['Rust with JavaScript tests', 'Rust', { 'package.json': '{}', 'src/a.rs': '', 'tests/a.js': '', 'tests/b.js': '' }],
  ['a Node program', 'JavaScript', { 'package.json': '{"main":"index.js"}', 'index.js': '' }],
  ['PHP', 'php', { 'package.json': '{}', 'a.php': '' }],
  ['Android', 'android', { 'app/src/main/AndroidManifest.xml': '', 'app/src/main/A.kt': '' }],
  ['another language\u2019s Android part', 'Dart', { 'android/app/AndroidManifest.xml': '', 'lib/a.dart': '', 'lib/b.dart': '' }],
  ['a list', 'words', { 'readme.md': 'x', 'media/a.svg': '', '.github/workflows/a.yml': '' }],
  ['a long list with scripts to look after it', 'words', { 'README.md': 'x'.repeat(50_000), 'scripts/a.py': '' }],
  ['a few scripts', 'Python', { 'README.md': 'x', 'scripts/a.py': '' }],
  ['an app made with Vite', 'build:vite', { 'package.json': VITE, 'index.html': page(module), 'src/main.js': "import 'react';" }],
  ['the same, in a folder beside a playground', 'build:vite', { 'package.json': '{"private":true,"scripts":{"build":"x"}}', 'packages/app/package.json': VITE, 'packages/app/index.html': page('<script type="module" src="./m.tsx"></script>'), 'packages/app/m.tsx': '', 'playground/package.json': VITE, 'playground/index.html': page('') }],
  ['an app made with Next.js, which has no page file', 'build:next', { 'package.json': '{"scripts":{"build":"next build"},"dependencies":{"next":"14","react":"18"}}', 'pages/index.js': '' }],
  ['an app made with Gatsby', 'Gatsby', { 'package.json': '{"scripts":{"build":"gatsby build"},"dependencies":{"gatsby":"5","react":"18"}}', 'src/pages/index.js': '' }],
  ['an app that opens with a sign-in, before its build', 'signin', { 'package.json': VITE, 'index.html': page('<input type="password">' + module), 'src/main.js': "import 'react';" }],
  ['a server with a page of its own', 'server', { 'package.json': '{"main":"index.js","scripts":{"start":"node index.js"},"dependencies":{"express":"4"}}', 'index.js': "const app = require('express')();\napp.get('/', (q, r) => r.render('index', { now: Date.now() }));\napp.post('/add', (q, r) => r.redirect('/'));\napp.listen(3000);", 'views/index.ejs': '' }],
  ['a server beside the app it serves', 'server', { 'package.json': '{"scripts":{"start":"node server.js"},"dependencies":{"express":"4","mongoose":"5"}}', 'server.js': "const app = require('express')(), mongoose = require('mongoose');\napp.get('/api/notes', async (q, r) => r.json(await mongoose.model('N').find()));\napp.listen(3000);", 'client/package.json': VITE, 'client/index.html': page(module), 'client/src/main.js': "import 'react';\nfetch('/api/notes');" }],
  ['a server whose maker wants to be left out', undefined, { '.nowikiware': '', 'package.json': '{"scripts":{"start":"node index.js"},"dependencies":{"express":"4"}}', 'index.js': "require('express')().listen(3000);" }],
  ['an app whose maker wants to be left out', undefined, { '.nowikiware': '', 'package.json': VITE, 'index.html': page(module), 'src/main.js': "import 'react';" }],
  ['a sign-in', 'signin', { 'index.html': page('<input type="password">') }],
];
let bad = 0;
for (const [what, want, files] of CASES) {
  const got = await check({ paths: Object.keys(files), read: async (p) => files[p] || '' }), as = got.how === 'build' ? `build:${got.app.kind}` : got.how || got.kind, yes = as === want || (as === 'build' && got.why.includes(`with ${want},`)) || (as === 'program' && got.why.includes(` in ${want} `));
  if (!yes) bad += 1;
  console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes ? '' : `: ${as}, ${got.why}`}`);
}
// The whole text of a license is known however it is laid out, and with a line added it isn't.
for (const [file, id] of [['GPL-3', 'GPL-3.0'], ['GPL-2', 'GPL-2.0'], ['Apache-2.0', 'Apache-2.0']]) {
  const at = `/usr/share/common-licenses/${file}`;
  if (!existsSync(at)) { console.log(`skip ${id}: no copy of it on this computer`); continue; }
  const text = readFileSync(at, 'utf8'), yes = licenceOf(text)?.id === id && licenceOf(text.replace(/^ +/gm, '# ').replaceAll('"', '&quot;'))?.id === id && licenceOf(`${text}\nYou may not use this software commercially without asking its maker first, in writing.`) === null;
  if (!yes) bad += 1;
  console.log(`${yes ? 'ok  ' : 'FAIL'} ${id}`);
}
process.exit(bad ? 1 : 0);
