/* mail-hub: apna chhota "broker" (Cloudflare Worker + Durable Object).
   - WebSocket /ws : live messages (subscribe / publish / retained)
   - POST /pub     : HTTP se foran bhejna (WebSocket abhi connect na ho tab bhi)
   - jo dost offline ho uske QoS1 messages 30 din tak save rehte hain, wapas aate hi mil jate hain */

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': '*' };
const MAX_PAYLOAD = 900000, MAX_TOPIC = 300, MAX_FILTERS = 400;
const INBOX_TTL = 30 * 86400000, RET_TTL = 30 * 86400000, INBOX_CAP = 1500, BATCH = 400;

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (u.pathname === '/') return new Response('mail-hub ok', { headers: CORS });
    if (u.pathname === '/speed') return new Response(crypto.getRandomValues(new Uint8Array(60000)), { headers: { ...CORS, 'content-type': 'application/octet-stream', 'cache-control': 'no-store' } });
    if (u.pathname === '/turn') {   /* call ke liye Cloudflare TURN (secrets: TURN_KEY_ID, TURN_KEY_TOKEN). Na hon to khali jawab, app purane server se kaam chalati hai */
      const J = { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' };
      if (!env.TURN_KEY_ID || !env.TURN_KEY_TOKEN) return new Response('{"iceServers":[]}', { headers: J });
      try {
        const r = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + env.TURN_KEY_ID + '/credentials/generate', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + env.TURN_KEY_TOKEN, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ttl: 86400 })
        });
        const j = await r.json();
        const ice = Array.isArray(j.iceServers) ? j.iceServers : (j.iceServers ? [j.iceServers] : []);
        return new Response(JSON.stringify({ iceServers: ice }), { headers: J });
      } catch (e) { return new Response('{"iceServers":[]}', { headers: J }); }
    }
    const stub = env.HUB.get(env.HUB.idFromName('main'));
    return stub.fetch(req);
  }
};

function match(f, t) {
  const a = f.split('/'), b = t.split('/');
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '#') return true;
    if (i >= b.length) return false;
    if (a[i] !== '+' && a[i] !== b[i]) return false;
  }
  return a.length === b.length;
}

export class Hub {
  constructor(ctx, env) {
    this.ctx = ctx; this.sql = ctx.storage.sql;
    this.socks = new Map();   /* clientId -> {id, ws, ok, more} */
    this.subs = new Map();    /* clientId -> Set(filter) (disk par bhi, taake offline dost ke liye queue ban sake) */
    this.inN = 0;
    const q = (s, ...a) => this.sql.exec(s, ...a);
    q('CREATE TABLE IF NOT EXISTS ret(topic TEXT PRIMARY KEY, p TEXT, ts INTEGER)');
    q('CREATE TABLE IF NOT EXISTS subs(client TEXT, f TEXT, PRIMARY KEY(client, f))');
    q('CREATE TABLE IF NOT EXISTS inbox(seq INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT, topic TEXT, p TEXT, ts INTEGER)');
    q('CREATE INDEX IF NOT EXISTS inbox_c ON inbox(client, seq)');
    for (const r of q('SELECT client, f FROM subs').toArray()) {
      if (!this.subs.has(r.client)) this.subs.set(r.client, new Set());
      this.subs.get(r.client).add(r.f);
    }
    q('CREATE TABLE IF NOT EXISTS sched(sid TEXT PRIMARY KEY, topic TEXT, p TEXT, r TEXT, at INTEGER)');
    this.arm();
  }

  /* alarm agle scheduled message par (ya roz ki safai ke liye) */
  arm() {
    const a = this.sql.exec('SELECT MIN(at) AS a FROM sched').toArray()[0].a, day = Date.now() + 86400000;
    return this.ctx.storage.setAlarm(a == null ? day : Math.min(a, day));
  }

  async alarm() {
    const n = Date.now();
    for (const s of this.sql.exec('SELECT sid, topic, p, r FROM sched WHERE at <= ? ORDER BY at', n).toArray()) {
      if (s.r) this.publish(s.r, s.p, 1, 1);
      this.publish(s.topic, s.p, 1, 0);
      this.sql.exec('DELETE FROM sched WHERE sid = ?', s.sid);
    }
    this.sql.exec('DELETE FROM inbox WHERE ts < ?', n - INBOX_TTL);
    this.sql.exec('DELETE FROM ret WHERE ts < ?', n - RET_TTL);
    await this.arm();
  }

  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === '/pub' && req.method === 'POST') {
      let d; try { d = JSON.parse(await req.text()); } catch (e) { return new Response('bad json', { status: 400, headers: CORS }); }
      if (!this.okPub(d)) return new Response('bad', { status: 400, headers: CORS });
      this.publish(d.x, d.p == null ? '' : String(d.p), d.q ? 1 : 0, d.r ? 1 : 0);
      return new Response('{"ok":1}', { headers: { ...CORS, 'content-type': 'application/json' } });
    }
    /* scheduled message: app band ho tab bhi hub waqt par bhej deta hai */
    if (u.pathname === '/sched' && req.method === 'POST') {
      let d; try { d = JSON.parse(await req.text()); } catch (e) { return new Response('bad json', { status: 400, headers: CORS }); }
      const sid = String(d.sid || '');
      if (!/^[a-z0-9]{6,40}$/.test(sid)) return new Response('bad', { status: 400, headers: CORS });
      if (d.del) this.sql.exec('DELETE FROM sched WHERE sid = ?', sid);
      else {
        const at = +d.at;
        if (!this.okPub(d) || !(at > 0 && at < Date.now() + 366 * 86400000) || (d.rx && !this.okPub({ x: d.rx }))) return new Response('bad', { status: 400, headers: CORS });
        this.sql.exec('INSERT OR REPLACE INTO sched(sid, topic, p, r, at) VALUES(?, ?, ?, ?, ?)', sid, d.x, String(d.p), d.rx || '', at);
      }
      await this.arm();
      return new Response('{"ok":1}', { headers: { ...CORS, 'content-type': 'application/json' } });
    }
    /* HTTP backup: jahan WebSocket band ho wahan app yahan se message mangwati hai */
    if (u.pathname === '/poll' && req.method === 'POST') {
      let d; try { d = JSON.parse(await req.text()); } catch (e) { return new Response('bad json', { status: 400, headers: CORS }); }
      return new Response(JSON.stringify(this.poll(d || {})), { headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });
    }
    /* encrypted auto backup: 900KB ke tukron mein */
    if (u.pathname === '/backup') {
      const id = u.searchParams.get('id') || '';
      if (!/^[0-9a-f]{64}$/.test(id)) return new Response('bad', { status: 400, headers: CORS });
      this.sql.exec('CREATE TABLE IF NOT EXISTS bak(id TEXT, n INTEGER, p BLOB, PRIMARY KEY(id, n))');
      if (req.method === 'POST') {
        const b = new Uint8Array(await req.arrayBuffer());
        if (b.length < 13 || b.length > 20e6) return new Response('size', { status: 413, headers: CORS });
        this.ctx.storage.transactionSync(() => {
          this.sql.exec('DELETE FROM bak WHERE id = ?', id);
          for (let i = 0, n = 0; i < b.length; i += 900000, n++) this.sql.exec('INSERT INTO bak(id, n, p) VALUES(?, ?, ?)', id, n, b.slice(i, i + 900000).buffer);
        });
        return new Response('ok', { headers: CORS });
      }
      const rows = this.sql.exec('SELECT p FROM bak WHERE id = ? ORDER BY n', id).toArray();
      if (!rows.length) return new Response(null, { status: 204, headers: CORS });
      return new Response(new Blob(rows.map(r => r.p)), { headers: { ...CORS, 'cache-control': 'no-store' } });
    }
    if (u.pathname === '/beat') {   /* phone zinda hai: sirf yaad-dasht mein, 2 minute */
      const id = u.searchParams.get('id') || '';
      if (!/^ping-[a-z0-9]{8,40}$/.test(id)) return new Response('bad', { status: 400, headers: CORS });
      if (!this.beats) this.beats = new Map();
      for (const [k, t] of this.beats) if (Date.now() - t > 120000) this.beats.delete(k);
      if (req.method === 'POST') this.beats.set(id, Date.now());
      return new Response(this.beats.has(id) ? '1' : '0', { headers: { ...CORS, 'cache-control': 'no-store' } });
    }
    if (u.pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket chahiye', { status: 426, headers: CORS });
      const pair = new WebSocketPair(), cl = pair[0], sv = pair[1];
      sv.accept();
      const id = (u.searchParams.get('id') || '').slice(0, 80) || ('anon_' + Math.random().toString(36).slice(2));
      const meta = { id, ws: sv, ok: false, more: false };
      sv.addEventListener('message', e => { try { this.onMsg(meta, e.data); } catch (err) {} });
      sv.addEventListener('close', () => this.drop(meta));
      sv.addEventListener('error', () => this.drop(meta));
      return new Response(null, { status: 101, webSocket: cl });
    }
    return new Response('not found', { status: 404, headers: CORS });
  }

  poll(d) {
    const id = String(d.id || '').slice(0, 80), now = Date.now(), out = [];
    if (!id) return { m: out, now };
    this.socks.delete(id);   /* purana mara hua socket: ab messages inbox mein save hon */
    if (+d.ak) this.sql.exec('DELETE FROM inbox WHERE client = ? AND seq <= ?', id, +d.ak);
    let set = this.subs.get(id); if (!set) { set = new Set(); this.subs.set(id, set); }
    const meta = { ws: { send: s => out.push(JSON.parse(s)) } };
    (Array.isArray(d.f) ? d.f : []).slice(0, MAX_FILTERS).forEach(f => {
      if (typeof f !== 'string' || !f || f.length > MAX_TOPIC) return;
      if (!set.has(f)) { set.add(f); this.sql.exec('INSERT OR IGNORE INTO subs(client, f) VALUES(?, ?)', id, f); }
      this.sendRetained(meta, f, +d.s || 0);
    });
    const rows = this.sql.exec('SELECT seq, topic, p FROM inbox WHERE client = ? ORDER BY seq LIMIT 20', id).toArray();
    for (const r of rows) out.push({ t: 'm', k: r.topic, p: r.p, s: r.seq });
    return { m: out, now };
  }

  okPub(d) {
    return d && typeof d.x === 'string' && d.x.length > 0 && d.x.length <= MAX_TOPIC && d.x.indexOf('dostchat-v1/') === 0
      && (d.p == null || String(d.p).length <= MAX_PAYLOAD);
  }

  drop(meta) { if (this.socks.get(meta.id) === meta) this.socks.delete(meta.id); }
  send(meta, o) { try { meta.ws.send(JSON.stringify(o)); } catch (e) {} }

  onMsg(meta, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_PAYLOAD + 2000) return;
    const d = JSON.parse(raw);
    if (d.t === 'ping') return this.send(meta, { t: 'pong' });
    if (d.t === 'hello') {
      const old = this.socks.get(meta.id);
      if (old && old !== meta) { try { old.ws.close(1000, 'takeover'); } catch (e) {} }
      this.socks.set(meta.id, meta); meta.ok = true;
      this.send(meta, { t: 'ok', now: Date.now() });
      this.flushInbox(meta);
      return;
    }
    if (!meta.ok) return;
    if (d.t === 'sub' && Array.isArray(d.f)) {
      let set = this.subs.get(meta.id); if (!set) { set = new Set(); this.subs.set(meta.id, set); }
      const since = +d.s || 0;
      d.f.slice(0, MAX_FILTERS).forEach(f => {
        if (typeof f !== 'string' || !f || f.length > MAX_TOPIC) return;
        if (!set.has(f)) { set.add(f); this.sql.exec('INSERT OR IGNORE INTO subs(client, f) VALUES(?, ?)', meta.id, f); }
        this.sendRetained(meta, f, since);
      });
      return;
    }
    if (d.t === 'p') {
      if (!this.okPub(d)) return;
      this.publish(d.x, d.p == null ? '' : String(d.p), d.q ? 1 : 0, d.r ? 1 : 0);
      if (d.k) this.send(meta, { t: 'a', k: d.k });
      return;
    }
    if (d.t === 'ak') {
      this.sql.exec('DELETE FROM inbox WHERE client = ? AND seq <= ?', meta.id, +d.s || 0);
      if (meta.more) { meta.more = false; this.flushInbox(meta); }
    }
  }

  sendRetained(meta, f, since) {
    const pre = f.split(/[+#]/)[0];
    const rows = this.sql.exec('SELECT topic, p, ts FROM ret WHERE substr(topic, 1, ?) = ? AND ts > ?', pre.length, pre, since).toArray();
    for (const r of rows) if (match(f, r.topic)) this.send(meta, { t: 'm', k: r.topic, p: r.p, r: 1, ts: r.ts });
  }

  flushInbox(meta) {
    this.sql.exec('DELETE FROM inbox WHERE ts < ?', Date.now() - INBOX_TTL);
    const rows = this.sql.exec('SELECT seq, topic, p FROM inbox WHERE client = ? ORDER BY seq LIMIT ?', meta.id, BATCH).toArray();
    for (const r of rows) this.send(meta, { t: 'm', k: r.topic, p: r.p, s: r.seq });
    meta.more = rows.length === BATCH;
  }

  publish(topic, p, q, r) {
    const now = Date.now();
    if (r) {
      if (p === '') this.sql.exec('DELETE FROM ret WHERE topic = ?', topic);
      else this.sql.exec('INSERT OR REPLACE INTO ret(topic, p, ts) VALUES(?, ?, ?)', topic, p, now);
    }
    if (r && p === '') return;   /* retained saaf karne ka ishara kisi ko bhejna nahi */
    const live = JSON.stringify({ t: 'm', k: topic, p, ts: now });
    for (const [cid, fs] of this.subs) {
      let hit = false;
      for (const f of fs) { if (match(f, topic)) { hit = true; break; } }
      if (!hit) continue;
      const m = this.socks.get(cid);
      /* message/media pehle save, phir bhejo: dost ka net aadha mara ho to bhi gum na ho (ack aane par delete) */
      const keep = q && !r && /\/(msg|vc)$/.test(topic);
      let seq = 0;
      if (q && !r && (keep || !(m && m.ok))) {
        seq = this.sql.exec('INSERT INTO inbox(client, topic, p, ts) VALUES(?, ?, ?, ?) RETURNING seq', cid, topic, p, now).one().seq;
        if (++this.inN % 100 === 0) this.sql.exec('DELETE FROM inbox WHERE client = ? AND seq NOT IN (SELECT seq FROM inbox WHERE client = ? ORDER BY seq DESC LIMIT ?)', cid, cid, INBOX_CAP);
      }
      if (m && m.ok && !(keep && m.more)) { try { m.ws.send(keep ? JSON.stringify({ t: 'm', k: topic, p, ts: now, s: seq }) : live); } catch (e) {} }
    }
  }
}
