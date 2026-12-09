/* Map + group gallery (v19: live sync, foran show) */
(function(){
var H1='e0e3c88750db20881c59a19adcc432b40ecc8a2b115aacb22d3897d31e9309d7',
    H2='03193e181187f7e8782cdebe8992b03c90490077ebda0fda9e8310230c96de08';
var BR=['wss://broker.hivemq.com:8884/mqtt','wss://broker.emqx.io:8084/mqtt'];
var box=null,cons=[],items={},urls={},key=null,root='',grid=null,note=null,picking=0,ready=false,waiters=[],saveT=null,flushing=false;
var enc=new TextEncoder();
function sha(s){ return crypto.subtle.digest('SHA-256',enc.encode(s)).then(function(b){ return Array.from(new Uint8Array(b)).map(function(x){return ('0'+x.toString(16)).slice(-2)}).join(''); }); }
function el(p,tag,css,txt){ var e=document.createElement(tag); e.style.cssText=css||''; if(txt)e.textContent=txt; if(p)p.appendChild(e); return e; }
var BTN='border:0;border-radius:20px;padding:10px 16px;background:#1a73e8;color:#fff;font-size:15px';
function newId(n){ return Date.now().toString(36)+(n||0).toString(36)+Math.floor(Math.random()*1296).toString(36); }
function haveMqtt(){ return typeof mqtt!=='undefined'; }
function whenReady(f){ if(ready)f(); else waiters.push(f); }

/* ---------- screen ---------- */
function closeUI(){ if(box)box.remove(); box=null; grid=null; note=null; urls={}; }
function screen(){ closeUI(); box=el(document.body,'div','position:fixed;inset:0;z-index:9990;background:#fff;color:#202124;display:flex;flex-direction:column;font:16px system-ui,sans-serif;padding-top:env(safe-area-inset-top)'); return el(box,'div','display:flex;gap:8px;padding:10px;align-items:center'); }
var SB='<svg viewBox="0 0 24 24" width="24" height="24"><path fill="#5f6368" d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/></svg>',
    SS='<svg viewBox="0 0 24 24" width="22" height="22"><path fill="#5f6368" d="M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/></svg>';
function map(){
  var h=screen(); h.style.cssText='display:flex;gap:6px;padding:8px 10px;align-items:center;background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.2);position:relative;z-index:2';
  var b=el(h,'button','border:0;background:none;padding:6px;display:flex;cursor:pointer'); b.innerHTML=SB; b.setAttribute('aria-label','Back'); b.onclick=closeUI;
  var w=el(h,'div','flex:1;min-width:0;display:flex;align-items:center;background:#f1f3f4;border-radius:24px;padding:0 6px 0 16px');
  var q=el(w,'input','flex:1;min-width:0;border:0;outline:0;background:transparent;-webkit-appearance:none;padding:11px 0;font-size:16px;color:#202124'); q.type='search'; q.placeholder='Search Google Maps'; q.autocomplete='off'; q.autocapitalize='off'; q.spellcheck=false; q.setAttribute('autocorrect','off'); q.setAttribute('data-lpignore','true'); q.setAttribute('data-1p-ignore','true'); q.setAttribute('data-bwignore','true'); q.setAttribute('data-form-type','other');
  var g=el(w,'button','border:0;background:none;padding:8px;display:flex;cursor:pointer'); g.innerHTML=SS; g.setAttribute('aria-label','Search');
  var f=el(box,'iframe','flex:1;border:0;width:100%');
  function show(t){ f.src='https://maps.google.com/maps?output=embed&hl=en&q='+encodeURIComponent(t); }
  show('Pakistan');
  function run(){ var v=q.value.trim(); if(!v)return; q.blur(); sha(v).then(function(x){ if(x===H2)gallery(v); else show(v); }); }
  q.onkeydown=function(e){ if(e.key==='Enter')run(); }; g.onclick=run;
}

/* ---------- gallery screen ---------- */
function gallery(code){
  var h=screen(); el(h,'button',BTN,'\u2715').onclick=closeUI; el(h,'b','flex:1','Group gallery');
  var inp=el(null,'input'); inp.type='file'; inp.accept='image/*'; inp.multiple=true;
  el(h,'button',BTN,'+ Photo').onclick=function(){ picking=Date.now(); inp.click(); };
  inp.onchange=function(){ picking=0; Array.from(inp.files).forEach(add); inp.value=''; };
  note=el(box,'div','padding:0 12px 8px;font-size:13px;color:#666','Connect ho raha hai\u2026');
  grid=el(box,'div','flex:1;overflow:auto;display:grid;grid-template-columns:repeat(3,1fr);gap:3px;align-content:start');
  var mine=box;
  crypto.subtle.importKey('raw',enc.encode(code),'PBKDF2',false,['deriveKey']).then(function(m){
    return crypto.subtle.deriveKey({name:'PBKDF2',salt:enc.encode('mail-gal-v1'),iterations:150000,hash:'SHA-256'},m,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }).then(function(k){ key=k; return sha('topic|'+code); }).then(function(t){
    var old=root; root='dcgal-v1/'+t.slice(0,32)+'/'; try{ dbPut('galkey',{key:key,root:root}); }catch(e){}
    if(old&&old!==root)stopSync();
    whenReady(function(){ if(box!==mine)return; Object.keys(items).forEach(draw); startSync(); status(); flushPending(); });
  });
}

/* ---------- live sync (app khuli ho tab background mein bhi chalta hai) ---------- */
function status(){ if(!note)return; var n=cons.filter(function(c){return c.connected}).length; note.textContent=n?'Online. Photo sab group walon ko dikhegi.':'Connect ho raha hai\u2026'; }
function startSync(){
  if(!key||!root||cons.length||document.hidden||!haveMqtt())return;
  BR.forEach(function(u){ try{ var c=mqtt.connect(u,{reconnectPeriod:3000,connectTimeout:8000}); cons.push(c); wire(c); }catch(e){} });
}
function stopSync(){ cons.forEach(function(c){ try{c.end(true)}catch(e){} }); cons=[]; }
function wire(c){
  var seen={};
  c.on('connect',function(){
    setTimeout(status,0); c.subscribe(root+'+',{qos:1});
    /* broker se jo photo mit gayi ho / pahunchi na ho, apni copy se dobara bhejo */
    setTimeout(function(){ if(c.connected)Object.keys(items).forEach(function(id){ if(!seen[id])send(c,id); }); },2500);
  });
  c.on('close',function(){ setTimeout(status,0); });
  c.on('message',function(t,p){
    var id=t.slice(root.length), v=p.toString(); if(!v)return; seen[id]=1;
    if(items[id]==='x'){ if(v!=='x')send(c,id); return; }
    if(items[id]===v)return;
    items[id]=v; keep(); draw(id);
  });
}
function send(c,id){ if(items[id])c.publish(root+id,items[id],{qos:1,retain:true}); }
function keep(){ clearTimeout(saveT); saveT=setTimeout(function(){ dbPut('gal',items); },300); }
function pub(id){
  var any=0; cons.forEach(function(c){ if(c.connected){ send(c,id); any=1; } });
  if(!any)tempPub(id);
}
/* sync abhi connect nahi hua to alag chhota connection kholo, publish karo, band */
function tempPub(id){
  if(!haveMqtt()||!root)return; var r=root;
  BR.forEach(function(u){
    var c,done=0; function fin(){ if(done)return; done=1; try{c.end(true)}catch(e){} }
    try{ c=mqtt.connect(u,{reconnectPeriod:0,connectTimeout:8000}); }catch(e){ return; }
    c.on('connect',function(){ if(items[id])c.publish(r+id,items[id],{qos:1,retain:true},function(){ setTimeout(fin,300); }); else fin(); });
    c.on('error',fin); setTimeout(fin,12000);
  });
}
function put(id,v){ items[id]=v; clearTimeout(saveT); dbPut('gal',items); pub(id); draw(id); }

/* ---------- photo add / draw / view ---------- */
function save(url,id){ var a=el(document.body,'a'); a.href=url; a.download='IMG_'+id+'.jpg'; a.click(); a.remove(); }
function pack(data,k,cb){
  var iv=crypto.getRandomValues(new Uint8Array(12));
  crypto.subtle.encrypt({name:'AES-GCM',iv:iv},k,enc.encode(data)).then(function(ct){
    var b=new Uint8Array(12+ct.byteLength), s2='', i; b.set(iv); b.set(new Uint8Array(ct),12);
    for(i=0;i<b.length;i++)s2+=String.fromCharCode(b[i]);
    cb(btoa(s2),data);
  }).catch(function(){ cb(null); });
}
function encImg(src,k,cb){
  var im=new Image();
  im.onerror=function(){ cb(null); };
  im.onload=function(){
    try{
      var s=Math.min(1,1280/Math.max(im.width,im.height)), cv=document.createElement('canvas');
      cv.width=Math.max(1,Math.round(im.width*s)); cv.height=Math.max(1,Math.round(im.height*s)); cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);
      var data=cv.toDataURL('image/jpeg',0.75); if(data.length>700000)data=cv.toDataURL('image/jpeg',0.5);
      pack(data,k,cb);
    }catch(e){ cb(null); }
  };
  im.src=src;
}
function add(file){
  var src=URL.createObjectURL(file);
  encImg(src,key,function(v,data){
    URL.revokeObjectURL(src); if(!v||!key)return;
    var id=newId(0); urls[id]=data; put(id,v); save(data,id);
  });
}
function draw(id){
  if(!grid||!key)return; var old=grid.querySelector('[data-g="'+id+'"]');
  if(items[id]==='x'){ if(old)old.remove(); return; }
  if(old)return;
  var im=el(null,'img','width:100%;aspect-ratio:1;object-fit:cover;background:#eee'); im.dataset.g=id;
  var next=Array.from(grid.children).filter(function(n){return n.dataset.g<id})[0]; grid.insertBefore(im,next||null);
  im.onclick=function(){ if(im.src)view(id); };
  if(urls[id]){ im.src=urls[id]; return; }
  var b=Uint8Array.from(atob(items[id]),function(ch){return ch.charCodeAt(0)});
  crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},key,b.slice(12)).then(function(pt){
    var d=new TextDecoder().decode(pt); if(d.indexOf('data:image/')!==0)throw 0; urls[id]=d; im.src=d;
  }).catch(function(){ im.remove(); });
}
function view(id){
  var o=el(box,'div','position:absolute;inset:0;background:#000;display:flex;flex-direction:column');
  el(o,'img','flex:1;min-height:0;object-fit:contain').src=urls[id];
  var r=el(o,'div','display:flex;gap:8px;justify-content:center;padding:12px');
  el(r,'button',BTN,'Wapas').onclick=function(){o.remove()};
  el(r,'button',BTN,'Phone mein save').onclick=function(){save(urls[id],id)};
  el(r,'button',BTN+';background:#d93025','Sab se delete').onclick=function(){ if(confirm('Ye photo sab ki gallery se delete karein?')){ put(id,'x'); o.remove(); } };
}
document.addEventListener('visibilitychange',function(){
  if(document.hidden){ clearTimeout(saveT); if(ready)dbPut('gal',items); if(Date.now()-picking>120000)closeUI(); stopSync(); }
  else startSync();
});

/* ---------- chat ki image -> phone + group gallery (foran) ---------- */
function toast(t){ var d=el(document.body,'div','position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:99999;background:#323232;color:#fff;padding:10px 16px;border-radius:8px;font:14px system-ui,sans-serif;max-width:80%;text-align:center',t); setTimeout(function(){d.remove()},2000); }
function flushPending(){
  if(!key||flushing)return; flushing=true;
  dbGet('galpend',function(list){
    flushing=false; if(!list||!list.length)return;
    dbPut('galpend',[]);
    list.forEach(function(src,n){ encImg(src,key,function(v,data){ if(!v)return; var id=newId(n); urls[id]=data; put(id,v); }); });
  });
}
window.vaultSaveImg=function(src){
  var id=newId(0);
  save(src,id);                                   /* phone gallery/downloads */
  whenReady(function(){
    if(!key){   /* key abhi nahi bani: queue, gallery khulte hi apne aap add ho jayegi */
      dbGet('galpend',function(l){ l=l||[]; l.push(src); dbPut('galpend',l); });
      toast('Saved \u2713'); return;
    }
    encImg(src,key,function(v,data){
      if(!v){ toast('Save nahi hui'); return; }
      urls[id]=data; put(id,v); toast('Saved \u2713');
    });
  });
};
window.vaultGate=function(v,other,opened){ sha(v).then(function(x){ if(x===H1)opened(); else other(); }); };
window.vaultMap=map;

/* ---------- start: purani photos + key load, phir live sync ---------- */
dbGet('gal',function(o){
  items=o||{};
  dbGet('galkey',function(g){
    if(g&&g.key&&g.root){ key=g.key; root=g.root; }
    ready=true; var w=waiters; waiters=[]; w.forEach(function(f){ try{f();}catch(e){} });
    flushPending(); startSync();
  });
});
})();
