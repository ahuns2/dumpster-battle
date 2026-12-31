'use strict';
/* ---------- storage: one record for the plan, one per photo ---------- */
/* light, dark, or whatever the phone is set to; remembered on this phone */
const root = document.documentElement, given = root.dataset.theme;
let theme = 'auto'; try { theme = localStorage.getItem('theme') || 'auto'; } catch {}
function setTheme(t) {
  theme = t; const v = t === 'auto' ? given : t;
  if (v) root.dataset.theme = v; else delete root.dataset.theme;
  try { localStorage.setItem('theme', t); } catch {}
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor;
}
setTheme(theme);
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => setTheme(theme));

const DB = {
  open() {
    return this.p ||= new Promise((ok, no) => {
      const r = indexedDB.open(WATCH ? 'dumpster-players' : 'dumpster', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  },
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((ok, no) => {
      const t = db.transaction('kv', mode), q = fn(t.objectStore('kv'));
      t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error);
    });
  },
  get(k) { return this.run('readonly', s => s.get(k)); },
  set(k, v) { return this.run('readwrite', s => s.put(v, k)); },
  del(k) { return this.run('readwrite', s => s.delete(k)); },
  keys() { return this.run('readonly', s => s.getAllKeys()); },
};

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const POSITIONS = [
  { id: 's', name: 'Setter', n: 1 }, { id: 'h', name: 'Hitter', n: 3 }, { id: 'mb', name: 'Middle', n: 2 },
  { id: 'l', name: 'Libero', n: 1 }];
const STATUS = { todo: 'To ask', asked: 'Asked', yes: 'Yes', no: 'No' };

const newTour = (name, from) => ({
  id: uid(), name, date: '', where: '', com: from?.com || '', o: -Date.now() / 1000 | 0,
  positions: structuredClone(from?.positions || POSITIONS),
  teams: (from?.teams || [1, 2, 3, 4]).map((_, i) => ({ id: uid(), name: '', k: i % 8 })),
  entries: {}, lineup: {}, games: {}, notes: {}, pics: {}, ...(from?.bo === 1 ? { bo: 1 } : {}),
});
let S = null;                 // the whole plan
const photos = {};            // person id -> {full, thumb, at, dirty}
const ui = { tab: WATCH ? 'live' : 'list', team: -1, filter: 'all', q: '', rank: 'all', pick: null, play: null };
let sheets = [];              // stack of functions that return sheet HTML

// The tournament on screen. `within` runs something as if a past one were on screen.
let inside = null;
const T = () => inside || S.tours.find(t => t.id === S.cur && !t.done) || S.tours.find(t => !t.done) || S.tours[0];
const within = (t, fn) => { const was = inside; inside = t; try { return fn(); } finally { inside = was; } };
const past = () => S.tours.filter(t => t.done).sort((a, b) => verOf(b) - verOf(a) || (b.date || '').localeCompare(a.date || '') || a.o - b.o);
const verOf = t => +(t.name.match(/\bv(\d+)\b/i)?.[1] || 0);
const nextName = () => 'Dumpster Battle v' + (Math.max(6, ...S.tours.map(verOf)) + 1);
const P = id => S.people[id];
const posOf = id => T().positions.find(p => p.id === id);
const posName = id => posOf(id)?.name || 'No position';
const byName = (a, b) => P(a).name.localeCompare(P(b).name);
// A team goes by its setter once it has one, unless someone typed a name.
const teamName = t => {
  if (T().done) return 'Team ' + (T().teams.indexOf(t) + 1); // past tournaments just number them
  if (t.name) return t.name; const id = (T().lineup[t.id] || {})['s:0'];
  return 'Team ' + (id && T().entries[id] && P(id) ? P(id).name : T().teams.indexOf(t) + 1);
};
// First names for tight spots. People in this tournament who share one get a last initial, then the full name.
const nick = id => {
  const cut = (i, n) => { const w = P(i).name.trim().split(/\s+/); return n && w.length > 1 ? `${w[0]} ${w.at(-1)[0]}.` : w[0]; };
  for (const n of [0, 1]) if (!Object.keys(T().entries).some(i => i !== id && P(i) && cut(i, n).toLowerCase() === cut(id, n).toLowerCase())) return cut(id, n);
  return P(id).name;
};
const tightName = t => { const id = !T().done && !t.name && (T().lineup[t.id] || {})['s:0']; return id && T().entries[id] && P(id) ? nick(id) : teamName(t).replace(/^Team (?=\D)/, ''); };
const autoName = t => { const keep = t.name; t.name = ''; const n = teamName(t); t.name = keep; return n; };
const seats = () => T().positions.reduce((n, p) => n + p.n, 0) * T().teams.length;
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

// Older lists kept outsides and opposites apart and named teams after animals.
function migrate(st) {
  const h = x => x === 'oh' || x === 'op' ? 'h' : x;
  for (const t of st.tours) {
    t.games ||= {}; t.notes ||= {}; t.pics ||= {};
    if (t.name === 'Dumpster Battle') t.name = 'Dumpster Battle v7';
    const old = t.positions.filter(p => h(p.id) === 'h' && p.id !== 'h');
    if (old.length) { t.positions[t.positions.indexOf(old[0])] = { id: 'h', name: 'Hitter', n: old.reduce((n, p) => n + p.n, 0) }; t.positions = t.positions.filter(p => p.id !== 'oh' && p.id !== 'op'); }
    for (const e of Object.values(t.entries)) e.pos = h(e.pos);
    for (const x of t.teams) if (/^(Crows|Cats|Owls|Eagles|Team \d+)$/.test(x.name)) x.name = '';
  }
  for (const p of Object.values(st.people)) { p.pos = h(p.pos); p.also = [...new Set((p.also || []).map(h))]; }
  return st;
}
let saving = Promise.resolve(), last = {};
function save() { // returns how to undo what just changed
  const now = encode(S), d = diff(last, now), back = {};
  for (const k in d) back[k] = last[k] ?? null;
  if (Object.keys(d).length) hush();
  last = now; Sync.push(d); store(); return back;
}
function store() {
  const copy = JSON.parse(JSON.stringify(S));
  saving = saving.then(() => DB.set('state', copy)).catch(() => toast("Couldn't save on this device"));
}
function load(m) { // take the plan from a set of paths
  const cur = S?.cur, n = decode(m); if (!n.tours.length) n.tours = [newTour('Dumpster Battle v7')];
  S = { v: 1, ...n, cur }; S.cur = T().id;
}
const offline = () => Sync.code && Sync.state === 'waiting' ? '<p class="note" style="padding-bottom:8px">No connection. Scores will send when you\'re back online.</p>' : '';
function redraw() {
  if (drag) return;
  const f = document.activeElement;
  if (f?.id === 'peopleSearch') $('#faces').innerHTML = facesGrid(); else if (f?.id === 'statSearch') $('#standing').innerHTML = standBody(); else render();
  if (!f?.matches?.('#sheet input, #sheet textarea')) drawSheet();
}
// keep: the Undo stays until the next change, for anything that takes a lot with it. undone: runs after an undo.
function change(fn, msg, { keep, undone } = {}) {
  fn(); const back = save(); render(); drawSheet(); if (typeof msg === 'function') msg = msg();
  if (msg) toast(msg, () => { load(apply(last, back)); save(); undone?.(); render(); drawSheet(); }, keep);
}
// Teams go by their setter, so once games are on, say so when a swap changes a team's name.
function swap(fn) {
  const was = Object.keys(T().games || {}).length ? T().teams.map(teamName) : null;
  change(fn, () => { const l = was ? T().teams.map(teamName).filter((n, i) => n !== was[i]) : []; return l.length ? 'Now ' + l.join(' and ') : ''; });
}
let toastT, undoFn, kept;
function toast(msg, undo, keep) {
  undoFn = undo; kept = !!keep;
  $('#toast').innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-a="undo">Undo</button>' : ''}${keep ? `<button data-a="hush" aria-label="Dismiss">${svg('<path d="m6.500 6.500 11 11M17.500 6.500l-11 11"/>', 18, 2.4)}</button>` : ''}`;
  $('#toast').classList.add('on');
  clearTimeout(toastT); if (!keep) toastT = setTimeout(() => $('#toast').classList.remove('on'), undo ? 5000 : 2600);
}
function hush() { if (kept) { kept = false; $('#toast').classList.remove('on'); } }

/* ---------- small pieces ---------- */
const svg = (d, s = 24, w = 2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  plus: '<path d="M12 5v14M5 12h14"/>', down: '<path d="m6 9 6 6 6-6"/>',
  list: '<path d="m3 6 1.5 1.5L7 5M3 13l1.5 1.5L7 12M3 20l1.5 1.5L7 19M11 6.500h10M11 13.500h10M11 20h10"/>',
  court: '<path d="M3 4h18v16H3zM3 12h18M3 8.500h18M3 15.500h18"/>',
  rank: '<path d="M5 20v-6M12 20V9M19 20V4"/>',
  play: '<path d="M3 5h7v6h5M3 17h7v-6M15 11h6"/>',
  people: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6.500 7-6.500s7 2.500 7 6.500M16 4.300a4 4 0 0 1 0 7.400M18.500 15c2.200 1 3.500 3 3.500 6"/>',
};
function face(id) {
  const t = photos[id]?.thumb;
  if (t) return `<span class="av"><img src="${esc(t)}" alt=""></span>`;
  const w = P(id).name.trim().split(/\s+/);
  return `<span class="av" aria-hidden="true"><em>${esc(((w[0]?.[0] || '') + (w.length > 1 ? w.at(-1)[0] : '')).toUpperCase())}</em></span>`;
}
const niceDate = d => {
  if (!d) return ''; const [y, m, a] = d.split('-').map(Number);
  return new Date(y, m - 1, a).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
};
const shortDate = d => {
  if (!d) return ''; const [y, m, a] = d.split('-').map(Number);
  return new Date(y, m - 1, a).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};
const daysTo = d => { const [y, m, a] = d.split('-').map(Number), n = new Date(); return Math.round((Date.UTC(y, m - 1, a) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5); };
const countdown = d => { const n = d ? daysTo(d) : -1; return n < 0 ? '' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`; };
const whenWhere = t => [niceDate(t.date), t.where].filter(Boolean).join('\n');
/* our own calendar, since the phone's date picker can't be restyled */
let cal = null; // { key, y, m, months } for the one that's open
const ymd = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const dateField = (id, key, v) => `<button id="${id}" class="field ${cal?.key === key ? 'on' : ''}" data-a="cal" data-id="${key}" data-s="${v}" aria-expanded="${cal?.key === key}" aria-label="Date: ${v ? esc(shortDate(v)) : 'not set'}"><span class="nm ${v ? '' : 'tbd'}">${v ? esc(shortDate(v)) : 'Pick a date'}</span>${svg('<path d="M4 6h16v14H4zM4 10.500h16M8.500 3.500V7M15.500 3.500V7"/>', 20, 1.8)}</button>`;
function calBox(key, v) {
  if (cal?.key !== key) return '';
  const { y, m, months } = cal, n = new Date(), now = ymd(n.getFullYear(), n.getMonth(), n.getDate()), name = (d, o) => d.toLocaleDateString(undefined, o);
  const step = (by, l, d) => `<button class="go" data-a="calGo" data-s="${by}" aria-label="${l}">${svg(d, 20, 2.4)}</button>`;
  const top = `<div class="calh">${step(-1, months ? 'Year before' : 'Month before', '<path d="m14.500 6-6 6 6 6"/>')}<button class="calt" data-a="calMonths" aria-expanded="${!!months}">${months ? y : esc(name(new Date(y, m, 1), { month: 'long', year: 'numeric' }))}${svg(I.down, 15, 2.6)}</button>${step(1, months ? 'Year after' : 'Month after', '<path d="m9.500 6 6 6-6 6"/>')}</div>`;
  if (months) return `<div class="cal">${top}<div class="calm">${Array.from({ length: 12 }, (_, i) => `<button class="${v.startsWith(ymd(y, i, 1).slice(0, 7)) ? 'on' : ''}" data-a="calMonth" data-s="${i}">${esc(name(new Date(y, i, 1), { month: 'short' }))}</button>`).join('')}</div></div>`;
  const taken = Object.fromEntries(S.tours.filter(t => t.date && t.date !== v).map(t => [t.date, t.name]));
  return `<div class="cal">${top}<div class="cald" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<span>${esc(name(new Date(2023, 0, 1 + i), { weekday: 'narrow' }))}</span>`).join('')}</div><div class="calg">${'<i></i>'.repeat(new Date(y, m, 1).getDay())}${Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
    const d = ymd(y, m, i + 1); return `<button class="${d === v ? 'on' : ''} ${d === now ? 'now' : ''} ${taken[d] ? 'had' : ''}" aria-pressed="${d === v}" aria-label="${esc(niceDate(d) + (taken[d] ? ', ' + taken[d] : ''))}" data-a="calPick" data-s="${d}">${i + 1}</button>`;
  }).join('')}</div>${v ? '<button class="text" data-a="calPick" data-s="">Clear date</button>' : ''}</div>`;
}
// places used before, newest first, to tap instead of typing again
const venues = t => [...new Set([...S.tours].sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.o - b.o).filter(x => x !== t).map(x => x.where).filter(Boolean))].slice(0, 6);
const venuePick = (t, now, to) => { const l = venues(t).filter(v => v !== now); return l.length ? `<div class="wrap" style="margin-top:9px">${l.map(v => `<button class="chip" data-a="venue" data-id="${to}" data-s="${esc(v)}">${esc(v)}</button>`).join('')}</div>` : ''; };
const titleBar = btn => `<div class="bar"><button class="title" data-a="tours"><h1>${esc(T().name)}</h1>${svg(I.down, 18, 2.6)}</button>${btn}</div>`;

// Same marks as the old shared note: nothing, envelope, check, X.
const MARK = { todo: '', asked: '<path d="M3 6h18v12.500H3zM3.500 7l8.500 6.500L20.500 7"/>', yes: '<path d="m5.500 12.500 4.500 4.500L19 7"/>', no: '<path d="m6.500 6.500 11 11M17.500 6.500l-11 11"/>' };
const mark = (s, n = 15) => s === 'todo' ? '' : `<span class="mk ${s}">${svg(MARK[s], n, s === 'asked' ? 2.4 : 3.6)}</span>`;

/* ---------- list tab ---------- */
function viewList() {
  const t = T(), ids = Object.keys(t.entries).sort(byName), of = s => ids.filter(i => t.entries[i].status === s);
  const n = { yes: of('yes').length, asked: of('asked').length, todo: of('todo').length, no: of('no').length };
  const left = seats() - n.yes;
  const strip = t.positions.map(p => {
    const need = p.n * t.teams.length, c = s => ids.filter(i => t.entries[i].pos === p.id && t.entries[i].status === s).length;
    const y = c('yes'), a = c('asked');
    return `<button class="seat" data-a="jump" data-id="${esc(p.id)}" aria-label="${esc(p.name)}: ${y} of ${need} said yes, ${a} asked"><div class="dots">${Array.from({ length: need }, (_, i) => `<i class="${i < y ? 'yes' : i < y + a ? 'asked' : ''}"></i>`).join('')}</div><b>${y}/${need}</b><span>${esc(p.name)}</span></button>`;
  }).join('');
  let h = `<header class="top">${titleBar(`<button class="round" data-a="add" aria-label="Add people">${svg(I.plus, 24, 2.6)}</button>`)}
    <button class="when" data-a="editTour" data-id="${t.id}">${t.date || t.where ? `<span><span class="nm">${t.date ? esc(niceDate(t.date)) : 'Add a date'}${countdown(t.date) ? `<b>${countdown(t.date)}</b>` : ''}</span><span class="nm">${t.where ? esc(t.where) : 'Add a place'}</span></span>` : '<u>Add the date and place</u>'}</button>
    ${Sync.state === 'moved' ? '<button class="alert" data-a="crew">The committee changed, so this phone is out of date. Tap to paste the new invite.</button>' : ''}</header>${cover(n.yes, seats(), left > 0 ? plural(left, 'spot') + ' left' : left ? -left + ' too many' : 'Full house')}<div class="band">
    <div class="seats">${strip}</div></div>`;
  if (!ids.length) return h + `<div class="empty"><h2>Who's playing?</h2><p>Names under a heading like “Setters” get that position.</p><button class="cta" data-a="paste">Paste a list</button><button class="cta alt" data-a="add">Add people one by one</button>${Sync.available && !Sync.code ? '<button class="cta alt" data-a="crew">Join the DB Committee</button>' : ''}</div>`;
  h += `<div class="filters">${[['all', 'Everyone', ids.length], ['todo', 'To ask', n.todo], ['asked', 'Waiting on', n.asked], ['yes', 'Yes', n.yes], ['no', 'No', n.no]]
    .map(([k, l, c]) => `<button class="chip ${ui.filter === k ? 'on' : ''}" aria-pressed="${ui.filter === k}" data-a="filter" data-id="${k}">${k === 'all' ? '' : mark(k, 12)}${l} ${c}</button>`).join('')}</div>`;
  const f = ui.filter, rank = { yes: 0, asked: 1, todo: 2, no: 3 };
  // Rows keep their place while you mark people, so the next tap lands on the right person.
  if (ui.held?.of !== t.id) ui.held = { of: t.id }; for (const i of ids) ui.held[i] ??= t.entries[i].status;
  const groups = [...t.positions, { id: null, name: 'No position yet', n: 0 }];
  for (const p of groups) {
    const all = ids.filter(i => (posOf(t.entries[i].pos)?.id ?? null) === p.id);
    const show = all.filter(i => f === 'all' ? t.entries[i].status !== 'no' : t.entries[i].status === f)
      .sort((a, b) => rank[ui.held[a]] - rank[ui.held[b]] || byName(a, b));
    if (!show.length && (f !== 'all' || !p.id)) continue;
    const need = p.n * t.teams.length, listed = all.filter(i => t.entries[i].status !== 'no').length;
    const gap = need - listed;
    h += `<section class="group" id="g-${esc(p.id)}"><div class="gh"><h2>${esc(p.name)}</h2>${p.id && f === 'all' ? `<span>${gap > 0 ? `<b class="short">${gap} more to find</b>` : gap < 0 ? `${listed} listed for ${need}` : 'Enough listed'}</span>` : ''}</div>${show.map(entryRow).join('')}
      ${f === 'all' && p.id && gap > 0 ? `<button class="open" data-a="add" data-id="${esc(p.id)}"><i>${svg(I.plus, 18)}</i>Add ${/^[aeiou]/i.test(p.name) ? 'an' : 'a'} ${esc(p.name.toLowerCase())}</button>` : ''}</section>`;
  }
  if (f === 'all' && n.no) h += `<section class="group gone"><div class="gh"><h2>In the dumpster</h2><span>${n.no}</span></div>${of('no').map(entryRow).join('')}</section>`;
  if (f !== 'all' && !n[f]) h += `<p class="empty note">Nobody here right now.</p>`;
  return h + '<div class="pad"></div>';
}
function entryRow(id) {
  const e = T().entries[id], also = (P(id).also || []).filter(x => x !== e.pos && posOf(x)).map(posName);
  const sub = e.status === 'no' ? posName(e.pos) : also.length ? 'Also ' + also.join(', ').toLowerCase() : '', word = e.status === 'asked' ? 'Asked' : '';
  const b = (s, l, c = '') => `<button class="btn ${c}" data-a="status" data-id="${id}" data-s="${s}" aria-label="${esc(P(id).name)}: ${l}">${svg(MARK[s], 16, s === 'asked' ? 2.2 : 3)}${l}</button>`;
  const act = e.status === 'todo' ? b('asked', 'Ask', 'to-asked') : e.status === 'asked' ? b('no', 'No', 'to-no') + b('yes', 'Yes', 'to-yes')
    : `<button class="btn to-${e.status}" data-a="person" data-id="${id}" aria-label="${esc(P(id).name)}: ${STATUS[e.status]}">${svg(MARK[e.status], 15, 3)}${STATUS[e.status]}</button>`;
  return `<div class="row s-${e.status}"><button class="who" data-a="person" data-id="${id}"><span class="fm">${face(id)}${mark(e.status)}</span><span><span class="nm">${esc(P(id).name)}</span>${word ? `<span class="sub wd">${word}</span>` : ''}${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</span></button><div class="act">${act}</div></div>`;
}

/* ---------- teams tab ---------- */
// Hitters are one group on the list, but on a team one is the opposite and the rest are outsides.
const slotsOf = () => T().positions.flatMap(p => Array.from({ length: p.n }, (_, i) => p.id !== 'h' ? { key: p.id + ':' + i, pos: p, role: p.name }
  : i && i === p.n - 1 ? { key: 'op:0', pos: p, role: 'Opposite' } : { key: 'oh:' + i, pos: p, role: 'Outside' }));
const lineup = team => T().lineup[team.id] || {};
function placed() {
  const m = {}, ok = new Set(slotsOf().map(s => s.key));
  for (const t of T().teams) for (const [k, id] of Object.entries(lineup(t))) if (ok.has(k) && T().entries[id]) m[id] = { team: t, key: k };
  return m;
}
const teamPlayers = team => slotsOf().map(s => ({ ...s, id: lineup(team)[s.key] })).filter(s => s.id && T().entries[s.id]);
const free = () => { const m = placed(); return Object.keys(T().entries).filter(i => T().entries[i].status === 'yes' && !m[i]).sort(byName); };
// Serve-receive order with the setter in position 1: front row 4-3-2, back row 5-6-1.
const ROTATION = ['op:0', 'mb:0', 'oh:0', 'oh:1', 'mb:1', 's:0'];
const teamBar = () => {
  const n = slotsOf().length, tab = (i, body, c = 'var(--link)') => `<button class="${i === ui.team ? 'on' : ''}" data-a="team" data-id="${i}" style="--t:${c}" aria-pressed="${i === ui.team}">${body}</button>`;
  return `<header class="top">${titleBar('')}</header><div class="band"><div class="teambar">${tab(-1, svg('<path d="M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM13.500 13.500H20V20h-6.500z"/>', 28, 1.8) + '<span class="nm">All</span><small>teams</small>')}${T().teams.map((x, i) => tab(i, `${emblem(x.k, 28)}<span class="nm">${esc(tightName(x))}</span><small>${teamPlayers(x).length}/${n}</small>`, KINDS[x.k].bg)).join('')}</div></div>`;
};
/* every team at once: tap a person, then tap where they go */
function viewBoard() {
  const t = T(), rk = ranks(), all = slotsOf(), pick = t.entries[ui.pick] ? ui.pick : null; if (!pick) ui.pick = null;
  const fits = p => pick && (t.entries[pick].pos === p || (P(pick).also || []).includes(p)), on = placed();
  const cols = `style="grid-template-columns:repeat(${t.teams.length},minmax(76px,1fr))"`;
  const mates = pick && past().length ? together().with[pick] || {} : null;
  const heads = t.teams.map((x, i) => {
    const l = teamPlayers(x), rs = l.map(s => rk[s.id]).filter(Boolean), avg = rs.length && l.length === all.length;
    return `<button data-a="team" data-id="${i}" style="--t:${KINDS[x.k].bg}">${emblem(x.k, 22)}<span class="nm">${esc(tightName(x))}</span><small>${avg ? 'avg ' + (rs.reduce((a, b) => a + b, 0) / rs.length).toFixed(1) : `${l.length}/${all.length}`}</small></button>`;
  }).join('');
  const rows = all.map((s, i) => `${s.role !== all[i - 1]?.role ? `<h3>${esc(s.role)}</h3>` : ''}<div class="line" ${cols}>${t.teams.map(x => {
    const id = t.entries[lineup(x)[s.key]] ? lineup(x)[s.key] : null, wait = id && t.entries[id].status !== 'yes';
    return `<button class="spot ${id && id === pick ? 'picked' : fits(s.pos.id) ? 'fits' : ''} ${wait ? 'wait' : ''}" data-a="spot" data-t="${x.id}" data-s="${esc(s.key)}" aria-label="${esc(teamName(x))} ${esc(s.role)}: ${id ? esc(P(id).name) + (wait ? ', no yes yet' : '') : 'open'}">${id ? `${face(id)}${mates ? (mates[id] ? `<u>×${mates[id]}</u>` : '') : rk[id] ? `<u>${rk[id]}</u>` : ''}<span class="nm">${esc(nick(id))}</span>` : `<i>${svg(I.plus, 16)}</i><span class="nm">Open</span>`}</button>`;
  }).join('')}</div>`).join('');
  const order = t.positions.map(p => p.id), at = i => { const k = order.indexOf(t.entries[i].pos); return k < 0 ? 99 : k; };
  const spare = free().sort((a, b) => at(a) - at(b) || (rk[a] || 99) - (rk[b] || 99) || byName(a, b));
  return `<header class="top">${titleBar('')}</header><div class="board"><div><div class="line heads" ${cols}>${heads}</div>${rows}</div></div>
    <div class="tools"><button class="cta alt" data-a="fill">Fill open spots</button><button class="cta alt" data-a="teamMenu">Options</button></div>
    <div class="pool">${pick ? `<div class="gh"><h2>Moving ${esc(P(pick).name)}</h2><span>${on[pick] ? '<button class="done" data-a="offTeam">Take off team</button>' : ''}<button class="done" data-a="drop">Cancel</button></span></div>${mates ? '<p class="note">× is how many past teams they shared.</p>' : ''}` : `<div class="gh"><h2>Not on a team</h2><span>${spare.length ? spare.length : Object.keys(on).length ? 'Everyone is placed' : 'Nobody has said yes yet'}</span></div>`}
    ${spare.length ? `<div class="tray">${spare.map(i => `<button class="${i === pick ? 'picked' : ''}" data-a="pickUp" data-id="${i}" aria-pressed="${i === pick}">${face(i)}<span class="nm">${rk[i] ? `<em>${rk[i]}</em> ` : ''}${esc(nick(i))}</span><span class="sub">${esc(posName(t.entries[i].pos))}</span></button>`).join('')}</div>` : ''}</div>`;
}

/* ---------- rank tab ---------- */
const byRank = (a, b) => (T().entries[a].r ?? Infinity) - (T().entries[b].r ?? Infinity) || byName(a, b);
const coming = pos => Object.keys(T().entries).filter(i => T().entries[i].status === 'yes' && (!pos || pos === 'all' || T().entries[i].pos === pos)).sort((a, b) => byRank(a, b) || 0);
const ranks = () => Object.fromEntries(coming().filter(i => T().entries[i].r != null).map((i, k) => [i, k + 1]));
function viewRank() {
  const t = T(); if (ui.rank !== 'all' && !posOf(ui.rank)) ui.rank = 'all';
  const ids = coming(ui.rank), done = ids.filter(i => t.entries[i].r != null).length;
  const h = `<header class="top">${titleBar('')}</header><div class="filters">${[{ id: 'all', name: 'Everyone' }, ...t.positions].map(p => `<button class="chip ${ui.rank === p.id ? 'on' : ''}" aria-pressed="${ui.rank === p.id}" data-a="rankBy" data-id="${esc(p.id)}">${esc(p.name)}${p.id === 'all' ? '' : 's'}</button>`).join('')}</div>`;
  if (!ids.length) return h + `<div class="empty"><h2>No one to rank yet</h2><p>People show up here once they say yes.</p></div>`;
  return h + `<section class="group">${done < ids.length ? '<p class="note" style="padding-bottom:6px">Tap people from strongest to weakest.</p>' : ''}<div id="ranks">${ids.map((i, k) => {
    const ok = t.entries[i].r != null, body = `<b class="num">${ok ? k + 1 : '–'}</b>${face(i)}<span style="flex:1"><span class="nm">${esc(P(i).name)}</span><span class="sub">${esc(posName(t.entries[i].pos))}</span></span>`;
    return `<div class="row rk ${ok ? '' : 'todo'}" data-id="${i}">${ok ? `<button class="who" data-a="rankPick" data-id="${i}" aria-expanded="${ui.up === i}" aria-label="${k + 1}, ${esc(P(i).name)}">${body}</button>` : `<button class="who" data-a="rankNext" data-id="${i}" aria-label="Rank ${esc(P(i).name)} next">${body}</button>`}${ok && ui.up === i ? `<span class="step"><button data-a="rankMove" data-id="${i}" data-s="-1" aria-label="Move ${esc(P(i).name)} up" ${k ? '' : 'disabled'}>${svg('<path d="M12 19V5M6 11l6-6 6 6"/>', 19, 2.4)}</button><button data-a="rankMove" data-id="${i}" data-s="1" aria-label="Move ${esc(P(i).name)} down" ${k < done - 1 ? '' : 'disabled'}>${svg('<path d="M12 5v14M6 13l6 6 6-6"/>', 19, 2.4)}</button></span>` : ''}<button class="handle" ${ok && ui.up === i ? 'hidden' : ''} aria-label="Move ${esc(P(i).name)}. Use the up and down arrow keys.">${svg('<path d="M5 9h14M5 15h14"/>', 24, 1.8)}</button></div>`;
  }).join('')}</div>${done ? '<button class="text" data-a="clearRanks">Clear this ranking</button>' : ''}</section><div class="pad"></div>`;
}
function moveRank(ids, from, to) {
  const E = T().entries, l = [...ids], id = l.splice(from, 1)[0]; l.splice(to, 0, id);
  for (let i = 0; i < to; i++) if (E[l[i]].r == null) E[l[i]].r = (i ? E[l[i - 1]].r : 0) + 1000;
  const a = to ? E[l[to - 1]].r : null, b = l[to + 1] ? E[l[to + 1]].r ?? null : null;
  const v = E[id].r = b == null ? (a ?? 0) + 1000 : a == null ? b - 1000 : (a + b) / 2;
  if ((a != null && v <= a) || (b != null && v >= b)) l.filter(i => E[i].r != null).forEach((i, k) => { E[i].r = (k + 1) * 1000; });
}
let drag = null;
function dragTo(y) {
  const d = drag, m = $('#main'); d.y = y;
  const dy = (y - d.y0) / Z + m.scrollTop - d.s0, to = d.to = Math.max(0, Math.min(d.rows.length - 1, d.from + Math.round(dy / d.h)));
  d.rows.forEach((r, i) => { r.style.transform = i === d.from ? `translateY(${dy}px)` : i > d.from && i <= to ? `translateY(${-d.h}px)` : i < d.from && i >= to ? `translateY(${d.h}px)` : ''; });
}
document.addEventListener('pointerdown', e => {
  const h = e.target.closest('.handle'); if (!h || drag) return;
  const rows = [...$('#ranks').children], row = h.closest('.rk');
  drag = { rows, from: rows.indexOf(row), to: rows.indexOf(row), h: row.offsetHeight, y0: e.clientY, y: e.clientY, s0: $('#main').scrollTop, id: e.pointerId };
  h.setPointerCapture(e.pointerId); row.classList.add('lift');
  drag.timer = setInterval(() => { const m = $('#main'), b = m.getBoundingClientRect(), v = drag.y < b.top + 70 ? -9 : drag.y > b.bottom - 70 ? 9 : 0; if (v) { m.scrollTop += v; dragTo(drag.y); } }, 16);
});
document.addEventListener('pointermove', e => { if (drag?.id === e.pointerId) dragTo(e.clientY); });
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, e => {
  if (drag?.id !== e.pointerId) return; const d = drag; drag = null; clearInterval(d.timer);
  const ids = d.rows.map(r => r.dataset.id).filter(i => T().entries[i]);
  if (n === 'pointerup' && d.to !== d.from && ids.length === d.rows.length) change(() => moveRank(ids, d.from, d.to)); else redraw();
});

function viewTeams() {
  const t = T(); ui.team = Math.min(ui.team, t.teams.length - 1); if (ui.team < 0) return viewBoard();
  const team = t.teams[ui.team], all = slotsOf(), keys = all.map(s => s.key), who = lineup(team);
  const std = ROTATION.every(k => keys.includes(k));
  const on = std ? ROTATION.map(k => all.find(s => s.key === k)) : all.slice(0, 6);
  const off = all.filter(s => !on.includes(s));
  const slot = s => {
    const id = t.entries[who[s.key]] ? who[s.key] : null, wait = id && t.entries[id].status !== 'yes';
    return `<button class="slot" data-a="slot" data-id="${esc(s.key)}">${id ? face(id) : `<span class="hole">${svg(I.plus, 22, 2.4)}</span>`}<b>${id ? esc(nick(id)) : 'Open'}</b><small>${esc(s.role)}${wait ? ', no yes yet' : ''}</small></button>`;
  };
  const spare = free(), on7 = teamPlayers(team), got = on7.length, ready = got === all.length && on7.every(x => t.entries[x.id].status === 'yes');
  return teamBar() + `<div class="floor" style="--t:${KINDS[team.k].bg}"><div class="net"></div><div class="court">${on.map(slot).join('')}</div><div class="side"><span class="mark">${emblem(team.k, 40)}</span>${off.map(slot).join('')}<span class="mark">${ready ? `<span class="ready">${svg('<path d="m5 12.500 4.500 4.500L19 7.500"/>', 17, 2.6)}Ready</span>` : ''}</span></div></div>
    <div class="tools"><button class="cta yel" data-a="export" ${got ? '' : 'disabled'}>Share team photos</button><button class="cta alt" data-a="teamMenu">Team options</button></div>
    <section class="group"><div class="gh"><h2>Not on a team</h2><span>${spare.length || ''}</span></div>${spare.length ? `<div class="tray">${spare.map(i => `<button data-a="place" data-id="${i}">${face(i)}<span class="nm">${esc(nick(i))}</span><span class="sub">${esc(posName(t.entries[i].pos))}</span></button>`).join('')}</div>` : `<p class="note">${Object.values(t.entries).some(e => e.status === 'yes') ? 'Everyone who said yes has a team.' : 'People show up here once they say yes.'}</p>`}</section><div class="pad"></div>`;
}
function assign(id, team, key) {
  const L = T().lineup, from = placed()[id], here = (L[team.id] ||= {}), out = here[key];
  if (from) { if (out && out !== id) L[from.team.id][from.key] = out; else delete L[from.team.id][from.key]; }
  here[key] = id;
}
function unassign(id, t = T()) { for (const l of Object.values(t.lineup)) for (const k in l) if (l[k] === id) delete l[k]; }
function fillTeams() {
  const rk = ranks(), use = Object.keys(rk).length > 0, worst = coming().length + 1, rate = i => worst - (rk[i] || worst);
  const pool = use ? free().sort((a, b) => (rk[a] || 99) - (rk[b] || 99)) : free().sort(() => Math.random() - .5);
  const total = t => teamPlayers(t).reduce((n, s) => n + rate(s.id), 0);
  // main position first, then people who can also play it; the next best player goes to the weakest team
  for (const match of [(i, p) => T().entries[i].pos === p, (i, p) => (P(i).also || []).includes(p)])
    for (const p of T().positions) for (const id of [...pool]) {
      if (!match(id, p.id)) continue;
      const open = T().teams.map(t => ({ t, s: slotsOf().find(s => s.pos.id === p.id && !T().entries[lineup(t)[s.key]]) })).filter(o => o.s);
      const left = t => slotsOf().filter(s => s.pos.id === p.id && !T().entries[lineup(t)[s.key]]).length;
      if (!open.length) break;
      const o = open.sort((a, b) => left(b.t) - left(a.t) || total(a.t) - total(b.t))[0];
      assign(id, o.t, o.s.key); pool.splice(pool.indexOf(id), 1);
    }
}
const teamText = t => teamName(t) + (t.f ? ` (${nth(t.f)})` : '') + '\n' + teamPlayers(t).map(s => `${s.role}: ${P(s.id).name}`).join('\n');

/* ---------- game day: pool play, seeding and the bracket ---------- */
const shortName = x => teamName(x).replace(/^Team (?=\D)/, '');
// A saved score only counts while the same two teams are still in that game.
const recFor = (id, a, b) => { const r = T().games?.[id]; return a && b && r?.ta === a.id && r.tb === b.id ? r : null; };
const setsIn = r => r ? [0, 1, 2].filter(i => r['a' + i] != null || r['b' + i] != null).map(i => [r['a' + i] || 0, r['b' + i] || 0]) : [];
const setWins = r => setsIn(r).reduce((w, [a, b]) => [w[0] + (a > b), w[1] + (b > a)], [0, 0]);
const ahead = r => { const [a, b] = setWins(r); return a > b ? 'a' : b > a ? 'b' : null; };
const winSide = r => r?.done ? ahead(r) : null;
// Everyone plays everyone. Rounds are set so no team is in two games at once.
function poolGames() {
  const l = [...T().teams], out = []; if (l.length % 2) l.push(null); const n = l.length;
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const p = l[i], q = l[n - 1 - i]; if (!p || !q) continue;
      const [a, b] = p.id < q.id ? [p, q] : [q, p], id = `p:${a.id}:${b.id}`, rec = recFor(id, a, b);
      out.push({ id, round: r + 1, a, b, r: rec, w: winSide(rec) });
    }
    l.splice(1, 0, l.pop());
  }
  return out;
}
// Wins, then who beat whom if two teams tie, then point difference, then points scored.
function poolTable() {
  const g = poolGames().filter(x => x.w), m = Object.fromEntries(T().teams.map((x, i) => [x.id, { x, i, w: 0, l: 0, pf: 0, d: 0 }]));
  for (const { a, b, r, w } of g) {
    const [p, q] = setsIn(r)[0], A = m[a.id], B = m[b.id];
    A.pf += p; B.pf += q; A.d += p - q; B.d += q - p; if (w === 'a') { A.w++; B.l++; } else { B.w++; A.l++; }
  }
  const all = Object.values(m), beat = (p, q) => g.some(x => (x.w === 'a' ? x.a : x.b) === p.x && (x.w === 'a' ? x.b : x.a) === q.x);
  return all.sort((p, q) => q.w - p.w || (all.filter(o => o.w === p.w).length === 2 ? beat(q, p) - beat(p, q) : 0) || q.d - p.d || q.pf - p.pf || p.i - q.i);
}
const seeded = () => T().teams.filter(x => x.sd).sort((a, b) => a.sd - b.sd);
const started = () => seeded().length > 1;
/* Double elimination for 2 to 8 teams. Missing teams are byes, which are never shown. */
function bracket() {
  const S1 = started() ? seeded() : null, n = S1 ? S1.length : T().teams.length; if (n < 2) return null;
  let size = 2, k = 1, no = 0, order = [1]; while (size < n) { size *= 2; k++; }
  while (order.length < size) { const m = order.length * 2 + 1; order = order.flatMap(s => [s, m - s]); }
  const seat = s => s > n ? { bye: 1 } : S1 ? { team: S1[s - 1], seed: s } : { label: nth(s) + ' seed' };
  const games = [], LR = 2 * (k - 1), W = [], L = [];
  const play = (id, col, y, a, b, name, side) => {
    const g = { id: 'b:' + id, col, y, a, b, name, side }; games.push(g);
    for (const s of [a, b]) if (s.from) (s.from.to ||= g);
    if (a.bye || b.bye) { g.skip = 1; g.win = a.bye ? b : a; g.lose = { bye: 1 }; return g; }
    g.n = ++no; g.r = recFor(g.id, a.team, b.team); g.w = winSide(g.r);
    const pick = s => ({ team: s.team, seed: s.seed });
    g.win = { ...(g.w ? pick(g[g.w]) : { label: 'Winner of ' + g.n }), from: g };
    g.lose = g.w ? pick(g.w === 'a' ? b : a) : { label: 'Loser of ' + g.n }; return g;
  };
  const low = size / 2;
  W[1] = Array.from({ length: size / 2 }, (_, i) => play(`w1:${i}`, 0, i + .5, seat(order[2 * i]), seat(order[2 * i + 1]), '', 'w'));
  for (let r = 2; r <= k; r++) {
    const odd = 2 * r - 3, count = size / 2 ** r, ly = i => low + (i + .5) * 2 ** (r - 2);
    L[odd] = Array.from({ length: count }, (_, i) => r === 2 ? play(`l1:${i}`, 0, ly(i), W[1][2 * i].lose, W[1][2 * i + 1].lose, '', 'l') : play(`l${odd}:${i}`, odd - 1, ly(i), L[odd - 1][2 * i].win, L[odd - 1][2 * i + 1].win, '', 'l'));
    W[r] = Array.from({ length: count }, (_, i) => play(`w${r}:${i}`, odd, (i + .5) * 2 ** (r - 1), W[r - 1][2 * i].win, W[r - 1][2 * i + 1].win, '', 'w'));
    // losers drop in from the other end, so teams don't meet again right away
    L[odd + 1] = Array.from({ length: count }, (_, i) => play(`l${odd + 1}:${i}`, odd, ly(i), L[odd][i].win, W[r][count - 1 - i].lose, '', 'l'));
  }
  const top = W[k][0], bot = L[LR]?.[0], y = bot ? (top.y + bot.y) / 2 : top.y, col = Math.max(1, LR);
  const gf = play('gf', col, y, top.win, bot ? bot.win : top.lose, 'Final', 'f'); let last = gf;
  // the winners side has not lost yet, so it has to be beaten twice
  if (gf.w === 'b') last = play('gf2', col + 1, y, gf.lose, gf.win, 'Deciding final', 'f');
  const champ = last.w ? last.win.team : null, place = {};
  if (champ) {
    place[champ.id] = 1; place[last.lose.team.id] = 2; let p = 3;
    for (let r = LR; r > 0; r--) { const out = L[r].filter(g => !g.skip); for (const g of out) place[g.lose.team.id] = p; p += out.length; }
  }
  return { games, shown: games.filter(g => !g.skip), low, size, cols: last.col + 1, champ, place };
}
// Once there's a champion the placings fill themselves in.
function settle() { if (!started()) return; const p = bracket().place; for (const x of T().teams) if (p[x.id]) x.f = p[x.id]; else delete x.f; }
const findGame = id => id.startsWith('p:') ? poolGames().find(g => g.id === id) : bracket()?.games.find(g => g.id === id);
const pair = g => g.id.startsWith('p:') ? [g.a, g.b] : [g.a.team, g.b.team];
// Bracket matches are best of 3 to 25, 25 and 15. Pool is one set to 25. Win by two, no cap.
const needSets = g => g.id.startsWith('b:') && T().bo !== 1 ? 2 : 1;
const goal = (g, i) => i === 2 && needSets(g) > 1 ? 15 : 25;
const setOver = ([p, q], to) => { const hi = Math.max(p, q), d = Math.abs(p - q); return hi === to ? d >= 2 : hi > to && d === 2; };
const wonSets = g => setsIn(g.r).reduce((w, s, i) => setOver(s, goal(g, i)) ? [w[0] + (s[0] > s[1]), w[1] + (s[1] > s[0])] : w, [0, 0]);
const inOrder = g => { const w = wonSets(g), l = setsIn(g.r); return Math.max(...w) === needSets(g) && w[0] + w[1] === l.length; };
const points = (g, s) => { const l = setsIn(g.r), i = s === 'a' ? 0 : 1; return !l.length ? '' : needSets(g) > 1 && (l.length > 1 || !g.w) ? (g.w ? setWins(g.r) : wonSets(g))[i] : l[0][i]; };
const setLine = (g, s) => { const l = setsIn(g.r); return needSets(g) > 1 && l.length && (l.length > 1 || !g.w) ? l.map(x => `<em>${x[s === 'a' ? 0 : 1]}</em>`).join('') : ''; };
const side = (x, extra = '') => `<span class="tm" style="--t:${KINDS[x.k].bg}">${emblem(x.k, 20)}<span class="nm">${esc(shortName(x))}</span>${extra}</span>`;
const gameRow = (g, live = true) => {
  const [a, b] = pair(g), c = s => g.w ? (g.w === s ? 'won1' : 'lost1') : '', on = !g.w && setsIn(g.r).length;
  const body = `<span class="vs">${[[a, 'a'], [b, 'b']].map(([x, s]) => `<span class="${c(s)}">${side(x, `<span class="sets">${setLine(g, s)}</span><b>${points(g, s)}</b>`)}</span>`).join('')}</span><span class="${on ? 'live' : 'note'}">${g.w ? 'Final' : on ? live && inOrder(g) ? 'Not final' : 'Playing' : live ? 'Score' : ''}</span>`;
  return live ? `<button class="row game" data-a="game" data-id="${g.id}">${body}</button>` : `<div class="row game">${body}</div>`;
};
const poolTableHtml = () => {
  const l = poolTable(), any = l.some(r => r.w + r.l);
  return `<div class="tbl">${l.map((r, i) => `<div class="row"><b class="num">${any ? i + 1 : '–'}</b>${side(r.x)}<span class="wl">${r.w}–${r.l}</span><span class="df">${r.d > 0 ? '+' : r.d < 0 ? '−' : ''}${Math.abs(r.d)}</span></div>`).join('')}</div>`;
};
const poolHtml = live => { let at = 0; return poolGames().map(g => `${g.round !== at ? `<span class="lab">Round ${at = g.round}</span>` : ''}${gameRow(g, live)}`).join(''); };
function bracketHtml(live = true) {
  const b = bracket(); if (!b) return '<p class="note">Add at least two teams first.</p>';
  const gap = 18, room = Math.min(innerWidth, 620) / Z - 36, w = Math.max(104, Math.min(170, Math.floor((room - (b.cols - 1) * gap) / b.cols))), slot = 92, h = 62, lowGap = b.size > 2 ? 30 : 0;
  const X = g => g.col * (w + gap), Y = g => 26 + g.y * slot + (g.side === 'l' ? lowGap : g.side === 'f' ? lowGap / 2 : 0);
  const H = 26 + (b.size > 2 ? b.size / 2 + Math.max(1, b.size / 4) : 1) * slot + lowGap, W = b.cols * (w + gap) - gap;
  const lines = b.shown.filter(g => g.to && !g.to.skip).map(g => { const x = X(g) + w, y = Y(g), m = X(g.to) - gap / 2, y2 = Y(g.to) + (Y(g) < Y(g.to) - 1 ? -14 : Y(g) > Y(g.to) + 1 ? 14 : 0); return `<path d="M${x} ${y}H${m}V${y2}H${X(g.to)}"${g.w ? ' class="on"' : ''}/>`; }).join('');
  const line = (g, s) => { const p = g[s]; return `<span class="${g.w ? g.w === s ? 'won1' : 'lost1' : ''}"${p.team ? ` style="--t:${KINDS[p.team.k].bg}"` : ''}>${p.team ? emblem(p.team.k, 14) : ''}<span class="nm ${p.team ? '' : 'tbd'}">${esc(p.team ? tightName(p.team) : p.label)}</span><b>${points(g, s)}</b></span>`; };
  return `<div class="brk"><div style="width:${W}px;height:${H}px"><svg width="${W}" height="${H}" aria-hidden="true">${lines}</svg>${b.size > 2 ? `<h3 style="top:0">Winners</h3><h3 style="top:${26 + b.low * slot + 6}px">Losers</h3>` : ''}${b.shown.map(g => {
    const ok = live && g.a.team && g.b.team, tag = ok ? 'button' : 'div', now = g.a.team && g.b.team && !g.w;
    return `<${tag} class="bx ${now && live ? 'now' : ''}" ${ok ? `data-a="game" data-id="${g.id}"` : ''} style="left:${X(g)}px;top:${Y(g) - h / 2}px;width:${w}px;height:${h}px"><small>${g.name ? g.name : 'Game ' + g.n}</small>${line(g, 'a')}${line(g, 'b')}</${tag}>`;
  }).join('')}</div></div>`;
}
const boSeg = () => `<span class="lab">Bracket matches</span><div class="seg">${[[3, 'Best of 3'], [1, 'One set']].map(([v, l]) => `<button class="${(T().bo || 3) === v ? 'on' : ''}" aria-pressed="${(T().bo || 3) === v}" data-a="bestOf" data-id="${v}">${l}</button>`).join('')}</div><p class="note" style="margin-top:8px">${T().bo === 1 ? 'One set to 25.' : 'Sets to 25, 25 and 15.'} Win by two, no cap.</p>`;
const champHtml = b => b?.champ ? `<div class="champ" style="--t:${KINDS[b.champ.k].bg}">${emblem(b.champ.k, 46)}<span><small>${esc(T().name)} champions</small><b>${esc(teamName(b.champ))}</b></span></div>` : '';
function viewPlay() {
  const t = T(), on = started(), tab = ui.play || (on ? 'bracket' : 'pool');
  const h = `<header class="top">${titleBar(`<button class="round" data-a="players" aria-label="Share with players">${svg('<path d="M12 15V4M7.500 8.500 12 4l4.500 4.500M5 13v6.500h14V13"/>', 23, 2.2)}</button>`)}${offline()}</header><div class="playtabs"><div class="seg">${[['pool', 'Pool play'], ['bracket', 'Bracket'], ['extras', 'Notes, photos']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}" data-a="playTab" data-id="${k}">${l}</button>`).join('')}</div></div>`;
  if (tab === 'extras') return h + `<section class="group">${extras(t)}</section><div class="pad"></div>`;
  if (t.teams.length < 2) return h + '<div class="empty"><h2>Not enough teams</h2><p>Add at least two teams to set up games.</p></div>';
  if (tab === 'pool') {
    const g = poolGames(), left = g.filter(x => !x.w).length;
    return h + `<section class="group"><div class="gh"><h2>${on ? 'Pool results' : 'Seeding'}</h2><span>${left ? `${g.length - left} of ${g.length} played` : 'All played'}</span></div>${poolTableHtml()}<p class="note" style="margin-top:8px">One set to 25, win by two, no cap. Ties go to the team that won their game, then point difference.</p>
      ${on ? '' : `<button class="cta ${left ? 'alt' : ''}" style="margin-top:14px" data-a="seedSheet">Start the bracket</button>`}${poolHtml(true)}</section><div class="pad"></div>`;
  }
  const b = bracket(), next = b.shown.filter(g => g.a.team && g.b.team && !g.w);
  return h + `<section class="group">${champHtml(b)}${on ? next.length ? `<div class="gh"><h2>Up next</h2></div>${next.map(g => gameRow(g)).join('')}` : '' : `<button class="cta" data-a="seedSheet">Start the bracket</button>`}
    <div style="height:18px"></div>${bracketHtml()}<p class="note" style="margin-top:12px">If the team from the losers side wins the final, they play one more.</p>${boSeg()}
    ${on ? '<button class="text red" style="margin-top:12px" data-a="resetBracket">Clear the bracket</button>' : ''}</section><div class="pad"></div>`;
}
let seedIds = [];
const seedSheet = () => {
  const l = seedIds.map(i => T().teams.find(x => x.id === i)).filter(Boolean), left = poolGames().filter(g => !g.w).length;
  return head('Start the bracket', 'Cancel') + `${left ? `<p class="note">${plural(left, 'pool game')} still ${left === 1 ? 'has' : 'have'} no final score.</p>` : ''}${l.map((x, i) => `<div class="row"><b class="num">${i + 1}</b>${side(x)}<button class="btn" data-a="seedUp" data-id="${i}" aria-label="Move ${esc(teamName(x))} up" ${i ? '' : 'disabled'}>${svg('<path d="M12 19V5M6 11l6-6 6 6"/>', 18, 2.4)}</button></div>`).join('')}${boSeg()}<button class="cta" style="margin-top:18px" data-a="startBracket">Lock in seeds and start</button>`;
};
let setAt = 0; // the set on screen. It stays put when a set ends, so the last point can be taken back.
const ptsAt = (g, i) => [g.r?.['a' + i] || 0, g.r?.['b' + i] || 0], overAt = (g, i) => setOver(ptsAt(g, i), goal(g, i));
const setFor = g => Math.max(...wonSets(g)) >= needSets(g) ? setsIn(g.r).length - 1 : [0, 1, 2].find(i => !overAt(g, i)) ?? 0;
const finish = g => {
  const w = ahead(g.r), p = setsIn(g.r), s = needSets(g) > 1 && p.length > 1 ? setWins(g.r) : p[0];
  const text = w && `${esc(shortName(pair(g)[w === 'a' ? 0 : 1]))} ${Math.max(...s)}–${Math.min(...s)}`;
  const reset = p.length ? `<button class="text red" style="display:block" data-a="resetGame" data-id="${g.id}">Reset this game</button>` : '';
  if (inOrder(g)) return `<button class="cta" id="finalBtn" data-a="finalScore" data-id="${g.id}">Final: ${text}</button>${reset}`;
  const next = overAt(g, setAt) && Math.max(...wonSets(g)) < needSets(g) ? [0, 1, 2].find(i => !overAt(g, i)) : null;
  return (next != null ? `<button class="cta" data-a="setTo" data-s="${next}">${Math.max(...ptsAt(g, next)) ? 'Go to' : 'Start'} set ${next + 1}</button>` : '') +
    (w ? `<button class="text" id="finalBtn" data-a="finalScore" data-id="${g.id}">End early: ${text}</button>` : '') + reset;
};
const gameSheet = id => () => {
  const g = findGame(id), [a, b] = g ? pair(g) : []; if (!a || !b) return head('Game') + '<p class="note">The teams for this game changed.</p>';
  const r = g.r || {}, n = needSets(g) > 1 ? 3 : 1, done = !!g.w, l = [[a, 'a'], [b, 'b']]; setAt = Math.min(setAt, n - 1);
  const line = i => { const [p, q] = ptsAt(g, i), t = `<span style="flex:1">Set ${i + 1}</span><span class="note">${esc(tightName(a))} ${p}, ${esc(tightName(b))} ${q}</span>`; return p || q ? done ? `<div class="row">${t}</div>` : `<button class="row" data-a="setTo" data-s="${i}">${t}<span class="btn link" style="line-height:36px">Edit</span></button>` : ''; };
  const lines = (from, to) => { let h = ''; for (let i = from; i < to; i++) h += line(i); return h; };
  const top = head(g.name || (g.n ? 'Game ' + g.n : 'Pool play'));
  if (done && n > 1) return top + `<div class="two score">${l.map(([x, s]) => `<div>${side(x)}<b class="won-n">${setWins(r)[s === 'a' ? 0 : 1]}</b></div>`).join('')}</div>${lines(0, n)}<button class="cta alt" style="margin-top:18px" data-a="fixScore" data-id="${id}">Fix this score</button>`;
  const i = setAt, over = overAt(g, i);
  return top + offline() + lines(0, i) + (n > 1 ? `<span class="lab">Set ${i + 1}, to ${goal(g, i)}</span>` : '') + `<div class="two score">${l.map(([x, s]) => `<div>${side(x)}<input inputmode="numeric" pattern="[0-9]*" maxlength="2" data-f="score" data-id="${id}" data-s="${s + i}" value="${r[s + i] ?? ''}" placeholder="0" aria-label="${esc(teamName(x))} points" ${done ? 'disabled' : ''}>${done ? '' : `<div class="pm"><button data-a="point" data-id="${id}" data-s="${s + i}" data-n="-1" aria-label="Take a point from ${esc(teamName(x))}">−</button><button data-a="point" data-id="${id}" data-s="${s + i}" data-n="1" aria-label="Point for ${esc(teamName(x))}" ${over ? 'disabled' : ''}>+1</button></div>`}</div>`).join('')}</div>` +
    (done ? `<button class="cta alt" style="margin-top:18px" data-a="fixScore" data-id="${id}">Fix this score</button>` : `<div id="fin">${finish(g)}</div>${T().pub ? '<p class="note" style="margin-top:8px">Players see the score as you go.</p>' : ''}`) + (n > 1 && lines(i + 1, n) ? `<div style="height:14px"></div>${lines(i + 1, n)}` : '');
};
function setPoint(id, key, v) {
  const g = findGame(id), [a, b] = g ? pair(g) : []; if (!a || !b || g.w) return;
  const r = g.r || ((T().games ||= {})[id] = { ta: a.id, tb: b.id });
  if (v === null) delete r[key]; else r[key] = Math.max(0, Math.min(99, v));
}

/* ---------- notes and photos from the day ---------- */
const picSrc = i => photos[i]?.thumb;
const extras = t => {
  const notes = Object.values(t.notes || {}).filter(n => n.text.trim()).sort((a, b) => a.at - b.at), pics = Object.keys(t.pics || {}).sort((a, b) => t.pics[a] - t.pics[b] || (a < b ? -1 : 1));
  return `<div class="gh"><h2>Photos</h2><span>${pics.length || ''}</span></div>${pics.length ? `<div class="shots">${pics.map(i => `<button data-a="pic" data-t="${t.id}" data-id="${i}" aria-label="Open photo">${picSrc(i) ? `<img src="${esc(picSrc(i))}" alt="">` : '<span class="note">Loading</span>'}</button>`).join('')}</div>` : ''}<button class="cta alt" style="margin:12px 0 24px" data-a="addPics" data-id="${t.id}">Add photos</button>
  <div class="gh"><h2>Notes</h2><span>${notes.length || ''}</span></div>${notes.map(n => `<button class="row memo" data-a="note" data-t="${t.id}" data-id="${n.id}">${esc(n.text.trim())}</button>`).join('') }<button class="cta alt" style="margin-top:12px" data-a="note" data-t="${t.id}">Add a note</button>`;
};
const tourOf = id => S.tours.find(t => t.id === id);
const noteSheet = (tid, id) => () => { const n = tourOf(tid)?.notes?.[id]; return head('Note', 'Done') + (n ? `<textarea id="noteText" data-f="note" data-t="${tid}" data-id="${id}" rows="9" maxlength="4000" aria-label="Note">${esc(n.text)}</textarea><button class="text red" style="margin-top:10px" data-a="delNote" data-t="${tid}" data-id="${id}">Delete note</button>` : '<p class="note">Deleted</p>'); };
const picSheet = (tid, id) => () => { const p = photos[id]; return head('Photo') + (tourOf(tid)?.pics?.[id] ? `${p ? `<img class="shot" src="${esc(p.full)}" alt="">` : '<p class="note">Still loading</p>'}<button class="cta" style="margin-top:14px" data-a="sharePic" data-id="${id}" ${p ? '' : 'disabled'}>Share or save</button><button class="text red" style="margin-top:8px" data-a="delPic" data-t="${tid}" data-id="${id}">Delete photo</button>` : '<p class="note">Deleted</p>'); };
// An undo can come after the shared copy of a photo is gone, so send this phone's copy again.
const resend = id => { if (photos[id]) { photos[id].dirty = true; DB.set('photo:' + id, photos[id]).catch(() => {}); } };
const hasPic = id => S.tours.some(t => t.pics?.[id]);
let picsFor;
async function addPics(files) {
  const t = tourOf(picsFor), room = 40 - Object.keys(t.pics || {}).length, done = {}; let bad = 0;
  if (files.length > room) toast(room > 0 ? `Only room for ${room} more` : 'That tournament is full at 40 photos'); else toast(files.length > 1 ? `Adding ${files.length} photos` : 'Adding photo');
  for (const f of files.slice(0, Math.max(0, room))) {
    const url = URL.createObjectURL(f);
    try {
      const im = await loadImg(url), w = im.naturalWidth, h = im.naturalHeight, id = uid(), at = Date.now();
      const draw = (cw, ch, sx, sy, sw, sh) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cw, ch); x.drawImage(im, sx, sy, sw, sh, 0, 0, cw, ch); return c; };
      const k = Math.min(1, 1800 / Math.max(w, h)), big = draw(Math.round(w * k), Math.round(h * k), 0, 0, w, h), z = Math.min(w, h);
      let q = .86, full = big.toDataURL('image/jpeg', q); while (full.length > 1.4e6 && q > .3) full = big.toDataURL('image/jpeg', q -= .12);
      const rec = { full, thumb: draw(300, 300, (w - z) / 2, (h - z) / 2, z, z).toDataURL('image/jpeg', .8), at, dirty: true };
      await DB.set('photo:' + id, rec); photos[id] = rec; done[id] = at;
    } catch { bad++; } finally { URL.revokeObjectURL(url); }
  }
  if (Object.keys(done).length) change(() => { const x = tourOf(picsFor); if (x) Object.assign(x.pics ||= {}, done); });
  if (bad) toast(`${plural(bad, 'photo')} wouldn't open`);
}

/* ---------- the player page: same drawings, nothing to edit ---------- */
let me = null; try { me = localStorage.getItem('me'); } catch {}
const CAN = ['tab', 'playTab', 'person', 'past', 'close', 'standBy', 'career', 'fold', 'pairs', 'me', 'theme'];
const teamCards = () => T().teams.map(x => { const l = teamPlayers(x); return l.length ? `<section class="old" style="--t:${KINDS[x.k].bg}"><h3>${T().done ? '' : emblem(x.k, 20)}<span style="flex:1">${esc(teamName(x))}</span>${x.f === 1 ? `<span class="won">${svg(CUP, 17, 2)}Winner</span>` : x.f ? `<span class="note">${nth(x.f)}</span>` : ''}</h3><div>${l.map(s => `<button data-a="person" data-id="${s.id}">${face(s.id)}<span class="nm">${esc(P(s.id).name)}</span><small>${s.pos.id === 'p' ? '' : esc(s.role)}</small></button>`).join('')}</div></section>` : ''; }).join('') || '<p class="note">No teams yet.</p>';
const playerHead = (title, sub = '') => `<header class="top"><div class="bar"><h1 class="title">${esc(title)}</h1></div>${sub}${Sync.state === 'waiting' ? '<p class="note">No connection. Showing the last update.</p>' : ''}</header>`;
function myGame() {
  const team = me && P(me) && placed()[me]?.team; if (!team) return '';
  const all = started() ? bracket().shown.filter(g => g.a.team && g.b.team) : poolGames(), g = all.find(g => !g.w && pair(g).includes(team));
  const other = g && pair(g).find(x => x !== team), won = started() && bracket().champ === team;
  return `<div class="champ" style="--t:${KINDS[team.k].bg}">${emblem(team.k, 40)}<span><small>You're on ${esc(teamName(team))}</small><b>${won ? 'Champions' : g ? (setsIn(g.r).length ? 'Playing ' : 'Next: ') + esc(shortName(other)) : 'No game set yet'}</b></span></div>`;
}
let got = false; // has anything arrived from the committee since opening?
const loading = () => got || S.tours.some(x => x.done || x.pub) ? '' : `<p class="note">${Sync.state === 'waiting' ? "No connection. Scores will show once you're back online." : 'Loading scores'}</p>`;
function viewLive() {
  const t = S.tours.find(x => !x.done && x.pub);
  if (Sync.state === 'missing' || !Sync.code) return playerHead('Dumpster Battle') + '<div class="empty"><h2>This link isn\'t working</h2><p>It may have been turned off. Ask the DB Committee for a new one.</p></div>';
  if (!t && loading()) return `<header class="top"><div class="bar"><h1 class="title">Dumpster Battle</h1></div>${loading()}</header>`;
  if (!t) return playerHead('Dumpster Battle') + `<div class="empty"><h2>${past().length ? 'No tournament on right now' : 'Nothing here yet'}</h2><p>Teams, scores and the bracket show up here once the DB Committee shares the next one.</p></div>`;
  return within(t, () => {
    const on = started(), any = poolGames().some(g => g.r), tab = ['teams', 'pool', 'bracket'].includes(ui.play) ? ui.play : on ? 'bracket' : any ? 'pool' : 'teams', b = bracket();
    const live = [...poolGames(), ...(b?.shown || [])].filter(g => !g.w && setsIn(g.r).length), next = on ? b.shown.filter(g => g.a.team && g.b.team && !g.w && !live.includes(g)) : [];
    return playerHead(t.name, t.date || t.where ? `<div class="when"><span class="nm">${esc(niceDate(t.date))}${countdown(t.date) ? `<b>${countdown(t.date)}</b>` : ''}</span><span class="nm">${esc(t.where)}</span></div>` : '') + `<section class="group" style="padding-top:8px">${b?.champ ? champHtml(b) : ''}${b?.champ && placed()[me]?.team === b.champ ? '' : myGame()}
      ${live.length ? `<div class="gh"><h2>Playing now</h2></div>${live.map(g => gameRow(g, false)).join('')}<div style="height:16px"></div>` : ''}
      <div class="seg">${[['teams', 'Teams'], ['pool', 'Pool play'], ['bracket', 'Bracket']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}" data-a="playTab" data-id="${k}">${l}</button>`).join('')}</div>
      <div style="height:14px"></div>${tab === 'teams' ? teamCards() : t.teams.length < 2 ? '' : tab === 'pool' ? poolTableHtml() + poolHtml(false) : `${next.length ? `<div class="gh"><h2>Up next</h2></div>${next.map(g => gameRow(g, false)).join('')}<div style="height:16px"></div>` : ''}${bracketHtml(false)}`}</section><div class="pad"></div>`;
  });
}
function viewStats() {
  if (loading()) return `<header class="top"><div class="bar"><h1 class="title">Stats</h1></div>${loading()}</header>`;
  const mine = me && P(me);
  return playerHead('Stats') + `<section class="group" style="padding-top:8px">${mine ? `<button class="row" data-a="person" data-id="${me}">${face(me)}<span style="flex:1"><span class="nm">${esc(mine.name)}</span><span class="sub">That's you</span></span><span class="btn link" style="line-height:36px">My teams</span></button>${recordOf(me)}<div style="height:18px"></div>` : Object.keys(S.people).length ? '<p class="note" style="margin-bottom:12px">Tap your name, then “This is me”, to keep your stats up top.</p>' : ''}${Object.keys(S.people).length ? `<input class="search" style="margin-bottom:12px" id="statSearch" type="search" placeholder="Find your name" aria-label="Find your name" value="${esc(ui.sq || '')}">` : ''}<div id="standing">${standBody()}</div>${past().length ? '<button class="text" data-a="pairs">Who has played together most</button>' : ''}</section><div class="pad"></div>`;
}
const viewPast = () => playerHead('Past tournaments') + `<section class="group" style="padding-top:8px">${past().map(t => `<button class="row" data-a="past" data-id="${t.id}"><span style="flex:1"><span class="nm">${esc(t.name)}</span><span class="sub">${esc([shortDate(t.date), t.where].filter(Boolean).join(' at '))}</span><span class="sub">${esc(winners(t) ? 'Won by ' + winners(t) : '')}</span></span><span class="btn link" style="line-height:36px">See teams</span></button>`).join('') || '<p class="note">None yet.</p>'}<span class="lab" style="margin-top:28px">Appearance</span>${themeSeg()}</section><div class="pad"></div>`;
const playerSheet = id => () => P(id) ? head(P(id).name) + `<div class="face">${face(id)}<button class="btn" data-a="me" data-id="${id}" aria-pressed="${me === id}">${me === id ? 'Not me' : 'This is me'}</button></div>${careerOf(id)}` : head('Removed');
const playerPast = id => () => { const t = tourOf(id); return t ? within(t, () => head(t.name) + `<p class="note">${esc([shortDate(t.date), t.where].filter(Boolean).join(' at '))}</p>${teamCards()}${started() ? `<span class="lab">Bracket</span>${bracketHtml(false)}` : ''}${poolGames().some(g => g.w) ? `<span class="lab">Pool play</span>${poolTableHtml()}${poolHtml(false)}` : ''}`) : head('Gone'); };

/* ---------- people tab ---------- */
function viewPeople() {
  return `<header class="top"><div class="bar"><h1 class="title" >People</h1><button class="round" data-a="newPerson" aria-label="New person">${svg(I.plus, 24, 2.6)}</button></div>
    <input class="search" id="peopleSearch" type="search" placeholder="Search" aria-label="Search people" value="${esc(ui.q)}"></header><div id="faces">${facesGrid()}</div>`;
}
// How the People tab looks and sorts. Kept on this phone only, so everyone can have it their own way.
const VIEWS = { large: ['Large photos', '<path d="M4.500 4.500h15v15h-15z"/>'], grid: ['Small photos', '<path d="M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM13.500 13.500H20V20h-6.500z"/>'], list: ['List', '<path d="M4 6h16M4 12h16M4 18h16"/>'] };
const SORTS = { first: 'First name', last: 'Last name', pos: 'Position', played: 'Most tournaments', wins: 'Most wins', avg: 'Best average finish', recent: 'Most recent' };
let look = { view: 'grid', sort: 'first' };
try { const l = JSON.parse(localStorage.getItem('look')) || {}; if (Object.hasOwn(VIEWS, l.view)) look.view = l.view; if (Object.hasOwn(SORTS, l.sort)) look.sort = l.sort; } catch {}
const setLook = o => { Object.assign(look, o); try { localStorage.setItem('look', JSON.stringify(look)); } catch {} };
const lastName = i => P(i).name.trim().split(/\s+/).at(-1);
function sortPeople(ids) { // [ids in order, what to say under each name]
  const pos = i => posOf(P(i).pos)?.name || '', by = look.sort, r = results(), n = together().played, l = [...ids].sort(byName);
  if (by === 'last') return [l.sort((a, b) => lastName(a).localeCompare(lastName(b))), pos];
  if (by === 'pos') { const at = i => { const k = T().positions.findIndex(p => p.id === P(i).pos); return k < 0 ? 99 : k; }; return [l.sort((a, b) => at(a) - at(b)), () => '']; } // the headings already say it
  if (by === 'played') return [l.sort((a, b) => (n[b] || 0) - (n[a] || 0)), i => n[i] ? plural(n[i], 'tournament') : 'None yet'];
  if (by === 'wins') return [l.sort((a, b) => (r[b]?.wins || 0) - (r[a]?.wins || 0) || (r[a]?.avg || 99) - (r[b]?.avg || 99)), i => r[i] ? plural(r[i].wins, 'win') : 'No results'];
  if (by === 'avg') return [l.sort((a, b) => (r[a]?.avg || 99) - (r[b]?.avg || 99) || (r[b]?.list.length || 0) - (r[a]?.list.length || 0)), i => r[i] ? r[i].avg.toFixed(1) + ' average' : 'No results'];
  if (by === 'recent') { const at = {}; past().forEach((t, k) => within(t, () => { for (const i in placed()) at[i] ??= [k, t.name.replace('Dumpster Battle ', '')]; })); return [l.sort((a, b) => (at[a]?.[0] ?? 999) - (at[b]?.[0] ?? 999)), i => at[i] ? 'Last in ' + at[i][1] : 'Not yet']; }
  return [l, pos];
}
const sortSheet = () => head('Sort by') + Object.entries(SORTS).map(([k, l]) => `<button class="row" data-a="sortBy" data-id="${k}" aria-pressed="${look.sort === k}"><span style="flex:1">${l}</span>${look.sort === k ? `<span class="got">${svg('<path d="m5 12.500 4.500 4.500L19 7.500"/>', 20, 3)}</span>` : ''}</button>`).join('');
function facesGrid() {
  const all = Object.keys(S.people), [ids, sub] = sortPeople(all.filter(i => P(i).name.toLowerCase().includes(ui.q.toLowerCase())));
  const miss = all.filter(i => !photos[i]).length;
  if (!all.length) return `<div class="empty"><h2>Everyone you've played with</h2><p>Names and photos stay here between tournaments, so you only add someone once.</p><button class="cta" data-a="newPerson">Add someone</button></div>`;
  const list = look.view === 'list', card = i => list
    ? `<button class="row" data-a="person" data-id="${i}">${face(i)}<span class="nm" style="flex:1">${esc(P(i).name)}</span><span class="note">${esc(sub(i))}</span></button>`
    : `<button data-a="person" data-id="${i}">${face(i)}<span class="nm">${esc(P(i).name)}</span><span class="sub">${esc(sub(i))}</span></button>`;
  const block = l => `<div class="${list ? 'plist' : 'faces ' + look.view}">${l.map(card).join('')}</div>`;
  const groups = look.sort === 'pos' ? [...T().positions.map(p => p.id), null].map(p => [p, ids.filter(i => (posOf(P(i).pos) ? P(i).pos : null) === p)]).filter(g => g[1].length) : null;
  return `${past().length && !ui.q ? '<div class="tools"><button class="cta alt" data-a="standings">Standings</button><button class="cta alt" data-a="pairs">Played together</button></div>' : ''}
    <div class="look"><button class="btn" data-a="sorting">${svg('<path d="M7 5v14M3.500 15.500 7 19l3.500-3.500M14 6h7M14 12h5M14 18h3"/>', 18, 2)}<span class="nm">${SORTS[look.sort]}</span></button><div class="seg" role="group" aria-label="View">${Object.entries(VIEWS).map(([k, [l, d]]) => `<button class="${look.view === k ? 'on' : ''}" aria-pressed="${look.view === k}" aria-label="${l}" data-a="viewAs" data-id="${k}">${svg(d, 20, 2)}</button>`).join('')}</div></div>
    ${miss && !ui.q ? `<p class="note" style="padding:12px 18px 0">${miss} of ${all.length} still ${miss === 1 ? 'needs' : 'need'} a photo.</p>` : ''}${groups ? groups.map(([p, l]) => `<h2 class="ph">${esc(p ? posName(p) : 'No position yet')}<span>${l.length}</span></h2>${block(l)}`).join('') : block(ids)}${ids.length ? '' : '<p class="empty note">No one by that name.</p>'}`;
}

// Redrawing replaces every button, so find the one that had focus again. VoiceOver and keyboards depend on it.
const whereIs = el => el?.matches?.('button[data-a]') ? [`button[data-a="${el.dataset.a}"]${['id', 's', 't', 'n'].filter(k => el.dataset[k] != null).map(k => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join('')}`, el.dataset.id && `button[data-id="${CSS.escape(el.dataset.id)}"]`] : null;
const refocus = (box, at) => { if (!at) return; const el = box.querySelector(at[0]) || at[1] && box.querySelector(at[1]); el?.focus({ preventScroll: true }); };
const focusIn = box => box.contains(document.activeElement) ? whereIs(document.activeElement) : null;

function render() {
  const at = focusIn($('#app'));
  const keep = ['.seats', '.filters', '.tray', '.board', '.teambar', '.brk'].map(q => [q, $(q)?.scrollLeft]);
  $('#main').innerHTML = { list: viewList, rank: viewRank, teams: viewTeams, play: viewPlay, people: viewPeople, live: viewLive, stats: viewStats, past: viewPast }[ui.tab]();
  $('#tabs').innerHTML = (WATCH ? [['live', 'Game day', I.play], ['stats', 'Stats', I.rank], ['past', 'Past', I.list]] : [['list', 'List', I.list], ['rank', 'Rank', I.rank], ['teams', 'Teams', I.court], ['play', 'Game day', I.play], ['people', 'People', I.people]])
    .map(([k, l, i]) => `<button data-a="tab" data-id="${k}" class="${ui.tab === k ? 'on' : ''}" ${ui.tab === k ? 'aria-current="page"' : ''}>${svg(i, 24, 1.9)}${l}</button>`).join('');
  for (const [q, x] of keep) if (x && $(q)) $(q).scrollLeft = x;
  const c = $('.court');
  if (c && c.children[3]) { // the 3 metre line, halfway between the rows
    const l = document.createElement('i'); l.className = 'attack';
    l.style.top = (c.children[2].offsetTop + Math.max(...[0, 1, 2].map(i => c.children[i].offsetHeight)) + 9) + 'px'; c.append(l);
  }
  refocus($('#app'), at);
}

/* ---------- sheets ---------- */
const head = (t, done = sheets.length > 1 ? 'Back' : 'Done') => `<div class="sh"><h2 id="sheetTitle">${esc(t)}</h2><button class="done" data-a="close">${done}</button></div>`;
let lastFocus;
function openSheet(fn) {
  if (!sheets.length) lastFocus = whereIs(document.activeElement);
  if (WATCH && !sheets.length && !history.state?.sheet) history.pushState({ sheet: 1 }, ''); // so Back closes the sheet, not the page
  if (sheets.length) sheets.at(-1).y = $('#sheetBody').scrollTop;
  cal = null; sheets.push(fn); drawSheet(); $('#sheetBody').scrollTop = 0;
  document.body.classList.add('sheeton'); $('#app').inert = true; $('#sheet').style.transform = ''; $('#sheet').focus({ preventScroll: true }); awake();
}
function closeSheet(all) {
  document.activeElement?.blur?.(); cal = null;
  const shut = all ? sheets : sheets.slice(-1); sheets = all ? [] : sheets.slice(0, -1);
  if (sheets.length) { drawSheet(); $('#sheetBody').scrollTop = sheets.at(-1).y || 0; } else { document.body.classList.remove('sheeton'); $('#app').inert = false; $('#sheet').style.transform = ''; refocus($('#app'), lastFocus); }
  awake(); for (const f of shut) f.gone?.();
}
// A tap outside or a pull down closes everything, but not over a team list that hasn't been saved.
function leave() { if (sheets.at(-1) === mendTextSheet && tourOf(mend.id) && mend.text !== teamsAsText(tourOf(mend.id))) return toast('Save or cancel your changes first'); closeSheet(true); }
function drawSheet() {
  if (!sheets.length) return; const at = focusIn($('#sheetBody'));
  $('#sheetBody').innerHTML = sheets.at(-1)(); $('#sheet').classList.toggle('tall', !!sheets.at(-1).tall); refocus($('#sheetBody'), at);
}
// Phones lock partway through a set, so keep the screen on while a game is open.
let lock = null;
async function awake() {
  const want = () => !document.hidden && sheets.some(f => f.game);
  if (!want()) { lock?.release?.().catch(() => {}); lock = null; return; }
  if (lock || !navigator.wakeLock) return; lock = {};
  try { const l = lock = await navigator.wakeLock.request('screen'); l.addEventListener('release', () => { if (lock === l) lock = null; }); if (!want()) awake(); } catch { lock = null; }
}
// Follow the iPhone's text size setting, up to 1.3 times. Past that the team board stops being readable at a glance.
let Z = 1;
function setZoom(z) { if (z === Z) return false; Z = z; $('#main').style.zoom = $('#sheetBody').style.zoom = z === 1 ? '' : z; return true; }
function sizeText() {
  if (!CSS.supports('font', '-apple-system-body')) return false;
  const e = document.createElement('i'); e.style.cssText = 'font:-apple-system-body;position:absolute;visibility:hidden'; document.body.append(e);
  const px = parseFloat(getComputedStyle(e).fontSize); e.remove(); return setZoom(Math.max(1, Math.min(1.3, px / 17)) || 1);
}
// Sit the sheet on top of the keyboard, whichever way iOS has scrolled the page behind it.
// The full height comes from #scrim: on an iPhone innerHeight can shrink with the keyboard.
const typing = () => document.activeElement?.matches?.('input:not([type=range]), textarea');
let room = 0;
function dodgeKeys() {
  const v = window.visualViewport, full = $('#scrim').offsetHeight, on = v && v.scale < 1.05 && full - v.height > 120 && typing(), st = document.documentElement.style, was = room;
  room = on ? v.height : 0;
  st.setProperty('--kb', (on ? Math.max(0, full - v.height - v.offsetTop) : 0) + 'px'); st.setProperty('--room', on ? v.height + 'px' : '100%');
  if (on && room !== was && document.activeElement.closest('#sheet')) document.activeElement.scrollIntoView({ block: 'nearest' });
  if (!on && was) scrollTo(0, 0); // iOS can leave the page pushed up after the keyboard goes
}
// Open the keyboard for a field in a sheet that's just opening. The sheet has to be in place first:
// focus it mid-slide and iOS scrolls down after it, leaving the field off the top of the screen.
function typeIn(q) {
  const s = $('#sheet'), el = $(q); s.style.transition = 'none'; s.getBoundingClientRect();
  el.focus({ preventScroll: true }); scrollTo(0, 0); setTimeout(() => { s.style.transition = ''; }, 300); return el;
}
const chips = (a, id, on) => `<div class="wrap">${T().positions.map(p => `<button class="chip ${on(p.id) ? 'on' : ''}" aria-pressed="${!!on(p.id)}" data-a="${a}" data-id="${id}" data-s="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>`;

const personSheet = id => () => {
  const p = P(id); if (!p) return head('Removed');
  const e = T().entries[id];
  return head(e ? T().name : 'Person') + `<div class="face"><button data-a="photo" data-id="${id}" aria-label="Choose photo">${face(id)}</button><div><button class="text" data-a="photo" data-id="${id}">${photos[id] ? 'Change photo' : 'Add a photo'}</button>${photos[id] ? `<br><button class="text" data-a="recrop" data-id="${id}">Adjust crop</button>` : ''}</div></div>
    <label class="lab" for="pname">Name</label><input id="pname" data-f="name" data-id="${id}" value="${esc(p.name)}" autocomplete="off" autocapitalize="words">${named(p.name).length > 1 ? `<p class="note" style="margin-top:7px">Someone else is also named ${esc(p.name)}.</p>` : ''}
    ${e ? `<span class="lab">Coming?</span><div class="seg">${Object.entries(STATUS).map(([k, l]) => `<button class="${e.status === k ? 'on is-' + k : ''}" aria-pressed="${e.status === k}" data-a="status" data-id="${id}" data-s="${k}">${k === 'todo' ? '' : svg(MARK[k], 16, k === 'asked' ? 2.2 : 3)}${l}</button>`).join('')}</div>` : ''}
    <span class="lab">${e ? 'Playing' : 'Main position'}</span>${chips('pos', id, x => (e ? e.pos : p.pos) === x)}
    <span class="lab">Can also play</span>${chips('also', id, x => (p.also || []).includes(x))}<label class="lab" for="pmemo">Committee notes</label><textarea id="pmemo" data-f="memo" data-id="${id}" rows="3" maxlength="4000" placeholder="Anything worth knowing">${esc(p.memo)}</textarea>${careerOf(id)}
    <div style="margin-top:20px">${e ? `<button class="text red" data-a="unlist" data-id="${id}">Take off this list</button>` : `<button class="cta" data-a="enlist" data-id="${id}">Add to ${esc(T().name)}</button><button class="text red" style="margin-top:8px" data-a="delPerson" data-id="${id}">Delete person</button>${together().played[id] ? '<p class="note">This also takes them out of past tournaments.</p>' : ''}`}</div>`;
};

let add = { q: '', pos: null, now: [] };
const addSheet = () => head(add.pos ? 'Add ' + posName(add.pos).toLowerCase() + 's' : 'Add people') +
  `<input id="addName" data-f="addq" placeholder="Name" aria-label="Name" value="${esc(add.q)}" autocomplete="off" autocapitalize="words" enterkeyhint="done">
  <span class="lab">Position</span><div id="addPos">${addPos()}</div><div id="addList">${addList()}</div>`;
const addPos = () => chips('addPos', '', x => add.pos === x);
function addList() {
  const q = add.q.trim().toLowerCase(), t = T();
  const ids = Object.keys(S.people).filter(i => !t.entries[i] && P(i).name.toLowerCase().includes(q) && (q || !add.pos || P(i).pos === add.pos || !P(i).pos || (P(i).also || []).includes(add.pos))).sort(byName);
  const exact = Object.keys(S.people).find(i => P(i).name.toLowerCase() === q);
  return `${q && !exact ? `<button class="cta" style="margin-top:16px" data-a="addNew">Add “${esc(add.q.trim())}”</button>` : ''}${q && exact && t.entries[exact] ? `<p class="note" style="margin-top:14px">${esc(P(exact).name)} is already on the list.</p>` : ''}
    ${!q && add.now.some(i => t.entries[i]) ? `<span class="lab">Just added</span>${add.now.filter(i => t.entries[i]).map(i => `<div class="row"><span class="who">${face(i)}<span class="nm">${esc(P(i).name)}</span></span><div class="act">${['asked', 'yes'].map(k => { const on = t.entries[i].status === k; return `<button class="btn ${on ? 'is' : 'to'}-${k}" aria-pressed="${on}" aria-label="${esc(P(i).name)}: ${STATUS[k]}" data-a="status" data-id="${i}" data-s="${on ? 'todo' : k}">${svg(MARK[k], 16, k === 'asked' ? 2.2 : 3)}${STATUS[k]}</button>`; }).join('')}</div></div>`).join('')}` : ''}
    ${ids.length ? `<span class="lab">People you've added before</span>${ids.map(i => `<button class="row" data-a="addOld" data-id="${i}">${face(i)}<span style="flex:1"><span class="nm">${esc(P(i).name)}</span><span class="sub">${esc(about(i))}</span></span><span class="btn link" style="line-height:36px">Add</span></button>`).join('')}` : ''}
    ${q && exact ? `<button class="text" style="margin-top:10px" data-a="addTwin">Add a different ${esc(P(exact).name)}</button>` : ''}
    ${q ? '' : `<button class="text" style="margin-top:14px" data-a="paste">Paste a whole list</button>`}`;
}
function enlist(id, pos, status = 'todo') { const p = P(id); if (pos && !p.pos) p.pos = pos; T().entries[id] ||= { pos: pos || p.pos || null, status }; }
// Everyone has their own id, so two people can share a name. Pasted text only has names: `first` says who to prefer.
const named = n => Object.keys(S.people).filter(i => P(i).name.trim().toLowerCase() === n.trim().toLowerCase());
function newOne(name, pos) { const id = uid(); S.people[id] = { id, name: name.trim(), pos: pos || null, also: [] }; return id; }
function person(name, pos, first = () => false) { const l = named(name); return l.find(first) || l[0] || newOne(name, pos); }
const twinNote = names => { const l = [...new Set(names.filter(n => named(n).length > 1))]; return l.length ? `<p class="note" style="margin-top:14px">More than one player is named ${esc(l.join(' or '))}. Check that the right one was added.</p>` : ''; };
const lastPlayed = id => past().find(t => within(t, () => placed()[id]))?.name.replace('Dumpster Battle ', '');
const about = id => { const v = named(P(id).name).length > 1 && lastPlayed(id); return [POSITIONS.find(p => p.id === P(id).pos)?.name || posOf(P(id).pos)?.name, v ? 'last played ' + v : ''].filter(Boolean).join(', '); };

/* paste from the shared note */
let pasted = '';
/* history: how often two people were on the same team in past tournaments */
function together() {
  const m = {}, played = {}, add = (a, b) => { (m[a] ||= {})[b] = (m[a][b] || 0) + 1; };
  for (const t of past()) within(t, () => { for (const x of t.teams) { const ids = [...new Set(teamPlayers(x).map(s => s.id))]; for (const a of ids) { played[a] = (played[a] || 0) + 1; for (const b of ids) if (a !== b) add(a, b); } } });
  return { with: m, played };
}
const times = n => plural(n, 'time');
/* final placings: team.f is 1 for the winner; two teams can share a place */
const nth = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
const CUP = '<path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H4c0 3 1 4.500 3.200 5M17 6h3c0 3-1 4.500-3.200 5M12 15v4M8.500 20h7"/>';
function results() {
  const m = {};
  for (const t of past()) within(t, () => { for (const x of t.teams) if (x.f) for (const id of new Set(teamPlayers(x).map(s => s.id))) (m[id] ||= []).push({ t, f: x.f, team: teamName(x) }); });
  return Object.fromEntries(Object.entries(m).map(([id, l]) => [id, { list: l, wins: l.filter(x => x.f === 1).length, avg: l.reduce((n, x) => n + x.f, 0) / l.length }]));
}
const winners = t => within(t, () => t.teams.filter(x => x.f === 1).map(teamName).join(' and '));
const placePick = (t, x) => `<div class="places" role="group" aria-label="${esc(within(t, () => teamName(x)))} finished">${t.teams.map((_, i) => `<button class="${x.f === i + 1 ? 'on' : ''}" aria-pressed="${x.f === i + 1}" data-a="place1" data-t="${t.id}" data-id="${x.id}" data-s="${i + 1}">${nth(i + 1)}</button>`).join('')}</div>`;
const resultSheet = id => () => {
  const t = S.tours.find(x => x.id === id); if (!t) return head('Deleted');
  return head(`How did ${t.name.replace('Dumpster Battle ', '')} finish?`, 'Done') + `<p class="note">Tied teams can share a place.</p>` + t.teams.filter(x => within(t, () => teamPlayers(x).length)).map(x => `<span class="lab">${esc(within(t, () => teamName(x)))}</span>${placePick(t, x)}`).join('');
};
let standBy = 'wins';
const standSheet = () => head('Standings') + standBody();
const standBody = () => {
  const m = results(), ids = Object.keys(m).sort((a, b) => (standBy === 'wins' ? m[b].wins - m[a].wins || m[a].avg - m[b].avg : m[a].avg - m[b].avg || m[b].list.length - m[a].list.length || m[b].wins - m[a].wins) || byName(a, b));
  // Players can find themselves here, even before their first result.
  const q = WATCH ? (ui.sq || '').trim().toLowerCase() : '', hit = i => P(i).name.toLowerCase().includes(q), rest = WATCH ? Object.keys(S.people).filter(i => !m[i] && hit(i)).sort(byName) : [];
  const more = rest.length ? `<span class="lab">No results yet</span>${rest.map(i => `<button class="row" data-a="person" data-id="${i}">${face(i)}<span class="nm" style="flex:1">${esc(P(i).name)}</span></button>`).join('')}` : '';
  if (!ids.length) return WATCH ? more || '<p class="note">No results yet.</p>' : `<p class="note">Set how the teams placed in a past tournament and this fills in.</p>${past().map(t => `<button class="row" data-a="past" data-id="${t.id}"><span style="flex:1">${esc(t.name)}</span><span class="btn link" style="line-height:36px">Add results</span></button>`).join('') || '<button class="cta" style="margin-top:14px" data-a="addPast">Add a past tournament</button>'}`;
  const val = i => standBy === 'wins' ? m[i].wins : m[i].avg.toFixed(1); let no = 0, prev;
  return `<div class="seg">${[['wins', 'Most wins'], ['avg', 'Best average finish']].map(([k, l]) => `<button class="${standBy === k ? 'on' : ''}" aria-pressed="${standBy === k}" data-a="standBy" data-id="${k}">${l}</button>`).join('')}</div><div style="height:8px"></div>${ids.map((i, k) => {
      if (val(i) !== prev) { no = k + 1; prev = val(i); }
      if (!hit(i)) return '';
      return `<button class="row" data-a="person" data-id="${i}"><b class="num">${no}</b>${face(i)}<span style="flex:1"><span class="nm">${esc(P(i).name)}</span><span class="sub">${standBy === 'wins' ? `Average finish ${m[i].avg.toFixed(1)}, played ${m[i].list.length}` : `${plural(m[i].wins, 'win')}, played ${m[i].list.length}`}</span></span><b class="stat">${val(i)}</b></button>`;
    }).join('')}${more}${q && !more && !ids.some(hit) ? '<p class="note" style="margin-top:12px">No one by that name.</p>' : ''}`;
};
const recordOf = id => {
  const r = results()[id]; if (!r) return '';
  return `<span class="lab">Record</span><div class="rec"><span><b>${r.wins}</b>${r.wins === 1 ? 'win' : 'wins'}</span><span><b>${r.avg.toFixed(1)}</b>average finish</span><span><b>${r.list.length}</b>${r.list.length === 1 ? 'tournament' : 'tournaments'}</span></div>`;
};
// Everyone on their team, for each past tournament they played in.
// The newest one starts open and the rest closed, until someone taps them.
const folds = {};
const numberOf = t => t.name.match(/\bv\.?\s*(\d{1,3})\b/i)?.[1] || t.name.match(/(\d{1,3})\s*$/)?.[1];
const teamsOf = id => past().filter(t => within(t, () => placed()[id])).map((t, i) => within(t, () => {
  const x = placed()[id].team, open = folds[t.id] ?? i === 0, n = numberOf(t);
  return `<section class="old fold"><h3><button data-a="fold" data-id="${t.id}" aria-expanded="${open}"><span class="no-v" aria-hidden="true">${n || svg(CUP, 20, 2)}</span><span style="flex:1"><span class="nm">${esc(t.name)} Team</span><small>${esc(shortDate(t.date))}</small></span>${x.f ? `<span class="${x.f === 1 ? 'won' : 'note'}">${x.f === 1 ? svg(CUP, 17, 2) : ''}${nth(x.f)}</span>` : ''}${svg('<path d="m7 10 5 5 5-5"/>', 18, 2)}</button></h3><div ${open ? '' : 'hidden'}>${teamPlayers(x).map(s => { const b = `${face(s.id)}<span class="nm">${esc(P(s.id).name)}</span><small>${s.pos.id === 'p' ? '' : esc(s.role)}</small>`; return s.id === id ? `<span class="self">${b}</span>` : `<button data-a="person" data-id="${s.id}">${b}</button>`; }).join('')}</div></section>`;
})).join('');
const matesOf = id => {
  const l = Object.entries(together().with[id] || {}).sort((a, b) => b[1] - a[1] || byName(a[0], b[0]));
  return l.map(([i, n]) => `<button class="row" data-a="person" data-id="${i}">${face(i)}<span class="nm" style="flex:1">${esc(P(i).name)}</span><span class="note">${times(n)}</span></button>`).join('') || '<p class="note" style="margin-top:12px">No past teammates yet.</p>';
};
let careerTab = 'teams';
const careerOf = id => {
  if (!past().length) return ''; const n = together().played[id];
  if (!n) return '<span class="lab">Past tournaments</span><p class="note">Not in any past tournaments yet.</p>';
  return `${recordOf(id)}<div class="seg" style="margin-top:20px">${[['teams', 'Teams'], ['mates', 'Past teammates']].map(([k, l]) => `<button class="${careerTab === k ? 'on' : ''}" aria-pressed="${careerTab === k}" data-a="career" data-id="${k}">${l}</button>`).join('')}</div>${careerTab === 'teams' ? teamsOf(id) : matesOf(id)}`;
};
const pairsSheet = () => {
  const h = together().with, l = []; for (const a in h) for (const b in h[a]) if (a < b) l.push([a, b, h[a][b]]);
  l.sort((x, y) => y[2] - x[2] || byName(x[0], y[0]) || byName(x[1], y[1]));
  return head('Played together') + (l.length ? `${l.slice(0, 40).map(([a, b, n]) => `<div class="row"><span class="duo">${face(a)}${face(b)}</span><span style="flex:1">${esc(P(a).name)} and ${esc(P(b).name)}</span><span class="note">${times(n)}</span></div>`).join('')}` : '<p class="note">Add a past tournament and this fills in.</p><button class="cta" style="margin-top:14px" data-a="addPast">Add a past tournament</button>');
};
const pastSheet = id => () => {
  const t = S.tours.find(x => x.id === id); if (!t) return head('Deleted');
  return within(t, () => head(t.name) + (t.date || t.where ? `<p class="note">${esc([shortDate(t.date), t.where].filter(Boolean).join(' at '))}</p>` : '') + [...t.teams].sort((a, b) => (a.f || 99) - (b.f || 99)).map(x => {
    const l = teamPlayers(x); return l.length ? `<section class="old" style="--t:${KINDS[x.k].bg}"><h3><span style="flex:1">${esc(teamName(x))}</span>${x.f === 1 ? `<span class="won">${svg(CUP, 17, 2)}Winner</span>` : ''}</h3><div>${l.map(s => `<span>${face(s.id)}<span class="nm">${esc(P(s.id).name)}</span><small>${s.pos.id === 'p' ? '' : esc(s.role)}</small></span>`).join('')}</div>${placePick(t, x)}</section>` : '';
  }).join('') + (Object.keys(placed()).length ? '' : '<p class="note" style="margin:14px 0">No teams were made for this one.</p>') +
    (started() ? `<span class="lab">Bracket</span>${bracketHtml(false)}` : '') + (poolGames().some(g => g.w) ? `<span class="lab">Pool play</span>${poolTableHtml()}${poolHtml(false)}` : '') + `<div style="height:22px"></div>${extras(t)}` +
    `<div style="margin-top:20px"><button class="cta alt" data-a="mendPast" data-id="${id}">Edit teams</button><button class="cta alt" data-a="sharePast" data-id="${id}">Send these teams as text</button></div>
    <label class="lab" for="pastName">Name</label><input id="pastName" data-f="pastName" data-id="${id}" value="${esc(t.name)}" autocomplete="off"><span class="lab">Date</span>${dateField('pastDate', id, t.date)}${calBox(id, t.date)}<label class="lab" for="pastWhere">Place</label><input id="pastWhere" data-f="pastWhere" data-id="${id}" value="${esc(t.where)}" autocomplete="off" autocapitalize="words">${venuePick(t, t.where, id)}<label class="lab" for="pastCom">Who was on the committee</label><input id="pastCom" data-f="pastCom" data-id="${id}" value="${esc(t.com)}" maxlength="200" placeholder="Names" autocomplete="off" autocapitalize="words">
    <button class="text" style="margin-top:12px" data-a="reopen" data-id="${id}">Go back to planning this one</button><br><button class="text red" data-a="delPast" data-id="${id}">Delete it</button>`);
};
/* typing in an old tournament: one block of names per team */
const blankOld = () => ({ name: '', text: '', date: '', where: '' });
let old = blankOld(); // kept if you leave before saving
function parseTeams(text) {
  const teams = []; let cur = null;
  const role = w => { const p = findPos(w, POSITIONS); return p === 'h' ? (/^\s*(op|rs|right)/i.test(w) ? 'op' : /^\s*(h|hit|pin)/i.test(w) ? 'h' : 'oh') : p; };
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.replace(/[^\p{L}\p{N}\s'’.,:()\/&-]/gu, '').replace(/^\s*(\d+\s*[.)]\s*|[-*.•]\s*)?/, '').trim();
    if (!l) { cur = null; continue; }
    const m = l.match(/^([^:]+):\s*(.*)$/), title = m && !m[2] ? m[1].trim() : /^team\b/i.test(l) && !m ? l : null;
    if (title && !role(title)) { cur = { name: title, players: [] }; teams.push(cur); continue; }
    if (title) continue;
    const duo = !m && l.match(/^([^,]+),\s*([^,]+)$/); if (duo && role(duo[2])) { if (!cur) { cur = { name: '', players: [] }; teams.push(cur); } cur.players.push({ name: duo[1].trim(), role: role(duo[2]) }); continue; }
    let who = l, head = null;
    if (m) { if (role(m[1])) { head = role(m[1]); who = m[2]; } else { cur = { name: m[1].trim(), players: [] }; teams.push(cur); who = m[2]; } }
    if (!cur) { cur = { name: '', players: [] }; teams.push(cur); }
    for (let n of who.split(',')) {
      n = n.trim(); let p = head; const t = n.match(/^(.+?)\s*(?:\(([^)]*)\)|\s[-–]\s*(.+))$/);
      if (t && role(t[2] || t[3])) { p = role(t[2] || t[3]); n = t[1].trim(); }
      if (/\p{L}/u.test(n) && !teams.some(x => x.players.some(y => y.name.toLowerCase() === n.toLowerCase()))) cur.players.push({ name: n, role: p });
    }
  }
  return teams.filter(t => t.players.length);
}
function buildPast(name, teams, first) {
  const t = newTour(name), most = r => Math.max(0, ...teams.map(x => x.players.filter(p => r.includes(p.role)).length));
  const op = most(['op']), oh = most(['oh', 'h']), n = { s: most(['s']), h: oh || op ? oh + 1 : 0, mb: most(['mb']), l: most(['l']), p: Math.max(0, ...teams.map(x => x.players.filter(p => !p.role).length + Math.max(0, x.players.filter(p => p.role === 'op').length - 1))) };
  t.positions = [...POSITIONS, { id: 'p', name: 'Player' }].filter(p => n[p.id]).map(p => ({ id: p.id, name: p.name, n: Math.min(12, n[p.id]) }));
  if (!t.positions.length) t.positions = structuredClone(POSITIONS);
  t.done = true; t.entries = {}; t.lineup = {};
  t.teams = teams.map((x, i) => {
    const id = uid(), l = t.lineup[id] = {}, c = {};
    for (const p of x.players) {
      let r = p.role === 'h' ? 'oh' : p.role || 'p'; if (r === 'op' && l['op:0']) r = 'p';
      if (r === 'oh' && n.h === 1) r = 'op'; const pos = r === 'oh' || r === 'op' ? 'h' : r, k = c[r] || 0; c[r] = k + 1;
      const who = person(p.name, pos === 'p' ? null : pos, first); l[r + ':' + k] = who; t.entries[who] = { pos: pos === 'p' ? P(who).pos : pos, status: 'yes' };
    }
    return { id, name: /^team \d+$/i.test(x.name) ? '' : x.name, k: i % 8 };
  });
  return t;
}
/* fixing an old tournament later: its teams go back to text, and whoever was added or renamed is read in again */
let mend = { id: null, text: '' };
const oldTitle = (x, i) => 'Team ' + (i + 1);
const teamsAsText = t => within(t, () => t.teams.map((x, i) => [x, i]).filter(([x]) => teamPlayers(x).length).map(([x, i]) => oldTitle(x, i) + '\n' + teamPlayers(x).map(s => P(s.id).name + (findPos(s.role, POSITIONS) ? ', ' + s.role.toLowerCase() : '')).join('\n')).join('\n\n'));
const mendTextSheet = () => head('Edit as text', 'Cancel') + `<textarea id="mendText" data-f="mend" rows="14" aria-label="Teams">${esc(mend.text)}</textarea><div id="mendOut">${mendOut()}</div>`;
const mendOut = () => { const l = parseTeams(mend.text); return `<button class="cta" style="margin:14px 0 8px" data-a="saveMend" ${l.length ? '' : 'disabled'}>Save ${plural(l.length, 'team')}</button><p class="note">One name per line, with a blank line between teams.</p>${freshNames(l)}`; };
function mendTeams(t, list) {
  const on = within(t, placed), n = buildPast(t.name, list, i => on[i]), left = new Map(t.teams.map((x, i) => [x, oldTitle(x, i).toLowerCase()])), was = [], lineup = {};
  // keep each team's own placing and games: by its title first, then by where it stood
  list.forEach((x, i) => { const o = [...left].find(([, name]) => name === (x.name || '').toLowerCase())?.[0]; if (o) { was[i] = o; left.delete(o); } });
  list.forEach((x, i) => { if (!was[i] && left.has(t.teams[i])) { was[i] = t.teams[i]; left.delete(t.teams[i]); } });
  n.teams.forEach((x, i) => { const l = n.lineup[x.id]; if (was[i]) Object.assign(x, was[i], { name: x.name || was[i].name }); lineup[x.id] = l; });
  Object.assign(t, { positions: n.positions, teams: n.teams, lineup, entries: { ...t.entries, ...n.entries } });
}
/* the same thing by hand: tap a team, pick people. Works on ids, so names never matter. */
const ROLES = { s: 'Setter', oh: 'Outside', op: 'Opposite', mb: 'Middle', l: 'Libero' };
const roleOf = key => key.split(':')[0];
const homeRole = id => { const p = P(id).pos; return p === 'h' ? 'oh' : ROLES[p] ? p : 'p'; };
// An open spot on that team, making room in the tournament if every spot is taken.
function spotFor(team, role) {
  const t = T(), pid = role === 'oh' || role === 'op' ? 'h' : role, open = () => slotsOf().find(s => roleOf(s.key) === role && !t.entries[lineup(team)[s.key]]);
  let p = t.positions.find(x => x.id === pid);
  if (!p) { p = { id: pid, name: POSITIONS.find(x => x.id === pid)?.name || 'Player', n: 0 }; t.positions.push(p); const at = x => { const i = POSITIONS.findIndex(y => y.id === x.id); return i < 0 ? 9 : i; }; t.positions.sort((a, b) => at(a) - at(b)); }
  while (!open() && p.n < 12) { if (role === 'op' && p.n > 1) break; p.n++; }
  return open()?.key;
}
function putOn(id, team, role) { // inside the tournament being edited; says who had to move over
  const t = T(), l = t.lineup[team.id] ||= {}, had = role === 'op' && t.entries[l['op:0']] && l['op:0'] !== id ? l['op:0'] : null;
  unassign(id, t); if (had) { delete l['op:0']; const k = spotFor(team, 'oh'); if (k) l[k] = had; }
  const key = spotFor(team, role) || spotFor(team, 'p'); if (!key) return null;
  t.entries[id] = { ...t.entries[id], status: 'yes', pos: ROLES[role] ? (role === 'oh' || role === 'op' ? 'h' : role) : t.entries[id]?.pos || P(id).pos || null };
  l[key] = id; return had;
}
const mendSheet = id => () => {
  const t = tourOf(id); if (!t) return head('Deleted');
  return within(t, () => {
    const ids = Object.keys(placed()), twins = new Set(ids.map(i => P(i).name.toLowerCase())).size < ids.length;
    return head('Edit teams', 'Done') + t.teams.map((x, i) => {
      const l = teamPlayers(x), idle = !l.length && t.teams.length > 1 && !Object.values(t.games).some(g => g.ta === x.id || g.tb === x.id);
      return `<section class="mend"><h3>${esc(teamName(x))}<small>${plural(l.length, 'player')}</small></h3>${l.map(s => `<button class="row" data-a="mendWho" data-t="${id}" data-id="${s.id}">${face(s.id)}<span style="flex:1"><span class="nm">${esc(P(s.id).name)}</span><span class="sub">${s.pos.id === 'p' ? '' : esc(s.role)}</span></span><span class="btn link" style="line-height:36px">Edit</span></button>`).join('')}<button class="cta alt" data-a="pickFor" data-t="${id}" data-id="${x.id}">Add players</button>${idle ? `<button class="text red" data-a="dropTeam" data-t="${id}" data-id="${x.id}">Remove this team</button>` : ''}</section>`;
    }).join('') + `<div style="margin-top:16px">${t.teams.length < 8 ? `<button class="text" data-a="moreTeam" data-id="${id}">Add a team</button><br>` : ''}${ids.length && !twins ? `<button class="text" data-a="mendText" data-id="${id}">Edit as text</button>` : ''}</div>`;
  });
};
const whoSheet = (tid, id) => () => {
  const t = tourOf(tid); if (!t || !P(id)) return head('Gone');
  return within(t, () => {
    const on = placed()[id]; if (!on) return head(P(id).name) + '<p class="note">Not on a team in this one.</p>';
    const role = roleOf(on.key), all = [...Object.entries(ROLES), ...t.positions.filter(p => !ROLES[p.id] && p.id !== 'h' && p.id !== 'p').map(p => [p.id, p.name]), ['p', 'Not sure']];
    const chip = (a, v, name, sel) => `<button class="chip ${sel ? 'on' : ''}" aria-pressed="${sel}" data-a="${a}" data-t="${tid}" data-id="${id}" data-s="${esc(v)}">${esc(name)}</button>`;
    return head(P(id).name) + `<span class="lab">Position</span><div class="wrap">${all.map(([v, n]) => chip('mendRole', v, n, role === v)).join('')}</div>
      <span class="lab">Team</span><div class="wrap">${t.teams.map(x => chip('mendTeam', x.id, teamName(x), x === on.team)).join('')}</div>
      <div style="margin-top:20px"><button class="text red" data-a="mendOff" data-t="${tid}" data-id="${id}">Take off this team</button></div>`;
  });
};
let pickQ = '', pickFrom = 'list';
const pickSheet = (tid, team) => () => {
  const t = tourOf(tid), x = t?.teams.find(y => y.id === team); if (!x) return head('Gone');
  const cur = T(), some = !cur.done && Object.keys(cur.entries).length;
  return head('Add to ' + within(t, () => teamName(x)), 'Done') + `<input id="pickName" data-f="pickq" data-t="${tid}" data-id="${team}" placeholder="Search or type a new name" aria-label="Search players" value="${esc(pickQ)}" autocomplete="off" autocapitalize="words">
    ${some ? `<div class="seg" style="margin-top:12px">${[['list', cur.name.replace('Dumpster Battle ', '') + ' list'], ['all', 'All players']].map(([k, l]) => `<button class="${pickFrom === k ? 'on' : ''}" aria-pressed="${pickFrom === k}" data-a="pickFrom" data-id="${k}">${esc(l)}</button>`).join('')}</div>` : ''}<div id="pickList">${pickList(tid, team)}</div>`;
};
function pickList(tid, team) {
  const t = tourOf(tid), cur = T(), q = pickQ.trim(), on = within(t, placed), roster = !q && pickFrom === 'list' && !cur.done && Object.keys(cur.entries).length;
  const ids = (roster ? Object.keys(cur.entries) : Object.keys(S.people)).filter(i => P(i).name.toLowerCase().includes(q.toLowerCase())).sort(byName), same = q && named(q).length;
  const at = `data-t="${tid}" data-s="${team}"`;
  return `${q && !same ? `<button class="cta" style="margin-top:14px" data-a="pickNew" ${at}>Add “${esc(q)}” as a new player</button>` : ''}${ids.map(i => {
    const o = on[i]?.team, here = o?.id === team;
    return `<button class="row" data-a="pickOne" data-id="${i}" ${at} aria-pressed="${here}">${face(i)}<span style="flex:1"><span class="nm">${esc(P(i).name)}</span><span class="sub">${esc([about(i), o && !here ? 'on ' + within(t, () => teamName(o)) : ''].filter(Boolean).join(', '))}</span></span>${here ? `<span class="got">${svg('<path d="m5 12.500 4.500 4.500L19 7.500"/>', 20, 3)}</span>` : `<span class="btn link" style="line-height:36px">${o ? 'Move' : 'Add'}</span>`}</button>`;
  }).join('')}${same ? `<button class="text" style="margin-top:10px" data-a="pickNew" ${at}>Add a different ${esc(q)}</button>` : ''}${ids.length || q ? '' : '<p class="note" style="margin-top:14px">No players yet. Type a name to add one.</p>'}`;
}
const addPastSheet = () => head('Add a past tournament', 'Cancel') + `<label class="lab" for="oldName" style="margin-top:4px">Name</label><input id="oldName" data-f="oldName" value="${esc(old.name)}" autocomplete="off">
  <div class="two"><div><span class="lab">Date</span>${dateField('oldDate', 'old', old.date)}</div><div><label class="lab" for="oldWhere">Place</label><input id="oldWhere" data-f="oldWhere" value="${esc(old.where)}" autocomplete="off" autocapitalize="words"></div></div>${calBox('old', old.date)}${venuePick(null, old.where, 'old')}
  <label class="lab" for="oldText">Teams</label><textarea id="oldText" data-f="oldText" rows="9" placeholder="Team Marcus&#10;Marcus, setter&#10;Jordan&#10;Kelsey&#10;&#10;Team Priya&#10;Priya&#10;Lucas">${esc(old.text)}</textarea><div id="oldOut">${oldOut()}</div>`;
const freshNames = l => {
  const fresh = l.flatMap(t => t.players).filter(p => !Object.values(S.people).some(x => x.name.toLowerCase() === p.name.toLowerCase()));
  return (fresh.length ? `<p class="note" style="margin-top:14px">New to the app: ${esc(fresh.map(p => p.name).join(', '))}. Check the spelling if they should already be here.</p>` : '') + twinNote(l.flatMap(t => t.players).map(p => p.name));
};
function oldOut() {
  const l = parseTeams(old.text); if (!l.length) return `<p class="note" style="margin-top:12px">One name per line, with a blank line between teams. Spell names the way they are in the app.</p><button class="cta alt" style="margin-top:14px" data-a="startPast">Pick players instead</button>`;
  return `<button class="cta" style="margin:14px 0 4px" data-a="savePast">Save ${plural(l.length, 'team')}</button>${l.map((t, i) => `<span class="lab">${esc(t.name || 'Team ' + (i + 1))}, ${t.players.length}</span><p>${t.players.map(p => esc(p.name)).join(', ')}</p>`).join('')}${freshNames(l)}`;
}
const ALIAS = { s: ['set'], h: ['h', 'hit', 'pin', 'oh', 'outside', 'outside hitter', 'left', 'left side', 'op', 'opp', 'oppo', 'opposite', 'opposite hitter', 'rs', 'right side', 'right', 'outsides and opposites', 'outside opposite', 'outsides opposite', 'oh opp'], mb: ['m', 'mb', 'mid', 'middle blocker', 'middle hitter'], l: ['lib', 'ds', 'defensive specialist'] };
function findPos(s, list = T().positions) {
  const w = s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim(), one = w.replace(/s$/, '');
  if (!w) return null;
  return list.find(p => { const all = [p.name.toLowerCase(), p.id, ...(ALIAS[p.id] || [])]; return all.includes(w) || all.includes(one); })?.id || null;
}
function parseList(text) {
  const out = []; let pos = null;
  // "Setters: Ann, Bo" becomes one line per name, so each keeps its own answer
  const lines = text.split(/\r?\n/).flatMap(l => {
    if (!l.includes(',')) return [l];
    const m = l.match(/^([^:,]+:)(.*)$/), names = (m ? m[2] : l).split(',');
    if (!m && names.length === 2 && findPos(names[1])) return [`${names[0]} (${names[1].trim()})`];
    return m ? [m[1], ...names] : names;
  });
  for (let line of lines) {
    let status = /[✅✔✓☑]|\[x\]|\b(yes|in|confirmed)\b\s*\)?$/iu.test(line) ? 'yes' : /[❌✗✘🚫]|\b(no|out)\b\s*\)?$/iu.test(line) ? 'no' : /[✉📧📩📨💌]|\?\s*$|\b(asked|maybe|waiting|invited)\b\s*\)?$/iu.test(line) ? 'asked' : 'todo';
    line = line.replace(/\[[ x]?\]/gi, '').replace(/[^\p{L}\p{N}\s'’.,:()\/&-]/gu, '').replace(/^\s*(\d+\s*[.)]|[-*.•])?\s*/, '').trim();
    if (status !== 'todo') line = line.replace(/[\s(,:-]*\b(yes|no|in|out|confirmed|asked|maybe|waiting|invited)\b\s*\)?$/i, '');
    line = line.trim(); if (!line) continue;
    const bare = line.replace(/\(?\s*\d+\s*(\/\s*\d+)?\s*\)?\s*:?$/, '').replace(/:$/, '');
    if (findPos(bare)) { pos = findPos(bare); continue; }
    const m = line.match(/^([^:]+):\s*(.*)$/); let names = line, here = pos;
    if (m) { const h = findPos(m[1]); if (h) { pos = here = h; names = m[2]; } else if (!m[2]) { pos = null; continue; } else if (findPos(m[2])) { names = m[1]; here = findPos(m[2]); } }
    for (let n of names.split(',')) {
      n = n.trim(); let p = here;
      const tail = n.match(/^(.+?)\s*(?:\(([^)]*)\)|\s[-–]\s*(.+))$/);
      if (tail) { const f = findPos((tail[2] || tail[3]).split('/')[0]); if (f) { p = f; n = tail[1].trim(); } }
      if (/\p{L}/u.test(n) && !out.some(o => o.name.toLowerCase() === n.toLowerCase())) out.push({ name: n, pos: p, status });
    }
  }
  return out;
}
const pasteSheet = () => head('Paste a list', 'Cancel') + `<textarea id="pasteText" data-f="paste" rows="8" aria-label="List" placeholder="Setters&#10;Name&#10;Name&#10;&#10;Middles&#10;Name ✅">${esc(pasted)}</textarea><div id="pasteOut">${pasteOut()}</div>`;
function pasteOut() {
  const l = parseList(pasted);
  if (!l.length) return `<p class="note" style="margin-top:12px">Put each name on its own line under its position. Marks next to a name count: ✉️ asked, ✅ yes, ❌ no.</p>`;
  return `<button class="cta" style="margin:14px 0" data-a="doPaste">Add ${l.length === 1 ? '1 person' : l.length + ' people'}</button>` + twinNote(l.map(p => p.name)) +
    [...T().positions.map(p => p.id), null].map(p => { const g = l.filter(x => x.pos === p); return g.length ? `<span class="lab">${p ? esc(posName(p)) : 'No position yet'}, ${g.length}</span><p>${g.map(x => esc(x.name) + (x.status === 'todo' ? '' : ` (${STATUS[x.status].toLowerCase()})`)).join(', ')}</p>` : ''; }).join('');
}

/* teams */
const slotSheet = (teamId, key) => () => {
  const t = T(), team = t.teams.find(x => x.id === teamId), s = slotsOf().find(x => x.key === key); if (!team || !s) return head('Gone');
  const now = t.entries[lineup(team)[key]] ? lineup(team)[key] : null, m = placed(), pid = s.pos.id;
  const rk = ranks(), score = i => (t.entries[i].pos === pid ? 0 : (P(i).also || []).includes(pid) ? 2 : 4) + (m[i] ? 1 : 0) + (t.entries[i].status === 'yes' ? 0 : 8);
  const ids = Object.keys(t.entries).filter(i => t.entries[i].status !== 'no' && i !== now).sort((a, b) => score(a) - score(b) || (rk[a] || 99) - (rk[b] || 99) || byName(a, b));
  return head(`${s.role}, ${teamName(team)}`) + (now ? `<div class="row"><span class="who">${face(now)}<span class="nm">${esc(P(now).name)}</span></span><button class="btn" data-a="clearSlot" data-id="${now}">Take off</button></div><span class="lab">Swap with</span>` : '') +
    (ids.length ? ids.map(i => `<button class="row" data-a="assign" data-id="${i}" data-t="${teamId}" data-s="${esc(key)}">${face(i)}<span style="flex:1"><span class="nm">${esc(P(i).name)}</span><span class="sub">${esc([posName(t.entries[i].pos), rk[i] ? 'ranked ' + rk[i] : '', t.entries[i].status === 'yes' ? '' : "hasn't said yes"].filter(Boolean).join(', '))}</span></span><span class="note">${m[i] ? esc(tightName(m[i].team)) : ''}</span></button>`).join('') : '<p class="note">Add people on the List tab first.</p>');
};
const placeSheet = id => () => {
  const t = T(), e = t.entries[id], all = slotsOf(), fits = p => e.pos === p || (P(id).also || []).includes(p);
  const open = t.teams.flatMap(x => all.filter(s => !t.entries[lineup(x)[s.key]]).map(s => ({ x, s }))).sort((a, b) => fits(b.s.pos.id) - fits(a.s.pos.id));
  const seen = new Set(), rows = open.filter(o => { const k = o.x.id + o.s.role; return !seen.has(k) && seen.add(k); });
  return head('Place ' + P(id).name) + (rows.length ? rows.map(o => `<button class="row" data-a="assign" data-id="${id}" data-t="${o.x.id}" data-s="${esc(o.s.key)}"><span style="flex:1">${esc(teamName(o.x))}</span><span class="note">${esc(o.s.role)}</span></button>`).join('') : '<p class="note">Every spot is taken. Tap someone on the court to swap them.</p>');
};
const teamMenu = () => {
  const t = T().teams[ui.team];
  return head(t ? 'Team options' : 'All teams') + (t ? `<label class="lab" for="tname">Team name</label><input id="tname" data-f="team" data-id="${t.id}" value="${esc(t.name)}" placeholder="${esc(autoName(t))}" autocomplete="off"><p class="note" style="margin-top:7px">Leave it blank to use the setter's name.</p>
  <span class="lab">Jersey</span><div class="kinds">${KINDS.map((k, i) => `<button class="${t.k === i ? 'on' : ''}" style="--t:${k.bg}" data-a="kind" data-id="${i}" aria-label="${k.name}" aria-pressed="${t.k === i}">${emblem(i, 36)}</button>`).join('')}</div>` : '') + `
  <div style="margin-top:18px"><button class="cta" data-a="fill">Fill open spots</button><p class="note" style="margin:8px 0 14px">Evens out the teams by rank, or at random if there's no ranking.</p><button class="cta alt" data-a="shareTeams">Send all teams as text</button><button class="cta alt" data-a="clearTeams">Clear all teams</button></div>`;
};

/* export a team's photos */
let ex = null;
function toFile(dataUrl, name) {
  const bin = atob(dataUrl.split(',')[1]), b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return new File([b], name.replace(/[\\/:*?"<>|]/g, '') + '.jpg', { type: 'image/jpeg' });
}
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
async function labelled(src, name, pos) {
  const im = await loadImg(src), w = im.naturalWidth, h = im.naturalHeight, b = Math.round(w * .17), c = document.createElement('canvas');
  c.width = w; c.height = h + b; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h + b); x.drawImage(im, 0, 0);
  x.fillStyle = '#10162a'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `700 ${Math.round(b * .5)}px sans-serif`; x.fillText(`${name}, ${pos}`, w / 2, h + b / 2, w * .92);
  return c.toDataURL('image/jpeg', .9);
}
async function prepExport(team, labels) {
  const all = teamPlayers(team), me = ex = { team, labels, all, have: all.filter(s => photos[s.id]), files: null, urls: [], manual: false };
  drawSheet();
  try {
    const urls = await Promise.all(me.have.map(s => labels ? labelled(photos[s.id].full, P(s.id).name, s.role) : photos[s.id].full));
    if (ex !== me) return;
    me.urls = urls; me.files = urls.map((u, i) => toFile(u, `${i + 1} ${P(me.have[i].id).name} - ${me.have[i].role}`));
  } catch { toast("One of the photos wouldn't open"); }
  drawSheet();
}
const exportSheet = () => {
  const miss = ex.all.filter(s => !photos[s.id]), n = ex.have.length;
  if (ex.manual) return head(teamName(ex.team)) + `<p class="note" style="margin-bottom:12px">This browser can't share photos in one go. Press and hold each one to save it.</p><div class="pics large">${ex.urls.map(u => `<img src="${esc(u)}" alt="">`).join('')}</div>`;
  return head(teamName(ex.team) + ' photos') + `<div class="pics">${ex.all.map(s => photos[s.id] ? `<img src="${esc(photos[s.id].full)}" alt="${esc(P(s.id).name)}">` : `<div>${esc(P(s.id).name)}<br>No photo</div>`).join('')}</div>
    ${miss.length ? `<p class="note" style="margin-bottom:12px">Still missing: ${esc(miss.map(s => P(s.id).name).join(', '))}.</p>` : ''}
    <div class="row"><span style="flex:1">Write names under photos<span class="sub">Tells ChatGPT who is who</span></span><button class="sw" role="switch" aria-checked="${ex.labels}" aria-label="Write names under photos" data-a="labels"></button></div>
    <button class="cta" style="margin-top:14px" data-a="sharePhotos" ${n && ex.files ? '' : 'disabled'}>${n ? 'Share ' + plural(n, 'photo') : 'No photos yet'}</button><button class="cta alt" data-a="copyLineup">Copy names and positions</button>`;
};
async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast("Couldn't copy here"); } }
async function shareText(text) {
  if (!navigator.share) return copy(text);
  try { await navigator.share({ text }); } catch (e) { if (e.name !== 'AbortError') copy(text); }
}
function offerFile(file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

/* tournaments */
const themeSeg = () => `<div class="seg">${[['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button class="${theme === k ? 'on' : ''}" aria-pressed="${theme === k}" data-a="theme" data-id="${k}">${l}</button>`).join('')}</div>`;
const toursSheet = () => head('Tournaments') + S.tours.filter(t => !t.done).map(t => { const y = Object.values(t.entries).filter(e => e.status === 'yes').length; return `<div class="row"><button class="who" data-a="pick" data-id="${t.id}"><span><span class="nm" style="${t.id === T().id ? 'font-weight:700' : ''}">${esc(t.name)}</span><span class="sub">${esc([shortDate(t.date), t.where, y + ' said yes'].filter(Boolean).join(', '))}</span></span></button><button class="btn" data-a="editTour" data-id="${t.id}">Edit</button></div>`; }).join('') +
  `<span class="lab">Past tournaments</span>${past().map(t => `<button class="row" data-a="past" data-id="${t.id}"><span style="flex:1"><span class="nm">${esc(t.name)}</span><span class="sub">${esc([shortDate(t.date), t.where].filter(Boolean).join(' at ') || 'No date or place yet')}</span><span class="sub">${esc(winners(t) ? 'Won by ' + winners(t) : 'No results yet')}</span></span><span class="btn link" style="line-height:36px">See teams</span></button>`).join('') || '<p class="note">None saved yet.</p>'}
  <button class="text" data-a="addPast">Add a past tournament</button>${past().length ? '<br><button class="text" data-a="standings">Standings: wins and average finish</button><br><button class="text" data-a="pairs">Who has played together most</button>' : ''}
  <span class="lab">Done with ${esc(T().name)}?</span><button class="cta alt" data-a="newTour" data-s="same">Start ${esc(nextName().replace('Dumpster Battle ', ''))} with the same people</button><button class="cta alt" data-a="newTour">Start ${esc(nextName().replace('Dumpster Battle ', ''))} with an empty list</button><p class="note" style="margin-top:8px">${esc(T().name)} and its teams move to past tournaments.</p>
  <span class="lab">Appearance</span>${themeSeg()}
  <span class="lab">DB Committee</span>${Sync.available ? `<p class="note">${Sync.code ? crewLine() : 'Only on this phone right now.'}</p><button class="text" data-a="crew">${Sync.code ? 'Manage the committee' : 'Share with the DB Committee'}</button>` : '<p class="note">Sharing between phones isn\'t set up yet, so everything stays on this phone.</p>'}
  <span class="lab">Players</span><button class="text" data-a="players">Let players follow along</button>
  <span class="lab">Backup</span><button class="text" data-a="backup">Save a backup</button><br><button class="text" data-a="restore">Open a backup</button>`;
const crewLine = () => ({ ok: 'Shared with the DB Committee. Everything is up to date.', waiting: "Can't reach the shared list right now. Your changes will send when you're back online.", missing: "The committee's list can't be found.", moved: 'The committee changed. Ask the owner for the new invite and paste it below.', off: 'Connecting…' })[Sync.state];
let watchCode; // undefined until the server answers, null when the link is off
const playersSheet = () => {
  if (!Sync.code) return head('Players') + '<p style="margin-bottom:16px">Share the list with the DB Committee first. Then you can make a link for players.</p><button class="cta" data-a="crew">Share with the DB Committee</button>';
  if (watchCode === undefined) return head('Players') + '<p class="note">Checking the link…</p>';
  const sees = `<p class="note" style="margin-top:14px">Players see teams, results, stats, names and small face photos. They can't see notes, group photos, rankings or who said yes or no, and they can't change anything.</p>`;
  if (!watchCode) return head('Players') + `<p style="margin-bottom:16px">Players can check their stats and follow the scores from a link.</p><button class="cta" data-a="watchOn">Turn on the player link</button>${sees}`;
  const t = T();
  return head('Players') + `<button class="cta" data-a="sendWatch">Send the player link</button>
    <div class="row" style="margin-top:12px"><span style="flex:1">Show ${esc(t.name.replace('Dumpster Battle ', ''))} to players<span class="sub">${t.pub ? 'They can see teams, games and scores' : 'Hidden until you turn this on'}</span></span><button class="sw" role="switch" aria-checked="${!!t.pub}" aria-label="Show this tournament to players" data-a="pub"></button></div>${sees}
    <button class="text red" style="margin-top:12px" data-a="watchOff">Turn off the player link</button>`;
};
let joinText = '';
let ownerTaken; // does the committee have an owner? undefined until the server answers
const lostCrew = () => ['moved', 'missing'].includes(Sync.state);
const crewSheet = () => {
  if (!Sync.code || lostCrew()) return head('DB Committee') + (Sync.code ? `<p style="margin-bottom:6px">${crewLine()}</p>` : '') + `<label class="lab" for="joinCode" style="margin-top:4px">Got an invite? Paste it here</label><input id="joinCode" data-f="join" value="${esc(joinText)}" autocomplete="off" autocapitalize="none" placeholder="Invite code"><button class="cta" style="margin-top:12px" data-a="join">Join</button>
  <p class="note" style="margin-top:8px">Joining replaces what's on this phone with the committee's list.</p>
  ${Sync.code ? '<button class="text red" style="margin-top:12px" data-a="leave">Stop sharing on this phone</button>' : '<span class="lab" style="margin-top:28px">First one here?</span><button class="cta alt" data-a="startCrew">Start the DB Committee with my list</button>'}`;
  const invite = '<button class="cta" data-a="invite">Send an invite</button><p class="note" style="margin:10px 0 0">Anyone with the invite can see and change everything, so only send it to the committee.</p>';
  const out = '<button class="text red" style="margin-top:18px" data-a="leave">Stop sharing on this phone</button>';
  const top = head('DB Committee') + `<p style="margin-bottom:16px">${crewLine()}</p>`;
  if (Sync.owner) return top + invite + `<span class="lab" style="margin-top:26px">You're the owner</span><button class="cta alt" data-a="changeCrew">Change the committee</button><p class="note" style="margin:8px 0 14px">Makes a new invite and shuts everyone else out until you send it to them.</p>
    <button class="cta alt" data-a="copyOwner">Copy my owner code</button><p class="note" style="margin-top:8px">Keep it private. You need it to stay the owner on a new phone or after deleting the app.</p>${out}`;
  if (ownerTaken === undefined) return top + '<p class="note">Checking who runs the committee…</p>' + out;
  return top + (ownerTaken ? `<p class="note">Only the owner can invite people or change the committee.</p><label class="lab" for="ownerCode">Are you the owner? Paste your owner code</label><input id="ownerCode" data-f="ownerCode" value="${esc(ownerText)}" autocomplete="off" autocapitalize="none" placeholder="Owner code"><button class="cta alt" style="margin-top:12px" data-a="useOwner">Use this code</button>`
    : invite + `<span class="lab" style="margin-top:26px">The committee has no owner yet</span><button class="cta alt" data-a="claim">Make me the owner</button><p class="note" style="margin-top:8px">Only the owner can invite people and change the committee. The first person to tap this gets it.</p>`) + out;
};
let ownerText = '', changing = false;
const changeSheet = () => head('Change the committee', 'Cancel') + `<p style="margin-bottom:12px">This makes a new invite and turns off the old one. Everyone else loses access right away.</p><p style="margin-bottom:16px">Tournaments, stats, photos and notes carry over, and the player link keeps working.</p>
  <button class="cta" data-a="doChange" ${changing ? 'disabled' : ''}>${changing ? 'Moving everything over…' : 'Make a new invite'}</button><p class="note" style="margin-top:12px">This can't be undone. People you leave out may still have an old copy on their phone, but it won't update.</p>`;
const changedSheet = () => head('New committee', 'Done') + `<p style="margin-bottom:16px">The old invite is off. Send the new one to everyone who's staying or joining.</p><button class="cta" data-a="invite">Send the new invite</button>`;
const editTour = () => {
  const t = T(), per = t.positions.reduce((n, p) => n + p.n, 0);
  const step = (a, id, v, l) => `<div class="step"><button data-a="${a}" data-id="${esc(id)}" data-s="-1" aria-label="Fewer ${esc(l)}">−</button><output>${v}</output><button data-a="${a}" data-id="${esc(id)}" data-s="1" aria-label="More ${esc(l)}">+</button></div>`;
  return head('Edit tournament') + `<label class="lab" for="toname">Name</label><input id="toname" data-f="tour" value="${esc(t.name)}" autocomplete="off">
    <span class="lab">Date</span>${dateField('todate', 'cur', t.date)}${calBox('cur', t.date)}
    <label class="lab" for="towhere">Place</label><input id="towhere" data-f="where" value="${esc(t.where)}" placeholder="Gym, park or address" autocomplete="off" autocapitalize="words">${venuePick(t, t.where, t.id)}
    <label class="lab" for="tocom">Who's on the committee</label><input id="tocom" data-f="com" value="${esc(t.com)}" maxlength="200" placeholder="Names" autocomplete="off" autocapitalize="words">
    <div class="row" style="margin-top:12px"><span style="flex:1">Teams</span>${step('teams', '', t.teams.length, 'teams')}</div>
    <span class="lab">Players per team, by position</span>${t.positions.map(p => `<div class="row"><button class="who" data-a="editPos" data-id="${esc(p.id)}"><span class="nm">${esc(p.name)}</span></button>${step('need', p.id, p.n, p.name)}</div>${p.id === 'h' ? '<p class="note" style="margin:8px 0">On a team, one hitter is the opposite and the rest are outsides.</p>' : ''}`).join('')}
    <button class="text" data-a="addPosition">Add a position</button>
    <p class="note" style="margin-top:6px">${per} per team, ${per * t.teams.length} people in total.</p>
    ${S.tours.filter(x => !x.done).length > 1 ? '<button class="text red" style="margin-top:14px" data-a="delTour">Delete this tournament</button>' : ''}`;
};
const posSheet = id => () => { const p = posOf(id); return p ? head('Position') + `<label class="lab" for="posname">Name</label><input id="posname" data-f="posname" data-id="${esc(id)}" value="${esc(p.name)}" autocomplete="off" autocapitalize="words"><button class="text red" style="margin-top:14px" data-a="delPos" data-id="${esc(id)}">Remove this position</button>` : head('Removed'); };

/* ---------- photo picking and cropping ---------- */
let photoFor, crop;
async function takePhoto(file) {
  let url;
  try {
    url = URL.createObjectURL(file); const im = await loadImg(url);
    const k = Math.min(1, 1500 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    await startCrop(photoFor, c.toDataURL('image/jpeg', .88));
  } catch { toast("That photo wouldn't open"); } finally { if (url) URL.revokeObjectURL(url); }
}
async function startCrop(id, full) {
  const im = await loadImg(full), w = im.naturalWidth, h = im.naturalHeight, z = Math.min(w, h);
  crop = { id, full, im, w, h, zoom: 1, cx: w / 2, cy: h > w ? z / 2 + (h - z) * .25 : h / 2 };
  openSheet(cropSheet); placeCrop();
}
const cropSheet = () => head('Center the face', 'Cancel') + `<div class="crop" id="crop"><img src="${esc(crop.full)}" alt=""></div><input type="range" id="zoom" data-f="zoom" min="1" max="5" step="0.01" value="${crop.zoom}" aria-label="Zoom"><p class="note" style="margin:10px 0 16px">The whole photo is kept for sharing.</p><button class="cta" data-a="saveCrop">Save photo</button>`;
function placeCrop() {
  const el = $('#crop'); if (!el) return; const c = crop, side = Math.min(c.w, c.h) / c.zoom, r = side / 2;
  c.cx = Math.max(r, Math.min(c.w - r, c.cx)); c.cy = Math.max(r, Math.min(c.h - r, c.cy));
  const k = c.k = el.clientWidth / side;
  el.firstElementChild.style.transform = `translate(${-(c.cx - r) * k}px,${-(c.cy - r) * k}px) scale(${k})`;
}
const fingers = new Map();
document.addEventListener('pointerdown', e => { if (e.target.closest('#crop')) { fingers.set(e.pointerId, e); $('#crop').setPointerCapture(e.pointerId); } });
document.addEventListener('pointermove', e => {
  const old = fingers.get(e.pointerId); if (!old || !$('#crop')) return;
  const dist = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); };
  const before = fingers.size === 2 ? dist() : 0; fingers.set(e.pointerId, e);
  crop.cx -= (e.clientX - old.clientX) / Z / crop.k / fingers.size; crop.cy -= (e.clientY - old.clientY) / Z / crop.k / fingers.size;
  if (before) { crop.zoom = Math.max(1, Math.min(5, crop.zoom * dist() / before)); $('#zoom').value = crop.zoom; }
  placeCrop();
});
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, e => fingers.delete(e.pointerId));

/* ---------- actions ---------- */
let tap = {};
const tapped = id => Date.now() - tap.at < 400 && (tap.gone || tap.id === id);
const A = {
  undo() { kept = false; $('#toast').classList.remove('on'); undoFn?.(); },
  hush() { hush(); },
  tab(d) { ui.tab = d.id; ui.pick = ui.up = ui.held = null; render(); $('#main').scrollTop = 0; },
  jump(d) { if (ui.filter !== 'all') { ui.filter = 'all'; render(); } document.getElementById('g-' + d.id)?.scrollIntoView({ behavior: 'auto' }); },
  filter(d) { ui.filter = d.id; ui.held = null; render(); },
  close() { closeSheet(); },
  status(d) {
    // A row can turn into something else, or slide away, under a double tap.
    if (!sheets.length) { if (tapped(d.id)) return; tap = { id: d.id, at: Date.now(), gone: d.s === 'no' || ui.filter !== 'all' }; }
    const e = T().entries[d.id], on = placed()[d.id];
    const msg = d.s === 'no' ? `${P(d.id).name} is out${on ? ` and off ${teamName(on.team)}` : ''}` : sheets.length ? '' : `${P(d.id).name}: ${STATUS[d.s].toLowerCase()}`;
    change(() => { e.status = d.s; if (d.s === 'no') unassign(d.id); }, msg);
  },
  cal(d) {
    if (cal?.key === d.id) cal = null; else { const [y, m] = d.s ? d.s.split('-').map(Number) : [new Date().getFullYear(), new Date().getMonth() + 1]; cal = { key: d.id, y, m: m - 1 }; }
    drawSheet(); $('.cal')?.scrollIntoView({ block: 'nearest' });
  },
  calGo(d) { if (cal.months) cal.y += +d.s; else { const n = new Date(cal.y, cal.m + +d.s, 1); cal.y = n.getFullYear(); cal.m = n.getMonth(); } drawSheet(); },
  calMonths() { cal.months = !cal.months; drawSheet(); },
  calMonth(d) { cal.m = +d.s; cal.months = false; drawSheet(); },
  calPick(d) { const k = cal.key; cal = null; if (k === 'old') { old.date = d.s; return drawSheet(); } change(() => { (k === 'cur' ? T() : tourOf(k)).date = d.s; }); },
  async players() {
    openSheet(playersSheet); if (!Sync.code) return; watchCode = undefined; drawSheet();
    try { watchCode = (await Sync.req('/watch')).code; if (sheets.at(-1) === playersSheet) drawSheet(); } catch { closeSheet(); toast("Couldn't reach the server"); }
  },
  async watchOn() { try { watchCode = (await Sync.req('/watch', 'PUT', { on: true })).code; drawSheet(); } catch { toast("Couldn't reach the server"); } },
  async watchOff() { try { watchCode = (await Sync.req('/watch', 'PUT', { on: false })).code; drawSheet(); toast('Link turned off. A new one will be different.'); } catch { toast("Couldn't reach the server"); } },
  sendWatch() { shareText(`Dumpster Battle: your stats, and live scores on game day.\n${location.origin}/watch?c=${watchCode}\n\nOpen it in Safari, then tap Share and Add to Home Screen to keep it.`); },
  pub() { change(() => { const t = T(); if (t.pub) delete t.pub; else t.pub = true; }); },
  sorting() { openSheet(sortSheet); },
  sortBy(d) { setLook({ sort: d.id }); closeSheet(); render(); $('#main').scrollTop = 0; },
  viewAs(d) { setLook({ view: d.id }); render(); },
  me(d) { me = me === d.id ? null : d.id; try { me ? localStorage.setItem('me', me) : localStorage.removeItem('me'); } catch {} render(); drawSheet(); },
  playTab(d) { ui.play = d.id; render(); },
  game(d) { const g = findGame(d.id); setAt = g ? setFor(g) : 0; openSheet(Object.assign(gameSheet(d.id), { game: true })); },
  setTo(d) { setAt = +d.s; drawSheet(); },
  point(d) { const v = (findGame(d.id)?.r?.[d.s] || 0) + +d.n; change(() => setPoint(d.id, d.s, v)); },
  finalScore(d) {
    const g = findGame(d.id), w = g && ahead(g.r); if (!w) return;
    const name = shortName(pair(g)[w === 'a' ? 0 : 1]); closeSheet(); change(() => { g.r.done = true; settle(); }, () => {
      // A corrected winner sends different teams on, so later scores no longer count.
      const l = started() ? bracket().shown.filter(x => x.a.team && x.b.team && !x.r && T().games[x.id]?.done).map(x => x.name || 'Game ' + x.n) : [];
      return `${name} won` + (l.length ? `. ${l.join(' and ')} ${l.length > 1 ? 'need' : 'needs'} a new score` : '');
    });
  },
  resetGame(d) { closeSheet(); change(() => { delete T().games[d.id]; settle(); }, 'Game reset', { keep: true }); },
  fixScore(d) { change(() => { delete findGame(d.id).r.done; settle(); }); },
  bestOf(d) { change(() => { if (+d.id === 1) T().bo = 1; else delete T().bo; settle(); }); },
  seedSheet() { seedIds = poolTable().map(r => r.x.id); openSheet(seedSheet); },
  seedUp(d) { const i = +d.id; [seedIds[i - 1], seedIds[i]] = [seedIds[i], seedIds[i - 1]]; drawSheet(); },
  startBracket() { closeSheet(); ui.play = 'bracket'; change(() => { const t = T(); for (const g in t.games) if (g.startsWith('b:')) delete t.games[g]; seedIds.forEach((id, i) => { const x = t.teams.find(y => y.id === id); if (x) x.sd = i + 1; }); }, 'Bracket is set'); $('#main').scrollTop = 0; },
  resetBracket() { change(() => { const t = T(); for (const g in t.games) if (g.startsWith('b:')) delete t.games[g]; for (const x of t.teams) { delete x.sd; delete x.f; } }, 'Bracket cleared', { keep: true }); },
  note(d) { const t = tourOf(d.t); let id = d.id; if (!id) { id = uid(); (t.notes ||= {})[id] = { id, text: '', at: Date.now() }; } openSheet(noteSheet(d.t, id)); if (!d.id) typeIn('#noteText'); },
  delNote(d) { closeSheet(); change(() => { delete tourOf(d.t).notes[d.id]; }, 'Note deleted'); },
  addPics(d) { picsFor = d.id; $('#picsInput').value = ''; $('#picsInput').click(); },
  pic(d) { openSheet(picSheet(d.t, d.id)); },
  async sharePic(d) { const f = toFile(photos[d.id].full, 'Dumpster Battle'); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } } offerFile(f); },
  delPic(d) { closeSheet(); if (Sync.code) setTimeout(() => { if (!hasPic(d.id)) Sync.req('/photos/' + d.id, 'DELETE').catch(() => {}); }, 6000); change(() => { delete tourOf(d.t).pics[d.id]; }, 'Photo deleted', { keep: true, undone: () => resend(d.id) }); },
  person(d) { if (!sheets.length && tapped(d.id)) return; openSheet((WATCH ? playerSheet : personSheet)(d.id)); },
  newPerson() { const id = uid(); change(() => { S.people[id] = { id, name: 'New person', pos: null, also: [] }; }); openSheet(Object.assign(personSheet(id), { gone() { // left without a name: don't keep a blank person
    const p = P(id); if (p?.name === 'New person' && !p.ph && !S.tours.some(t => t.entries[id])) change(() => { delete S.people[id]; });
  } })); $('#pname').value = ''; $('#pname').placeholder = 'Name'; typeIn('#pname'); },
  pos(d) { change(() => { const e = T().entries[d.id], p = P(d.id); if (e) { e.pos = d.s; p.pos ||= d.s; } else p.pos = d.s; }); },
  also(d) { change(() => { const p = P(d.id), a = p.also || []; p.also = a.includes(d.s) ? a.filter(x => x !== d.s) : [...a, d.s]; }); },
  unlist(d) { closeSheet(); change(() => { unassign(d.id); delete T().entries[d.id]; }, `${P(d.id).name} is off the list`); },
  enlist(d) { change(() => enlist(d.id)); toast(`${P(d.id).name} is on the list`); },
  delPerson(d) { const n = P(d.id).name; closeSheet(); if (Sync.code) setTimeout(() => { if (!P(d.id)) Sync.req('/photos/' + d.id, 'DELETE').catch(() => {}); }, 6000); change(() => { for (const t of S.tours) { unassign(d.id, t); delete t.entries[d.id]; } delete S.people[d.id]; }, n + ' deleted', { keep: true, undone: () => resend(d.id) }); },
  add(d) { add = { q: '', pos: d.id || null, now: [] }; openSheet(Object.assign(addSheet, { tall: true })); },
  addPos(d) { add.pos = add.pos === d.s ? null : d.s; $('#addPos').innerHTML = addPos(); $('#addList').innerHTML = addList(); },
  addNew() { const n = add.q.trim(); if (!n) return; const id = person(n, add.pos); if (T().entries[id]) return; add.q = ''; add.now.unshift(id); change(() => enlist(id, add.pos)); $('#addName').focus(); },
  addTwin() { const n = add.q.trim(); if (!n) return; add.q = ''; change(() => { const id = newOne(n, add.pos); add.now.unshift(id); enlist(id, add.pos); }); },
  addOld(d) { add.q = ''; add.now.unshift(d.id); change(() => enlist(d.id, add.pos)); },
  paste() { openSheet(pasteSheet); typeIn('#pasteText'); },
  doPaste() {
    const l = parseList(pasted); pasted = ''; closeSheet(true);
    change(() => { for (const x of l) { const id = person(x.name, x.pos); if (!T().entries[id]) enlist(id, x.pos, x.status); } }, `Added ${l.length}`);
  },
  photo(d) { photoFor = d.id; $('#photoInput').value = ''; $('#photoInput').click(); },
  recrop(d) { startCrop(d.id, photos[d.id].full); },
  async saveCrop() {
    const c = crop, side = Math.min(c.w, c.h) / c.zoom, v = document.createElement('canvas'); v.width = v.height = 320;
    v.getContext('2d').drawImage(c.im, c.cx - side / 2, c.cy - side / 2, side, side, 0, 0, 320, 320);
    const rec = { full: c.full, thumb: v.toDataURL('image/jpeg', .86), at: Date.now(), dirty: true };
    try { await DB.set('photo:' + c.id, rec); } catch { toast("Couldn't save the photo. The phone may be out of space."); return; }
    photos[c.id] = rec; P(c.id).ph = rec.at; closeSheet(); save(); render();
  },
  team(d) { ui.team = +d.id; const y = $('#main').scrollTop; render(); $('#main').scrollTop = y; },
  rankBy(d) { ui.rank = d.id; ui.up = null; render(); },
  rankNext(d) { change(() => { const ids = coming(ui.rank), n = ids.filter(i => T().entries[i].r != null).length; moveRank(ids, ids.indexOf(d.id), n); }); },
  rankPick(d) { ui.up = ui.up === d.id ? null : d.id; render(); },
  rankMove(d) { const ids = coming(ui.rank), a = ids.indexOf(d.id), b = a + +d.s; if (b >= 0 && b < ids.length) change(() => moveRank(ids, a, b)); },
  clearRanks() { const pos = ui.rank; change(() => { for (const i of coming(pos)) delete T().entries[i].r; }, 'Ranking cleared'); },
  pickUp(d) { ui.pick = ui.pick === d.id ? null : d.id; render(); },
  drop() { ui.pick = null; render(); },
  offTeam() { const id = ui.pick; ui.pick = null; swap(() => unassign(id)); },
  spot(d) {
    const team = T().teams.find(t => t.id === d.t), now = lineup(team)[d.s], id = T().entries[ui.pick] ? ui.pick : null;
    if (id === now || !id) { if (!T().entries[now]) return openSheet(slotSheet(d.t, d.s)); ui.pick = id ? null : now; return render(); }
    ui.pick = null; swap(() => assign(id, team, d.s));
  },
  slot(d) { openSheet(slotSheet(T().teams[ui.team].id, d.id)); },
  place(d) { openSheet(placeSheet(d.id)); },
  assign(d) { closeSheet(); swap(() => assign(d.id, T().teams.find(t => t.id === d.t), d.s)); },
  clearSlot(d) { closeSheet(); swap(() => unassign(d.id)); },
  teamMenu() { openSheet(teamMenu); },
  kind(d) { change(() => { T().teams[ui.team].k = +d.id; }); },
  fill() { closeSheet(); change(fillTeams, 'Open spots filled'); },
  clearTeams() { closeSheet(); change(() => { T().lineup = {}; }, 'Teams cleared', { keep: true }); },
  shareTeams() { shareText([T().name, whenWhere(T())].filter(Boolean).join('\n') + '\n\n' + T().teams.map(teamText).join('\n\n')); },
  export() { const t = T().teams[ui.team]; ex = { team: t, labels: false, all: teamPlayers(t), have: [], files: null, urls: [] }; openSheet(exportSheet); prepExport(t, false); },
  labels() { prepExport(ex.team, !ex.labels); },
  copyLineup() { copy(teamName(ex.team) + '\n' + ex.all.map((s, i) => `${i + 1}. ${P(s.id).name}, ${s.role.toLowerCase()}`).join('\n')); },
  async sharePhotos() {
    const files = ex.files;
    if (navigator.canShare?.({ files })) {
      try { await navigator.share({ files }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    ex.manual = true; drawSheet();
  },
  async crew() {
    joinText = ownerText = ''; ownerTaken = undefined; openSheet(crewSheet); if (!Sync.code || Sync.owner || lostCrew()) return;
    try { ownerTaken = (await Sync.req('/owner')).taken; if (sheets.at(-1) === crewSheet) drawSheet(); } catch {}
  },
  async claim() { try { await Sync.claim(); toast("You're the owner"); } catch (e) { if (e.status === 403) ownerTaken = true; toast(e.status === 403 ? 'Someone else is already the owner' : "Couldn't reach the server"); } drawSheet(); },
  async useOwner() {
    const k = ownerText.toLowerCase().match(/(?<![a-z0-9])[a-z0-9]{32}(?![a-z0-9])/)?.[0]; if (!k) return toast("That doesn't look like an owner code");
    try { await Sync.claim(k); toast("You're the owner"); drawSheet(); } catch (e) { toast(e.status === 403 ? "That code doesn't match" : "Couldn't reach the server"); }
  },
  copyOwner() { copy(`Dumpster Battle owner code. Keep this private.\n\nInvite code: ${Sync.code}\nOwner code: ${Sync.owner}\n\nOn a new phone: open the app, tap Join the DB Committee, and paste this whole message.`); },
  changeCrew() { openSheet(changeSheet); },
  async doChange() {
    if (changing) return; changing = true; drawSheet();
    try { await Sync.change(); changing = false; closeSheet(true); openSheet(changedSheet); }
    catch (e) { changing = false; drawSheet(); toast(e.message === 'not synced' ? "This phone isn't up to date yet. Try again in a moment." : Sync.next ? 'The connection dropped. Check back here in a minute before you try again.' : "That didn't work. Nothing changed."); }
  },
  async startCrew() { try { await Sync.create(last); for (const id in photos) photos[id].dirty = true; drawSheet(); } catch { toast("Couldn't reach the server. Try again in a minute."); } },
  async join() {
    const r = await Sync.join(joinText);
    if (r === 'ok') { load(Sync.view()); last = encode(S); store(); ui.team = -1; closeSheet(true); render(); Sync.pull(); toast("You're in"); }
    else toast({ bad: "That doesn't look like an invite code", missing: 'No committee has that code', old: 'That invite was replaced. Ask for the new one.', offline: "Couldn't reach the server" }[r]);
  },
  invite() { shareText(`Help plan ${T().name}\n\n1. Open ${location.href.split('#')[0]} in Safari, tap Share, then Add to Home Screen.\n2. Open the app, tap Join the DB Committee, and paste this code:\n\n${Sync.code}`); },
  async leave() { await Sync.leave(); drawSheet(); toast('Left. Your copy is still on this phone.'); },
  theme(d) { setTheme(d.id); if (WATCH) render(); else drawSheet(); },
  tours() { openSheet(toursSheet); },
  pick(d) { closeSheet(); change(() => { S.cur = d.id; ui.team = -1; ui.filter = 'all'; }); },
  editTour(d) { change(() => { S.cur = d.id; }); openSheet(editTour); },
  newTour(d) {
    const from = T(), t = newTour(nextName(), from);
    if (d.s) for (const [id, e] of Object.entries(from.entries)) t.entries[id] = { pos: e.pos, status: 'todo', ...(e.r != null ? { r: e.r } : {}) };
    change(() => { from.done = true; S.tours.unshift(t); S.cur = t.id; ui.team = -1; ui.filter = 'all'; ui.pick = null; }, `${from.name} saved to past tournaments`, { keep: true, undone: () => closeSheet(true) }); ui.play = null; openSheet(editTour); if (within(from, () => Object.keys(placed()).length && !(started() && bracket().champ))) openSheet(resultSheet(from.id));
  },
  place1(d) { change(() => { const x = S.tours.find(t => t.id === d.t).teams.find(x => x.id === d.id); if (x.f === +d.s) delete x.f; else x.f = +d.s; }); },
  venue(d) { if (d.id === 'old') { old.where = d.s; return drawSheet(); } change(() => { S.tours.find(t => t.id === d.id).where = d.s; }); },
  fold(d) {
    const b = $(`#sheetBody [data-a=fold][data-id="${d.id}"]`), on = b.getAttribute('aria-expanded') !== 'true';
    folds[d.id] = on; b.setAttribute('aria-expanded', on); b.closest('.fold').querySelector('div').hidden = !on;
  },
  career(d) { careerTab = d.id; drawSheet(); },
  standings() { openSheet(standSheet); },
  standBy(d) { standBy = d.id; if (WATCH) render(); else drawSheet(); },
  past(d) { openSheet((WATCH ? playerPast : pastSheet)(d.id)); },
  pairs() { openSheet(pairsSheet); },
  addPast() { if (old.text.trim() || old.date || old.where) return openSheet(addPastSheet); const have = new Set(S.tours.map(verOf)); let v = Math.max(1, verOf(T()) - 1); while (v > 1 && have.has(v)) v--; old = { name: 'Dumpster Battle v' + v, text: '', date: '', where: '' }; openSheet(addPastSheet); },
  savePast() { const l = parseTeams(old.text); const t = buildPast(old.name.trim() || 'Past tournament', l); t.date = old.date; t.where = old.where.trim(); old = blankOld(); closeSheet(); change(() => S.tours.push(t), `${t.name} saved`); openSheet(resultSheet(t.id)); },
  startPast() {
    const t = buildPast(old.name.trim() || 'Past tournament', [1, 2, 3, 4].map(() => ({ name: '', players: [] }))); t.date = old.date; t.where = old.where.trim(); old = blankOld();
    closeSheet(); change(() => S.tours.push(t), `${t.name} saved`); openSheet(pastSheet(t.id)); openSheet(mendSheet(t.id));
  },
  mendPast(d) { openSheet(mendSheet(d.id)); },
  mendText(d) { mend = { id: d.id, text: teamsAsText(tourOf(d.id)) }; openSheet(mendTextSheet); },
  mendWho(d) { openSheet(whoSheet(d.t, d.id)); },
  mendRole(d) { const t = tourOf(d.t); let had; change(() => within(t, () => { const on = placed()[d.id]; if (on && roleOf(on.key) !== d.s) had = putOn(d.id, on.team, d.s); })); if (had) toast(`${P(had).name} moved to outside`); },
  mendTeam(d) { const t = tourOf(d.t); change(() => within(t, () => { const on = placed()[d.id], x = t.teams.find(y => y.id === d.s), r = on && roleOf(on.key); if (on && x && on.team !== x) putOn(d.id, x, r === 'op' && t.entries[lineup(x)['op:0']] ? 'oh' : r); })); },
  mendOff(d) { closeSheet(); change(() => unassign(d.id, tourOf(d.t)), `${P(d.id).name} is off the team`); },
  pickFor(d) { pickQ = ''; if (T().done || !Object.keys(T().entries).length) pickFrom = 'all'; openSheet(Object.assign(pickSheet(d.t, d.id), { tall: true })); },
  pickFrom(d) { pickFrom = d.id; pickQ = ''; drawSheet(); },
  pickOne(d) {
    const t = tourOf(d.t), was = within(t, placed)[d.id], x = t.teams.find(y => y.id === d.s); if (!x) return; pickQ = '';
    if (was?.team === x) return change(() => unassign(d.id, t));
    change(() => within(t, () => putOn(d.id, x, homeRole(d.id))), was ? `${P(d.id).name} moved from ${within(t, () => teamName(was.team))}` : '');
  },
  pickNew(d) { const n = pickQ.trim(), t = tourOf(d.t), x = t?.teams.find(y => y.id === d.s); if (!n || !x) return; pickQ = ''; change(() => within(t, () => putOn(newOne(n), x, 'p')), n + ' added'); },
  moreTeam(d) { const t = tourOf(d.id); if (t.teams.length < 8) change(() => t.teams.push({ id: uid(), name: '', k: t.teams.length % 8 })); },
  dropTeam(d) { const t = tourOf(d.t); change(() => { t.teams = t.teams.filter(x => x.id !== d.id); delete t.lineup[d.id]; }, 'Team removed'); },
  saveMend() { const l = parseTeams(mend.text), t = tourOf(mend.id); closeSheet(); if (t && l.length) change(() => mendTeams(t, l), 'Teams updated'); },
  sharePast(d) { const t = S.tours.find(x => x.id === d.id); shareText(within(t, () => [t.name, shortDate(t.date), t.where].filter(Boolean).join('\n') + '\n\n' + t.teams.filter(x => teamPlayers(x).length).map(teamText).join('\n\n').replace(/^Player: /gm, ''))); },
  reopen(d) { closeSheet(true); change(() => { delete S.tours.find(t => t.id === d.id).done; S.cur = d.id; ui.team = -1; }, 'Back to planning'); },
  delPast(d) { const t = S.tours.find(x => x.id === d.id); closeSheet(); change(() => { S.tours = S.tours.filter(x => x !== t); }, t.name + ' deleted', { keep: true }); },
  delTour() { const n = T().name; closeSheet(true); change(() => { const x = T().id; S.tours = S.tours.filter(t => t.id !== x); S.cur = T().id; }, n + ' deleted', { keep: true }); },
  teams(d) {
    const t = T(); if (started()) return toast('Clear the bracket before changing the teams');
    if (d.s > 0) { if (t.teams.length < 8) change(() => t.teams.push({ id: uid(), name: '', k: t.teams.length % 8 })); }
    else if (t.teams.length > 1) { const x = t.teams.at(-1); change(() => { t.teams.pop(); delete t.lineup[x.id]; }, teamPlayers(x).length ? teamName(x) + ' removed' : ''); }
  },
  need(d) { change(() => { const p = posOf(d.id); p.n = Math.max(0, Math.min(6, p.n + +d.s)); }); },
  editPos(d) { openSheet(posSheet(d.id)); },
  addPosition() { const id = 'x' + uid(); change(() => T().positions.push({ id, name: 'New position', n: 1 })); openSheet(Object.assign(posSheet(id), { gone() { if (posOf(id)?.name === 'New position') change(() => { T().positions = T().positions.filter(p => p.id !== id); }); } })); typeIn('#posname').select(); },
  delPos(d) { const n = posName(d.id); if (T().positions.length < 2) return toast('Keep at least one position'); closeSheet(); change(() => { T().positions = T().positions.filter(p => p.id !== d.id); }, n + ' removed'); },
  async backup() {
    const f = new File([JSON.stringify({ dumpster: 1, state: S, photos })], `dumpster-battle-backup-${new Date().toLocaleDateString('en-CA')}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    offerFile(f);
  },
  restore() { $('#restoreInput').value = ''; $('#restoreInput').click(); },
  async doRestore() {
    const b = incoming; incoming = null;
    try {
      for (const id in b.photos) { const p = b.state.people[id], t = b.state.tours.find(t => t.pics?.[id]); if (!p && !t) continue; const at = Date.now(); photos[id] = { ...b.photos[id], at, dirty: true }; if (p) p.ph = at; else t.pics[id] = at; await DB.set('photo:' + id, photos[id]); }
      load(encode(migrate(b.state))); save(); closeSheet(true); render(); toast('Backup opened');
    } catch { toast("Couldn't save the backup on this phone"); }
  },
};
let incoming;
function validBackup(b) {
  const img = okImg;
  const s = b?.state;
  if (b?.dumpster !== 1 || !s?.people || !s.tours?.length) return false;
  return Object.keys(s.people).every(okId) && Object.values(s.people).every(p => typeof p.name === 'string') &&
    s.tours.every(t => okId(t.id) && Array.isArray(t.positions) && t.positions.length && Array.isArray(t.teams) && t.teams.length && t.teams.every(x => okId(x.id)) &&
      t.entries && t.lineup && Object.entries(t.entries).every(([i, e]) => s.people[i] && STATUS[e.status])) &&
    Object.values(b.photos || {}).every(p => img(p.full) && img(p.thumb));
}
const restoreSheet = () => head('Open this backup?', 'Cancel') + `<p style="margin-bottom:16px">It has ${plural(incoming.state.tours.length, 'tournament')} and ${Object.keys(incoming.state.people).length} people. It replaces everything on this phone${Sync.code ? ' and for the whole committee' : ''}.</p><button class="cta" data-a="doRestore">Replace with backup</button>`;

document.addEventListener('click', e => {
  if (e.target.id === 'scrim') return leave();
  const b = e.target.closest('[data-a]'); if (b && !b.disabled && (!WATCH || CAN.includes(b.dataset.a))) A[b.dataset.a](b.dataset);
});
document.addEventListener('keydown', e => {
  if (e.target.closest?.('.handle') && /^Arrow(Up|Down)$/.test(e.key)) {
    e.preventDefault(); const id = e.target.closest('.rk').dataset.id, ids = coming(ui.rank), a = ids.indexOf(id), b = a + (e.key === 'ArrowUp' ? -1 : 1);
    if (b >= 0 && b < ids.length) { change(() => moveRank(ids, a, b)); $(`.rk[data-id="${id}"] .handle`).focus(); } return;
  }
  if (e.key === 'Escape' && sheets.length) closeSheet();
  if (e.key === 'Enter' && e.target.id === 'addName') { e.preventDefault(); A.addNew(); }
  else if (e.key === 'Enter' && e.target.matches?.('input')) e.target.blur();
});
document.addEventListener('input', e => {
  const el = e.target, v = el.value, f = el.dataset.f;
  if (el.id === 'peopleSearch') { ui.q = v; $('#faces').innerHTML = facesGrid(); return; }
  if (el.id === 'statSearch') { ui.sq = v; $('#standing').innerHTML = standBody(); return; }
  if (f === 'addq') { add.q = v; $('#addList').innerHTML = addList(); return; }
  if (f === 'paste') { pasted = v; $('#pasteOut').innerHTML = pasteOut(); return; }
  if (f === 'oldName') { old.name = v; return; }
  if (f === 'oldText') { old.text = v; $('#oldOut').innerHTML = oldOut(); return; }
  if (f === 'pickq') { pickQ = v; $('#pickList').innerHTML = pickList(el.dataset.t, el.dataset.id); return; }
  if (f === 'mend') { mend.text = v; $('#mendOut').innerHTML = mendOut(); return; }
  if (f === 'oldWhere') { old.where = v; return; }
  if (f === 'pastWhere' || f === 'pastCom' || (f === 'pastName' && v.trim())) { const t = S.tours.find(x => x.id === el.dataset.id); if (f === 'pastWhere') t.where = v.trim(); else if (f === 'pastCom') t.com = v.trim(); else t.name = v.trim(); save(); return; }
  if (f === 'score') {
    const c = v.replace(/\D/g, '').slice(0, 2); if (c !== v) el.value = c; setPoint(el.dataset.id, el.dataset.s, c === '' ? null : +c); save(); render();
const g = findGame(el.dataset.id); if (g && $('#fin')) { $('#fin').innerHTML = finish(g); for (const b of document.querySelectorAll('[data-a=point][data-n="1"]')) b.disabled = overAt(g, setAt); } return;
  }
  if (f === 'memo') { const p = P(el.dataset.id); if (p) { p.memo = v; save(); } return; }
  if (f === 'note') { const n = tourOf(el.dataset.t)?.notes?.[el.dataset.id]; if (n) { n.text = v; save(); render(); } return; }
  if (f === 'ownerCode') { ownerText = v; return; }
  if (f === 'join') { joinText = v; return; }
  if (f === 'zoom') { crop.zoom = +v; placeCrop(); return; }
  if (f === 'where') T().where = v.trim();
  else if (f === 'com') T().com = v.trim();
  else if (f === 'team') T().teams.find(t => t.id === el.dataset.id).name = v.trim();
  else if (!f || !v.trim()) return;
  else if (f === 'name') P(el.dataset.id).name = v.trim();
  else if (f === 'tour') T().name = v.trim();
  else if (f === 'posname') posOf(el.dataset.id).name = v.trim();
  save(); render();
});
$('#photoInput')?.addEventListener('change', e => e.target.files[0] && takePhoto(e.target.files[0]));
$('#picsInput')?.addEventListener('change', e => e.target.files.length && addPics([...e.target.files]));
$('#restoreInput')?.addEventListener('change', async e => {
  try { incoming = JSON.parse(await e.target.files[0].text()); if (!validBackup(incoming)) throw 0; openSheet(restoreSheet); } catch { toast("That isn't a Dumpster Battle backup"); }
});
{ // pull the sheet down by its top to close it
  let y0 = null, dy = 0; const s = $('#sheet');
  s.addEventListener('pointerdown', e => { if (!e.target.closest('#grab, .sh') || e.target.closest('button')) return; y0 = e.clientY; dy = 0; s.setPointerCapture(e.pointerId); s.style.transition = 'none'; });
  s.addEventListener('pointermove', e => { if (y0 !== null) s.style.transform = `translateY(${dy = Math.max(0, e.clientY - y0)}px)`; });
  const end = () => { if (y0 === null) return; y0 = null; s.style.transition = ''; s.style.transform = ''; if (dy > 90) leave(); };
  s.addEventListener('pointerup', end); s.addEventListener('pointercancel', end);
}
for (const n of ['resize', 'scroll']) window.visualViewport?.addEventListener(n, dodgeKeys);
document.addEventListener('focusout', () => setTimeout(dodgeKeys, 60));
if (WATCH) addEventListener('popstate', e => {
  if (e.state?.sheet) return; if (!sheets.length) return history.back();
  closeSheet(); if (sheets.length) history.pushState({ sheet: 1 }, '');
});

(async () => {
  try {
    S = await DB.get('state');
    for (const k of await DB.keys()) if (k.startsWith('photo:')) {
      const id = k.slice(6); if (S?.people[id] || S?.tours.some(t => t.pics?.[id])) photos[id] = await DB.get(k); else await DB.del(k);
    }
  } catch { setTimeout(() => toast("This browser won't keep your changes"), 400); }
  if (S) migrate(S);
  if (!S) { const t = newTour('Dumpster Battle v7'); S = { v: 1, people: {}, tours: [t], cur: t.id }; }
  last = encode(S);
  Sync.on = {
    status() { if (WATCH || sheets.length || ui.tab === 'play' || Sync.state === 'moved' || $('.alert')) redraw(); },
    data(m) { got = true; load(m); last = encode(S); store(); redraw(); },
    photos: () => photos,
    uploaded(id) { delete photos[id].dirty; DB.set('photo:' + id, photos[id]).catch(() => {}); },
    wanted: () => [...Object.values(S.people).map(p => [p.id, p.ph]), ...S.tours.flatMap(t => Object.entries(t.pics || {}))].filter(([i, at]) => at && photos[i]?.at !== at && !photos[i]?.dirty).map(x => x[0]),
    async photo(id, rec) { photos[id] = rec; await DB.set('photo:' + id, rec).catch(() => {}); redraw(); },
  };
  sizeText(); render();
  let c = Sync.available && await DB.get('sync').catch(() => null);
  if (WATCH) {
    const code = new URLSearchParams(location.search).get('c')?.toLowerCase().match(/^[a-z0-9]{16}$/)?.[0];
    if (code && code !== c?.code) { c = { code }; if (S) { S.people = {}; S.tours = [newTour('')]; } }
    if (c) c.pending = {};
  }
  if (c) { Sync.code = c.code; Sync.pending = c.pending; Sync.owner = c.owner; Sync.next = c.next; if (WATCH) { Sync.keep(); render(); } if (Sync.next) Sync.settleMove(true); else Sync.listen(); }
  addEventListener('online', () => Sync.wake());
  addEventListener('offline', () => { if (Sync.code && !lostCrew()) Sync.lost(); });
  document.addEventListener('visibilitychange', () => { awake(); if (document.hidden) return; ui.held = null; if (sizeText()) redraw(); Sync.wake(); });
  navigator.storage?.persist?.().catch(() => {});
  if (location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => {});
})();
