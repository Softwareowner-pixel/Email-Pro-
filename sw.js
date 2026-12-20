/* Mail - auto update service worker (network-first) */
var CACHE='mail-v57';
var FILES=['./','index.html','vault.js','game.js','extra.js','game.html','games.html','xo.html','fw.html','vs.html','iq.html','lafz.html','ekline.html','manifest.json','icon-192.png'];

self.addEventListener('install',function(e){
  self.skipWaiting();
  /* taza file lo (browser ki purani copy nahi) */
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all(FILES.map(function(f){
      return fetch(new Request(f,{cache:'reload'})).then(function(res){ if(res&&res.ok)return c.put(f,res); }).catch(function(){});
    }));
  }));
});

self.addEventListener('activate',function(e){
  e.waitUntil(
    caches.keys().then(function(ks){return Promise.all(ks.filter(function(k){return k!==CACHE}).map(function(k){return caches.delete(k)}));})
    .then(function(){return self.clients.claim();})
  );
});

/* Pehle NAYA file lo (net se); net na ho ya 3 second se zyada slow ho to cache se kholo.
   Is se GitHub par naya index.html daalte hi app agli baar khulte hi update ho jati hai.
   mqtt library cache se (wo kabhi badalti nahi). */
self.addEventListener('fetch',function(e){
  var r=e.request, u=r.url;
  if(r.method!=='GET')return;
  var own=u.indexOf(self.location.origin)===0, cdn=u.indexOf('https://cdn.jsdelivr.net/npm/mqtt@')===0;
  if(!own&&!cdn)return;
  e.respondWith(caches.open(CACHE).then(function(c){
    var net=fetch(r,own?{cache:'no-store'}:undefined).then(function(res){ if(res&&(res.ok||res.type==='opaque'))c.put(r,res.clone()); return res; });
    if(cdn)return c.match(r).then(function(m){ return m||net; });
    var late=new Promise(function(ok){ setTimeout(function(){ ok(null); },3000); });
    return Promise.race([net.catch(function(){ return null; }),late]).then(function(res){
      if(res)return res;
      return c.match(r).then(function(m){
        return m||net.catch(function(){ return c.match('index.html'); });
      });
    });
  }));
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
