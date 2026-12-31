/** kept.js: tells visitors where the data of an app with a small server is, gives them a private link to it, and deletes it. */
import { el } from './dom.js';

const SAFARI = /^((?!chrom|android).)*safari/i.test(navigator.userAgent);
const HERE = 'Clearing this browser\u2019s data deletes it.';
const SAY = {
  firestore: ['Your data: saved', `Your data in this app is kept in our database (Google Firestore). It is scrambled in this browser first, so we can\u2019t read it, and nobody else can unless you give them your private link. If you clear this browser\u2019s data, only that link opens it again.${SAFARI ? ' Safari clears it by itself when you have used Safari for 7 days without coming back here, so keep the link.' : ''} About 60 days after you last use the app it may be deleted.`],
  browser: ['Your data: only in this browser', `Our database can\u2019t take your data right now, so it is kept in this browser only. ${HERE} It is sent to the database when you next use the app and there is room.`],
  full: ['Your data: only in this browser', `This app holds more than the 4 MB we can keep for you, so the newest changes stay in this browser only. ${HERE}`],
  elsewhere: ['Your data: changed elsewhere', 'You have this app open in another tab or on another device, and it saved something there. What you do here is no longer kept. Open the page again to go on with the newest data.'],
  gone: ['Your data: deleted', 'The data was deleted, or not used for 60 days. The app starts empty.'],
  deleted: ['Your data: deleted', 'Everything this app kept for you is deleted, in our database and in this browser.'],
};
/** Asks before the data behind a private link is opened. Gives true or false. */
export const askLink = (view, app) => new Promise((done) => {
  const pick = (yes) => { ask.remove(); done(yes); }, ask = el('div', { id: 'ask', role: 'dialog', 'aria-label': 'Open the data of this link?' },
    el('p', {}, `This link opens data that is already kept for ${app}. Whoever sent it to you can read and change what you save there.`),
    el('button', { type: 'button', onclick: () => pick(true) }, 'Open that data'), el('button', { type: 'button', onclick: () => pick(false) }, 'Go on with my own'));
  view.append(ask); ask.querySelectorAll('button')[1].focus();
});
/** `tell` says something in the box, once, when the first thing is saved. */
export function keptLine(data, at, tell) {
  const head = el('summary'), what = el('p'), note = el('p', { role: 'status' }), link = el('button', { type: 'button' }, 'Copy a private link'), del = el('button', { type: 'button' }, 'Delete my data'), again = el('button', { type: 'button', hidden: true, onclick: () => location.reload() }, 'Open it again');
  const box = el('details', { className: 'kept', hidden: true }, head, what, link, del, again, note); let told = false;
  const show = ({ place, bytes }) => {
    const [title, words] = SAY[place] || []; box.hidden = !title; if (!title) return; box.dataset.place = place; head.textContent = title;
    what.textContent = words + (place === 'firestore' && bytes ? ` It takes up ${bytes < 1e5 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`} of 4 MB.` : '');
    link.hidden = place !== 'firestore'; del.hidden = /deleted|gone/.test(place); again.hidden = !/deleted|elsewhere/.test(place);
    if (place === 'elsewhere' || (place === 'browser' && !told)) tell(words); else if (place === 'firestore' && !told) tell('What you save in this app is kept for you alone. Open \u201cYour data\u201d to see where, or to delete it.');
    told = true;
  };
  data.tell = show; if (data.state.place !== 'nothing yet') { told = data.state.place === 'firestore'; show(data.state); }
  link.onclick = async () => { const l = await data.link(); if (!l) { note.textContent = 'There is no link yet. Try again in a moment.'; return; } const to = `${location.origin}${at}#data=${l}`; try { await navigator.clipboard.writeText(to); note.textContent = 'Copied. Whoever has this link can read and change your data.'; } catch { note.textContent = to; } };
  let sure = 0;
  del.onclick = async () => {
    if (!sure) { del.textContent = 'Delete it for good'; note.textContent = 'This can\u2019t be undone.'; sure = setTimeout(() => { sure = 0; del.textContent = 'Delete my data'; note.textContent = ''; }, 8000); return; }
    clearTimeout(sure); sure = 0; del.disabled = true; const ok = await data.forget(); del.disabled = false; del.textContent = 'Delete my data'; note.textContent = ok ? '' : 'The database didn\u2019t answer, so nothing was deleted. Please try again.';
  };
  return box;
}
