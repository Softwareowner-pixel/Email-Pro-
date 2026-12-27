/* Mail - auto update service worker (network-first) */
var CACHE='mail-v101';
var CORE=['./','index.html','vault.js','game.js','extra.js','cloudbak.js','netpill.js','manifest.json','icon-192.png'];
var MORE=['game.html','games.html','xo.html','fw.html','vs.html','iq.html','lafz.html','ekline.html'];

self.addEventListener('install',function(e){
  self.skipWaiting();
  /* sirf zaroori files download; games pehli baar kholne par. Net fail ho to purani copy rakh lo */
  e.waitUntil(caches.open(CACHE).then(function(c){
    function old(f){ return caches.match(f).then(function(m){ if(m)return c.put(f,m); }); }
    return Promise.all(CORE.map(function(f){
      return fetch(new Request(f,{cache:'no-cache'})).then(function(res){ if(res&&res.ok)return c.put(f,res); return old(f); }).catch(function(){ return old(f); });
    }).concat(MORE.map(old)).concat([old('https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js')]));
  }));
});

self.addEventListener('activate',function(e){
  e.waitUntil(
    caches.keys().then(function(ks){return Promise.all(ks.filter(function(k){return k!==CACHE}).map(function(k){return caches.delete(k)}));})
    .then(function(){return self.clients.claim();})
  );
});

/* Pehle CACHE se foran kholo (net ka intezar nahi), phir 8 second baad chupke se naya version check karo.
   Naya index.html GitHub par daalne ke baad wo app agli se agli baar kholne par dikhega. */
self.addEventListener('fetch',function(e){
  var r=e.request, u=r.url;
  if(r.method!=='GET'||u.indexOf('nettest=')>-1)return;
  var own=u.indexOf(self.location.origin)===0, cdn=u.indexOf('https://cdn.jsdelivr.net/npm/mqtt@')===0;
  if(!own&&!cdn)return;
  var key=own?u.split('?')[0]:u;
  var job=caches.open(CACHE).then(function(c){
    return c.match(key).then(function(m){
      function get(){ return fetch(r,own?{cache:'no-cache'}:undefined).then(function(res){
        if(res&&(res.ok||res.type==='opaque'))return c.put(key,res.clone()).then(function(){ return res; });
        return res; }); }
      if(!m)return {res:get()};
      var later=cdn?null:new Promise(function(ok){ setTimeout(ok,8000); }).then(get).catch(function(){});
      return {res:m,later:later};
    });
  });
  e.respondWith(job.then(function(x){ return x.res; }));
  e.waitUntil(job.then(function(x){ return x.later; }).catch(function(){}));
});

/* ---------- BAND APP PAR PUSH (Cloudflare Worker se aata hai) ---------- */
/* Ye handler na ho to push aati to ha lekin notification dikhti nahi */
self.addEventListener('push',function(e){
  var title='Mail', body='New email', data={};
  try{
    if(e.data){
      var t=e.data.text();
      try{ data=JSON.parse(t)||{}; }catch(_){ if(t)body=t; }
      if(data.title)title=data.title;
      if(data.body||data.text||data.msg)body=data.body||data.text||data.msg;
    }
  }catch(_){}
  e.waitUntil(self.registration.showNotification(title,{
    body:body,
    tag:'dc-push',
    renotify:true,
    icon:'icon-192.png',
    badge:'icon-192.png',
    vibrate:[120,60,120],
    data:data
  }));
});

/* push subscription expire ho jaye to app khulne par pushRegister() dobara bana dega */
self.addEventListener('pushsubscriptionchange',function(e){
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(function(cs){
    cs.forEach(function(c){ try{c.postMessage({type:'resub'});}catch(_){} });
  }));
});

self.addEventListener('notificationclick',function(e){
  e.notification.close();
  var id=(e.notification.data&&e.notification.data.id)||'';
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(function(cs){
    if(cs.length){ if(id){ try{cs[0].postMessage({type:'open',id:id});}catch(_){} } return cs[0].focus(); }
    return self.clients.openWindow(id?'./?c='+id:'./');
  }));
});
