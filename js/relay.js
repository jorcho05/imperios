'use strict';
/*
  Camino de respaldo para las salas online. Cuando dos PCs no pueden conectarse directamente (routers
  estrictos, redes móviles, cortafuegos...), los mensajes pasan por servidores MQTT públicos (WebSocket).

  - Todo va cifrado (AES-GCM) con una clave que sale del código de sala; el nombre del canal también.
  - Se usan varios servidores a la vez: basta con que anfitrión y jugador coincidan en uno.
  - Cada conexión imita a las de PeerJS (on/send/close/open), así net.js trata igual los dos caminos.
  - Los mensajes van numerados: si se pierde alguno, se vuelve a pedir.
*/
const Relay = (function(){
  const LIB='https://cdn.jsdelivr.net/npm/mqtt@5.10.4/dist/mqtt.min.js';
  const BROKERS=['wss://broker.hivemq.com:8884/mqtt','wss://broker.emqx.io:8084/mqtt','wss://mqtt.eclipseprojects.io:443/mqtt'];
  const KEEP=400;                     // mensajes enviados que se guardan por si hay que repetirlos
  const rnd=()=>[...crypto.getRandomValues(new Uint8Array(10))].map(b=>b.toString(16).padStart(2,'0')).join('');

  let libP=null;
  function loadLib(){
    if(!libP) libP=new Promise((res,rej)=>{
      const s=document.createElement('script'); s.src=LIB;
      s.onload=()=>res(); s.onerror=()=>{ libP=null; s.remove(); rej(new Error('No se ha podido cargar la librería de respaldo')); };
      document.head.appendChild(s);
    });
    return libP;
  }
  async function derive(code){
    const enc=new TextEncoder();
    const base=await crypto.subtle.importKey('raw',enc.encode(code),'PBKDF2',false,['deriveBits']);
    const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('imperios-relay-v1'),iterations:200000},base,384));
    const key=await crypto.subtle.importKey('raw',bits.slice(0,32),'AES-GCM',false,['encrypt','decrypt']);
    return {key, topic:'imperios/v1/'+[...bits.slice(32)].map(b=>b.toString(16).padStart(2,'0')).join('')};
  }

  // conexión con la misma forma que una DataConnection de PeerJS
  function makeConn(id, raw, onClosed){
    const hs={}, out=[];
    let nOut=0, nIn=0, lastNak=0;
    const emit=(e,x)=>(hs[e]||[]).slice().forEach(f=>f(x));
    const c={
      connectionId:id, peer:id, open:false,
      on(e,f){ (hs[e]=hs[e]||[]).push(f); },
      send(d){
        if(!c.open) return;
        const s=JSON.stringify({f:id,k:'d',n:nOut++,d});
        out.push(s); if(out.length>KEEP) out.shift();
        raw(s);
      },
      close(){ if(c.closed) return; raw(JSON.stringify({f:id,k:'x'})); c._end(); },
      _open(){ if(c.open||c.closed) return; c.open=true; emit('open'); },
      _end(){ if(c.closed) return; c.closed=true; c.open=false; onClosed(); emit('close'); },
      _recv(o){
        if(o.k==='x') c._end();
        else if(o.k==='nak'){
          const first=nOut-out.length;
          if(o.n<first) c.close(); else out.slice(o.n-first).forEach(raw);
        }
        else if(o.k==='d'){
          if(o.n===nIn){ nIn++; emit('data',o.d); }
          else if(o.n>nIn && Date.now()-lastNak>500){ lastNak=Date.now(); raw(JSON.stringify({f:id,k:'nak',n:nIn})); }
        }
      },
    };
    return c;
  }

  // canal de una sala: sirve tanto para alojarla (host) como para unirse (connect)
  function open(code){
    const sid=rnd(), brokers=[], conns=new Map();     // id -> {conn, b} (b: servidor por el que va)
    let sec=null, onConn=null, closed=false, count=0;
    let outQ=Promise.resolve(), inQ=Promise.resolve(), readyRes;
    const ready=new Promise(r=>{ readyRes=r; });

    // las colas mantienen el orden aunque el cifrado sea asíncrono
    function pub(b, sub, s){
      outQ=outQ.then(async()=>{
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},sec.key,new TextEncoder().encode(s)));
        const p=new Uint8Array(12+ct.length); p.set(iv); p.set(ct,12);
        b.c.publish(sec.topic+sub,p,{qos:1});
      }).catch(()=>{});
    }
    function onRaw(b, topic, p){
      inQ=inQ.then(async()=>{
        const u=Uint8Array.from(p);
        const o=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(0,12)},sec.key,u.slice(12))));
        if(closed || !o || typeof o.f!=='string') return;
        if(topic===sec.topic+'/h') fromClient(b,o); else fromHost(b,o);
      }).catch(e=>{ if(!(e instanceof DOMException)) console.error(e); });
    }
    function fromClient(b,o){
      if(!onConn) return;
      const back='/c/'+o.f.split('.')[0], x=conns.get(o.f);
      if(o.k==='o'){
        if(x && x.b!==b) return;
        if(!x){
          const conn=makeConn(o.f,s=>pub(b,back,s),()=>conns.delete(o.f));
          conns.set(o.f,{conn,b}); onConn(conn);
        }
        pub(b,back,JSON.stringify({f:o.f,k:'a'}));
        if(!x) conns.get(o.f).conn._open();
      }
      else if(x) x.conn._recv(o);
      else if(o.k==='d') pub(b,back,JSON.stringify({f:o.f,k:'x'}));   // conexión que ya no existe: que se reconecte
    }
    function fromHost(b,o){
      const x=conns.get(o.f); if(!x) return;
      if(o.k==='a'){ if(!x.b){ x.b=b; x.conn._open(); } }
      else if(x.b===b) x.conn._recv(o);
    }
    function listen(b){
      const subs=[sec.topic+'/c/'+sid]; if(onConn) subs.push(sec.topic+'/h');
      b.c.subscribe(subs,{qos:1},err=>{ if(!err){ b.ok=true; readyRes(); } });
    }

    (async()=>{
      const r=await Promise.all([derive(code),loadLib()]);
      if(closed) return;
      sec=r[0];
      for(const url of BROKERS){
        const b={ok:false, c:mqtt.connect(url,{clientId:'imp'+rnd(),reconnectPeriod:3000,connectTimeout:8000,keepalive:30,resubscribe:false})};
        brokers.push(b);
        b.c.on('connect',()=>listen(b));
        b.c.on('close',()=>{ b.ok=false; });
        b.c.on('error',()=>{});
        b.c.on('message',(t,p)=>onRaw(b,t,p));
      }
    })().catch(e=>console.warn('Respaldo no disponible:',e.message));

    return {
      ready,
      host(f){ onConn=f; brokers.forEach(b=>{ if(b.c.connected) listen(b); }); },
      connect(){
        const id=sid+'.'+(++count), x={b:null};
        const all=s=>brokers.forEach(b=>{ if(b.ok) pub(b,'/h',s); });
        x.conn=makeConn(id,s=>{ if(x.b) pub(x.b,'/h',s); else all(s); },()=>{ conns.delete(id); clearInterval(t); });
        conns.set(id,x);
        const knock=()=>{ if(x.b){ clearInterval(t); return; } all(JSON.stringify({f:id,k:'o'})); };
        const t=setInterval(knock,1000);
        ready.then(()=>{ if(!x.conn.closed) knock(); });
        return x.conn;
      },
      close(){
        if(closed) return;
        [...conns.values()].forEach(x=>x.conn.close());
        closed=true; onConn=null;
        outQ.then(()=>brokers.forEach(b=>b.c.end(!b.c.connected)));   // deja salir antes los últimos mensajes
      },
    };
  }
  return { open, supported:()=>typeof WebSocket!=='undefined' && !!(window.crypto && crypto.subtle) };
})();
