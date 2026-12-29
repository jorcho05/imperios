'use strict';
/*
  Reglas (estilo Catán + ataques), estado de la partida y ejecución de acciones.

  Partida online en "lockstep": todas las acciones de los jugadores pasan por el anfitrión, que las
  ordena y las reenvía a todos (ver net.js). Cada PC ejecuta exactamente las mismas acciones en el
  mismo orden con este mismo código, y el azar sale de un generador con semilla guardada en G.
  Así todos tienen el mismo estado y cada uno ve sus propias animaciones.
*/

const RES=['food','wood','metal','energy','gold'];
const RES_ES={food:'Alimentos',wood:'Madera',metal:'Metal',energy:'Energía',gold:'Oro'};
const RES_ICON={food:'🌾',wood:'🪵',metal:'⛏️',energy:'⚡',gold:'🪙'};
const RES_ES1={food:'Alimento',wood:'Madera',metal:'Metal',energy:'Energía',gold:'Oro'};
const TER={
  food:{name:'Agrícola',color:'#d8c457'},
  wood:{name:'Forestal',color:'#3f9a4a'},
  metal:{name:'Minero',color:'#9aa3ad'},
  energy:{name:'Energético',color:'#e0843a'},
  gold:{name:'Aurífero',color:'#f2c43a'},
};
const PLAYER_COLORS=[
  {c:'#e63946',n:'Rojo'},{c:'#3a86ff',n:'Azul'},{c:'#38d86b',n:'Verde'},{c:'#ffd23f',n:'Amarillo'},{c:'#a35cff',n:'Morado'},
  {c:'#ff8c1a',n:'Naranja'},{c:'#18e0d0',n:'Turquesa'},{c:'#ff5fb0',n:'Rosa'}
];
const LINK_ES={road:'Carretera',bridge:'Puente',boat:'Ruta en barco',plane:'Ruta aérea'};
const COST={
  road:{wood:1,metal:1},
  bridge:{wood:2,metal:1},
  boat:{wood:1,energy:1},
  plane:{metal:1,energy:1,gold:1},
  occupy:{wood:1,metal:1,food:1,gold:1},
  city:{food:2,metal:3},
  recruit:{food:1,energy:1},
};
const NET_MIN=5, ARMY_MIN=3, MAX_PLAYERS=6;
const MAIN_CMDS=new Set(['connect','occupy','city','recruit','attack','bank','offer','end']);

let G=null;

const Game = (function(){
  const U=Util;
  let built=new Set(), gen=0, replay=false, idle=true;

  // ---------- azar reproducible (mulberry32, estado en G.rs) ----------
  function rnd(){ let t=(G.rs=(G.rs+0x6D2B79F5)|0); t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; }
  const d6=()=>1+Math.floor(rnd()*6);
  const tick=ms=>replay? Promise.resolve() : U.wait(ms);

  // ---------- utilidades ----------
  const P=pi=>G.players[pi];
  const cur=()=>G.players[G.turn];
  function pn(pi){ const p=P(pi); return `<b style="color:${p.color}">${U.esc(p.name)}</b>`; }
  function cn(c){ return `<b>${U.esc(MAP.countries[c].nameEs)}</b>`; }
  function log(html){ G.log.unshift(html); if(G.log.length>160) G.log.length=160; if(!replay) UI.renderLog(); }
  function owned(pi){ const out=[]; for(let i=0;i<G.cs.length;i++) if(G.cs[i].owner===pi) out.push(i); return out; }
  function total(p){ return RES.reduce((s,r)=>s+p.res[r],0); }
  function canAfford(p,c){ for(const r in c) if(p.res[r]<c[r]) return false; return true; }
  function pay(p,c){ for(const r in c) p.res[r]-=c[r]; }
  function missing(p,c){
    const m=[]; for(const r in c){ const d=c[r]-p.res[r]; if(d>0) m.push(`${d} ${d>1?RES_ES[r]:RES_ES1[r]}`); }
    return m.length? 'Te falta: '+m.join(', ') : null;
  }
  function fmtRes(o){ return RES.filter(r=>o[r]).map(r=>`${o[r]} ${o[r]>1?RES_ES[r]:RES_ES1[r]}`).join(', ')||'nada'; }
  function troops(pi){ let t=0; G.cs.forEach(s=>{ if(s.owner===pi) t+=s.troops; }); return t; }
  function rebuildBuilt(){ built=new Set(G.conns.map(c=>c.l)); }
  function isBuilt(l){ return built.has(l); }
  function linkBetween(a,b){ const id=MAP.linkKey.get(MAP.key(a,b)); return id==null?-1:id; }
  function other(L,c){ return L.a===c? L.b : L.a; }
  function production(c){ return G.cs[c].city?2:1; }
  const ui=f=>{ if(!replay) f(); };
  const refresh=()=>ui(()=>UI.refresh());

  // ---------- puntos ----------
  function netCount(pi){ return G.conns.filter(c=>c.owner===pi).length; }
  function updateBonuses(){
    const upd=(key,val,min,label)=>{
      let holder=G[key]; const hv= holder>=0 ? val(holder) : 0;
      let best=holder, bv=hv;
      G.players.forEach(p=>{ if(!p.alive) return; const v=val(p.id); if(v>=min && v>bv){ bv=v; best=p.id; } });
      if(holder>=0 && (hv<min || !P(holder).alive)){ best=-1; bv=0; G.players.forEach(p=>{ if(!p.alive) return; const v=val(p.id); if(v>=min && v>bv){ bv=v; best=p.id; } }); }
      if(best!==holder){ G[key]=best; if(best>=0) log(`★ ${pn(best)} consigue <b>${label}</b> (+2 puntos)`); }
    };
    upd('netHolder',netCount,NET_MIN,'la Mayor red');
    upd('armyHolder',pi=>P(pi).conquests,ARMY_MIN,'el Mayor ejército');
  }
  function vp(pi){
    const o=owned(pi); let city=0; o.forEach(c=>{ if(G.cs[c].city) city++; });
    const net=G.netHolder===pi?2:0, army=G.armyHolder===pi?2:0;
    return {total:o.length+city+net+army, countries:o.length, city, net, army};
  }

  // ---------- generación de materiales y números (solo en el anfitrión, al crear la partida) ----------
  function matWeights(lat, lon){
    const w={food:5,wood:5,metal:4,energy:4,gold:3};
    const a=Math.abs(lat);
    if(a>55){ w.wood+=4; w.metal+=2; w.food-=3; }
    else if(a<15){ w.wood+=3; w.food+=2; w.gold+=1; }
    else if(a>=25&&a<50){ w.food+=3; }
    const desert=(lat>14&&lat<35&&lon>-17&&lon<62)||(lat>-32&&lat<-18&&lon>113&&lon<145)||(lat>35&&lat<48&&lon>50&&lon<105)||
      (lat>25&&lat<38&&lon>-118&&lon<-103);
    if(desert){ w.energy+=9; w.food=1; w.wood=0.5; w.gold+=1; }
    const mount=(lon>-82&&lon<-64&&lat<12&&lat>-55)||(lat>25&&lat<45&&lon>65&&lon<105)||(lat>35&&lat<65&&lon>-130&&lon<-104)||(lat>-35&&lat<-15&&lon>14&&lon<35);
    if(mount){ w.metal+=5; w.gold+=3; }
    for(const r of RES) w[r]=Math.max(0.3,w[r]);
    return w;
  }
  function genCountryData(){
    const N=MAP.countries.length, quota=Math.ceil(N/5)+1, cnt={food:0,wood:0,metal:0,energy:0,gold:0};
    const mats=new Array(N);
    U.shuffle(MAP.countries.map(c=>c.i)).forEach(ci=>{
      const C=MAP.countries[ci], w=matWeights(C.lat,C.lon);
      let sum=0; const opts=RES.filter(r=>cnt[r]<quota); opts.forEach(r=>sum+=w[r]);
      let x=Math.random()*sum, pick=opts[0];
      for(const r of opts){ x-=w[r]; if(x<=0){ pick=r; break; } }
      mats[ci]=pick; cnt[pick]++;
    });
    const bag=[2,3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,11,12];
    let nums=[]; while(nums.length<N) nums=nums.concat(U.shuffle(bag.slice()));
    nums=U.shuffle(nums.slice(0,N));
    const hot=n=>n===6||n===8;
    for(let pass=0;pass<3;pass++) for(let i=0;i<N;i++){
      if(!hot(nums[i]) || !MAP.countries[i].land.some(j=>hot(nums[j]))) continue;
      for(let t=0;t<40;t++){ const j=Math.floor(Math.random()*N);
        if(hot(nums[j]) || MAP.countries[j].land.some(k=>k!==i&&hot(nums[k]))) continue;
        [nums[i],nums[j]]=[nums[j],nums[i]]; break; }
    }
    return mats.map((m,i)=>({mat:m,num:nums[i]}));
  }
  // el anfitrión manda su red de conexiones para que todos los PCs usen exactamente la misma
  function exportTopo(){ return { links:MAP.links.map(L=>[L.a,L.b,L.type,+L.d.toFixed(2),L.ax,L.ay,L.bx,L.by]), land:MAP.countries.map(C=>C.land) }; }
  function applyTopo(t){
    if(!t || !t.links || !t.land || t.land.length!==MAP.countries.length) return;
    MAP.links=t.links.map((x,id)=>({id,a:x[0],b:x[1],type:x[2],d:x[3],ax:x[4],ay:x[5],bx:x[6],by:x[7]}));
    MAP.linkKey=new Map(); MAP.links.forEach(L=>MAP.linkKey.set(MAP.key(L.a,L.b),L.id));
    MAP.countries.forEach((C,i)=>{ C.links=[]; C.land=t.land[i]; });
    MAP.links.forEach(L=>{ MAP.countries[L.a].links.push(L.id); MAP.countries[L.b].links.push(L.id); });
  }
  // configuración de una partida nueva (la crea el anfitrión y la reciben todos)
  function makeConfig(players){
    return { seed:(Math.random()*2147483647)|0, players:players.map(p=>({name:p.name,color:p.color,cid:p.cid})),
      cs:genCountryData(), topo:exportTopo(), target: players.length>=5?8:10, made:Date.now() };
  }

  // ---------- objetivos ----------
  function connectTargets(pi, from){
    if(G.cs[from].owner!==pi) return [];
    return MAP.countries[from].links.filter(l=>!built.has(l)).map(l=>{ const L=MAP.links[l]; return {c:other(L,from), l, type:L.type}; });
  }
  function builtNeighbors(c){ return MAP.countries[c].links.filter(l=>built.has(l)).map(l=>other(MAP.links[l],c)); }
  function occupyTargets(pi, from){
    const src= from!=null? [from] : owned(pi); const s=new Set();
    src.forEach(c=>builtNeighbors(c).forEach(n=>{ if(G.cs[n].owner<0) s.add(n); }));
    return [...s];
  }
  function attackTargets(from){
    const pi=G.cs[from].owner;
    return builtNeighbors(from).filter(n=>G.cs[n].owner>=0 && G.cs[n].owner!==pi);
  }
  function attackSources(pi){ return owned(pi).filter(c=>G.cs[c].troops>=2 && attackTargets(c).length>0); }
  function freeCountries(){ return MAP.countries.filter(C=>G.cs[C.i].owner<0).map(C=>C.i); }

  // ---------- motivos (para los botones del jugador de este PC) ----------
  function myTurnReady(pi){ return G && G.wait && G.wait.pis.includes(pi) && G.turn===pi; }
  function baseReason(pi, needMain){
    if(!G) return 'No hay ninguna partida en curso';
    if(G.phase==='over') return 'La partida ha terminado';
    if(pi==null || pi<0) return 'Estás mirando la partida como espectador';
    if(G.phase==='setup') return 'Primero termina la colocación inicial';
    if(pi!==G.turn) return `No es tu turno: juega ${P(G.turn).name}`;
    if(!myTurnReady(pi) || (G.wait.k!=='roll' && G.wait.k!=='main')) return 'Espera a que termine la acción en curso';
    if(needMain!==false && G.phase==='roll') return 'Primero tira los dados';
    return null;
  }
  function reason(kind, pi){
    if(pi==null) pi=Net.me;
    if(kind==='roll'){ const b=baseReason(pi,false); if(b) return b; return G.phase==='roll'? null : 'Ya has tirado los dados este turno'; }
    const b=baseReason(pi,true); if(b) return b;
    const p=P(pi);
    switch(kind){
      case 'end': return null;
      case 'trade': return total(p)===0? 'No tienes materiales para comerciar' : null;
      case 'recruit': return missing(p,COST.recruit);
      case 'city': { const m=missing(p,COST.city); if(m) return m; if(!owned(pi).some(c=>!G.cs[c].city)) return 'Todos tus territorios ya tienen Ciudad'; return null; }
    }
    return null;
  }
  function canAct(pi){ return !reason('end',pi); }

  // ================= bucle de ejecución =================
  // espera la siguiente entrada válida del registro de la sala
  async function input(wait){
    const myGen=gen;
    G.wait=wait; G.waitId=(G.waitId||0)+1;
    announce();
    while(true){
      idle=true;
      const m=await Net.next(myGen);
      idle=false;
      if(myGen!==gen) return new Promise(()=>{});   // partida reiniciada: esta cadena se abandona
      if(m.k==='away'||m.k==='back'){ sys(m); announce(); continue; }
      if(matches(wait,m)){ G.wait=null; refresh(); return m; }
    }
  }
  function announce(){ refresh(); if(!replay){ UI.onWait(G.wait); Net.onWait(G.wait); } }
  function matches(w,m){
    if(!w || m.from==null) return false;
    switch(w.k){
      case 'place': return m.k==='place' && m.from===w.pis[0];
      case 'roll': return m.k==='roll' && m.from===w.pis[0];
      case 'main': return MAIN_CMDS.has(m.k) && m.from===w.pis[0];
      case 'discard': return m.k==='discard' && w.pis.includes(m.from);
      case 'block': return m.k==='block' && m.from===w.pis[0];
      case 'reply': return m.k==='reply' && m.from===w.pis[0];
    }
    return false;
  }
  function sys(m){
    const p=P(m.pi); if(!p) return;
    if(m.k==='away' && !p.away){ p.away=true; log(`🔌 ${pn(m.pi)} se ha desconectado: sus turnos se pasarán solos hasta que vuelva`); }
    if(m.k==='back' && p.away){ p.away=false; log(`🔌 ${pn(m.pi)} ha vuelto a la partida`); }
  }
  function expected(){
    if(G.phase==='setup') return {k:'place', pis:[G.setup.order[G.setup.step]]};
    if(G.phase==='roll') return {k:'roll', pis:[G.turn]};
    if(G.phase==='main') return {k:'main', pis:[G.turn]};
    return null;
  }
  async function run(myGen){
    try{
      if(G.setup.step===0 && G.phase==='setup'){
        log(`Nueva partida: ${G.players.length} jugadores. Gana quien llegue a <b>${G.target}</b> puntos.`);
        await setupStep();
      }
      while(myGen===gen && G.phase!=='over'){
        const m=await input(expected());
        if(myGen!==gen) return;
        try{ await exec(m); }catch(e){ console.error('Error al ejecutar',m,e); }
      }
      if(myGen===gen){ G.wait=null; refresh(); }
    }catch(e){ console.error(e); }
  }
  async function exec(m){
    const pi=m.from;
    switch(m.k){
      case 'place': return place(pi,m.c);
      case 'roll': return roll(pi);
      case 'end': return endTurn(pi);
      case 'connect': return connect(pi,m.a,m.b);
      case 'occupy': return occupy(pi,m.c);
      case 'city': return buildCity(pi,m.c);
      case 'recruit': return recruit(pi,m.c);
      case 'attack': return attack(pi,m.a,m.b);
      case 'bank': return bankTrade(pi,m.give,m.get);
      case 'offer': return playerTrade(pi,m.to,m.give,m.get);
    }
  }

  // ---------- arranque / reinicio de la partida en este PC ----------
  // cfg: configuración del anfitrión. Las acciones ya jugadas (registro de Net) se reproducen al instante.
  async function start(cfg){
    gen++; Net.halt();
    replay=true; FX.setInstant(true); FX.skip();
    for(let t=0;t<200 && !idle;t++) await U.wait(10);   // deja que la cadena anterior se detenga
    R.clearVis(); UI.setMode(null);
    applyTopo(cfg.topo);
    const n=cfg.players.length;
    G={ v:5, sig:MAP.sig, made:cfg.made,
      players: cfg.players.map((c,i)=>({id:i,name:c.name,color:c.color,cid:c.cid,
        res:{food:0,wood:0,metal:0,energy:0,gold:0}, capital:-1, alive:true, picks:0, conquests:0, away:false})),
      cs: cfg.cs.map(x=>({owner:-1,troops:0,mat:x.mat,num:x.num,city:false})), conns:[], turn:0, round:1, phase:'setup',
      setup:{order:[], step:0}, blocked:-1, dice:null, attacksLeft:3,
      log:[], winner:-1, target:cfg.target||10, netHolder:-1, armyHolder:-1, rs:cfg.seed|0, wait:null, waitId:0 };
    for(let i=0;i<n;i++) G.setup.order.push(i);
    for(let i=n-1;i>=0;i--) G.setup.order.push(i);
    rebuildBuilt();
    Net.restart(gen);
    if(!Net.size()){ replay=false; FX.setInstant(false); }
    R.markDirty(); UI.refresh(); UI.setPlaying(true); R.home();
    run(gen);
  }
  // el registro se ha agotado: termina la reproducción rápida y se vuelve al ritmo normal
  function caughtUp(){
    if(!replay) return;
    replay=false; FX.setInstant(false);
    R.markDirty(); UI.refresh(); UI.renderLog();
    if(G.phase==='over') UI.showVictory();
    else { UI.onWait(G.wait); Net.onWait(G.wait); }
  }
  function stop(){ gen++; G=null; replay=false; FX.setInstant(false); FX.skip(); R.clearVis(); R.markDirty(); UI.setPlaying(false); }

  // ---------- colocación inicial ----------
  async function setupStep(){
    await tick(30);
    if(G.setup.step>=G.setup.order.length){
      G.phase='roll'; G.turn=0; G.round=1;
      log('¡Termina la colocación! Comienza la partida.');
      return startTurn();
    }
    const pi=G.setup.order[G.setup.step]; G.turn=pi; const p=P(pi);
    refresh();
    const mine=pi===Net.me;
    await FX.banner(mine? (p.picks===0?'¡Elige tu capital!':'¡Elige tu 2º territorio!') : (p.picks===0? `${p.name}: elige capital` : `${p.name}: 2º territorio`), p.color, mine?'yourturn':'banner');
  }
  async function place(pi,c){
    if(G.phase!=='setup' || G.setup.order[G.setup.step]!==pi || !(c>=0&&c<G.cs.length) || G.cs[c].owner>=0) return false;
    const p=P(pi), first=p.picks===0;
    G.cs[c].owner=pi; G.cs[c].troops=first?3:2;
    if(first) p.capital=c;
    refresh(); ui(()=>UI.focus(c));
    await FX.claim(c,p.color,{owner:-1,troops:0});
    if(!first){
      const near=MAP.countries[c].land.slice(0,2);
      if(near.length<2) MAP.countries[c].links.map(l=>other(MAP.links[l],c)).forEach(n=>{ if(near.length<2&&!near.includes(n)) near.push(n); });
      const items=[{c,res:G.cs[c].mat,amt:1,pi}].concat(near.map(n=>({c:n,res:G.cs[n].mat,amt:1,pi})));
      items.forEach(it=>p.res[it.res]+=1);
      await FX.produce(items);
      log(`${pn(pi)} ocupa ${cn(c)} y recibe ${items.map(it=>RES_ES1[it.res]).join(', ')}`);
    } else log(`${pn(pi)} establece su capital en ${cn(c)}`);
    p.picks++; G.setup.step++;
    refresh();
    await setupStep();
    return true;
  }

  // ---------- turno ----------
  async function startTurn(){
    await tick(30);
    const pi=G.turn, p=P(pi);
    G.phase='roll'; G.attacksLeft=3;
    refresh();
    const mine=pi===Net.me;
    await FX.banner(mine? '¡Tu turno!' : `Turno de ${p.name}`, p.color, mine?'yourturn':'banner');
  }
  async function roll(pi){
    if(G.phase!=='roll' || G.turn!==pi) return;
    const d1=d6(), d2=d6(), s=d1+d2; G.dice=[d1,d2];
    await FX.dice(d1,d2);
    log(`${pn(pi)} tira los dados: ${d1} + ${d2} = <b>${s}</b>`);
    refresh();
    if(s===7) await crisis(pi); else await produce(s);
    await capitalBonus(pi);
    G.phase='main';
    refresh();
  }
  async function produce(s){
    const items=[];
    for(let c=0;c<G.cs.length;c++){
      const st=G.cs[c]; if(st.num!==s || st.owner<0) continue;
      if(G.blocked===c){ log(`${cn(c)} está <b style="color:#ff5d6c">corrupto</b> y no produce`); continue; }
      const amt=production(c); P(st.owner).res[st.mat]+=amt;
      items.push({c,res:st.mat,amt,pi:st.owner});
    }
    if(!items.length){ log('Nadie produce con ese número'); return; }
    const per={}; items.forEach(it=>{ per[it.pi]=per[it.pi]||{}; per[it.pi][it.res]=(per[it.pi][it.res]||0)+it.amt; });
    Object.keys(per).forEach(pi=>log(`${pn(+pi)} produce ${fmtRes(per[pi])}`));
    await FX.produce(items);
    refresh();
  }
  async function crisis(pi){
    await FX.crisis();
    log('<b style="color:#ff6b6b">¡Crisis!</b> Ha salido un 7: no hay producción.');
    // descartes: todos los afectados eligen a la vez, cada uno en su PC
    const need={};
    G.players.forEach(q=>{ if(!q.alive) return; const t=total(q); if(t>7) need[q.id]=Math.floor(t/2); });
    if(Object.keys(need).length) log(`Quien tiene más de 7 materiales descarta la mitad: ${Object.keys(need).map(j=>pn(+j)).join(', ')}`);
    const tag=(G.waitId||0)+1;   // identifica esta crisis (no cambia mientras van llegando los descartes)
    while(Object.keys(need).length){
      const m=await input({k:'discard', tag, pis:Object.keys(need).map(Number), need:Object.assign({},need)});
      const j=m.from, q=P(j), n=need[j], sel=m.sel||{};
      let sum=0; RES.forEach(r=>{ const v=Math.max(0,Math.min(q.res[r], sel[r]|0, n-sum)); q.res[r]-=v; sum+=v; });
      while(sum<n){ const r=RES.reduce((a,b)=>q.res[a]>=q.res[b]?a:b); if(q.res[r]<=0) break; q.res[r]--; sum++; }
      delete need[j];
      log(`${pn(j)} descarta ${sum} materiales`);
      refresh();
    }
    // el ladrón: el jugador activo elige el territorio que queda corrupto (no puede repetir el mismo)
    let c=-1;
    while(true){
      const m=await input({k:'block', pis:[pi]});
      if(m.c>=0 && m.c<G.cs.length && m.c!==G.blocked){ c=m.c; break; }
    }
    G.blocked=c; R.markDirty();
    ui(()=>UI.focus(c));
    await FX.bandit(c);
    const o=G.cs[c].owner;
    log(`${pn(pi)} envía el ladrón a ${cn(c)}${o>=0?' de '+pn(o):''}: queda <b style="color:#ff5d6c">corrupto</b> y no producirá`);
    if(o>=0 && o!==pi && total(P(o))>0){
      const bag=[]; RES.forEach(r=>{ for(let i=0;i<P(o).res[r];i++) bag.push(r); });
      const r=bag[Math.floor(rnd()*bag.length)];
      P(o).res[r]--; P(pi).res[r]++;
      log(`${pn(pi)} roba 1 material a ${pn(o)}`);
      await FX.steal(c,pi,r);
    }
    refresh();
  }
  // Bonus de capital (regla propia): 1 de su material cada turno.
  // Igual que en Catán una casilla con el ladrón no produce, una capital corrupta tampoco da su bonus.
  async function capitalBonus(pi){
    const p=P(pi);
    if(p.capital<0 || G.cs[p.capital].owner!==pi) return;
    if(G.blocked===p.capital){ log(`La capital de ${pn(pi)} está <b style="color:#ff5d6c">corrupta</b>: no da su material extra`); return; }
    const r=G.cs[p.capital].mat; p.res[r]++;
    log(`${pn(pi)} recibe 1 ${RES_ES1[r]} de su capital`);
    await FX.produce([{c:p.capital,res:r,amt:1,pi}]);
    refresh();
  }
  function nextAlive(from){
    const n=G.players.length;
    for(let k=1;k<=n;k++){ const j=(from+k)%n; if(G.players[j].alive) return j; }
    return from;
  }
  async function endTurn(pi){
    if(G.phase!=='main' || G.turn!==pi) return;
    ui(()=>UI.setMode(null));
    const nx=nextAlive(pi); if(nx<=pi) G.round++;
    G.turn=nx;
    log(`— Fin del turno de ${pn(pi)} —`);
    await startTurn();
  }

  // ---------- después de cada acción ----------
  async function after(pi){
    G.players.forEach(p=>{ if(p.alive && owned(p.id).length===0){ p.alive=false; if(p.capital>=0) p.capital=-1; log(`☠ ${pn(p.id)} ha sido eliminado`); } });
    updateBonuses();
    let winner=-1;
    const alive=G.players.filter(p=>p.alive);
    if(alive.length===1 && G.players.length>1) winner=alive[0].id;
    else { const order=[pi].concat(G.players.map(p=>p.id).filter(i=>i!==pi));
      for(const i of order){ if(P(i).alive && vp(i).total>=G.target){ winner=i; break; } } }
    if(winner>=0){
      G.phase='over'; G.winner=winner; G.wait=null;
      log(`🏆 ${pn(winner)} gana la partida con ${vp(winner).total} puntos`);
      ui(()=>{ UI.closeModal(); UI.setMode(null); UI.refresh(); });
      await FX.victory(winner);
      ui(()=>UI.showVictory(true));
      return true;
    }
    refresh(); ui(()=>UI.updateTargets());
    return false;
  }
  const isActive=pi=>G.phase==='main' && G.turn===pi;
  const okC=c=>Number.isInteger(c) && c>=0 && c<G.cs.length;

  // ---------- acciones ----------
  async function connect(pi, from, to){
    if(!okC(from)||!okC(to)) return false;
    const l=linkBetween(from,to); if(l<0) return false;
    const L=MAP.links[l], p=P(pi), c=COST[L.type];
    if(!isActive(pi) || G.cs[from].owner!==pi || built.has(l) || !canAfford(p,c)) return false;
    pay(p,c); G.conns.push({l,owner:pi}); built.add(l);
    const art={road:'una carretera',bridge:'un puente',boat:'una ruta en barco',plane:'una ruta aérea'}[L.type];
    log(`${pn(pi)} construye ${art} entre ${cn(from)} y ${cn(to)}`);
    refresh(); ui(()=>UI.focus(to));
    await FX.connect(L,p.color);
    await after(pi); return true;
  }
  async function occupy(pi, c){
    const p=P(pi);
    if(!isActive(pi) || !okC(c) || G.cs[c].owner>=0 || !canAfford(p,COST.occupy) || !occupyTargets(pi).includes(c)) return false;
    pay(p,COST.occupy); G.cs[c].owner=pi; G.cs[c].troops=1;
    log(`${pn(pi)} ocupa ${cn(c)}`);
    refresh(); ui(()=>UI.focus(c));
    await FX.claim(c,p.color,{owner:-1,troops:0});
    await after(pi); return true;
  }
  async function buildCity(pi, c){
    const p=P(pi);
    if(!isActive(pi) || !okC(c) || G.cs[c].owner!==pi || G.cs[c].city || !canAfford(p,COST.city)) return false;
    pay(p,COST.city); G.cs[c].city=true;
    log(`${pn(pi)} construye una <b>Ciudad</b> en ${cn(c)} (producción doble)`);
    refresh(); ui(()=>UI.focus(c));
    await FX.build(c,'city',p.color);
    await after(pi); return true;
  }
  async function recruit(pi, c){
    const p=P(pi);
    if(!isActive(pi) || !okC(c) || G.cs[c].owner!==pi || !canAfford(p,COST.recruit)) return false;
    pay(p,COST.recruit); const old=G.cs[c].troops; G.cs[c].troops++;
    log(`${pn(pi)} recluta 1 tropa en ${cn(c)}`);
    refresh(); ui(()=>UI.focus(c));
    await FX.recruit(c,1,p.color,old);
    await after(pi); return true;
  }
  async function attack(pi, a, b){
    if(!isActive(pi) || G.attacksLeft<=0 || !okC(a) || !okC(b)) return null;
    const A=G.cs[a], D=G.cs[b];
    if(A.owner!==pi || A.troops<2 || D.owner<0 || D.owner===pi || !attackTargets(a).includes(b)) return null;
    const dp=D.owner, pA=P(pi), pD=P(dp);
    const na=Math.min(3,A.troops-1), nd=Math.min(2,D.troops);
    const ra=[...Array(na)].map(d6).sort((x,y)=>y-x);
    const rd=[...Array(nd)].map(d6).sort((x,y)=>y-x);
    let la=0, ld=0; const pairs=[];
    for(let i=0;i<Math.min(na,nd);i++){ const win=ra[i]>rd[i]; pairs.push(win); if(win) ld++; else la++; }
    const oa=A.troops, od=D.troops;
    A.troops-=la; D.troops-=ld; G.attacksLeft--;
    let conquered=false, wasCap=false;
    if(D.troops<=0){
      conquered=true; D.owner=pi; D.troops=na; A.troops-=na; pA.conquests++;
      if(pD.capital===b){ pD.capital=-1; wasCap=true; }
    }
    log(`${pn(pi)} ataca ${cn(b)} de ${pn(dp)}: [${ra.join(',')}] contra [${rd.join(',')}] → pierde ${la}, el defensor pierde ${ld}`);
    if(conquered) log(`⚑ ${pn(pi)} conquista ${cn(b)}${wasCap?' (¡era la capital de '+pn(dp)+'!)':''}`);
    refresh();
    const L=MAP.links[linkBetween(a,b)];
    R.setVis(a,{troops:oa}); R.setVis(b,{troops:od,owner:dp});
    ui(()=>UI.frame(a,b));
    await FX.attack(a,b,L,{ra,rd,pairs,la,ld,oa,od,dp,an:pA.name,dn:pD.name,conquered},pA.color,pD.color);
    R.setVis(a,null); R.setVis(b,null); ui(()=>UI.settle());
    if(conquered) await FX.conquer(b,pA.color,{owner:dp,troops:0});
    await after(pi);
    return {conquered,la,ld};
  }
  async function bankTrade(pi,give,get){
    const p=P(pi);
    if(!isActive(pi) || !RES.includes(give) || !RES.includes(get) || give===get || p.res[give]<4) return false;
    p.res[give]-=4; p.res[get]+=1;
    log(`${pn(pi)} cambia 4 ${RES_ES[give]} por 1 ${RES_ES1[get]} con la banca`);
    refresh();
    await FX.trade(Net.me===pi?'res-'+give:'prow-'+pi, 'bank-ico', {[give]:4}, {[get]:1});
    await after(pi); return true;
  }
  const cleanRes=o=>{ const out={}; RES.forEach(r=>{ const v=Math.max(0,Math.min(99,(o&&o[r])|0)); if(v) out[r]=v; }); return out; };
  async function playerTrade(pi,to,give,get){
    if(!isActive(pi) || !Number.isInteger(to) || !(to>=0&&to<G.players.length) || to===pi) return;
    const p=P(pi), q=P(to); give=cleanRes(give); get=cleanRes(get);
    const sum=o=>RES.reduce((s,r)=>s+(o[r]||0),0);
    if(!q.alive || (sum(give)===0 && sum(get)===0) || !canAfford(p,give)) return;
    if(!canAfford(q,get)){ log(`${pn(to)} no tiene lo que pide ${pn(pi)}`); return; }
    log(`${pn(pi)} ofrece a ${pn(to)}: da ${fmtRes(give)} y pide ${fmtRes(get)}`);
    const m=await input({k:'reply', pis:[to], from:pi, give, get});
    if(!m.ok){ log(`${pn(to)} rechaza la oferta de ${pn(pi)}`); ui(()=>{ if(Net.me===pi) UI.toast(`${q.name} rechaza la oferta`); }); refresh(); return; }
    if(!canAfford(p,give) || !canAfford(q,get)) return;
    RES.forEach(r=>{ const a=give[r]||0, b=get[r]||0; p.res[r]+=b-a; q.res[r]+=a-b; });
    log(`${pn(pi)} comercia con ${pn(to)}: da ${fmtRes(give)} y recibe ${fmtRes(get)}`);
    ui(()=>{ if(Net.me===pi) UI.toast(`${q.name} acepta la oferta`, false); });
    refresh();
    await FX.trade(Net.me===pi?'resbox':'prow-'+pi,'prow-'+to,give,get);
    await after(pi);
  }

  return {
    P, cur, pn, cn, owned, total, canAfford, missing, troops, production, vp, netCount,
    isBuilt, linkBetween, other, connectTargets, occupyTargets, attackTargets, attackSources, builtNeighbors, freeCountries, reason, canAct,
    makeConfig, start, stop, caughtUp, isReplaying:()=>replay,
  };
})();
