/**
 * own.js: which AI answers. Free AI (ai.js), or the visitor's own: OpenRouter, or the subscriptions on a computer of theirs through onebrowser. The sign-in, its words and the
 * window to choose from are the same as on every wikiware site (wikiware/account.js). There the site's server holds the key. Here there is no server, so the visitor's browser does.
 * No page script but ours can read it: strangers' apps run without an origin, and the site's header lets no other script in. GitHub Copilot needs a server for its sign-in, so it isn't offered.
 */
import { BLOOMWINNOW, accountWindow, ownAccount } from './wikiware/account.js';
import { ask as free } from './ai.js';

const API = 'https://openrouter.ai/api/v1', KEY = 'own:openrouter', LONGEST = 240_000;
const say = (words) => Object.assign(new Error(words), { say: words });
let held = null;
const key = () => { try { return held || localStorage.getItem(KEY); } catch { return held; } };
const hold = (k) => { held = k; try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch { /* it lasts for this visit */ } };

async function status() {
  if (!key()) return { signedIn: false };
  const res = await fetch(`${API}/key`, { headers: { Authorization: `Bearer ${key()}` } });
  if (res.status === 401 || res.status === 403) { hold(null); return { signedIn: false }; }
  const { data } = await res.json().catch(() => ({}));
  return { signedIn: true, provider: 'openrouter', limit: data?.limit ?? null, remaining: data?.limit_remaining ?? null };
}
/** What accounts.js does on a server. */
async function call(what, body) {
  if (what === 'signout') { hold(null); return { signedIn: false }; }
  if (what === 'pass') return key() ? { pass: key() } : { error: 'Your sign-in has run out. Sign in again.', account: 'signin' };
  if (what === 'session') {
    const res = await fetch(`${API}/auth/keys`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: body.code, code_verifier: body.verifier, code_challenge_method: 'S256' }) });
    const got = await res.json().catch(() => ({}));
    if (!res.ok || typeof got.key !== 'string') return { error: 'OpenRouter did not accept that sign-in. Try again.' };
    hold(got.key);
  }
  return status();
}
async function openrouter(prompt, pass, signal) {
  let res, data;
  try {
    res = await fetch(`${API}/chat/completions`, { method: 'POST', signal: AbortSignal.any([AbortSignal.timeout(LONGEST), ...(signal ? [signal] : [])]), headers: { Authorization: `Bearer ${pass}`, 'Content-Type': 'application/json', 'X-OpenRouter-Title': 'wikiware.me' },
      body: JSON.stringify({ model: 'openrouter/auto', max_tokens: 24_000, messages: [{ role: 'user', content: prompt }], plugins: [{ id: 'auto-router', cost_tier: 'medium' }] }) });
    data = await res.json();
  } catch { throw say('OpenRouter gave no answer. Try again, or go back to free AI.'); }
  const choice = data?.choices?.[0], wrong = data?.error || choice?.error, code = res.ok ? Number(wrong?.code) : res.status;
  if (!res.ok || wrong) {
    throw Object.assign(say(code === 401 ? 'OpenRouter no longer accepts this sign-in. Sign in again, or go back to free AI.' : code === 402 ? 'Your OpenRouter account, or the limit you set for this site, is out of credit. Add credit at openrouter.ai, or go back to free AI.'
      : code === 429 ? 'OpenRouter is limiting requests on your account right now. Try again in a minute.' : 'OpenRouter couldn\u2019t answer that. Try again, or go back to free AI.'), { account: code === 401 ? 'signin' : 'other' });
  }
  return { text: String(choice?.message?.content || ''), cut: choice?.finish_reason === 'length', by: data.model || '', cost: data.usage?.cost };
}

// One account for the whole visit, whichever page shows it. Made as soon as the site is loaded, because a sign-in that comes back is read from the address.
const pages = new Set();   // what is on the screen may have two lines about it: the page's own and the box's
const own = ownAccount({ label: 'wikiware.me', gateway: BLOOMWINNOW, call, changed: () => { for (const p of pages) p.changed?.(); }, problem: (words) => { for (const p of pages) p.problem?.(words); } });
const choices = accountWindow({ gateway: BLOOMWINNOW, pick: (provider) => { void own.leave(provider, Object.assign({}, ...[...pages].map((p) => p.luggage?.() || {}))); } });
let started = null, luggage = own.luggage;

/** What a page shows of it: `changed` and `problem` tell the page, `luggage()` is what it wants back after a visit to the sign-in page, under the name `takes`. */
export function ownAI(shown = {}) {
  pages.add(shown);
  started ||= Promise.resolve().then(() => own.start());   // once the page that asks for it stands
  const brought = luggage?.[shown.takes] === undefined ? null : { [shown.takes]: luggage[shown.takes] }; if (brought) delete luggage[shown.takes];
  return { brought, get line() { return { ...own.line, busy: own.busy }; }, act() { if (own.on) void own.signOut(); else choices.open(); }, close() { pages.delete(shown); }, ask };
}
/** Takes a prompt and gives { text, cut, by }. `home` is where the frame of free AI stands meanwhile. */
export async function ask(prompt, home, { signal } = {}) {
  await started;
  try {
    const got = await own.through(async ({ pass, plans }) => (plans ? (plans.answers.length ? { text: plans.answers[0], by: plans.by } : { ask: prompt }) : pass ? openrouter(prompt, pass, signal) : free(prompt, home, { signal })));
    if (got.cost !== undefined) own.spent(got.cost);
    return got;
  } catch (e) { if (e.account === 'signin') { hold(null); own.lost(); } throw e; }
}
