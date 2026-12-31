'use strict';
/* Shared crew data. Every value has its own path, so two people editing
   different things never overwrite each other. Edits made offline wait in
   `pending` and go out when the phone is back online. */
const okId = s => /^\w+$/.test(s), okImg = s => typeof s === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
const GAME = ['ta', 'tb', 'a0', 'b0', 'a1', 'b1', 'a2', 'b2', 'done']; // who played, then points for each set
function encode(S) {
  const m = {}, put = (p, v) => { if (v !== null && v !== undefined && v !== '') m[p] = v; };
  for (const p of Object.values(S.people)) {
    const b = `people/${p.id}/`; put(b + 'name', p.name); put(b + 'pos', p.pos); put(b + 'ph', p.ph); if (p.memo?.trim()) put(b + 'memo', p.memo);
    for (const a of p.also || []) put(b + 'also/' + a, true);
  }
  S.tours.forEach((t, i) => {
    const b = `tours/${t.id}/`; put(b + 'name', t.name); put(b + 'date', t.date); put(b + 'where', t.where); put(b + 'com', t.com); put(b + 'o', t.o ?? i); if (t.done) put(b + 'done', true); if (t.pub) put(b + 'pub', true);
    t.positions.forEach((p, j) => { const c = `${b}positions/${p.id}/`; put(c + 'name', p.name); put(c + 'n', p.n); put(c + 'o', j); });
    t.teams.forEach((x, j) => { const c = `${b}teams/${x.id}/`; put(c + 'name', x.name); put(c + 'k', x.k); put(c + 'f', x.f); put(c + 'sd', x.sd); put(c + 'o', j); });
    for (const [id, e] of Object.entries(t.entries)) { put(`${b}entries/${id}/status`, e.status); put(`${b}entries/${id}/pos`, e.pos); put(`${b}entries/${id}/r`, e.r); }
    if (t.bo === 1) put(b + 'bo', 1);
    for (const [g, r] of Object.entries(t.games || {})) for (const k of GAME) put(`${b}games/${g}/${k}`, r[k]);
    for (const n of Object.values(t.notes || {})) if (n.text.trim()) { put(`${b}notes/${n.id}/text`, n.text); put(`${b}notes/${n.id}/at`, n.at); }
    for (const [i, at] of Object.entries(t.pics || {})) put(`${b}pics/${i}`, at);
    for (const [x, l] of Object.entries(t.lineup)) for (const [k, id] of Object.entries(l)) put(`${b}lineup/${x}/${k}`, id);
  });
  return m;
}
function apply(m, d) { const o = { ...m }; for (const k in d) if (d[k] === null) delete o[k]; else o[k] = d[k]; return o; }
function diff(a, b) { const d = {}; for (const k in b) if (a[k] !== b[k]) d[k] = b[k]; for (const k in a) if (!(k in b)) d[k] = null; return d; }
// Rebuild the plan from paths, dropping anything half-deleted or malformed.
function decode(m) {
  const root = Object.create(null);
  for (const k in m) { let o = root; const p = k.split('/'), last = p.pop(); for (const x of p) { if (typeof o[x] !== 'object') o[x] = Object.create(null); o = o[x]; } o[last] = m[k]; }
  const list = (o, f, blank) => Object.entries(o || {}).filter(([id, v]) => okId(id) && v && typeof v === 'object' && (blank || typeof v.name === 'string')).sort((a, b) => (a[1].o ?? 0) - (b[1].o ?? 0) || (a[0] < b[0] ? -1 : 1)).map(([id, v]) => ({ id, name: String(v.name ?? '').slice(0, 80), ...f(v) }));
  const people = {};
  for (const p of list(root.people, v => ({ pos: v.pos || null, also: Object.keys(v.also || {}), ...(v.ph ? { ph: v.ph } : {}), ...(typeof v.memo === 'string' ? { memo: v.memo.slice(0, 4000) } : {}) }))) people[p.id] = p;
  const tours = list(root.tours, v => {
    const entries = {}, lineup = {}, seen = new Set();
    for (const [i, e] of Object.entries(v.entries || {})) if (people[i] && ['todo', 'asked', 'yes', 'no'].includes(e.status)) entries[i] = { pos: e.pos || null, status: e.status, ...(Number.isFinite(e.r) ? { r: e.r } : {}) };
    for (const [x, l] of Object.entries(v.lineup || {})) { lineup[x] = {}; for (const [k, i] of Object.entries(l || {})) if (entries[i] && !seen.has(i)) { seen.add(i); lineup[x][k] = i; } }
    const games = {}, notes = {}, pics = {};
    for (const [g, r] of Object.entries(v.games || {})) if (/^[\w:]+$/.test(g) && okId(r?.ta ?? '') && okId(r?.tb ?? '')) {
      const o = games[g] = { ta: r.ta, tb: r.tb }; if (r.done === true) o.done = true;
      for (const k of GAME.slice(2, 8)) if (Number.isInteger(r[k]) && r[k] >= 0 && r[k] < 100) o[k] = r[k];
    }
    for (const [i, n] of Object.entries(v.notes || {})) if (okId(i) && typeof n?.text === 'string') notes[i] = { id: i, text: n.text.slice(0, 4000), at: Number(n.at) || 0 };
    for (const [i, at] of Object.entries(v.pics || {})) if (okId(i) && Number.isSafeInteger(at)) pics[i] = at;
    return { games, notes, pics, ...(v.bo === 1 ? { bo: 1 } : {}), ...(v.pub === true ? { pub: true } : {}), ...(v.name === 'Dumpster Battle' ? { name: 'Dumpster Battle v7' } : {}), ...(v.done === true ? { done: true } : {}), o: Number(v.o) || 0, date: /^\d{4}-\d\d-\d\d$/.test(v.date) ? v.date : '', where: typeof v.where === 'string' ? v.where.slice(0, 80) : '', com: typeof v.com === 'string' ? v.com.slice(0, 200) : '', entries, lineup,
      positions: list(v.positions, p => ({ n: Math.max(0, Math.min(12, p.n | 0)) })), teams: list(v.teams, x => ({ k: (x.k | 0) & 7, ...(Number.isInteger(x.f) && x.f > 0 && x.f < 13 ? { f: x.f } : {}), ...(Number.isInteger(x.sd) && x.sd > 0 && x.sd < 9 ? { sd: x.sd } : {}) }), true) };
  }).filter(t => t.positions.length && t.teams.length);
  return { people, tours };
}

const Sync = {
  code: null, pending: {}, mirror: {}, state: 'off', ws: null, sent: null, on: null, // `on` = callbacks from the app
  get available() { return !!CREW_API; },
  async req(path, method = 'GET', body) {
    const r = await fetch(`${API}/${this.code}${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); return r.json();
  },
  keep() { return DB.set('sync', this.code ? { code: this.code, pending: this.pending, owner: this.owner, next: this.next } : null).catch(() => {}); },
  set(s) { if (this.state !== s) { this.state = s; this.on.status(); } },
  view() { return apply(this.mirror, this.pending); },
  get open() { return this.ws?.readyState === 1 && this.live; },
  push(d) { if (WATCH || !this.code || !Object.keys(d).length) return; Object.assign(this.pending, d); this.keep(); clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 200); },
  // Photos go first, so nobody is told about a picture that isn't there yet.
  async flush() {
    if (!this.open || this.busy || this.sent) return; this.busy = true; let wait = 0;
    try {
      for (const [id, p] of Object.entries(this.on.photos())) if (p.dirty) { const at = p.at; await this.req('/photos/' + id, 'PUT', { full: p.full, thumb: p.thumb, at }); if (p.at === at) this.on.uploaded(id); }
    } catch { wait = 15000; }
    this.busy = false;
    if (wait) { this.set('waiting'); this.t = setTimeout(() => this.flush(), wait); return; }
    if (!this.open) return;
    if (!Object.keys(this.pending).length) return this.set('ok');
    this.sent = { id: Math.random(), set: { ...this.pending } }; this.ws.send(JSON.stringify(this.sent));
    const out = this.sent; setTimeout(() => { if (this.sent === out) this.lost(); }, 10000); // no answer: the line is dead
  },
  listen() {
    clearTimeout(this.retry); this.drop(); if (!this.code) return;
    const ws = this.ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}${API}/${this.code}/live`);
    ws.onmessage = e => {
      if (ws !== this.ws) return; this.heard = Date.now(); if (e.data === 'pong') return;
      const m = JSON.parse(e.data);
      if (m.moved) { this.drop(); clearTimeout(this.retry); if (!this.next) this.set('moved'); else if (!this.changing) this.settleMove(true); return; }
      if (m.all) { this.mirror = m.all; this.live = true; this.tries = 0; }
      if (m.set) this.mirror = apply(this.mirror, m.set);
      if (this.sent && (m.id === this.sent.id || m.refused === this.sent.id)) {
        for (const k in this.sent.set) if (this.pending[k] === this.sent.set[k]) delete this.pending[k];
        this.sent = null; this.keep();
      }
      this.on.data(this.view()); this.pull(); this.flush();
    };
    ws.onclose = () => { if (ws === this.ws) this.lost(); };
    this.beat = setInterval(() => { if (Date.now() - this.heard > (this.live ? 65000 : 10000)) return this.lost(); if (ws.readyState === 1) ws.send('ping'); }, 25000);
    this.heard = Date.now();
  },
  drop() { clearInterval(this.beat); const w = this.ws; this.ws = this.sent = null; this.live = false; if (w) { w.onclose = null; try { w.close(); } catch {} } },
  async lost() {
    this.drop(); this.set('waiting'); const code = this.code;
    this.tries = (this.tries || 0) + 1; this.retry = setTimeout(() => this.listen(), Math.min(30000, 1000 * 2 ** this.tries));
    if (this.tries === 3) try { await this.req('/state'); } catch (e) { if ((e.status === 404 || e.status === 410) && code === this.code) { if (this.next && e.status === 410) return this.settleMove(true); clearTimeout(this.retry); this.set(e.status === 410 ? 'moved' : 'missing'); } }
  },
  async pull() {
    if (this.pulling) { this.again = true; return; } this.pulling = true;
    do {
      this.again = false;
      for (const id of this.on.wanted()) try { const p = await this.req('/photos/' + id); if (okImg(p.full) && okImg(p.thumb)) await this.on.photo(id, { full: p.full, thumb: p.thumb, at: p.at }); } catch (e) { if (!e.status) break; }
    } while (this.again);
    this.pulling = false;
  },
  // iPhones silently cut connections in the background, so start a fresh one on return.
  wake() { if (!this.code || this.state === 'moved') return; if (!this.open || Date.now() - this.heard > 20000) this.listen(); else this.flush(); },
  fresh(n) { const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; while (s.length < n) for (const x of crypto.getRandomValues(new Uint8Array(n))) if (x < 248 && s.length < n) s += abc[x % 31]; return s; },
  // The owner code lives on this phone. It's saved before asking, so it can't get lost on the way.
  async claim(key) {
    const k = key || this.owner || this.fresh(32), had = this.owner; if (!key) { this.owner = k; await this.keep(); }
    try { await this.req('/owner', 'PUT', { key: k }); } catch (e) { if (e.status === 403) { this.owner = key ? had : null; await this.keep(); } throw e; }
    this.owner = k; await this.keep();
  },
  /* New committee: same list, new code. The new code is saved first, so a dropped
     connection at the wrong moment can't lock the owner out. */
  async change() {
    if (!this.open || this.sent || this.busy || Object.keys(this.pending).length) throw new Error('not synced');
    this.next ||= this.fresh(24); this.changing = true; await this.keep(); let err;
    try { await this.req('/move', 'POST', { key: this.owner, to: this.next }); } catch (e) { err = e; }
    try { if (!await this.settleMove(err)) throw err; } finally { this.changing = false; }
  },
  // Did the move go through? The old code says "gone" if it did.
  async settleMove(err) {
    let gone = !err; if (err) try { await this.req('/state'); } catch (e) { gone = e.status === 410; }
    if (gone) { clearTimeout(this.retry); this.drop(); this.code = this.next; }
    // No clear answer means it may still finish, so hold on to the new code.
    if (gone || [400, 403, 409].includes(err.status)) this.next = null;
    await this.keep(); if (gone || !this.ws) this.listen(); return gone;
  },
  async create(all) {
    this.code = this.fresh(24);
    try { await this.req('', 'PUT', all); } catch (e) { this.code = null; throw e; }
    this.pending = {}; this.mirror = { ...all }; await this.keep(); this.listen();
    await this.claim().catch(() => {}); // whoever starts the committee owns it
  },
  async join(text) {
    const c = text.toLowerCase().match(/(?<![a-z0-9])[a-z0-9]{24}(?![a-z0-9])/)?.[0]; if (!c) return 'bad';
    const old = this.code, key = text.toLowerCase().match(/(?<![a-z0-9])[a-z0-9]{32}(?![a-z0-9])/)?.[0]; this.code = c; let d;
    try { d = await this.req('/state'); } catch (e) { this.code = old; return e.status === 404 ? 'missing' : e.status === 410 ? 'old' : 'offline'; }
    this.pending = {}; this.mirror = d; this.owner = null; await this.keep(); this.listen(); if (key) await this.claim(key).catch(() => {}); return 'ok';
  },
  async leave() { clearTimeout(this.retry); this.drop(); this.code = this.owner = null; this.pending = {}; this.mirror = {}; await this.keep(); this.set('off'); },
};
