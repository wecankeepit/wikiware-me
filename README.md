# wikiware.me

open ~~source~~ for everyone

**[wikiware.me](https://wikiware.me)** is a mirror of GitHub where the software runs. Paste any link from GitHub, use the software in your browser, and change it by saying what should be different.
This repository is there too: [wikiware.me/wecankeepit/wikiware-me](https://wikiware.me/wecankeepit/wikiware-me).

This is a copy of the code behind the site, made now and then, with the site's own database address taken out. There is no issue tracker and no promise of updates. Take it and make it yours.

| Address | |
|---|---|
| `/` | the motto and the address bar, for one repository or up to four |
| `/owner/repo` | its page, near to GitHub's, with the wikiware badge that opens the app |
| `/owner/repo/ware` | the app, with a box that changes it |
| `/owner/repo/wiki` | what guides the app's upkeep, laid out like an encyclopedia's article |
| `/owner/repo-inspired` | without a clear open license: an app newly written from a description, with no code copied |
| `/words+words/name` | an app newly written after several repositories |
| `/sitemap` | every repository that was opened, the latest activity first |
| `/wiki` | the site's own rules (`wikiware-me/wiki/_site.md`) |

## How it works

It is a static site. Everything runs in the visitor's browser, and no server of the site's own is asked.

- `site/_/js/check.js` decides whether a repository can run: a page that a browser can open from its files, an app that has to be built first, or a small JavaScript server. A page that opens with a password field is refused.
- `site/_/js/twin.js` asks GitHub from the visitor's browser. For the repositories in `apps.json` the facts are also baked in at build time.
- `site/_/js/ware.js` runs the files in a sealed frame: no origin, and a header (`firebase.json`) that lets it reach only GitHub's files and the usual script libraries. Keep both. They hold strangers' code away from the site, the visitor and each other.
- `site/_/js/made.js` and `site/_/run/build/` build such an app in the visitor's browser.
- `site/_/run/serve/` runs a small JavaScript server in the visitor's browser, with stand-ins for its database. It isn't the real thing: no passwords are taken, and a server that needs more than that is refused with a reason.
- `site/_/js/keep.js` keeps what such an app saves: in the browser, and scrambled in Firestore with a key that stays in the visitor's browser and their private link. Whoever has that link can read and change the data, so opening one asks first.
- `site/_/js/changes.js` turns a model's answer into a git patch, runs it, and asks again when it doesn't fit or doesn't run. A second AI says whether it does what was asked.
- `site/_/js/inspired.js`: one AI describes the original, a second one that never sees it writes the app, and the browser refuses either when it shares a run of text with the original.
- `site/_/js/own.js`: free AI through [Bloomwinnow](https://github.com/wecankeepit/bloomwinnow), or the visitor's own through OpenRouter or [onebrowser](https://github.com/wecankeepit/onebrowser).
- `repos.json` and `mirror/`: two apps that were prepared by hand, as patches on top of their makers' code. `upkeep/upkeep.mjs` keeps them.
- `wikiware/`: the files of the shared box that the build takes.

## Run it

Needs Node 20 or later and git. The build clones the repositories named in `apps.json` and reads them; none of their scripts run.

    node wikiware-me/build.mjs ../work ../site/public
    node -e "import('./wikiware-me/test/serve.mjs').then((m) => m.serve('../site', 8080))"        # then open http://localhost:8080

Shared versions, proposals, visits, the sitemap and saved data need a Firestore of your own: put its project's name and web key into `site/_/js/store.js`, and deploy `firestore.rules` with the site (`firebase deploy --only hosting,firestore:rules --project <yours>`). Without one the rest works.
Free AI through Bloomwinnow answers only on addresses it knows. On your own address, a visitor's OpenRouter account works.

Tests: `node wikiware-me/test/links.mjs`; `test/rules.mjs` with Firebase's emulator; `test/site.cjs`, `test/build.cjs` and `test/server.cjs` with Playwright (their first lines say how).

A maker who doesn't want a repository to open on wikiware.me puts an empty file named `.nowikiware` in it, or writes to ionoff.com@proton.me.
