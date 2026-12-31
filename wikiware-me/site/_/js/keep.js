/**
 * keep.js: keeps what an app's small server saves, for this visitor alone: in blocks of Firestore (firestore.rules says how they are kept apart and limited) and in this browser.
 * keeper({ base, tail, app, link }) gives { load, put, flush, forget, link, rows, state, tell }. `base` is Firestore's REST address and `tail` the key behind it, `app` the
 * repository, `link` a private link's part (block.secret) if the page was opened with one.
 * Every save goes into this browser at once, and to Firestore a few seconds later. If Firestore refuses (full, or the day's free share is used up), it stays in this browser and is tried again next time.
 */
export const keeper = ({ base, tail = '', app, link: given, soon = 4000 }) => {
  const BLOCKS = 8000, MOST = 64, ROOM = 60000, DAYS = 60, enc = new TextEncoder(), dec = new TextDecoder(), root = base.replace(/^.*?\/projects\//, 'projects/');
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''), random = (n) => crypto.getRandomValues(new Uint8Array(n)), sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const slotName = `wikiware data ${app}`; let secret = '', first = null, key = null;
  // A block here: { n (its number in Firestore), s (its last mark), rows, size, dirty }. The first one also names the others.
  let blocks = []; const where = new Map(); let timer = null, near = null, busy = Promise.resolve(), stopped = false;
  const k = { writes: 0, reads: 0, refused: [], rows: { mongo: {}, sql: {}, file: {}, jar: {} }, state: { place: 'nothing yet', bytes: 0 }, tell() {} };
  const say = (place) => { k.state = { place, bytes: blocks.reduce((a, b) => a + b.size, 0) }; k.tell(k.state); };
  // This browser's own copy
  const db = () => new Promise((yes, no) => { const r = indexedDB.open('wikiware-data', 1); r.onupgradeneeded = () => r.result.createObjectStore('apps'); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  const local = async (how, v) => { const d = await db(); try { return await new Promise((yes, no) => { const t = d.transaction('apps', how === 'get' ? 'readonly' : 'readwrite'), s = t.objectStore('apps'), r = how === 'get' ? s.get(secret) : how === 'put' ? s.put(v, secret) : s.delete(secret); t.oncomplete = () => yes(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
  const mirror = () => local('put', { app, first, blocks: blocks.map(({ n, s, rows, dirty }) => ({ n, s, rows, dirty })) }).catch((x) => { k.refused.push(`this browser: ${x?.message}`); });
  // A private link never takes the place of a key that this browser has: its data is then open for this visit only. Else whoever sent it could read what is saved here later.
  let guest = false; try { const own = localStorage.getItem(slotName) || ''; guest = !!given && /\.[0-9a-f]{64}$/.test(own) && own.split('.')[1] !== given.split('.')[1]; } catch { /* as below */ }
  const remember = () => { if (guest) return; try { localStorage.setItem(slotName, `${first ?? ''}.${secret}`); } catch { /* a private window may refuse */ } };
  // Scrambling, and the word that proves a block is ours
  const aad = (n) => enc.encode(`${n}`), word = async (n, s) => hex(await crypto.subtle.sign('HMAC', key.mac, enc.encode(`${n} ${s}`)));
  const keys = async () => { const raw = await crypto.subtle.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveKey']), from = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) }); key = { aes: await crypto.subtle.deriveKey(from('read'), raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), mac: await crypto.subtle.deriveKey(from('write'), raw, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']) }; };
  const hide = async (n, v) => { const iv = random(12), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(n) }, key.aes, enc.encode(JSON.stringify(v)))), u = new Uint8Array(12 + c.length); u.set(iv); u.set(c, 12); return u; };
  const unhide = async (n, u) => JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: aad(n) }, key.aes, u.subarray(12))));
  const get = async (n) => { const r = await fetch(`${base}/blocks/${n}${tail}`, { cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw new Error(`Firestore ${r.status}`); k.reads += 1; const f = (await r.json()).fields; return { d: unb64(f.d.bytesValue || ''), s: f.s.stringValue, at: Date.parse(f.at.timestampValue) }; };
  const commit = async (writes) => { const r = await fetch(`${base}:commit${tail}`, { method: 'POST', body: JSON.stringify({ writes }) }); if (r.ok) k.writes += writes.length; return r.status; };
  const written = async (n, was, body) => { const s = hex(random(16)); return { s, write: { update: { name: `${root}/blocks/${n}`, fields: { d: { bytesValue: body ? b64(body) : '' }, s: { stringValue: s }, lock: { stringValue: await sha(await word(n, s)) }, open: { stringValue: was ? await word(n, was) : '0'.repeat(64) } } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] } }; };
  const claim = async (taken) => { for (let i = 0; i < 12; i += 1) { const n = crypto.getRandomValues(new Uint32Array(1))[0] % BLOCKS; if (taken.has(n)) continue; const b = await get(n); if (!b || !b.d.length || Date.now() - b.at > DAYS * 864e5 + 6e4) return n; } return null; };
  // Rows go into the first block with room; one larger than a block is cut into pieces
  const sizeOf = (n, v) => enc.encode(JSON.stringify([n, v])).length + 2;
  const drop = (n) => { const b = where.get(n); if (!b) return; b.size -= sizeOf(n, b.rows[n]); delete b.rows[n]; b.dirty = true; where.delete(n); };
  const set = (n, v) => { const size = sizeOf(n, v); let b = where.get(n); if (b && b.size - sizeOf(n, b.rows[n]) + size > ROOM) b = null; drop(n); b ||= blocks.find((x) => x.size + size <= ROOM); if (!b) { b = { n: null, s: null, rows: {}, size: 0 }; blocks.push(b); } b.rows[n] = v; b.size += size; b.dirty = true; where.set(n, b); };
  const PIECE = 18000, pieces = new Map();
  const join = () => { const parts = {}; for (const b of blocks) for (const [n, v] of Object.entries(b.rows)) { const [, at, name] = n.match(/^(\d*)\|([^]*)$/), c = name.indexOf(' '), what = name.slice(0, c), row = name.slice(c + 1); where.set(n, b); if (at === '') k.rows[what][row] = v; else (parts[name] ||= [])[Number(at)] = v; } for (const [name, l] of Object.entries(parts)) { const c = name.indexOf(' '); pieces.set(name, l.length); k.rows[name.slice(0, c)][name.slice(c + 1)] = l.join(''); } };
  k.put = (what, row, value) => { if (value === null && what !== 'file') delete k.rows[what][row]; else k.rows[what][row] = value; if (stopped) return; const name = `${what} ${row}`; drop(`|${name}`); for (let i = 0; i < (pieces.get(name) || 0); i += 1) drop(`${i}|${name}`); pieces.delete(name);
    if (value === null && what === 'file') set(`|${name}`, null); else if (value !== null) { if (value.length <= PIECE) set(`|${name}`, value); else { const l = Math.ceil(value.length / PIECE); for (let i = 0; i < l; i += 1) set(`${i}|${name}`, value.slice(i * PIECE, (i + 1) * PIECE)); pieces.set(name, l); } }
    near ||= setTimeout(() => { near = null; remember(); mirror(); }, 200); timer ||= setTimeout(() => { timer = null; k.flush(); }, soon * (1 + Math.floor(k.writes / 50))); };
  const save = async () => {
    blocks = blocks.filter((b, i) => !i || b.s || b.n !== null || Object.keys(b.rows).length); if (stopped || !blocks.some((b) => b.dirty)) return; await mirror(); if (blocks.length > MOST) { say('full'); return; }
    try {
      const taken = new Set(blocks.map((b) => b.n)); let added = false; for (const b of blocks) if (b.n === null) { b.n = await claim(taken); if (b.n === null) { say('browser'); return; } taken.add(b.n); added = true; } if (added) blocks[0].dirty = true; first = blocks[0].n; remember();
      const l = blocks.filter((b) => b.dirty), out = []; for (const b of l) { b.dirty = false; const w = await written(b.n, b.s, await hide(b.n, { rows: b.rows, ...(b === blocks[0] ? { app, more: blocks.slice(1).map((x) => x.n) } : {}) })); out.push([b, w]); }
      const code = await commit(out.map(([, w]) => w.write)).catch(() => 0); if (code === 200) { for (const [b, w] of out) { b.s = w.s; b.sent = null; } await mirror(); say('firestore'); return; }
      for (const [b, w] of out) { b.dirty = true; if (code === 0) b.sent = w.s; } k.refused.push(`${code}`);
      if (code === 403) for (const b of l) { const now = await get(b.n); if (b.sent && now?.s === b.sent) { b.s = now.s; b.sent = null; } else if (b.s ? now?.s !== b.s : now?.d.length) { if (!b.s) { b.n = null; } else { stopped = true; say('elsewhere'); return; } } }
      await mirror(); say('browser');
    } catch (x) { k.refused.push(String(x.message)); await mirror(); say('browser'); }
  };
  k.flush = () => { clearTimeout(timer); timer = null; busy = busy.then(save); return busy; };
  k.load = async () => {
    let kept = given || ''; try { kept ||= localStorage.getItem(slotName) || ''; } catch { /* as above */ } const m = kept.match(/^(\d*)\.([0-9a-f]{64})$/); secret = m ? m[2] : hex(random(32)); first = m && m[1] !== '' ? Number(m[1]) : null; await keys(); if (!m) { say('nothing yet'); return k.rows; } if (given) remember();
    const mine = await local('get').catch(() => null); if (first === null && mine?.first != null) first = mine.first; let far = null, gone = false;
    if (first !== null) try { const at = async (n) => { const b = await get(n); if (!b?.d.length) return null; try { return { ...await unhide(n, b.d), n, s: b.s, at: b.at }; } catch { return null; } }; const a = await at(first); if (!a) gone = true; else { far = [a, ...await Promise.all(a.more.map(at))]; if (far.includes(null)) far = null; } } catch (x) { k.refused.push(String(x.message)); }
    // What this browser could not send last time wins, unless the data was changed elsewhere since
    const unsent = mine?.blocks.some((b) => b.dirty), same = far && mine && mine.blocks.every((b) => b.s === null || far.some((f) => f.n === b.n && f.s === b.s)); const use = far && !(unsent && same) ? far : mine?.blocks || [];
    blocks = use.map((b) => ({ n: gone ? null : b.n, s: gone ? null : b.s, rows: b.rows, size: Object.entries(b.rows).reduce((a, [n, v]) => a + sizeOf(n, v), 0), dirty: gone || !!b.dirty || (b.at && Date.now() - b.at > 864e5) })); if (gone) first = null; join(); say(!blocks.length ? (gone ? 'gone' : 'nothing yet') : far ? 'firestore' : 'browser'); if (blocks.some((b) => b.dirty)) timer ||= setTimeout(() => k.flush(), soon); return k.rows;
  };
  /** The part of a private link that opens this data on another device */
  k.link = async () => { await k.flush(); return first === null || blocks[0]?.s == null ? null : `${first}.${secret}`; };
  /** Empties every block, then takes it away, here too. True if nothing is left. */
  k.forget = async () => { await busy; stopped = true; clearTimeout(timer); clearTimeout(near); let ok = true, l = []; try { const f = first === null ? null : await get(first), more = f?.d.length ? await unhide(first, f.d).then((x) => x.more, () => []) : []; for (const n of new Set([first, ...more, ...blocks.map((b) => b.n)])) if (n !== null) { const b = await get(n); if (b?.d.length && await unhide(n, b.d).then(() => true, () => false)) l.push({ n, s: b.s }); } } catch { stopped = false; return false; } if (l.length) { const code = await commit(await Promise.all(l.map(async (b) => (await written(b.n, b.s, null)).write))).catch(() => 0); ok = code === 200; if (ok) await commit(l.map((b) => ({ delete: `${root}/blocks/${b.n}` }))).catch(() => 0); } if (!ok) { stopped = false; return false; } await local('delete').catch(() => 0); try { if (!guest) localStorage.removeItem(slotName); } catch { /* as above */ } blocks = []; where.clear(); pieces.clear(); k.rows = { mongo: {}, sql: {}, file: {}, jar: {} }; say('deleted'); return true; };
  return k;
};
