/* Chat ke andar 2-player snake game: invite / accept aur data relay (chat wala MQTT) */
(function(){
var G=null, bar=null, no={};
function out(o){ if(client&&client.connected){ o.cid=cid; o.name=myName; client.publish(base+'/game',JSON.stringify(o),{qos:0}); } }
function tell(t,d){ if(G)G.f.contentWindow.postMessage({dc:t,d:d},'*'); }
function noBar(){ if(bar){ clearTimeout(bar.t); bar.remove(); bar=null; } }
function open(gid,host,g){
  g=['ttt','dots','ludo','xo'].indexOf(g)>=0?g:'';
  var f=document.createElement('iframe');
  f.src=(g==='xo'?'xo.html':g?'games.html':'game.html')+'#'+(host?'host':'guest')+','+encodeURIComponent(myName)+(g?','+g:'');
  f.style.cssText='position:fixed;left:0;top:0;width:100%;height:100%;border:0;z-index:9000;background:#0c0b2e';
  document.body.appendChild(f); G={gid:gid,host:host,f:f,joined:!host,timer:null}; f.focus();
}
window.gameClose=function(){ noBar(); if(!G)return; out({k:'end',gid:G.gid}); clearInterval(G.timer); G.f.remove(); G=null; };
window.gameInvite=function(g){
  g=typeof g==='string'?g:'';
  if(!client||!client.connected){ alert('Internet connect hone dein, phir try karein'); return; }
  gameClose(); var gid=Date.now().toString(36)+Math.random().toString(36).slice(2,6), n=0;
  open(gid,true,g);
  function ask(){ if(++n>30){ clearInterval(G.timer); tell('status','Dost ne jawab nahi diya'); return; } out({k:'inv',gid:gid,g:g}); tell('status','Invite bheja, dost ka intezar…'); }
  G.timer=setInterval(ask,2000); G.f.onload=ask;
};
window.gameMsg=function(d){
  if(d.k==='inv'){
    if(G&&G.gid===d.gid){ out({k:'acc',gid:d.gid}); return; }
    if(no[d.gid]||mailOpen()||document.hidden)return;
    if(bar&&bar.gid===d.gid){ clearTimeout(bar.t); bar.t=setTimeout(noBar,5000); return; }
    noBar(); bar=document.createElement('div'); bar.gid=d.gid;
    bar.style.cssText='position:fixed;left:10px;right:10px;top:max(10px,env(safe-area-inset-top));z-index:9500;background:#1c2530;color:#fff;border-radius:14px;padding:12px;display:flex;gap:8px;align-items:center';
    var t=document.createElement('span'); t.style.flex='1'; t.textContent='🎮 '+String(d.name||'Dost').slice(0,20)+' ne '+({ttt:'Tic Tac Toe',dots:'Dots & Boxes',ludo:'Ludo',xo:'X O Pro'}[d.g]||'Snake')+' khelne bulaya';
    bar.appendChild(t);
    [['Nahi','#c0392b',function(){ no[d.gid]=1; out({k:'no',gid:d.gid}); noBar(); }],['Accept','#1e9e55',function(){ noBar(); gameClose(); open(d.gid,false,d.g); out({k:'acc',gid:d.gid}); }]].forEach(function(x){
      var b=document.createElement('button'); b.textContent=x[0]; b.style.cssText='border:0;border-radius:18px;padding:8px 14px;color:#fff;background:'+x[1]; b.onclick=x[2]; bar.appendChild(b); });
    document.body.appendChild(bar); bar.t=setTimeout(noBar,5000); return;
  }
  if(bar&&bar.gid===d.gid&&d.k==='end')noBar();
  if(!G||d.gid!==G.gid)return;
  if(d.k==='acc'){ if(!G.joined){ G.joined=true; clearInterval(G.timer); tell('status','Dost aa gaya!'); } }
  else if(d.k==='no'){ clearInterval(G.timer); tell('status','Dost ne mana kar diya'); }
  else if(d.k==='c'){ tell('c',d.d); }
  else if(d.k==='end'){ G.joined=false; tell('left'); }
  else if(d.k==='s'){ if(!G.joined){ G.joined=true; clearInterval(G.timer); } tell('s',d.d); }
};
window.addEventListener('message',function(e){
  if(!G||e.source!==G.f.contentWindow||!e.data)return;
  if(e.data.dcg==='close')gameClose();
  else if(e.data.dcg==='act')idleBump();
  else if(e.data.dcg==='s'&&G.joined)out({k:'s',gid:G.gid,d:e.data.d});
  else if(e.data.dcg==='c'&&G.joined)out({k:'c',gid:G.gid,d:e.data.d});
});
})();
