/**
 * vscode.js: the part of VS Code that a small extension needs, in a browser. The extension's own code runs unchanged: it asks for the
 * module 'vscode' and gets this. The folder it works on is held in memory: a sample, or one the visitor picks, whose names never
 * leave the browser and whose files are not read.
 */
{
  const FileType = { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 };
  class Uri {
    constructor(path) { this.scheme = 'file'; this.path = this.fsPath = path; }
    toString() { return `file://${this.path}`; }
    static file(path) { return new Uri(path); }
    static joinPath(base, ...more) { return new Uri([base.path.replace(/\/$/, ''), ...more].join('/')); }
  }
  let disk = new Map(), root = '/';
  const fill = (paths) => {
    disk = new Map();
    root = `/${paths[0].split('/')[0]}`;
    for (const path of paths) {
      const parts = path.split('/');
      parts.forEach((_, i) => { const at = `/${parts.slice(0, i + 1).join('/')}`; if (i < parts.length - 1) disk.set(at, null); else disk.set(at, ''); });
    }
  };
  const need = (uri) => { if (!disk.has(uri.path)) throw new Error(`There is no ${uri.path}`); return disk.get(uri.path); };
  const fs = {
    stat: async (uri) => ({ type: need(uri) === null ? FileType.Directory : FileType.File, size: 0, ctime: 0, mtime: 0 }),
    readDirectory: async (uri) => { need(uri); return [...disk].filter(([p]) => p.slice(0, p.lastIndexOf('/')) === uri.path).map(([p, v]) => [p.split('/').pop(), v === null ? FileType.Directory : FileType.File]); },
    readFile: async (uri) => new TextEncoder().encode(need(uri) || ''),
    writeFile: async (uri, bytes) => { disk.set(uri.path, new TextDecoder().decode(bytes)); },
    delete: async (uri) => { disk.delete(uri.path); },
    createDirectory: async (uri) => { disk.set(uri.path, null); },
  };

  const $ = (s) => document.querySelector(s);
  const tabs = [];
  const show = (tab) => { for (const t of tabs) { t.view.hidden = t !== tab; t.button.setAttribute('aria-selected', t === tab); } };
  const close = (tab) => { tabs.splice(tabs.indexOf(tab), 1); tab.view.remove(); tab.button.remove(); if (tabs.length) show(tabs[tabs.length - 1]); };
  function open(title, view) {
    const old = tabs.find((t) => t.title === title);
    if (old) close(old);
    const button = document.createElement('button');
    button.setAttribute('role', 'tab'); button.textContent = title;
    const tab = { title, view, button };
    button.onclick = () => show(tab);
    $('#tabs').append(button); $('#views').append(view); tabs.push(tab); show(tab);
    return tab;
  }
  const say = (text, bad) => {
    const p = document.createElement('p');
    p.textContent = text; p.className = bad ? 'bad' : '';
    $('#toasts').append(p); setTimeout(() => p.remove(), bad ? 9000 : 3500);
  };

  // The colors of VS Code's own dark and light themes, under the names an extension's page uses.
  const theme = `:root{color-scheme:light dark;--d:light-dark(#fff,#1f1f1f);--vscode-editor-background:var(--d);--vscode-editor-foreground:light-dark(#3b3b3b,#ccc);
    --vscode-font-family:system-ui,sans-serif;--vscode-font-size:14px;--vscode-editor-font-family:ui-monospace,Menlo,Consolas,monospace;
    --vscode-editorGroup-border:light-dark(#e5e5e5,#2b2b2b);--vscode-button-background:light-dark(#005fb8,#0078d4);--vscode-button-foreground:#fff;
    --vscode-button-border:transparent;--vscode-button-hoverBackground:light-dark(#0258a8,#026ec1);--vscode-editorWidget-border:light-dark(#c8c8c8,#454545);
    --vscode-editorWidget-background:light-dark(#f8f8f8,#202020);--vscode-list-hoverBackground:light-dark(#f2f2f2,#2a2d2e);
    --vscode-list-activeSelectionBackground:light-dark(#d6ebff,#04395e);--vscode-list-activeSelectionForeground:light-dark(#000,#fff);
    --vscode-input-background:light-dark(#fff,#313131);--vscode-input-foreground:light-dark(#3b3b3b,#ccc);--vscode-input-border:light-dark(#cecece,#3c3c3c);
    --vscode-descriptionForeground:light-dark(#616161,#9d9d9d);--vscode-foreground:light-dark(#3b3b3b,#ccc)}`;

  function createWebviewPanel(type, title) {
    const frame = document.createElement('iframe'), hears = [];
    frame.setAttribute('sandbox', 'allow-scripts allow-forms'); frame.title = title;
    const tab = open(title, frame);
    addEventListener('message', (e) => {
      if (e.source !== frame.contentWindow || !e.data) return;
      if (e.data.fault) return void parent.postMessage({ wikiware: 'error', text: e.data.fault, early: false }, '*');
      if (e.data.press) return void parent.postMessage({ wikiware: 'press', text: e.data.press }, '*');
      if ('told' in e.data) for (const hear of hears) hear(e.data.told);
    });
    return {
      reveal: () => show(tab), dispose: () => close(tab), onDidDispose: () => ({ dispose() {} }),
      webview: {
        cspSource: "'self'",
        asWebviewUri: (uri) => uri,
        onDidReceiveMessage: (hear) => { hears.push(hear); return { dispose() {} }; },
        postMessage: async (message) => { frame.contentWindow.postMessage(message, '*'); return true; },
        set html(text) {
          const nonce = (/nonce-([\w+/=-]+)/.exec(text) || [])[1] || '';
          const bridge = `<script nonce="${nonce}">{let kept;const up=(m)=>parent.postMessage(m,'*');
            globalThis.acquireVsCodeApi=()=>({postMessage:(told)=>up({told}),getState:()=>kept,setState:(s)=>kept=s});
            addEventListener('error',(e)=>up({fault:String(e.message)}));
            addEventListener('click',(e)=>{const b=e.target.closest('button');if(b)up({press:b.innerText.slice(0,40)})},true)}<\/script><style nonce="${nonce}">${theme}</style>`;
          frame.srcdoc = /<head[^>]*>/i.test(text) ? text.replace(/(<head[^>]*>)/i, `$1${bridge}`) : bridge + text;
        },
      },
    };
  }

  const commands = new Map(), nothing = { dispose() {} };
  const vscode = {
    Uri, FileType, env: { language: navigator.language.toLowerCase(), appName: 'wikiware.me' },
    ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
    ViewColumn: { Active: -1, Beside: -2, One: 1, Two: 2 },
    commands: { registerCommand: (name, go) => { commands.set(name, go); return nothing; }, executeCommand: async (name, ...given) => commands.get(name)?.(...given) },
    workspace: {
      fs, getConfiguration: () => ({ get: (_, otherwise) => otherwise }), onDidChangeConfiguration: () => nothing,
      openTextDocument: async (uri) => ({ uri, text: need(uri), getText: () => need(uri) }),
    },
    window: {
      createOutputChannel: () => ({ append() {}, appendLine() {}, show() {}, dispose() {} }),
      showInformationMessage: async (text) => say(text), showWarningMessage: async (text) => say(text), showErrorMessage: async (text) => say(text, true),
      withProgress: async (_, work) => work({ report() {} }),
      createWebviewPanel,
      showTextDocument: async (doc) => { const pre = document.createElement('textarea'); pre.readOnly = true; pre.value = doc.text; pre.setAttribute('aria-label', doc.uri.path); open(doc.uri.path.split('/').pop(), pre); },
    },
  };

  /** Starts an extension: its commands for a folder become buttons, and the first is pressed once. */
  async function start(extension, manifest, sample) {
    fill(sample);
    const names = Object.fromEntries(manifest.contributes.commands.map((c) => [c.command, c.title]));
    const offered = (manifest.contributes.menus['explorer/context'] || []).map((m) => m.command);
    await extension.activate({ subscriptions: [], extensionUri: new Uri('/extension'), extensionPath: '/extension' });
    const go = (name) => vscode.commands.executeCommand(name, new Uri(root));
    const label = () => { $('#folder').textContent = root.slice(1); };
    $('#commands').replaceChildren(...offered.map((name) => { const b = document.createElement('button'); b.textContent = names[name]; b.onclick = () => go(name); return b; }));
    $('#pick').onchange = (e) => {
      const paths = [...e.target.files].map((f) => f.webkitRelativePath).filter(Boolean);
      if (!paths.length) return;
      fill(paths); label(); while (tabs.length) close(tabs[0]); go(offered[0]);
    };
    label();
    await go(offered[0]);
  }
  const path = { basename: (p) => p.replace(/\/+$/, '').split('/').pop(), dirname: (p) => p.slice(0, p.lastIndexOf('/')) || '/', extname: (p) => (/\.[^./]+$/.exec(p) || [''])[0], join: (...p) => p.join('/').replace(/\/+/g, '/'), sep: '/' };
  globalThis.Buffer = globalThis.Buffer || { from: (text) => new TextEncoder().encode(text) };
  globalThis.VSCODE = { vscode, path, start };
}
