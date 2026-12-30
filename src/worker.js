import { DurableObject } from 'cloudflare:workers';

/* The site itself is served from /public. This handles /api/crews/<code>/...
   Each crew is one Durable Object with its own small database. The long
   random code is the only key, so a crew can't be found without it. */
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const okPath = p => typeof p === 'string' && p.length < 200 && /^(people|tours)(\/[\w:]+)+$/.test(p);
const okValue = (v, k) => v === null || v === true || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= (/\/notes\/\w+\/text$/.test(k) ? 4000 : 200));
const okSet = s => s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).length <= 8000 && Object.entries(s).every(([k, v]) => okPath(k) && okValue(v, k));
const okImage = (s, max) => typeof s === 'string' && s.length <= max && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);

export default {
  async fetch(request, env) {
    const url = new URL(request.url), m = url.pathname.match(/^\/api\/crews\/([a-z0-9]{24})(\/live|\/state|\/photos\/\w{1,40})?$/);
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
  all() { return Object.fromEntries(this.sql.exec('SELECT path, val FROM state').toArray().map(r => [r.path, JSON.parse(r.val)])); }
  write(set) {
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
    if (path[0] === 'live' && request.headers.get('upgrade') === 'websocket') {
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server); server.send(JSON.stringify({ all: this.all() }));
      return new Response(null, { status: 101, webSocket: client });
    }
    return json({ error: 'not found' }, 404);
  }
  // An edit goes to every phone, the sender's too, so all of them apply edits in the same order.
  webSocketMessage(ws, text) {
    let m; try { m = JSON.parse(text); } catch { return; }
    if (!okSet(m?.set)) return ws.send(JSON.stringify({ refused: m?.id ?? null }));
    this.write(m.set);
    for (const s of this.ctx.getWebSockets()) try { s.send(JSON.stringify({ set: m.set, ...(s === ws ? { id: m.id } : {}) })); } catch {}
  }
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {} }
}
