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
  if(tab==='g')return [['Games',[['🐍','Snake',''],['❌','Tic Tac Toe','ttt'],['🔲','Dots & Boxes','dots'],['🎲','Ludo','ludo'],['⭕','X O Pro (chat + 3x3 / 5x5 / 10x10)','xo'],['🔥','Fire & Water (co-op, dono apne phone par)','fw'],['🟡','Connect 4 (VS)','c4'],['🏓','Ping Pong (VS, live)','pong'],['👆','Tap Race (VS, kaun tez tap kare)','tap'],['🧠','IQ Dangal (Pattern VS, 90 sec)','iq'],['🔤','Lafz Dangal (Word Search VS + chat)','lafz'],['✏️','Ek Line Dangal (One Line VS + chat)','ekline'],['🧠','IQ Dangal — Akele','iq',1],['🔤','Lafz Dangal — Akele','lafz',1],['✏️','Ek Line Dangal — Akele','ekline',1]].map(function(x){ return {ic:x[0],t:x[1],s:x[3]?'Akele khelo, dost ki zaroorat nahi':'Dost ke sath khelo',lbl:'Khelo',f:function(){ closeSettings(); if(x[3])gameSolo(x[2]); else gameInvite(x[2]); }}; })]];
  return g.filter(function(x){return x[0]!=='Display'});
};
window.renderSettings=function(){
  rs();
  var o=$('setp'), bar=document.createElement('div'); bar.style.cssText='display:flex;gap:6px;padding:8px';
  [['s','⚙️ Setting'],['t','🎨 Themes'],['g','🎮 Game']].forEach(function(x){
    var b=document.createElement('button'); b.textContent=x[1];
    b.style.cssText='flex:1;border:0;border-radius:18px;padding:10px 4px;font-weight:700;'+(tab===x[0]?'background:#00a884;color:#fff':'background:rgba(127,127,127,.18);color:inherit');
    b.onclick=function(){ tab=x[0]; renderSettings(); o.querySelector('.sb').scrollTop=0; };
    bar.appendChild(b);
  });
  o.insertBefore(bar,o.querySelector('.sb'));
};
})();
