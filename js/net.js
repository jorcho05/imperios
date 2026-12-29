'use strict';
/*
  Salas online sin servidor propio (PeerJS / WebRTC). La página puede estar en GitHub Pages:
  la sala vive en el PC del ANFITRIÓN (quien la crea); el resto se conecta directamente a él.

  - El código de sala es el identificador PeerJS del anfitrión: "imperios-sala-v1-XXXXX".
  - El anfitrión ordena todas las acciones en un registro y lo reenvía a todos; cada PC ejecuta
    ese registro con el mismo código (ver game.js), así que todos ven la misma partida.
  - Si dos PCs no pueden conectarse directamente, los mensajes pasan por el respaldo de relay.js.
  - Si el anfitrión se va, otro jugador se queda con el mismo código de sala y la partida sigue
    (todos tienen el registro completo). Si se van todos, la partida se pierde: no se guarda nada.
  - Quien recarga la página o vuelve con el enlace recupera su sitio (mismo identificador de pestaña,
    o mismo nombre si su jugador está desconectado).
*/
const Net = (function(){
  const U=Util;
  const PREFIX='imperios-sala-v1-';
  const CODE_CH='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  // los servidores TURN que trae PeerJS por defecto ya no existen: solo STUN, y relay.js como respaldo
  const OPTS={debug:1, config:{iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun.cloudflare.com:3478']}]}};
  // identificador de esta pestaña: solo se guarda al salir de la página y se borra al volver a leerlo; así una
  // recarga recupera el sitio, pero una pestaña duplicada no se hace pasar por el mismo jugador
  const CID_KEY='imperios.cid';
  const cid=(()=>{ let c=null; try{ c=sessionStorage.getItem(CID_KEY); sessionStorage.removeItem(CID_KEY); }catch(e){} return c || Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4); })();

  let peer=null, relay=null, joinErr='', hostConn=null, isHost=false, code=null, myName='';
  let me=-1, hostCid=null, migrating=false, timer=null, lastHost=0, waitTimer=null;
  const clients=new Map();            // (anfitrión) id de conexión -> {conn, cid, name, seat, last}
  let lobby={players:[]};             // [{cid, name, color}]
  let cfg=null, log=[], pos=0, pending=null, curGen=-1;
  let online=new Set();               // cids conectados (lo difunde el anfitrión)

  // ================= registro de acciones (todos los PCs) =================
  // halt: la cadena de ejecución anterior se queda parada · restart: vuelve a leer el registro desde el principio
  function halt(){ curGen=-1; pending=null; }
  function restart(g){ pos=0; pending=null; curGen=g; }
  function next(g){
    if(g!==curGen) return new Promise(()=>{});
    if(pos<log.length) return Promise.resolve(log[pos++]);
    if(Game.isReplaying()) Game.caughtUp();
    return new Promise(res=>{ pending={g,res}; });
  }
  function push(m){
    log.push(m);
    if(pending && pending.g===curGen && pos<log.length){ const p=pending; pending=null; p.res(log[pos++]); }
  }
  function isAwayInLog(seat){
    for(let i=log.length-1;i>=0;i--){ const e=log[i]; if(e.pi===seat){ if(e.k==='away') return true; if(e.k==='back') return false; } }
    return false;
  }
  function seatOfCid(c){
    if(!cfg) return -1;
    let s=cfg.players.findIndex(p=>p.cid===c);
    for(const e of log){ if(e.k==='back' && e.cid){ if(e.cid===c) s=e.pi; else if(s===e.pi) s=-1; } }
    return s;
  }

  // ================= utilidades PeerJS =================
  function genCode(){ let s=''; for(let i=0;i<5;i++) s+=CODE_CH[Math.floor(Math.random()*CODE_CH.length)]; return s; }
  function openPeer(id){
    return new Promise((res,rej)=>{
      if(typeof Peer==='undefined'){ rej(new Error('No se ha podido cargar la librería de red (PeerJS). ¿Hay conexión a Internet?')); return; }
      let opened=false;
      const p= id? new Peer(id,OPTS) : new Peer(OPTS);
      const t=setTimeout(()=>{ if(!opened){ try{p.destroy();}catch(e){} rej(new Error('No se puede contactar con el servidor de salas')); } },12000);
      p.on('open',()=>{ opened=true; clearTimeout(t); res(p); });
      p.on('error',e=>{ if(opened) return; clearTimeout(t); try{p.destroy();}catch(_){} rej(e); });
      p.on('disconnected',()=>{ if(opened && !p.destroyed){ try{ p.reconnect(); }catch(e){} } });
    });
  }
  function openRelay(){ if(!relay && Relay.supported()) relay=Relay.open(code); }
  function send(d){ if(hostConn && hostConn.open){ try{ hostConn.send(d); }catch(e){} } }
  function sendTo(cl,d){ try{ if(cl.conn.open) cl.conn.send(d); }catch(e){} }
  function broadcast(d){ clients.forEach(cl=>sendTo(cl,d)); }
  function onlineList(){ return [cid].concat([...clients.values()].filter(c=>c.cid).map(c=>c.cid)); }
  function seatConnected(i){ return i===me || [...clients.values()].some(c=>c.seat===i); }
  function setUrl(c){ try{ const u=new URL(location.href); if(c) u.searchParams.set('sala',c); else u.searchParams.delete('sala'); history.replaceState(null,'',u.toString()); }catch(e){} }

  // ================= anfitrión =================
  function append(m){ m.i=log.length; push(m); broadcast({t:'msg',m}); }
  function freeColor(){ const used=new Set(lobby.players.map(p=>p.color)); const pc=PLAYER_COLORS.find(x=>!used.has(x.c)); return pc? pc.c : PLAYER_COLORS[0].c; }
  function emitLobby(){ online=new Set(onlineList()); broadcast({t:'lobby',lobby,hostCid,on:[...online]}); UI.showLobby(); }
  function becomeHost(oldHostSeat, oldHostCid){
    isHost=true; hostCid=cid; hostConn=null; clients.clear();
    peer.on('connection',onConn);
    openRelay(); if(relay) relay.host(onConn);
    online=new Set([cid]);
    if(cfg){
      if(oldHostSeat>=0 && !isAwayInLog(oldHostSeat)) append({k:'away',pi:oldHostSeat});
      // a quien no se reconecte en unos segundos se le marca como desconectado
      setTimeout(()=>{ if(!isHost||!cfg) return; cfg.players.forEach((p,i)=>{ if(!seatConnected(i) && !isAwayInLog(i)) append({k:'away',pi:i}); }); },12000);
      if(G && G.wait) onWait(G.wait);
    } else if(oldHostCid!=null){
      lobby.players=lobby.players.filter(p=>p.cid!==oldHostCid);
      emitLobby();
    }
    startTimer();
    UI.netStatus();
  }
  function onConn(conn){
    const cl={conn, cid:null, name:'', seat:-1, last:Date.now()};
    clients.set(conn.connectionId||conn.peer+Math.random(), cl);
    conn.on('data',d=>onClientData(cl,d));
    conn.on('close',()=>drop(cl));
    conn.on('error',()=>drop(cl));
  }
  function keyOf(cl){ for(const [k,v] of clients) if(v===cl) return k; return null; }
  function drop(cl){
    const k=keyOf(cl); if(k==null) return;
    clients.delete(k);
    try{ cl.conn.close(); }catch(e){}
    if(!cl.cid) return;
    if(!cfg){ if(![...clients.values()].some(c=>c.cid===cl.cid)){ lobby.players=lobby.players.filter(p=>p.cid!==cl.cid); emitLobby(); } }
    else if(cl.seat>=0 && !seatConnected(cl.seat) && !isAwayInLog(cl.seat)) append({k:'away',pi:cl.seat});
    online=new Set(onlineList()); UI.netStatus(); UI.refresh();
  }
  function onClientData(cl,d){
    cl.last=Date.now();
    if(!d || typeof d!=='object') return;
    switch(d.t){
      case 'hello': return onHello(cl,d);
      case 'in': if(cfg && cl.seat>=0 && d.m && typeof d.m.k==='string' && d.m.k!=='away' && d.m.k!=='back'){ const m=Object.assign({},d.m); delete m.i; delete m.auto; m.from=cl.seat; append(m); } return;
      case 'color': if(!cfg){ const p=lobby.players.find(x=>x.cid===cl.cid); if(p){ p.color=nextColor(p.color); emitLobby(); } } return;
      case 'sync': if(cfg) sendTo(cl,{t:'game',cfg,log,seat:cl.seat,hostCid}); return;
    }
  }
  function nextColor(c){
    const used=new Set(lobby.players.map(p=>p.color)); const idx=PLAYER_COLORS.findIndex(x=>x.c===c);
    for(let t=1;t<=PLAYER_COLORS.length;t++){ const pc=PLAYER_COLORS[(idx+t)%PLAYER_COLORS.length]; if(!used.has(pc.c)) return pc.c; }
    return c;
  }
  function onHello(cl,d){
    cl.cid=String(d.cid||'').slice(0,40)||('x'+Math.random());
    cl.name=String(d.name||'Jugador').trim().slice(0,16)||'Jugador';
    // si la misma pestaña tenía otra conexión abierta, se sustituye
    for(const [k,o] of clients) if(o!==cl && o.cid===cl.cid){ clients.delete(k); try{ o.conn.close(); }catch(e){} }
    if(!cfg){
      let p=lobby.players.find(x=>x.cid===cl.cid);
      if(!p){
        if(lobby.players.length>=MAX_PLAYERS){ sendTo(cl,{t:'full'}); return; }
        p={cid:cl.cid,name:cl.name,color:freeColor()}; lobby.players.push(p);
      } else p.name=cl.name;
      emitLobby();
    } else {
      let seat=seatOfCid(cl.cid);
      if(seat<0){
        const s=cfg.players.findIndex((p,i)=>p.name.toLowerCase()===cl.name.toLowerCase() && isAwayInLog(i) && !seatConnected(i));
        if(s>=0){ seat=s; append({k:'back',pi:s,cid:cl.cid}); }
      } else if(isAwayInLog(seat)) append({k:'back',pi:seat});
      cl.seat=seat;
      online=new Set(onlineList());
      sendTo(cl,{t:'game',cfg,log,seat,hostCid,on:[...online]});
      UI.netStatus(); UI.refresh();
    }
  }
  // la partida espera algo de un jugador desconectado: el anfitrión responde por él
  function onWait(w){
    if(!isHost || !w || !G) return;
    const away=w.pis.filter(pi=>G.players[pi] && G.players[pi].away);
    if(!away.length) return;
    const id=G.waitId;
    clearTimeout(waitTimer);
    waitTimer=setTimeout(()=>{
      if(!G || !G.wait || G.waitId!==id) return;
      away.forEach(pi=>{ if(!G.players[pi].away) return; const m=Auto.inputFor(G.wait,pi); if(m) append(Object.assign(m,{from:pi,auto:true})); });
    },1600);
  }

  // ================= cliente =================
  // primero se intenta la conexión directa; si no sale enseguida, también por el respaldo. Gana la primera que abra.
  function connectHost(){
    return new Promise(res=>{
      let done=false, relayOn=false, gone=false;
      const conns=[], timers=[], p=peer;
      const later=(f,ms)=>timers.push(setTimeout(f,ms));
      const fin=(v,why)=>{
        if(done) return; done=true; joinErr=why||'';
        timers.forEach(clearTimeout);
        try{ if(p) p.off('error',onErr); }catch(e){}
        conns.forEach(c=>{ if(c!==v){ try{ c.close(); }catch(e){} } });
        res(!!v);
      };
      const use=conn=>{
        if(!conn) return;
        conns.push(conn);
        conn.on('open',()=>{
          if(done){ try{ conn.close(); }catch(e){} return; }
          hostConn=conn; lastHost=Date.now();
          conn.on('data',d=>{ if(hostConn===conn) onHostData(d); });
          conn.on('close',()=>{ if(hostConn===conn) hostLost(); });
          send({t:'hello',cid,name:myName});
          fin(conn);
        });
      };
      // el servidor de salas dice que no existe: solo se espera un poco por si responde por el respaldo
      const giveUp=()=>{ if(gone && relayOn) relay.ready.then(()=>{ if(!done) later(()=>fin(null,'none'),3000); }); };
      const startRelay=()=>{ if(done||relayOn||!relay) return; relayOn=true; use(relay.connect()); giveUp(); };
      const onErr=e=>{ if(e && e.type==='peer-unavailable'){ gone=true; if(!relay) fin(null,'none'); else if(relayOn) giveUp(); else startRelay(); } };
      later(()=>fin(null,gone?'none':'blocked'),15000);
      if(p && !p.destroyed && !p.disconnected){
        p.on('error',onErr);
        use(p.connect(PREFIX+code,{reliable:true}));
        later(startRelay,2500);
      } else if(relay) startRelay();
      else fin(null,'blocked');
    });
  }
  function onHostData(d){
    lastHost=Date.now();
    if(!d || typeof d!=='object') return;
    if(d.on) online=new Set(d.on);
    switch(d.t){
      case 'lobby':
        hostCid=d.hostCid; lobby=d.lobby;
        if(cfg){ cfg=null; log=[]; me=-1; Game.stop(); }
        UI.showLobby(); UI.netStatus(); break;
      case 'game': hostCid=d.hostCid; adoptGame(d.cfg,d.log||[],d.seat); break;
      case 'msg':
        if(!cfg) return;
        if(d.m.i===log.length) push(d.m);
        else if(d.m.i>log.length) send({t:'sync'});
        break;
      case 'full': leave(true); UI.netError('La sala está llena (máximo '+MAX_PLAYERS+' jugadores).'); break;
      case 'ping': UI.netStatus(); break;
    }
  }
  function adoptGame(c, l, seat){
    me= seat==null? -1 : seat;
    const same= cfg && G && cfg.made===c.made && cfg.seed===c.seed && l.length>=log.length &&
      log.every((e,i)=>JSON.stringify(e)===JSON.stringify(l[i]));
    if(same){ for(let i=log.length;i<l.length;i++) push(l[i]); UI.refresh(); }
    else { cfg=c; log=l.slice(); UI.closeModal(); Game.start(c); }
    UI.netStatus();
  }
  function hostLost(){
    if(isHost || migrating || !code) return;
    hostConn=null; migrating=true; UI.netStatus();
    migrate();
  }
  async function migrate(){
    const oldHostCid=hostCid, oldHostSeat=seatOfCid(hostCid);
    // orden de relevo: jugadores presentes por orden de asiento (o de llegada en la sala de espera)
    let cands, rank;
    if(cfg){ cands=[]; cfg.players.forEach((p,i)=>{ if(i!==oldHostSeat && !isAwayInLog(i)) cands.push(i); }); rank=cands.indexOf(me); }
    else { cands=lobby.players.filter(p=>p.cid!==oldHostCid).map(p=>p.cid); rank=cands.indexOf(cid); }
    for(let attempt=0; attempt<30 && migrating; attempt++){
      await U.wait(attempt===0? 700 : 1500);
      if(!migrating) return;
      if(peer && peer.disconnected && !peer.destroyed){ try{ peer.reconnect(); }catch(e){} }
      if(await connectHost()){ migrating=false; UI.netStatus(); return; }
      if(!migrating) return;
      if(rank>=0 && attempt>=rank*2){
        try{
          const p=await openPeer(PREFIX+code);
          if(!migrating){ p.destroy(); return; }
          try{ if(peer) peer.destroy(); }catch(e){}
          peer=p; migrating=false;
          becomeHost(oldHostSeat, oldHostCid);
          UI.toast('El anfitrión se ha ido: ahora la sala vive en tu dispositivo', false);
          return;
        }catch(e){ /* otro jugador ya ha recogido la sala */ }
      }
    }
    migrating=false; leave(true); UI.netError('Se ha perdido la conexión con la sala.');
  }

  // ================= latido =================
  // el reloj va en un Worker: los navegadores frenan los temporizadores de las pestañas en segundo plano
  // y parecería que el jugador se ha desconectado
  function every(ms,f){
    try{
      const url=URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`],{type:'text/javascript'}));
      const w=new Worker(url); w.onmessage=f;
      return ()=>{ w.terminate(); URL.revokeObjectURL(url); };
    }catch(e){ const t=setInterval(f,ms); return ()=>clearInterval(t); }
  }
  function stopTimer(){ if(timer) timer(); timer=null; }
  function startTimer(){
    stopTimer();
    let n=0;
    timer=every(2000,()=>{
      const now=Date.now();
      if(isHost){
        // si se pierde el servidor de salas, se insiste para que se pueda seguir entrando con el código
        if(++n%3===0 && peer && peer.disconnected && !peer.destroyed){ try{ peer.reconnect(); }catch(e){} }
        clients.forEach(cl=>{ if(now-cl.last>10000) drop(cl); });
        online=new Set(onlineList());
        broadcast({t:'ping',on:[...online]});
      } else if(hostConn){
        send({t:'ping'});
        if(now-lastHost>10000){ const c=hostConn; hostConn=null; try{ c.close(); }catch(e){} hostLost(); }
      }
    });
  }

  // ================= API pública =================
  function reset(){
    stopTimer(); clearTimeout(waitTimer);
    clients.forEach(cl=>{ try{ cl.conn.close(); }catch(e){} }); clients.clear();
    try{ if(hostConn) hostConn.close(); }catch(e){}
    try{ if(peer) peer.destroy(); }catch(e){}
    try{ if(relay) relay.close(); }catch(e){}
    peer=null; relay=null; hostConn=null; isHost=false; code=null; me=-1; hostCid=null; migrating=false;
    lobby={players:[]}; cfg=null; log=[]; pos=0; pending=null; online=new Set();
  }
  async function create(name){
    reset(); myName=name;
    let lastErr=null;
    for(let i=0;i<5 && !peer;i++){
      code=genCode();
      try{ peer=await openPeer(PREFIX+code); }catch(e){ lastErr=e; if(e.type!=='unavailable-id') break; }
    }
    if(!peer){ code=null; throw lastErr||new Error('No se pudo crear la sala'); }
    lobby={players:[{cid,name,color:PLAYER_COLORS[0].c}]};
    becomeHost(-1,null);
    setUrl(code);
    emitLobby();
  }
  async function join(c, name){
    reset(); myName=name; code=String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
    if(code.length<4) throw new Error('El código de sala no es válido');
    openRelay();
    try{ peer=await openPeer(); }catch(e){ if(!relay){ reset(); throw e; } }   // sin servidor de salas aún queda el respaldo
    const ok=await connectHost();
    if(!ok){
      const cc=code, none=joinErr==='none'; reset();
      throw new Error(none? `No hay ninguna sala abierta con el código ${cc}` : `No se ha podido conectar con la sala ${cc}. Comprueba el código y que el anfitrión siga con el juego abierto, o prueba con otra red.`);
    }
    setUrl(code);
    startTimer();
    UI.netStatus();
  }
  function leave(keepUrl){
    reset();
    if(G) Game.stop();
    if(!keepUrl) setUrl(null);
    UI.netStatus();
  }
  // el jugador de este PC hace algo en la partida
  function act(m){
    if(!cfg) return;
    if(isHost){ if(me<0) return; append(Object.assign({},m,{from:me})); }
    else send({t:'in',m});
  }
  function startGame(){
    if(!isHost || cfg) return;
    cfg=Game.makeConfig(lobby.players);
    log=[];
    me=cfg.players.findIndex(p=>p.cid===cid);
    clients.forEach(cl=>{ cl.seat=seatOfCid(cl.cid); sendTo(cl,{t:'game',cfg,log:[],seat:cl.seat,hostCid}); });
    UI.closeModal();
    Game.start(cfg);
  }
  function cycleColor(){
    if(cfg) return;
    if(isHost){ const p=lobby.players.find(x=>x.cid===cid); if(p){ p.color=nextColor(p.color); emitLobby(); } }
    else send({t:'color'});
  }
  // tras una partida: el anfitrión vuelve a abrir la sala de espera con quien siga conectado
  function backToLobby(){
    if(!isHost || !cfg) return;
    const keep=new Set(onlineList());
    const prev=cfg.players.filter(p=>keep.has(p.cid)).map(p=>({cid:p.cid,name:p.name,color:p.color}));
    clients.forEach(cl=>{ if(cl.cid && !prev.some(p=>p.cid===cl.cid) && prev.length<MAX_PLAYERS) prev.push({cid:cl.cid,name:cl.name,color:null}); });
    lobby={players:[]}; prev.forEach(p=>{ if(!p.color || lobby.players.some(x=>x.color===p.color)) p.color=freeColor(); lobby.players.push(p); });
    cfg=null; log=[]; me=-1;
    Game.stop();
    emitLobby();
  }
  function link(){ if(!code) return ''; const u=new URL(location.href); u.search=''; u.hash=''; u.searchParams.set('sala',code); return u.toString(); }

  window.addEventListener('pagehide',()=>{ try{ sessionStorage.setItem(CID_KEY,cid); }catch(e){} try{ if(peer) peer.destroy(); }catch(e){} });
  window.addEventListener('pageshow',e=>{ if(e.persisted){ try{ sessionStorage.removeItem(CID_KEY); }catch(_){} } });

  return {
    create, join, leave, act, startGame, cycleColor, backToLobby, link,
    halt, restart, next, onWait, size:()=>log.length,
    get me(){ return me; }, get cid(){ return cid; }, get code(){ return code; },
    isHost:()=>isHost, inRoom:()=>!!code, inGame:()=>!!cfg, lobby:()=>lobby, hostCid:()=>hostCid,
    isOnline:c=>online.has(c), migrating:()=>migrating, connected:()=>isHost || !!(hostConn&&hostConn.open),
    onlineCount:()=>online.size,
  };
})();
