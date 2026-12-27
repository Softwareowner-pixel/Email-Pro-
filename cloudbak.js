/* Auto cloud backup (sirf Android app): din mein 1 baar, bina pop-up. Reinstall par ID + text chats wapis.
   Server par sirf encrypted data jata hai; key phone ki ANDROID_ID se banti hai. */
(function(){
  var key='';
  try{ key=String(window.AndroidNotify&&window.AndroidNotify.deviceKey&&window.AndroidNotify.deviceKey()||''); }catch(e){}
  if(!key||!window.crypto||!crypto.subtle)return;
  var L=localStorage, DAY=86400000, busy=false;
  if(!L.getItem('dc_did')){
    /* naya install: ID phone se banao, taake server na mile tab bhi same rahe */
    var AL='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',t='',h=2166136261,i,j;
    for(i=0;i<8;i++){ for(j=0;j<key.length;j++)h=Math.imul(h^(key.charCodeAt(j)+i*31),16777619); t+=AL[(h>>>11)&31]; }
    L.setItem('dc_did','MC-'+t.slice(0,4)+'-'+t.slice(4));
    L.setItem('dc_cbneed','1');
  }
  function url(id){ return String(window.HUB_URL||'').replace(/^ws/,'http')+'/backup?id='+id; }
  function sha(s){ return crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)); }
  function hex(b){ return Array.from(new Uint8Array(b)).map(function(x){return ('0'+x.toString(16)).slice(-2)}).join(''); }
  function keys(){ return Promise.all([sha('id|'+key).then(hex), sha('enc|'+key).then(function(r){ return crypto.subtle.importKey('raw',r,'AES-GCM',false,['encrypt','decrypt']); })]); }
  function db(){ return new Promise(function(ok,no){ var r=indexedDB.open('dostchat',1);
    r.onupgradeneeded=function(){ r.result.createObjectStore('kv'); }; r.onsuccess=function(){ok(r.result)}; r.onerror=no; }); }
  function readHist(d){ return new Promise(function(ok,no){ var out={}, q=d.transaction('kv').objectStore('kv').openCursor();
    q.onsuccess=function(){ var c=q.result; if(!c)return ok(out); if(String(c.key).indexOf('h:')===0)out[c.key]=c.value; c.continue(); }; q.onerror=no; }); }
  function writeHist(d,hist){ return new Promise(function(ok,no){ var tx=d.transaction('kv','readwrite'), os=tx.objectStore('kv');
    Object.keys(hist).forEach(function(k){ var q=os.get(k); q.onsuccess=function(){ var now=q.result, v=hist[k];
      if(now&&now.all&&v.all)Object.keys(now.all).forEach(function(i){ v.all[i]=now.all[i]; });
      os.put(v,k); }; });
    tx.oncomplete=ok; tx.onerror=tx.onabort=no; }); }
  function upload(){
    if(busy||L.getItem('dc_cbneed')||Date.now()-(+L.getItem('dc_cbts')||0)<DAY)return;
    busy=true;
    var ls={}, i, k;
    for(i=0;i<L.length;i++){ k=L.key(i); if(k.indexOf('dc_')===0&&!/^dc_(bk\||cb)/.test(k))ls[k]=L.getItem(k); }
    Promise.all([keys(),db().then(readHist)]).then(function(r){
      var iv=crypto.getRandomValues(new Uint8Array(12));
      var plain=new TextEncoder().encode(JSON.stringify({ls:ls,hist:r[1]}));
      return crypto.subtle.encrypt({name:'AES-GCM',iv:iv},r[0][1],plain).then(function(ct){
        return fetch(url(r[0][0]),{method:'POST',body:new Blob([iv,ct])});
      });
    }).then(function(res){ if(res.ok)L.setItem('dc_cbts',String(Date.now())); }).catch(function(){}).then(function(){ busy=false; });
  }
  function restore(){
    if(busy)return; busy=true;
    keys().then(function(k){
      return fetch(url(k[0]),{cache:'no-store'}).then(function(res){
        if(res.status===204){ L.removeItem('dc_cbneed'); return; }   /* koi backup nahi */
        if(res.status!==200)throw 0;                                  /* dobara koshish hogi */
        return res.arrayBuffer().then(function(buf){
          return crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(buf,0,12)},k[1],buf.slice(12));
        }).then(function(pt){
          var j=JSON.parse(new TextDecoder().decode(pt));
          return db().then(function(d){ return writeHist(d,j.hist); }).then(function(){
            Object.keys(j.ls).forEach(function(n){ L.setItem(n,j.ls[n]); });
            L.removeItem('dc_cbneed'); L.setItem('dc_cbts',String(Date.now()));
            location.reload();
          });
        });
      });
    }).catch(function(){}).then(function(){ busy=false; });
  }
  function tick(){ if(!window.HUB_URL)return; if(L.getItem('dc_cbneed'))restore(); else upload(); }
  setTimeout(tick,3000); setInterval(tick,60000);
  document.addEventListener('visibilitychange',tick);
})();
