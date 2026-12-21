/* Map + group gallery (v19: live sync, foran show) */
(function(){
var H1='e0e3c88750db20881c59a19adcc432b40ecc8a2b115aacb22d3897d31e9309d7',
    H2='03193e181187f7e8782cdebe8992b03c90490077ebda0fda9e8310230c96de08';
var BR=['wss://broker.hivemq.com:8884/mqtt','wss://broker.emqx.io:8084/mqtt'];
var box=null,cons=[],items={},urls={},key=null,root='',grid=null,note=null,picking=0,ready=false,waiters=[],saveT=null,flushing=false;
var cells={},bad={},tab='p',tabP=null,tabV=null,vparts={},vinfo={},vbusy={},vq=[],vrun=0,layT=null,vsaveT=null;
var VMAX=60,VCAP=4e6,SZ=150000;
var TAB='border:0;border-radius:18px;padding:7px 14px;font-size:14px;background:#e8eaed;color:#202124',TON=';background:#1a73e8;color:#fff';
var enc=new TextEncoder();
function sha(s){ return crypto.subtle.digest('SHA-256',enc.encode(s)).then(function(b){ return Array.from(new Uint8Array(b)).map(function(x){return ('0'+x.toString(16)).slice(-2)}).join(''); }); }
function el(p,tag,css,txt){ var e=document.createElement(tag); e.style.cssText=css||''; if(txt)e.textContent=txt; if(p)p.appendChild(e); return e; }
var BTN='border:0;border-radius:20px;padding:10px 16px;background:#1a73e8;color:#fff;font-size:15px';
function newId(n,t){ t=+t; if(!(t>1e12&&t<=Date.now()+60000))t=Date.now(); return t.toString(36)+(n||0).toString(36)+Math.floor(Math.random()*1296).toString(36); }
function tsOf(id){ var t=parseInt(String(id).slice(0,8),36); return isNaN(t)?0:t; }
function kindOf(id){ return /V$/.test(id)?'v':'p'; }
function haveMqtt(){ return typeof mqtt!=='undefined'; }
function whenReady(f){ if(ready)f(); else waiters.push(f); }

/* ---------- screen ---------- */
function closeUI(){ Object.keys(urls).forEach(function(k){ if(String(urls[k]).indexOf('blob:')===0){ try{URL.revokeObjectURL(urls[k])}catch(e){} } }); if(box)box.remove(); box=null; grid=null; note=null; tabP=null; tabV=null; urls={}; cells={}; bad={}; vbusy={}; clearTimeout(layT); }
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
  tab='p';
  var inp=el(null,'input'); inp.type='file'; inp.accept='image/*'; inp.multiple=true;
  var vin=el(null,'input'); vin.type='file'; vin.accept='video/*'; vin.multiple=true;
  el(h,'button',BTN+';padding:8px 12px','+ Photo').onclick=function(){ picking=Date.now(); inp.click(); };
  el(h,'button',BTN+';padding:8px 12px','+ Video').onclick=function(){ picking=Date.now(); vin.click(); };
  inp.onchange=function(){ picking=0; var fl=Array.from(inp.files); inp.value=''; tab='p'; fl.forEach(function(f){ add(f); }); layoutSoon(); };
  vin.onchange=function(){ picking=0; var fl=Array.from(vin.files); vin.value=''; tab='v'; fl.forEach(function(f){ addVideo(f); }); layoutSoon(); };
  note=el(box,'div','padding:0 12px 8px;font-size:13px;color:#666','Connect ho raha hai\u2026');
  var tb=el(box,'div','display:flex;gap:8px;padding:0 12px 8px');
  tabP=el(tb,'button',TAB+TON,'\uD83D\uDCF7 Photos'); tabV=el(tb,'button',TAB,'\uD83C\uDFAC Videos');
  tabP.onclick=function(){ tab='p'; layout(); }; tabV.onclick=function(){ tab='v'; layout(); };
  grid=el(box,'div','flex:1;overflow:auto;display:grid;grid-template-columns:repeat(3,1fr);gap:3px;align-content:start');
  var mine=box;
  crypto.subtle.importKey('raw',enc.encode(code),'PBKDF2',false,['deriveKey']).then(function(m){
    return crypto.subtle.deriveKey({name:'PBKDF2',salt:enc.encode('mail-gal-v1'),iterations:150000,hash:'SHA-256'},m,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }).then(function(k){ key=k; return sha('topic|'+code); }).then(function(t){
    var old=root; root='dcgal-v1/'+t.slice(0,32)+'/'; try{ dbPut('galkey',{key:key,root:root}); }catch(e){}
    if(old&&old!==root)stopSync();
    whenReady(function(){ if(box!==mine)return; layout(); startSync(); status(); flushPending(); });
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
    setTimeout(status,0); c.subscribe(root+'+',{qos:1}); c.subscribe(root+'+/+',{qos:1});
    /* broker se jo photo/video mit gayi ho / pahunchi na ho, apni copy se dobara bhejo */
    setTimeout(function(){ if(!c.connected)return; Object.keys(items).forEach(function(id){ if(!seen[id])send(c,id); else if(items[id]!=='x'&&vparts[id])send(c,id,seen); }); },2500);
  });
  c.on('close',function(){ setTimeout(status,0); });
  c.on('message',function(t,p){
    var rest=t.slice(root.length), v=p.toString(); if(!v)return;
    var sl=rest.indexOf('/');
    if(sl>0){ seen[rest]=1; gotPart(rest.slice(0,sl),+rest.slice(sl+1),v); return; }   /* video ka tukra */
    var id=rest; seen[id]=1;
    if(items[id]==='x'){ if(v!=='x')send(c,id); return; }
    if(items[id]===v)return;
    items[id]=v; keep(); layoutSoon();
    if(v==='x'&&vparts[id]){ delete vparts[id]; vkeep(); }
  });
}
/* header + (video ke) tukre ek ek karke bhejo */
function listFor(id,seen){
  var l=[]; if(!items[id])return l;
  if(!seen)l.push([root+id,items[id]]);
  if(items[id]!=='x'&&vparts[id]){ Object.keys(vparts[id]).forEach(function(i){ if(typeof vparts[id][i]==='string'&&!(seen&&seen[id+'/'+i]))l.push([root+id+'/'+i,vparts[id][i]]); }); }
  return l;
}
function sendList(c,list,done){
  var i=0;
  (function next(){
    if(i>=list.length||!c.connected){ if(done)done(); return; }
    var it=list[i++], fired=0;
    function go(){ if(fired)return; fired=1; setTimeout(next,10); }
    try{ c.publish(it[0],it[1],{qos:1,retain:true},go); }catch(e){ go(); }
    setTimeout(go,2500);
  })();
}
function send(c,id,seen){ sendList(c,listFor(id,seen)); }
function keep(){ clearTimeout(saveT); saveT=setTimeout(function(){ dbPut('gal',items); },300); }
function vkeep(){ clearTimeout(vsaveT); vsaveT=setTimeout(function(){ dbPut('galv',vparts); },600); }
function pub(id){
  var any=0; cons.forEach(function(c){ if(c.connected){ send(c,id); any=1; } });
  if(!any)tempPub(id);
}
/* sync abhi connect nahi hua to alag chhota connection kholo, publish karo, band */
function tempPub(id){
  if(!haveMqtt()||!root)return;
  BR.forEach(function(u){
    var c,done=0; function fin(){ if(done)return; done=1; try{c.end(true)}catch(e){} }
    try{ c=mqtt.connect(u,{reconnectPeriod:0,connectTimeout:8000}); }catch(e){ return; }
    c.on('connect',function(){ var l=listFor(id); if(!l.length)return fin(); sendList(c,l,function(){ setTimeout(fin,300); }); });
    c.on('error',fin); setTimeout(fin,60000);
  });
}
function put(id,v){ items[id]=v; clearTimeout(saveT); dbPut('gal',items); pub(id); layoutSoon(); }
function gotPart(id,i,v){
  if(items[id]==='x'||!(i>=0))return;
  var a=vparts[id]||(vparts[id]={}); if(a[i]===v)return; a[i]=v; vkeep();
  if(cells[id])loadVid(id);
}
function del(id){
  var ks=vparts[id]?Object.keys(vparts[id]):[], n=Math.max(vinfo[id]?(vinfo[id].n|0):0,ks.length), i;
  delete vparts[id]; vkeep();
  if(String(urls[id]).indexOf('blob:')===0){ try{URL.revokeObjectURL(urls[id])}catch(e){} }
  delete urls[id]; delete cells[id];
  cons.forEach(function(c){ if(c.connected)for(i=0;i<n;i++)c.publish(root+id+'/'+i,'',{qos:1,retain:true}); });   /* broker se video ke tukre saaf */
  put(id,'x');
}

/* ---------- photo add / draw / view ---------- */
function stamp(id){ var d=new Date(tsOf(id)), p=function(x){return ('0'+x).slice(-2)}; return d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+'_'+p(d.getHours())+p(d.getMinutes())+p(d.getSeconds()); }
function save(url,id){   /* file ka naam asli waqt se: phone mein bhi naya sab se upar */
  var vd=kindOf(id)==='v', ext=vd?((vinfo[id]&&/mp4/.test(vinfo[id].m))?'mp4':'webm'):'jpg';
  var name=(vd?'VID_':'IMG_')+stamp(id)+'_'+String(id).slice(-3)+'.'+ext;
   if(window.AndroidNotify&&typeof AndroidNotify.saveFile==='function'){   /* APK: WebView khud download nahi karta */
     fetch(url).then(function(r){ return r.blob(); }).then(function(b){
       var fr=new FileReader(); fr.onload=function(){ var s=String(fr.result); if(!AndroidNotify.saveFile(s.slice(s.indexOf(',')+1),name,b.type||(vd?'video/'+ext:'image/jpeg')))toast('Phone mein save nahi hui'); }; fr.readAsDataURL(b);
     }).catch(function(){ toast('Phone mein save nahi hui'); });
     return;
   }
   var a=el(document.body,'a'); a.href=url; a.download=(vd?'VID_':'IMG_')+stamp(id)+'_'+String(id).slice(-3)+'.'+ext; a.click(); a.remove();
}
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
  var src=URL.createObjectURL(file), t=file.lastModified;   /* photo ka asli (khinchne ka) waqt */
  encImg(src,key,function(v,data){
    URL.revokeObjectURL(src); if(!v||!key)return;
    var id=newId(0,t); urls[id]=data; put(id,v); save(data,id);
  });
}
function unb64(x){ var s2=atob(x), n=s2.length, u=new Uint8Array(n), i; for(i=0;i<n;i++)u[i]=s2.charCodeAt(i); return u; }
function dec(x,cb){
  var b; try{ b=unb64(x); }catch(e){ return cb(null); }
  if(b.length<29||!key)return cb(null);
  crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},key,b.slice(12)).then(function(pt){ cb(pt); }).catch(function(){ cb(null); });
}
function packBytes(buf,k,cb){
  var iv=crypto.getRandomValues(new Uint8Array(12));
  crypto.subtle.encrypt({name:'AES-GCM',iv:iv},k,buf).then(function(ct){
    var b=new Uint8Array(12+ct.byteLength), s2='', i, CH=32768; b.set(iv); b.set(new Uint8Array(ct),12);
    for(i=0;i<b.length;i+=CH)s2+=String.fromCharCode.apply(null,b.subarray(i,i+CH));
    cb(btoa(s2));
  }).catch(function(){ cb(null); });
}
function fmtDur(x){ x=Math.max(0,Math.round(x||0)); return Math.floor(x/60)+':'+('0'+(x%60)).slice(-2); }

/* ---------- grid: hamesha sab se nayi upar, photos aur videos alag tab mein ---------- */
function layoutSoon(){ clearTimeout(layT); layT=setTimeout(layout,60); }
function layout(){
  if(!grid)return; var np=0,nv=0,ids=[],st=grid.scrollTop;
  Object.keys(items).forEach(function(id){
    if(!items[id]||items[id]==='x'||bad[id])return;
    var vd=kindOf(id)==='v'; if(vd)nv++; else np++;
    if((tab==='v')===vd)ids.push(id);
  });
  ids.sort(function(a,b){ var d=tsOf(b)-tsOf(a); return d||(a<b?1:a>b?-1:0); });
  var fr=document.createDocumentFragment();
  ids.forEach(function(id){ var c=cell(id); if(c)fr.appendChild(c); });
  grid.textContent='';
  if(!fr.childNodes.length)el(grid,'div','grid-column:1/-1;padding:28px 12px;text-align:center;color:#666',tab==='v'?'Abhi koi video nahi. "+ Video" dabao.':'Abhi koi photo nahi. "+ Photo" dabao.');
  else grid.appendChild(fr);
  grid.scrollTop=st;
  if(tabP){ tabP.textContent='\uD83D\uDCF7 Photos ('+np+')'; tabV.textContent='\uD83C\uDFAC Videos ('+nv+')'; tabP.style.cssText=TAB+(tab==='p'?TON:''); tabV.style.cssText=TAB+(tab==='v'?TON:''); }
}
function cell(id){
  if(cells[id])return cells[id];
  if(bad[id]||!key||!items[id]||items[id]==='x')return null;
  var c;
  if(kindOf(id)!=='v'){
    c=el(null,'img','width:100%;aspect-ratio:1;object-fit:cover;background:#eee'); c.dataset.g=id;
    c.onclick=function(){ if(c.src)view(id); };
    cells[id]=c;
    if(urls[id]){ c.src=urls[id]; return c; }
    dec(items[id],function(pt){
      var d=pt?new TextDecoder().decode(pt):'';
      if(d.indexOf('data:image/')!==0){ bad[id]=1; delete cells[id]; layoutSoon(); return; }
      urls[id]=d; c.src=d;
    });
    return c;
  }
  c=el(null,'div','position:relative;width:100%;aspect-ratio:1;background:#202124;overflow:hidden;cursor:pointer'); c.dataset.g=id;
  c.vv=el(c,'video','width:100%;height:100%;object-fit:cover;display:none'); c.vv.muted=true; c.vv.playsInline=true; c.vv.preload='metadata';
  c.pl=el(c,'div','position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:38px;height:38px;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;display:flex;align-items:center;justify-content:center','\u25B6');
  c.lb=el(c,'div','position:absolute;left:0;right:0;bottom:0;padding:14px 6px 4px;color:#fff;font-size:12px;background:linear-gradient(transparent,rgba(0,0,0,.65))','\u23F3');
  c.onclick=function(){ if(urls[id])view(id); };
  cells[id]=c; loadVid(id); return c;
}
function hdr(id,cb){
  if(vinfo[id])return cb(vinfo[id]);
  dec(items[id],function(pt){
    var t=pt?new TextDecoder().decode(pt):''; if(t.indexOf('vid:')!==0)return cb(null);
    try{ vinfo[id]=JSON.parse(t.slice(4)); }catch(e){ return cb(null); }
    cb(vinfo[id]);
  });
}
function showVid(id){ var c=cells[id]; if(!c)return; c.vv.src=urls[id]+'#t=0.1'; c.vv.style.display='block'; if(vinfo[id])c.lb.textContent=fmtDur(vinfo[id].d); }
function loadVid(id){
  var c=cells[id]; if(!c||!key||vbusy[id])return;
  if(urls[id]){ showVid(id); return; }
  hdr(id,function(h){
    var cc=cells[id]; if(!cc||urls[id])return;
    if(!h){ bad[id]=1; delete cells[id]; layoutSoon(); return; }
    var p=vparts[id]||{}, n=h.n|0, i, have=0;
    for(i=0;i<n;i++)if(typeof p[i]==='string')have++;
    cc.lb.textContent=fmtDur(h.d)+(have<n?'  \u23F3 '+have+'/'+n:'');
    if(have<n||vbusy[id])return;
    vbusy[id]=1;
    var s2=''; for(i=0;i<n;i++)s2+=p[i];
    dec(s2,function(pt){
      vbusy[id]=0;
      if(!pt){ if(cells[id])cells[id].lb.textContent='\u26A0\uFE0F'; return; }
      urls[id]=URL.createObjectURL(new Blob([pt],{type:h.m||'video/webm'}));
      showVid(id);
    });
  });
}
function view(id){
  var vd=kindOf(id)==='v', m;
  var o=el(box,'div','position:absolute;inset:0;z-index:5;background:#000;display:flex;flex-direction:column');
  if(vd){ m=el(o,'video','flex:1;min-height:0;width:100%;background:#000'); m.controls=true; m.autoplay=true; m.playsInline=true; m.src=urls[id]; }
  else el(o,'img','flex:1;min-height:0;object-fit:contain').src=urls[id];
  var r=el(o,'div','display:flex;gap:8px;justify-content:center;padding:12px');
  el(r,'button',BTN,'Wapas').onclick=function(){ try{ if(m)m.pause(); }catch(e){} o.remove(); };
  el(r,'button',BTN,'Phone mein save').onclick=function(){ save(urls[id],id); };
  el(r,'button',BTN+';background:#d93025','Sab se delete').onclick=function(){ if(confirm(vd?'Ye video sab ki gallery se delete karein?':'Ye photo sab ki gallery se delete karein?')){ try{ if(m)m.pause(); }catch(e){} del(id); o.remove(); } };
}

/* ---------- video upload: chhoti karke (360p) encrypt + tukron mein bhejna ---------- */
function addVideo(f){ vq.push(f); if(!vrun)nextVid(); }
function nextVid(){
  var f=vq.shift(); if(!f){ vrun=0; if(note)status(); return; } vrun=1;
  if(!key){ vq=[]; vrun=0; alert('Gallery abhi taiyar nahi hui, thodi der baad dobara try karo.'); return; }
  var t=f.lastModified;
  prepVideo(f,function(blob,dur,err){
    if(!blob){ if(err)alert(err); return nextVid(); }
    var fr=new FileReader();
    fr.onerror=function(){ nextVid(); };
    fr.onload=function(){
      var k=key; if(!k)return nextVid();
      packBytes(fr.result,k,function(v){
        if(!v){ alert('Video encrypt nahi ho saki.'); return nextVid(); }
        var parts=[],i; for(i=0;i<v.length;i+=SZ)parts.push(v.slice(i,i+SZ));
        var info={n:parts.length,d:Math.round(dur),m:(blob.type||'video/webm').split(';')[0],s:blob.size};
        pack('vid:'+JSON.stringify(info),k,function(hv){
          if(!hv){ alert('Video save nahi ho saki.'); return nextVid(); }
          var id=newId(0,t)+'V', pm={}; parts.forEach(function(x,j){ pm[j]=x; });
          vparts[id]=pm; vinfo[id]=info; urls[id]=URL.createObjectURL(blob); vkeep();
          tab='v'; put(id,hv); toast('Video add ho gayi \u2713'); nextVid();
        });
      });
    };
    fr.readAsArrayBuffer(blob);
  });
}
function prepVideo(f,cb){
  var u=URL.createObjectURL(f), vid=document.createElement('video'), done=0, ac=null, iv=null, pv=null, tm=null, fin=0, chunks=[];
  function end(blob,dur,err){ if(done)return; done=1; clearInterval(iv); clearInterval(pv); clearTimeout(tm); try{vid.pause()}catch(e){} try{URL.revokeObjectURL(u)}catch(e){} try{ac&&ac.close()}catch(e){} cb(blob,dur,err); }
  vid.preload='auto'; vid.playsInline=true; vid.src=u;
  vid.onerror=function(){ end(null,0,'Ye video khul nahi saki.'); };
  vid.onloadedmetadata=function(){
    if(!isFinite(vid.duration)||vid.duration>VMAX)return end(null,0,'Video '+VMAX+' second se chhoti rakho.');
    if(typeof MediaRecorder==='undefined'||!HTMLCanvasElement.prototype.captureStream)return end(null,0,'Is browser mein video upload support nahi.');
    var dur=vid.duration, w=vid.videoWidth||640, h=vid.videoHeight||360;
    var k=Math.min(1,360/Math.min(w,h)), cw=Math.max(2,Math.round(w*k/2)*2), ch=Math.max(2,Math.round(h*k/2)*2);
    var cv=document.createElement('canvas'); cv.width=cw; cv.height=ch; var g=cv.getContext('2d');
    var stream=cv.captureStream(24);
    try{ ac=new (window.AudioContext||window.webkitAudioContext)(); ac.resume(); var sr=ac.createMediaElementSource(vid), ds=ac.createMediaStreamDestination(); sr.connect(ds); ds.stream.getAudioTracks().forEach(function(tk){ stream.addTrack(tk); }); }catch(e){ vid.muted=true; }
    var mt=''; ['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm','video/mp4'].forEach(function(x){ if(!mt&&MediaRecorder.isTypeSupported(x))mt=x; });
    var mr; try{ mr=new MediaRecorder(stream,mt?{mimeType:mt,videoBitsPerSecond:280000,audioBitsPerSecond:32000}:{videoBitsPerSecond:280000}); }catch(e){ return end(null,0,'Video taiyar nahi ho saki.'); }
    mr.ondataavailable=function(e){ if(e.data&&e.data.size)chunks.push(e.data); };
    mr.onstop=function(){
      var blob=new Blob(chunks,{type:mr.mimeType||'video/webm'});
      if(blob.size<1000)return end(null,0,'Video taiyar nahi ho saki.');
      if(blob.size>VCAP)return end(null,0,'Video bohot bari hai. Chhoti video chuno.');
      end(blob,dur);
    };
    function stop(){ if(fin)return; fin=1; try{vid.pause()}catch(e){} try{mr.stop()}catch(e){ end(null,0,'Video taiyar nahi ho saki.'); } }
    vid.onended=stop; tm=setTimeout(stop,(dur+4)*1000);
    mr.start(500);
    vid.play().then(function(){
      iv=setInterval(function(){ try{g.drawImage(vid,0,0,cw,ch)}catch(e){} },42);
      pv=setInterval(function(){ if(note)note.textContent='Video taiyar ho rahi hai\u2026 '+Math.min(99,Math.round(vid.currentTime/dur*100))+'%'; },500);
    }).catch(function(){ fin=1; end(null,0,'Video chalane ki ijazat nahi mili.'); try{mr.stop()}catch(e){} });
  };
}
document.addEventListener('visibilitychange',function(){
  if(document.hidden){ clearTimeout(saveT); if(ready){ dbPut('gal',items); dbPut('galv',vparts); } if(Date.now()-picking>120000)closeUI(); stopSync(); }
  else startSync();
});

/* ---------- chat ki image -> phone + group gallery (foran) ---------- */
function toast(t){ var d=el(document.body,'div','position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:99999;background:#323232;color:#fff;padding:10px 16px;border-radius:8px;font:14px system-ui,sans-serif;max-width:80%;text-align:center',t); setTimeout(function(){d.remove()},2000); }
function flushPending(){
  if(!key||flushing)return; flushing=true;
  dbGet('galpend',function(list){
    flushing=false; if(!list||!list.length)return;
    dbPut('galpend',[]);
    list.forEach(function(o,n){ var src=(o&&o.s)||o, t=o&&o.t; encImg(src,key,function(v,data){ if(!v)return; var id=newId(n,t); urls[id]=data; put(id,v); }); });
  });
}
window.vaultSaveImg=function(src){
  var id=newId(0);
  save(src,id);                                   /* phone gallery/downloads */
  whenReady(function(){
    if(!key){   /* key abhi nahi bani: queue, gallery khulte hi apne aap add ho jayegi */
      dbGet('galpend',function(l){ l=l||[]; l.push({s:src,t:Date.now()}); dbPut('galpend',l); });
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
  dbGet('galv',function(vp){
    vparts=vp||{};
    dbGet('galkey',function(g){
      if(g&&g.key&&g.root){ key=g.key; root=g.root; }
      ready=true; var w=waiters; waiters=[]; w.forEach(function(f){ try{f();}catch(e){} });
      flushPending(); startSync();
    });
  });
});
})();
