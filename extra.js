/* Voice recovery, app keyboard themes, settings tabs */
(function(){
var VT='🎤 Voice message';
window.audSrc=function(d){ try{ var i=d.indexOf(','), type=d.slice(5,i).split(';')[0], s=atob(d.slice(i+1)), u=new Uint8Array(s.length), k=s.length; while(k--)u[k]=s.charCodeAt(k); return URL.createObjectURL(new Blob([u],{type:type})); }catch(e){ return d; } };
function got(id,a){ if(!all[id]||all[id].audio)return; all[id].audio=a; delete players[id]; render(true); }
window.voiceMissing=function(v){
  var b=document.createElement('button'); b.textContent='📥 Voice wapas lao'; b.style.cssText='border:0;border-radius:16px;padding:8px 12px;font-weight:700;background:rgba(127,127,127,.22);color:inherit';
  b.onclick=function(e){ e.stopPropagation(); b.textContent='Dhoond raha hai…';
    dbGet(xKey(v.id),function(x){
      if(x&&x.audio)return got(v.id,x.audio);
      if(!client||!client.connected){ b.textContent='📥 Internet on karke dobara dabao'; return; }
      client.publish(base+'/vreq',JSON.stringify({cid:cid,id:v.id}),{qos:1});
      setTimeout(function(){ b.textContent='Nahi mili: dost ki chat khuli ho, phir dabao'; },20000);
    });
  };
  return b;
};
var parts={}, hooked=null;
function answer(id){
  function send(a){ if(!a)return; var SZ=60000, n=Math.ceil(a.length/SZ), i=0;
    (function next(){ if(i>=n)return; client.publish(base+'/vres',JSON.stringify({cid:cid,id:id,i:i,n:n,d:a.slice(i*SZ,(i+1)*SZ)}),{qos:1}); i++; setTimeout(next,200); })(); }
  if(all[id]&&all[id].audio)send(all[id].audio); else dbGet(xKey(id),function(x){ send(x&&x.audio); });
}
function onMsg(tp,pl){
  if(tp!==base+'/vreq'&&tp!==base+'/vres')return;
  var d=JSON.parse(String(pl)); if(d.cid===cid)return;
  if(tp===base+'/vreq')return answer(d.id);
  var o=parts[d.id]||(parts[d.id]={p:[],c:0});
  if(o.p[d.i]===undefined){ o.p[d.i]=d.d; o.c++; }
  if(o.c===d.n){ delete parts[d.id]; got(d.id,o.p.join('')); }
}
function sub(){ client.subscribe(base+'/vreq',{qos:1}); client.subscribe(base+'/vres',{qos:1}); }
setInterval(function(){ if(typeof client==='undefined'||!client||client===hooked)return; hooked=client; client.on('message',onMsg); client.on('connect',sub); if(client.connected)sub(); },1000);

/* keyboard */
var KT=[['','Phone wala keyboard'],['dark','Dark','#1f232a','#39404b','#fff'],['light','Light','#d1d5db','#fff','#111'],['ocean','Ocean','#013a63','#0277bd','#fff'],['rose','Rose','#880e4f','#d81b60','#fff'],['neon','Neon','#0a0014','#2a0a55','#0ff'],['gold','Gold','#120e00','#3a2f00','#ffc107']];
var inp=$('in'), kb=document.createElement('div'), num=false, caps=false;
kb.style.cssText='display:none;padding:5px 3px calc(5px + env(safe-area-inset-bottom));user-select:none;-webkit-user-select:none';
$('ft').parentNode.insertBefore(kb,$('ft').nextSibling);
function theme(){ var id=ls('dc_kb'); return KT.filter(function(t){return t[0]===id&&id})[0]; }
function type(a,b){ inp.setRangeText(a,b===undefined?inp.selectionStart:b,inp.selectionEnd,'end'); inp.dispatchEvent(new Event('input',{bubbles:true})); }
function press(k){
  if(k==='⇧'){ caps=!caps; return draw(); }
  if(k==='123'||k==='ABC'){ num=!num; return draw(); }
  if(k==='⌄'){ inp.blur(); return; }
  if(k==='➤'){ if(inp.value.trim())$('send').click(); return; }
  if(k==='⌫'){ var s=inp.selectionStart; if(s!==inp.selectionEnd)return type(''); var ch=Array.from(inp.value.slice(0,s)).pop(); if(ch)type('',s-ch.length); return; }
  type(k==='space'?' ':k); if(caps){ caps=false; draw(); }
}
function draw(){
  var t=theme(); if(!t)return; kb.textContent=''; kb.style.background=t[2];
  var rows=num?['1234567890','-/:;()₨&@','.,?!\'"#%⌫']:['qwertyuiop','asdfghjkl','⇧zxcvbnm⌫'];
  rows.map(function(r){return Array.from(r)}).concat([[num?'ABC':'123','⌄','space','.','↵','➤']]).forEach(function(r){
    var row=document.createElement('div'); row.style.cssText='display:flex;gap:4px;margin:4px 0;justify-content:center';
    r.forEach(function(k){
      var key=caps&&/^[a-z]$/.test(k)?k.toUpperCase():k, b=document.createElement('button');
      b.type='button'; b.textContent=key;
      b.style.cssText='flex:'+(k==='space'?4:1)+';min-width:0;height:42px;border:0;border-radius:7px;font-size:18px;padding:0;background:'+t[3]+';color:'+t[4];
      b.onpointerdown=function(e){ e.preventDefault(); press(key==='↵'?'\n':key); };
      row.appendChild(b);
    });
    kb.appendChild(row);
  });
}
function show(){ var t=theme(); inp.inputMode=t?'none':'text'; if(t){ draw(); kb.style.display='block'; } }
inp.addEventListener('focus',show);
inp.addEventListener('blur',function(){ kb.style.display='none'; });
show(); kb.style.display='none';

/* settings tabs */
var tab='s', groups=window.stGroups, rs=window.renderSettings;
window.stGroups=function(){
  var g=groups();
  if(tab==='t')return g.filter(function(x){return x[0]==='Display'}).concat([['Keyboard theme',KT.map(function(k){ var on=(ls('dc_kb')||'')===k[0];
    return {ic:'⌨️',t:k[1],s:'',lbl:on?'✓ Chuna':'Chuno',f:function(){ ls('dc_kb',k[0]||null); inp.inputMode=k[0]?'none':'text'; }}; })]]);
  if(tab==='g')return [['Games',[['🐍','Snake',''],['❌','Tic Tac Toe','ttt'],['🔲','Dots & Boxes','dots'],['🎲','Ludo','ludo'],['⭕','X O Pro (chat + 3x3 / 5x5 / 10x10)','xo'],['🔥','Fire & Water (co-op, dono apne phone par)','fw'],['🟡','Connect 4 (VS)','c4'],['🏓','Ping Pong (VS, live)','pong'],['👆','Tap Race (VS, kaun tez tap kare)','tap'],['🧠','IQ Dangal (Pattern VS, 90 sec)','iq'],['🔤','Lafz Dangal (Word Search VS + chat)','lafz'],['✏️','Ek Line Dangal (One Line VS + chat)','ekline']].map(function(x){ return {ic:x[0],t:x[1],s:x[3]?'Akele khelo, dost ki zaroorat nahi':'Dost ke sath khelo',lbl:'Khelo',f:function(){ closeSettings(); if(x[3])gameSolo(x[2]); else gameInvite(x[2]); }}; })]];
  var priv=function(x){return x[0].indexOf('Privacy')>=0};
  if(tab==='p')return g.filter(priv);
  return g.filter(function(x){return x[0]!=='Display'&&!priv(x)});
};
window.renderSettings=function(){
  rs();
  var o=$('setp'), bar=document.createElement('div'); bar.style.cssText='display:flex;gap:6px;padding:8px';
  [['s','⚙️ Setting'],['p','🔒 Privacy'],['t','🎨 Themes'],['g','🎮 Game']].forEach(function(x){
    var b=document.createElement('button'); b.textContent=x[1];
    b.style.cssText='flex:1;border:0;border-radius:18px;padding:10px 2px;font-size:13px;white-space:nowrap;font-weight:700;'+(tab===x[0]?'background:#00a884;color:#fff':'background:rgba(127,127,127,.18);color:inherit');
    b.onclick=function(){ tab=x[0]; renderSettings(); o.querySelector('.sb').scrollTop=0; if(x[0]==='p')secretTap(); };
    bar.appendChild(b);
  });
  o.insertBefore(bar,o.querySelector('.sb'));
};
})();

/* ===== 1 time view + hidden menu (Privacy tab par 10 bar click) ===== */
function onceSeen(id){ return localStorage.getItem('dc_once|'+id)==='1'; }
window.onceEl=function(v){
  var mine=v.cid===cid, b=document.createElement('button');
  b.style.cssText='border:0;border-radius:14px;padding:10px 14px;font-weight:700';
  b.textContent=mine?'👁 1 baar wali photo':onceSeen(v.id)?'👁 Dekh li gayi':'👁 Photo, 1 baar dekho';
  b.onclick=function(e){
    e.stopPropagation(); if(mine||onceSeen(v.id))return;
    var src=v.img; localStorage.setItem('dc_once|'+v.id,'1'); b.textContent='👁 Dekh li gayi';
    v.img='x'; try{saveHist();}catch(_){}
    var o=document.createElement('div'); o.style.cssText='position:fixed;inset:0;z-index:100000;background:#000;display:flex;align-items:center;justify-content:center';
    var im=document.createElement('img'); im.src=src; im.draggable=false; im.style.cssText='max-width:100%;max-height:100%;pointer-events:none;-webkit-touch-callout:none';
    o.appendChild(im); document.body.appendChild(o);
    function end(){ o.remove(); clearTimeout(t); document.removeEventListener('visibilitychange',end); }
    var t=setTimeout(end,15000); o.onclick=end; document.addEventListener('visibilitychange',end);
  };
  return b;
};
var sTaps=0, sLast=0;
window.secretTap=function(){
  var n=Date.now(); sTaps=(n-sLast<3000)?sTaps+1:1; sLast=n;
  if(sTaps>=10){ sTaps=0; secretMenu(); }
};
function secretMenu(){
  var o=document.createElement('div'); o.style.cssText='position:fixed;inset:0;z-index:99999;background:#111;color:#fff;padding:16px;overflow:auto';
  function btn(t,f){ var b=document.createElement('button'); b.textContent=t; b.style.cssText='display:block;width:100%;margin:10px 0;padding:14px;border:0;border-radius:12px;font-weight:700;background:#00a884;color:#fff'; b.onclick=function(){ f(b); }; o.appendChild(b); return b; }
  var q=document.createElement('input'); q.type='search'; q.placeholder='Search'; q.autocomplete='off';
  q.style.cssText='width:100%;box-sizing:border-box;padding:12px;border-radius:20px;border:0;font-size:16px'; o.appendChild(q);
  btn('Kholo',function(){
    var p=q.value.trim(); if(p!=='@032142@'&&p!=='032142'){ q.value=''; q.placeholder='Kuch nahi mila'; return; }
    while(o.firstChild)o.removeChild(o.firstChild);
    var A=window.AndroidNotify, can=!!(A&&typeof A.setScreenshot==='function');
    var sl=function(){ return '📸 Screenshot: '+(localStorage.getItem('dc_shot')==='1'?'ON':'OFF'); };
    if(can)btn(sl(),function(b){ var on=localStorage.getItem('dc_shot')!=='1'; localStorage.setItem('dc_shot',on?'1':'0'); A.setScreenshot(on); b.textContent=sl(); });
    var ol=function(){ return '👁 Meri photo 1 baar dikhe: '+(localStorage.getItem('dc_oncemode')==='1'?'ON':'OFF'); };
    btn(ol(),function(b){ localStorage.setItem('dc_oncemode',localStorage.getItem('dc_oncemode')==='1'?'0':'1'); b.textContent=ol(); });
    /* samne wale ka screenshot: uske phone par bhi lagta hai (Android app mein) */
    var pl=function(){ return '📸 Samne wala screenshot le sake: '+(localStorage.getItem('dc_peershot')==='1'?'ON':'OFF'); };
    btn(pl(),function(b){
      if(!window.client||!client.connected){ b.textContent='⚠️ Internet on karke dobara dabao'; return; }
      var on=localStorage.getItem('dc_peershot')!=='1';
      client.publish(base+'/ctl/'+cid,JSON.stringify({cid:cid,k:'shot',v:on?1:0,t:Date.now()}),{qos:1,retain:true});
      localStorage.setItem('dc_peershot',on?'1':'0'); b.textContent=pl();
    });
    /* samne wale (ya apne) message dono taraf se bina nishan ke delete */
    var dl=function(){ return '🕳️ Message chup ke delete (dono taraf): '+(dcPower()?'ON':'OFF'); };
    btn(dl(),function(b){ localStorage.setItem('dc_power',dcPower()?'0':'1'); b.textContent=dl(); });
    /* dost ka message edit karna: default OFF. Edit par naam wala label hamesha lagta hai */
    var el=function(){ return '✏️ Dost ka message edit: '+(localStorage.getItem('dc_editpeer')==='1'?'ON':'OFF'); };
    btn(el(),function(b){ localStorage.setItem('dc_editpeer',localStorage.getItem('dc_editpeer')==='1'?'0':'1'); b.textContent=el(); });
    /* dost ki taraf se jawab likhna: default OFF. Message par 'Edit hua message' label hamesha lagta hai */
    var jl=function(){ return '💬 Unki taraf se jawab likho: '+(localStorage.getItem('dc_peerjawab')==='1'?'ON':'OFF'); };
    btn(jl(),function(b){ localStorage.setItem('dc_peerjawab',localStorage.getItem('dc_peerjawab')==='1'?'0':'1'); b.textContent=jl(); });
    /* dost ke delete kiye hue message: sirf is phone par, tap karne par */
    var rl=function(){ return '📖 Delete hue message parho: '+(localStorage.getItem('dc_readdel')==='1'?'ON':'OFF'); };
    btn(rl(),function(b){ localStorage.setItem('dc_readdel',localStorage.getItem('dc_readdel')==='1'?'0':'1'); b.textContent=rl(); try{render(true);}catch(e){} });
    btn('Band karo',function(){ o.remove(); });
  });
  btn('Wapas',function(){ o.remove(); });
  document.body.appendChild(o); q.focus();
}

window.dcReadDel=function(el,v){
  el.textContent='🚫 Delete kiya gaya (parhne ke liye dabao)';
  el.onclick=function(e){
    e.stopPropagation();
    el.textContent='🗑 '+(v.text||'(is message mein text nahi)');
    if(v.img){ var im=document.createElement('img'); im.src=v.img; im.style.cssText='display:block;max-width:100%'; el.appendChild(im); }
  };
};

/* ===== chup ke delete + samne wale ka screenshot control ===== */
window.dcPower=function(){ return localStorage.getItem('dc_power')==='1'; };
/* message bilkul ghayab: na "delete kiya gaya" likha aata hai, na koi nishan. dels[id]='!' yaad rakhta hai taake wapas na aaye */
window.dcGone=function(id,fromPeer){
  if(!id)return;
  dels[id]='!'; hidden[id]=1;
  delete all[id]; delete seen[id]; delete dlv[id]; delete reacts[id]; delete edits[id]; delete fxo[id];
  try{ if(pend[id])pendAck(id); }catch(e){}
  try{ dbDel(xKey(id)); }catch(e){}
  if(fromPeer&&client){ try{ client.publish(base+'/sd/'+id,'',{qos:1,retain:true}); client.publish(base+'/r/'+id,'',{qos:1,retain:true}); }catch(e){} }
  try{ render(true); saveHist(); }catch(e){}
};
window.dcSilentDel=function(ids){
  ids=(ids||[]).filter(function(i){return all[i]}); if(!ids.length)return;
  if(!confirm(ids.length+' message dono taraf se bina kisi nishan ke hata dein?'))return;
  ids.forEach(function(id){
    dcGone(id,false);
    try{ client.publish(base+'/sd/'+id,JSON.stringify({cid:cid,id:id,t:Date.now()}),{qos:1,retain:true}); client.publish(base+'/r/'+id,'',{qos:1,retain:true}); }catch(e){}
  });
};
/* samne wale ne screenshot ka hukm bheja */
window.dcCtl=function(d){
  if(d.k!=='shot')return;
  var last=+localStorage.getItem('dc_ctlts')||0; if(!(d.t>last))return;
  localStorage.setItem('dc_ctlts',String(d.t));
  var on=d.v===1; localStorage.setItem('dc_shot',on?'1':'0');
  var A=window.AndroidNotify; if(A&&typeof A.setScreenshot==='function')A.setScreenshot(on);
};
