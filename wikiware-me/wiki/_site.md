**wikiware.me** is a mirror of GitHub for everyone. Put *wikiware.me* in place of *github.com*, and software that can run in a browser opens as a living copy: anybody can use it, change it by saying what should be different, and share the result. This page is the site's constitution. Every page of the site is kept by it.

The rules are marked **decided** or **suggested**. A suggested rule is a proposal that can still change before it is switched on. The last section says which rules work today.

## Purpose

1. Open source is for everyone, not only for people who write code. *Decided.*
2. Whoever uses the software can improve it. *Decided.*
3. Nobody owns wikiware.me. It is made to run by itself, also with no human anywhere in the loop. *Decided.*

## What gets a page

1. Any public repository on GitHub that can technically run in a browser. The license doesn't decide whether it passes. *Decided.*
2. If its license clearly allows copying, the page shows and runs the original. *Decided.*
3. If not, the address ends in *-inspired* and the software is newly written, so that there is no copy. *Decided.*
4. Up to four repositories can be put together into one new app. *Several: decided. Four: suggested.* An AI gives it its name and address. *Decided.*
5. [wikiware.me/sitemap](/sitemap) lists every repository that was opened here, the latest activity first. It never says who opened it. *Decided.*
6. Visits to wikiware.me are counted. Only the number for each day is kept, and it is shown to everyone on [wecankeepit.org](https://wecankeepit.org/wikiware-me). It says nothing about who came or what they opened. *Suggested.*
7. A maker who doesn't want a page can say so with an empty file named *.nowikiware* in the repository. *Suggested.*

## How new apps are written

*This whole section is suggested. Nothing in it is decided.*

1. An app that starts from an existing repository stays in the language its maker chose.
2. A newly written app uses the language in which the best free AI of the day most reliably makes correct changes, as long as the app runs in an ordinary browser. Today that is plain web code: HTML, CSS and JavaScript.
3. Languages designed for AI agents, such as Blood, are welcome. One becomes the default when, in a side-by-side test, the free AI gets at least as many changes right in it as in the current default. Until then, it may be used for parts that need heavy computing.
4. An app's own wiki page may choose another language.

## The first draft

1. Each piece of software has its own wiki page, which says what it is for and guides its upkeep. *Decided.*
2. An AI writes the first draft from the repository, or from all of them when there are several. *Decided.*
3. That is the best free AI there is at the time, unless the visitor signs in with their own before pressing Go. *Decided.*

## Edits

1. Anybody can edit any wiki page, this one included. No line is locked. *Decided.*
2. To save an edit, its author signs in with an AI account that pays for upkeep of that page. This is called backing the page. *Decided.* One working account is enough. *Suggested.*
3. An edit becomes permanent after a number of nights of backed upkeep. *Decided.* The number is 7. *Suggested.*
4. If the backing stops before that, the edit drops out. It stays in the history, and can be made again. *Suggested.*
5. Permanent means that it no longer needs its author's backing. It can still be changed by a later edit, as on any wiki. *Decided.*

## Nightly upkeep

1. Every night a maintainer called **wikipr** may improve the software, guided by its wiki page. *Decided.*
2. If nobody backs a page, the best free AI is its maintainer. *Decided.*
3. If one account backs it, that account's AI is its maintainer. *Suggested.*
4. If several accounts back it, their AIs work in three steps. *Decided.*
   - **Respond:** each one writes its own change to the code.
   - **Judge:** each one grades the changes without being told whose they are. Majority judgment ranks them: the best change is the one with the highest grade that more than half of its judges would give it or better. No AI's grade for its own change counts.
   - **Synthesize:** the winner takes all. Its AI writes the final change, with the best of the others added to its own.
5. There is no other vote. *Decided.*
6. Each change is small, there is at most one a night, and it is tried out on a desktop and on a phone before it goes in. *Suggested.*

## What upkeep listens to

1. The maker's own new work on GitHub comes first. *Suggested.*
2. After that come public forks and what people did on wikiware.me. What they did speaks as loudly as what they wrote. *Decided.*
3. Ideas are weighed without knowing who had them, when, or how often. *Decided.*

## How an app came to be

1. A question mark beside the box shows others: one for the whole app, and one at each part that somebody pointed at when asking for a change. Each tells how that came to be. *Decided.*
2. The story comes only from what was asked for here. It never quotes: an AI writes one or two neutral sentences for each change. *Decided.*
3. The sentences speak of "the human", "the ai" or "the human or the ai", as the AI judges from what was typed. Nobody is asked which one they are, since both are welcome. *Decided.*
4. The sentences belong to the change. Where the change goes, they go; where it is undone, they go too. *Suggested.*

## Who pays

1. Visitors use free AI, or their own account. *Decided.*
2. An account is only charged within the limit that its owner set when signing in. The site adds no limit of its own. *Decided.*
3. An account can stop backing a page at any time. *Suggested.*

## Limits in the code

These keep visitors safe. They are part of the site's program, so an edit of this page doesn't change them. *Suggested.*

1. Each app runs sealed off from the site, from the other apps and from the visitor's accounts.
2. No page here asks for a password, and software that opens with a password field gets no page.
3. No code is copied without an open license.

## What works today

As of 31 December 2026:

- Pages, apps, changes by request with the story behind them, *-inspired* apps, first drafts, and the visitor's own AI work.
- Web apps that have to be built from their source first are built in the visitor's own browser, which takes 5 to 60 seconds. Those that can't be built are refused with the reason.
- Small servers written in JavaScript run in the visitor's own browser too. What a visitor saves there is private to them: it is scrambled in their browser before it is stored, a panel at the app says where it is, and they can delete it. Data unused for 60 days may be removed. Larger servers, and those in other languages, are refused with the reason.
- Several repositories can be put together, but with free AI the result is often unfinished.
- Backing a page, permanent edits and nightly upkeep are not switched on. They need a small server that doesn't exist yet. Until then every edit is kept as a proposal.
- First drafts, *-inspired* apps and combinations are kept in the browser that asked for them, and travel by shared link.
