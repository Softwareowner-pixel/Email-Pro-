/* mail-fcm: Cloudflare Worker - APK ko FCM se push bhejta hai
   KV binding: TOKENS   |   Secret: FCM_SA (service account JSON, poora text) */
const CORS = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST,GET,OPTIONS','Access-Control-Allow-Headers':'*'};
const J = (o, s = 200) => new Response(JSON.stringify(o), {status: s, headers: {...CORS, 'Content-Type': 'application/json'}});
const norm = s => String(s || '').trim().toLowerCase();
const b64u = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const b64s = s => b64u(new TextEncoder().encode(s));
let cache = {t: '', exp: 0};

async function accessToken(env) {
  if (cache.t && Date.now() < cache.exp) return cache.t;
  const sa = JSON.parse(env.FCM_SA);
  const now = Math.floor(Date.now() / 1000);
  const head = b64s(JSON.stringify({alg:'RS256', typ:'JWT'}));
  const claim = b64s(JSON.stringify({iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600}));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, {name:'RSASSA-PKCS1-v1_5', hash:'SHA-256'}, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + claim));
  const r = await fetch('https://oauth2.googleapis.com/token', {method:'POST',
    headers: {'Content-Type':'application/x-www-form-urlencoded'},
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + b64u(new Uint8Array(sig))});
  const j = await r.json();
  if (!j.access_token) throw new Error('oauth: ' + JSON.stringify(j).slice(0, 200));
  cache = {t: j.access_token, exp: Date.now() + (j.expires_in - 120) * 1000};
  return cache.t;
}

async function sendOne(env, at, token, title, body, room, id, ack) {
  const sa = JSON.parse(env.FCM_SA);
  const r = await fetch('https://fcm.googleapis.com/v1/projects/' + sa.project_id + '/messages:send', {
    method: 'POST',
    headers: {'Authorization': 'Bearer ' + at, 'Content-Type': 'application/json'},
    body: JSON.stringify({message: {token, data: {title, body, room: String(room), id: String(id || ''), ack: String(ack || '')}, android: {priority: 'HIGH', ttl: '2419200s'}}})
  });
  return {status: r.status, text: r.ok ? '' : await r.text()};
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: CORS});
    const url = new URL(req.url);
    if (req.method !== 'POST') return J({ok: true, service: 'mail-fcm'});
    let b = {};
    try { b = JSON.parse(await req.text()); } catch (e) { return J({error: 'bad json'}, 400); }
    const room = norm(b.room);

    if (url.pathname === '/sub') {
      const name = norm(b.name), token = String(b.token || '');
      if (!room || !name || token.length < 50) return J({error: 'missing'}, 400);
      const key = room + '|' + name + '|' + token;
      if (key.length > 500) return J({error: 'too long'}, 400);
      const old = await env.TOKENS.get(key);
      if (!old || Date.now() - Number(old) > 7 * 86400e3)   // KV writes bachane ke liye hafte mein ek baar
        await env.TOKENS.put(key, String(Date.now()), {expirationTtl: 60 * 86400});
      return J({ok: true});
    }

    if (url.pathname === '/ack') {   // APK ko message mil gaya -> sender ke liye double tick
      const id = String(b.id || '');
      if (!room || !id) return J({error: 'missing'}, 400);
      await env.TOKENS.put('ack|' + room + '|' + id, String(Date.now()), {expirationTtl: 30 * 86400});
      return J({ok: true});
    }

    if (url.pathname === '/acks') {   // sender poll karta hai: in ids mein se kin ko message mil gaya
      const ids = (Array.isArray(b.ids) ? b.ids : []).slice(0, 20).map(String);
      const done = [];
      await Promise.all(ids.map(async i => { if (await env.TOKENS.get('ack|' + room + '|' + i)) done.push(i); }));
      return J({done});
    }

    if (url.pathname === '/notify') {
      const to = norm(b.to);
      if (!room || !to) return J({error: 'missing'}, 400);
      const prefix = room + '|' + to + '|';
      const keys = []; let cursor;
      do {
        const l = await env.TOKENS.list({prefix, cursor});
        l.keys.forEach(k => keys.push(k.name));
        cursor = l.list_complete ? undefined : l.cursor;
      } while (cursor);
      if (!keys.length) return J({ok: true, sent: 0});
      let at;
      try { at = await accessToken(env); } catch (e) { return J({error: String(e.message || e)}, 500); }
      const title = b.title || 'Mail', body = b.body || 'New email';
      let sent = 0, failed = 0, err = '';
      await Promise.all(keys.map(async k => {
        const token = k.slice(prefix.length);
        const r = await sendOne(env, at, token, title, body, room, b.id, url.origin + '/ack');
        if (r.status === 200) sent++;
        else {
          failed++; err = r.text.slice(0, 150);
          if (r.status === 404 || r.text.includes('UNREGISTERED')) await env.TOKENS.delete(k);
        }
      }));
      return J({ok: true, sent, failed, err});
    }
    return J({error: 'not found'}, 404);
  }
};
