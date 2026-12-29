/* Dost ke phone ka net: FCM se chupchap ping, uska phone (app band ho tab bhi) hub ko jawab deta hai */
(function(){
  if(!window.AndroidNotify)return;
  var el=document.createElement('div'), busy=false, last='', lastT=0;
  el.style.cssText='position:fixed;left:50%;transform:translateX(-50%);top:64px;z-index:9999;padding:3px 12px;border-radius:12px;font:12px sans-serif;color:#fff;background:#667781;pointer-events:none;display:none';
  document.body.appendChild(el);
  function show(t,c){ el.textContent=t; el.style.background=c; if(!t)el.style.display='none'; }
  /* tick ko bhi yahi jawab milta hai: true = net ON, false = OFF, null = maloom nahi */
  function mark(v){ if(window.peerPhone!==v){ window.peerPhone=v; render(true); } }
  function run(){
    var chat=document.getElementById('chat'), pid=ls('dc_peerid'), on=!document.hidden&&chat&&chat.style.display==='flex'&&pid;
    var hd=document.querySelector('header'); if(on&&hd)el.style.top=(hd.getBoundingClientRect().bottom+4)+'px';
    el.style.display=on&&el.textContent?'block':'none';
    var sent=false; if(on)Object.keys(all).forEach(function(i){ var m=all[i]; if(m&&m.cid===cid&&m.ts>lastT)sent=true; });   /* abhi message bheja: foran check */
    if(!on||busy||(!sent&&pid===last&&Date.now()-lastT<60000))return;
    if(pid!==last)mark(null);
    if(pid!==last)show('Dost ka mobile net: check ho raha hai…','#667781');
    busy=true; last=pid; lastT=Date.now();
    var id='ping-'+Date.now().toString(36)+Math.random().toString(36).slice(2,10), n=0;
    var hub=String(window.HUB_URL||'').replace(/^ws/,'http')+'/beat?id='+id;
    function fail(){ busy=false; mark(null); show('','#667781'); }
    function poll(){
      fetch(hub,{cache:'no-store'}).then(function(r){ if(!r.ok)throw 0; return r.text(); }).then(function(t){
        if(t==='1'){ busy=false; mark(true); show('🟢 Dost ka mobile net: ON','#1fa855'); }
        else if(++n<8)setTimeout(poll,2000);
        else { busy=false; mark(false); show('🔴 Dost ka mobile net: OFF / jawab nahi','#d93025'); }
      }).catch(fail);
    }
    fetch(FCM_URL+'/notify',{method:'POST',body:JSON.stringify({room:ctRoom(pid),to:pid.toLowerCase(),id:id,title:'ping',body:'ping'})})
      .then(function(r){ return r.json(); }).then(function(j){ if(!j.sent)return fail(); poll(); }).catch(fail);
  }
  setInterval(run,1000);
})();
