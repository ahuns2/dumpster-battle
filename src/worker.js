import { DurableObject } from 'cloudflare:workers';

/* The site itself is served from /public. This handles /api/crews/<code>/...
   Each crew is one Durable Object with its own small database. The long
   random code is the only key, so a crew can't be found without it. */
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const okPath = p => typeof p === 'string' && p.length < 200 && /^(people|tours)(\/[\w:]+)+$/.test(p);
const okValue = (v, k) => v === null || v === true || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= (/\/notes\/\w+\/text$|^people\/\w+\/memo$/.test(k) ? 4000 : 200));
const okSet = s => s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).length <= 8000 && Object.entries(s).every(([k, v]) => okPath(k) && okValue(v, k));
const okImage = (s, max) => typeof s === 'string' && s.length <= max && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);

/* What the player link may show. Everything is left out unless it's listed here:
   finished tournaments, plus an upcoming one once the committee shows it. */
const abc = 'abcdefghjkmnpqrstuvwxyz23456789', newCode = n => { let s = ''; while (s.length < n) for (const x of crypto.getRandomValues(new Uint8Array(n))) if (x < 248 && s.length < n) s += abc[x % 31]; return s; };
function forPlayers(all) {
  const out = {}, open = new Set(), who = new Set();
  for (const k in all) { const m = k.match(/^tours\/(\w+)\/(done|pub)$/); if (m && all[k] === true) open.add(m[1]); }
  for (const k in all) {
    const [root, id, part, ...rest] = k.split('/'); if (root !== 'tours' || !open.has(id)) continue;
    if (['name', 'date', 'where', 'o', 'done', 'pub', 'bo', 'positions', 'teams', 'games'].includes(part)) out[k] = all[k];
    else if (part === 'lineup' && rest.length === 2) {
      const p = all[k], e = `tours/${id}/entries/${p}/`; if (!all[e + 'status'] || !all[`people/${p}/name`]) continue;
      out[k] = p; who.add(p); out[e + 'status'] = 'yes'; if (all[e + 'pos']) out[e + 'pos'] = all[e + 'pos'];
    }
  }
  for (const p of who) for (const f of ['name', 'pos', 'ph']) if (all[`people/${p}/${f}`] !== undefined) out[`people/${p}/${f}`] = all[`people/${p}/${f}`];
  return out;
}
const changes = (a, b) => { const d = {}; for (const k in b) if (a[k] !== b[k]) d[k] = b[k]; for (const k in a) if (!(k in b)) d[k] = null; return d; };

export default {
  async fetch(request, env) {
    const url = new URL(request.url), w = url.pathname.match(/^\/api\/watch\/([a-z0-9]{16})(\/live|\/state|\/photos\/\w{1,40})$/), m = url.pathname.match(/^\/api\/crews\/([a-z0-9]{24})(\/live|\/state|\/watch|\/photos\/\w{1,40})?$/);
    if (w) { // the player link: its own code, read only
      if (request.method !== 'GET') return json({ error: 'read only' }, 405);
      const origin = request.headers.get('origin'); if (origin && new URL(origin).host !== url.host) return json({ error: 'wrong site' }, 403);
      const crew = await env.CREWS.get(env.CREWS.idFromName('watch:' + w[1])).target();
      if (!crew) return json({ error: 'link is off' }, 404);
      return env.CREWS.get(env.CREWS.idFromName(crew)).fetch(new Request(`https://crew/api/crews/-/view/${w[1]}${w[2]}`, request));
    }
    if (!m) return json({ error: 'not found' }, 404);
    const origin = request.headers.get('origin');
    if (origin && new URL(origin).host !== url.host) return json({ error: 'wrong site' }, 403);
    return env.CREWS.get(env.CREWS.idFromName(m[1])).fetch(request);
  },
};

export class Crew extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  exists() { return this.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'state'").toArray().length > 0; }
  all() { return this.mem ||= Object.fromEntries(this.sql.exec('SELECT path, val FROM state').toArray().map(r => [r.path, JSON.parse(r.val)])); }
  // A player link's code gets its own small object that only remembers whose link it is.
  meta() { this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)'); }
  read(k) { return this.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'meta'").toArray().length ? this.sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray()[0]?.v ?? null : null; }
  target() { return this.read('crew'); }
  aim(crew) { this.meta(); if (crew) this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('crew', ?)", crew); else this.sql.exec("DELETE FROM meta WHERE k = 'crew'"); }
  async watch(crew, on) {
    let code = this.read('watch'); if (on === undefined || on === !!code) return code;
    this.meta(); const link = c => this.env.CREWS.get(this.env.CREWS.idFromName('watch:' + c));
    if (on) { code = newCode(16); await link(code).aim(crew); this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('watch', ?)", code); return code; }
    this.sql.exec("DELETE FROM meta WHERE k = 'watch'"); for (const s of this.ctx.getWebSockets('view')) try { s.close(1000); } catch {}
    await link(code).aim(null); return null;
  }
  write(set) {
    this.mem = null;
    this.ctx.storage.transactionSync(() => {
      for (const [k, v] of Object.entries(set)) {
        if (v === null) this.sql.exec('DELETE FROM state WHERE path = ?', k);
        else this.sql.exec('INSERT INTO state (path, val) VALUES (?, ?) ON CONFLICT (path) DO UPDATE SET val = excluded.val', k, JSON.stringify(v));
      }
    });
  }
  async fetch(request) {
    const path = new URL(request.url).pathname.split('/').slice(4), body = async () => { try { return await request.json(); } catch { return null; } };
    if (request.method === 'PUT' && !path.length) { // start a crew
      const set = await body();
      if (this.exists()) return json({ error: 'taken' }, 409);
      if (!okSet(set) || !Object.keys(set).length) return json({ error: 'bad data' }, 400);
      this.sql.exec('CREATE TABLE state (path TEXT PRIMARY KEY, val TEXT NOT NULL); CREATE TABLE photo (id TEXT PRIMARY KEY, full TEXT NOT NULL, thumb TEXT NOT NULL, at INTEGER NOT NULL);');
      this.write(set); return json({ ok: true }, 201);
    }
    if (!this.exists()) return json({ error: 'no such crew' }, 404);
    if (path[0] === 'view') {
      if (this.read('watch') !== path[1]) return json({ error: 'link is off' }, 404);
      const all = forPlayers(this.all());
      if (path[2] === 'state') return json(all);
      if (path[2] === 'photos') { // the small picture only, and only of people they can already see
        const r = all[`people/${path[3]}/name`] !== undefined && this.sql.exec('SELECT thumb, at FROM photo WHERE id = ?', path[3]).toArray()[0];
        return r ? json({ full: r.thumb, thumb: r.thumb, at: r.at }) : json({ error: 'no photo' }, 404);
      }
      return path[2] === 'live' ? this.socket(request, all, ['view']) : json({ error: 'not found' }, 404);
    }
    if (path[0] === 'watch') {
      const crew = new URL(request.url).pathname.split('/')[3];
      if (request.method === 'GET') return json({ code: await this.watch(crew) });
      const b = await body(); if (request.method !== 'PUT' || typeof b?.on !== 'boolean') return json({ error: 'bad data' }, 400);
      return json({ code: await this.watch(crew, b.on) });
    }
    if (path[0] === 'state' && request.method === 'GET') return json(this.all());
    if (path[0] === 'photos') {
      const id = path[1];
      if (request.method === 'GET') { const r = this.sql.exec('SELECT full, thumb, at FROM photo WHERE id = ?', id).toArray()[0]; return r ? json(r) : json({ error: 'no photo' }, 404); }
      if (request.method === 'DELETE') { this.sql.exec('DELETE FROM photo WHERE id = ?', id); return json({ ok: true }); }
      if (request.method === 'PUT') {
        const p = await body();
        if (!okImage(p?.full, 1_500_000) || !okImage(p?.thumb, 200_000) || !Number.isSafeInteger(p.at)) return json({ error: 'bad photo' }, 400);
        if (this.sql.exec('SELECT COUNT(*) AS n FROM photo WHERE id != ?', id).one().n >= 500) return json({ error: 'too many photos' }, 400);
        this.sql.exec('INSERT INTO photo (id, full, thumb, at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET full = excluded.full, thumb = excluded.thumb, at = excluded.at', id, p.full, p.thumb, p.at);
        return json({ ok: true });
      }
    }
    if (path[0] === 'live') return this.socket(request, this.all(), ['crew']);
    return json({ error: 'not found' }, 404);
  }
  socket(request, all, tags) {
    if (request.headers.get('upgrade') !== 'websocket') return json({ error: 'not found' }, 404);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, tags); server.send(JSON.stringify({ all }));
    return new Response(null, { status: 101, webSocket: client });
  }
  // An edit goes to every phone, the sender's too, so all of them apply edits in the same order.
  webSocketMessage(ws, text) {
    if (!this.ctx.getTags(ws).includes('crew')) return; // players can only listen
    let m; try { m = JSON.parse(text); } catch { return; }
    if (!okSet(m?.set)) return ws.send(JSON.stringify({ refused: m?.id ?? null }));
    const fans = this.ctx.getWebSockets('view'), was = fans.length ? forPlayers(this.all()) : null;
    this.write(m.set);
    if (was) { const set = changes(was, forPlayers(this.all())); if (Object.keys(set).length) for (const s of fans) try { s.send(JSON.stringify({ set })); } catch {} }
    for (const s of this.ctx.getWebSockets('crew')) try { s.send(JSON.stringify({ set: m.set, ...(s === ws ? { id: m.id } : {}) })); } catch {}
  }
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {} }
}
