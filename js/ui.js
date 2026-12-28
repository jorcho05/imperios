'use strict';
/* Interfaz: paneles (acciones a la izquierda, información a la derecha, dados abajo), ventanas y entrada */
const UI = (function(){
  const U=Util;
  const $=id=>document.getElementById(id);
  let mode=null, targets=new Map(), prevRes=null, prevViewer=-1, answered=null, connMenu=false, previewing=false;
  const LT=[['road','🛣️','Carretera','Entre territorios vecinos'],['bridge','🌉','Puente','Cruza un estrecho corto'],['boat','⛴️','Barco','Cruza un mar corto'],['plane','✈️','Avión','Para grandes distancias']];
  const LT_ICON={road:'🛣️',bridge:'🌉',boat:'⛴️',plane:'✈️'};
  const COL={occupy:'#7dff9a', attack:'#ff5050', place:'#ffffff', block:'#ff9040', city:'#ffd34d', recruit:'#7fd3ff', from:'#ffffff', afrom:'#ffb040'};

  // ================= utilidades =================
  const emo=r=>`<span class="i">${RES_ICON[r]}</span>`;
  function costHtml(c){ return `<span class="cost">${Object.entries(c).map(([r,n])=>`<span>${n}</span>${RES_ICON[r]}`).join(' ')}</span>`; }
  function costTxt(c){ return Object.entries(c).map(([r,n])=>`${n} ${n>1?RES_ES[r]:RES_ES1[r]}`).join(' + '); }
  function isMyTurn(){ return !!G && G.phase!=='over' && G.turn===Net.me; }
  function isMine(c){ return G && G.phase==='main' && G.turn===Net.me && G.cs[c].owner===Net.me; }
  // jugador cuyos materiales se muestran a la derecha: el de este PC (o el del turno si eres espectador)
  function viewer(){ if(!G) return 0; return Net.me>=0? Net.me : G.turn; }
  function tName(c){ return MAP.countries[c].nameEs; }

  // ================= entrada sobre el mapa =================
  function initInput(){
    const cv=$('map');
    const pts=new Map(); let down=null, pinch=null;
    cv.addEventListener('pointerdown',e=>{
      cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pts.size===1) down={x:e.clientX,y:e.clientY,lx:e.clientX,ly:e.clientY,moved:false,type:e.pointerType,btn:e.button};
      else if(pts.size===2){ const [a,b]=[...pts.values()]; pinch={d:Math.hypot(a.x-b.x,a.y-b.y)}; if(down) down.moved=true; }
    });
    cv.addEventListener('pointermove',e=>{
      if(pts.has(e.pointerId)) pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pinch && pts.size>=2){ const [a,b]=[...pts.values()]; const d=Math.hypot(a.x-b.x,a.y-b.y); if(pinch.d>0) R.zoomAt((a.x+b.x)/2,(a.y+b.y)/2,d/pinch.d); pinch.d=d; return; }
      if(down){
        const dx=e.clientX-down.lx, dy=e.clientY-down.ly;
        if(!down.moved && Math.hypot(e.clientX-down.x,e.clientY-down.y)>5) down.moved=true;
        if(down.moved){ R.panBy(dx,dy); hideTip(); cv.style.cursor='grabbing'; }
        down.lx=e.clientX; down.ly=e.clientY;
        if(down.moved) return;
      }
      if(e.pointerType==='mouse'){
        const c=R.countryAt(e.clientX,e.clientY);
        R.setHover(c); showTip(c,e.clientX,e.clientY);
        cv.style.cursor = c>=0 && (targets.has(c) || isMine(c)) ? 'pointer' : 'default';
      }
    });
    const up=e=>{
      pts.delete(e.pointerId); if(pts.size<2) pinch=null;
      if(down && pts.size===0){
        const d=down; down=null; cv.style.cursor='default';
        if(!d.moved && e.type==='pointerup'){
          const c=R.countryAt(e.clientX,e.clientY);
          if(d.type!=='mouse'){ R.setHover(c); showTip(c,e.clientX,e.clientY-90); }
          if(d.btn===2){ cancelMode(); return; }
          onClick(c);
        }
      }
    };
    cv.addEventListener('pointerup',up);
    cv.addEventListener('pointercancel',up);
    cv.addEventListener('pointerleave',e=>{ if(e.pointerType==='mouse'){ R.setHover(-1); hideTip(); } });
    cv.addEventListener('contextmenu',e=>e.preventDefault());
    cv.addEventListener('wheel',e=>{ e.preventDefault(); R.zoomAt(e.clientX,e.clientY,Math.exp(-e.deltaY*0.0015)); hideTip(); },{passive:false});
    window.addEventListener('keydown',e=>{
      if(e.target && (e.target.tagName==='INPUT'||e.target.tagName==='SELECT')) return;
      const modalOpen=!$('modal').classList.contains('hidden');
      if(e.code==='Space'){ e.preventDefault(); FX.skip(); }
      else if(e.key==='Escape'){ if(modalOpen && $('modal').dataset.closable==='1') closeModal(); else if(connMenu&&!mode){ connMenu=false; refreshActions(); } else cancelMode(); }
      else if(modalOpen) return;
      else if(e.key==='+'||e.key==='='){ zoomCenter(1.25); }
      else if(e.key==='-'){ zoomCenter(0.8); }
      else if(e.key==='0'){ R.fit(); }
      else if(e.key==='h'||e.key==='H'){ if(G) showHelp(); }
      else if(e.key==='r'||e.key==='R'){ if(!Game.reason('roll')) doAct('roll'); }
      else if(e.key==='Enter'){ if(G && !Game.reason('end')) doAct('end'); }
    });
  }
  function zoomCenter(f){ const v=R.view(); R.zoomAt(v.x+v.w/2,v.y+v.h/2,f); }

  // ================= tooltip =================
  function targetText(t){
    if(!t) return '';
    switch(t.kind){
      case 'connect': return `<span class="emo">${LT_ICON[t.type]}</span> Clic: construir ${LINK_ES[t.type]} ${costHtml(COST[t.type])}`;
      case 'occupy': return `🚩 Clic: ocupar ${costHtml(COST.occupy)}`;
      case 'attack': { const a=G.cs[mode&&mode.from!=null?mode.from:-1]; return `⚔️ Clic: atacar${a?` (atacas con ${Math.min(3,a.troops-1)} dado${a.troops-1>1?'s':''}, defiende con ${Math.min(2,G.cs[t.c]?G.cs[t.c].troops:1)})`:''}`; }
      case 'city': return `🏙️ Clic: construir Ciudad ${costHtml(COST.city)}`;
      case 'recruit': return `🪖 Clic: reclutar 1 tropa ${costHtml(COST.recruit)}`;
      case 'place': return 'Clic: elegir este territorio';
      case 'block': return 'Clic: enviar aquí el ladrón (quedará corrupto y no producirá)';
      case 'from': return 'Clic: conectar desde aquí';
      case 'afrom': return 'Clic: atacar desde aquí';
    }
    return '';
  }
  function showTip(c,x,y){
    const tt=$('tooltip');
    if(c<0){ tt.classList.add('hidden'); return; }
    const C=MAP.countries[c];
    let html=`<div class="tt-c">${U.esc(C.nameEs)}</div>`;
    if(C.members && C.members.length>1) html+=`<div class="tt-m">${U.esc(C.members.slice(0,8).join(', '))}${C.members.length>8?'…':''}</div>`;
    if(G){
      const st=G.cs[c];
      html+=`<div><span class="emo">${RES_ICON[st.mat]}</span> Produce <b>${RES_ES[st.mat]}</b>${st.city?' ×2 (Ciudad)':''}</div>`;
      html+=`<div>Sale con el <b style="color:${st.num===6||st.num===8?'#ff6b5b':'#ffe7a1'}">${st.num}</b> <span class="tt-r">(${Math.round(U.prob(st.num)*36)} de cada 36 tiradas)</span></div>`;
      if(G.blocked===c) html+='<div class="tt-corr"><img class="thief" src="img/ladron.png" alt="ladrón"> <b>CORRUPTO</b>: no produce nada mientras el ladrón siga aquí</div>';
      if(st.owner>=0){
        const p=G.players[st.owner];
        html+=`<div>Dueño: <b style="color:${p.color}">${U.esc(p.name)}</b>${p.capital===c?' · ★ capital':''}</div><div>Tropas: <b>${st.troops}</b></div>`;
      } else html+='<div class="tt-r">Libre (sin dueño)</div>';
      const t=targets.get(c);
      if(t) html+=`<div class="tt-a">${targetText(Object.assign({c},t))}</div>`;
    }
    tt.innerHTML=html; tt.classList.remove('hidden');
    const w=tt.offsetWidth, hh=tt.offsetHeight, v=R.view();
    let tx=x+16, ty=y+14;
    if(tx+w>v.x+v.w-4) tx=x-w-12; if(ty+hh>innerHeight-4) ty=y-hh-10;
    tt.style.left=Math.max(v.x+4,tx)+'px'; tt.style.top=Math.max(4,ty)+'px';
  }
  function hideTip(){ $('tooltip').classList.add('hidden'); }

  // ================= modos =================
  const HINTS={
    place:'Pulsa un territorio gris del mapa',
    block:'Elige qué territorio queda corrupto: el ladrón se instala allí y deja de producir',
    city:'Pulsa uno de tus territorios (amarillo) para construir una Ciudad',
    recruit:'Pulsa uno de tus territorios para sumarle 1 tropa (puedes repetir)',
    connectFrom:'Paso 1/2: pulsa uno de tus territorios (marcado en blanco) desde el que construir',
    connectTo:'Paso 2/2: pulsa el destino marcado. Pasa el ratón por encima para ver el coste',
    occupy:'Pulsa un territorio libre marcado en verde (ya conectado a tu red)',
    attackFrom:'Paso 1/2: pulsa tu territorio atacante (naranja, 2+ tropas)',
    attackTo:'Paso 2/2: pulsa el territorio enemigo marcado en rojo',
    sel:'Elige un territorio marcado: color = conectar, verde = ocupar, rojo = atacar',
  };
  function setMode(m){
    if(m && m.from!=null && (!mode || mode.from!==m.from)) SFX.play('select');
    connMenu=false;
    mode=m; previewing=false; updateTargets();
    const hint=$('modehint');
    if(m){
      const forced=m.type==='place'||m.type==='block';
      const lt=m.lt? `<b class="emo">${LT_ICON[m.lt]}</b> ${LINK_ES[m.lt]}: ` : '';
      hint.innerHTML=`<span>${lt}${U.esc(m.hint||HINTS[m.type]||'')}</span>${forced?'':'<button id="btnCancel">Cancelar</button>'}`;
      hint.classList.remove('hidden');
      const b=$('btnCancel'); if(b) b.onclick=()=>setMode(null);
    } else hint.classList.add('hidden');
    refreshActions(); refreshStep();
  }
  function connTargets(pi,from,lt){ return Game.connectTargets(pi,from).filter(t=>!lt||t.type===lt); }
  function connectFromList(pi,lt){ return Game.owned(pi).filter(c=>connTargets(pi,c,lt).length>0); }
  function updateTargets(){
    targets=new Map();
    if(!mode || !G){ R.setHighlights(null,-1,null); return; }
    const pi=G.turn; let ghost=null, src=-1;
    const addConnect=(from,lt)=>{ ghost=ghost||[]; connTargets(pi,from,lt).forEach(t=>{ targets.set(t.c,{kind:'connect',l:t.l,type:t.type}); ghost.push({l:t.l,color:U.rgba(R.TYPE_COL[t.type],0.6)}); }); };
    switch(mode.type){
      case 'place': Game.freeCountries().forEach(c=>targets.set(c,{kind:'place'})); break;
      case 'block': G.cs.forEach((s,c)=>{ if(c!==G.blocked) targets.set(c,{kind:'block'}); }); break;
      case 'city': Game.owned(pi).filter(c=>!G.cs[c].city).forEach(c=>targets.set(c,{kind:'city'})); break;
      case 'recruit': Game.owned(pi).forEach(c=>targets.set(c,{kind:'recruit'})); break;
      case 'connectFrom': connectFromList(pi,mode.lt).forEach(c=>targets.set(c,{kind:'from'})); break;
      case 'connectTo': src=mode.from; addConnect(mode.from,mode.lt); break;
      case 'occupy': Game.occupyTargets(pi).forEach(c=>targets.set(c,{kind:'occupy'})); break;
      case 'attackFrom': Game.attackSources(pi).forEach(c=>targets.set(c,{kind:'afrom'})); break;
      case 'attackTo': src=mode.from; Game.attackTargets(mode.from).forEach(c=>targets.set(c,{kind:'attack'})); break;
      case 'sel': {
        const from=mode.from; src=from; ghost=[];
        Game.connectTargets(pi,from).filter(t=>G.cs[t.c].owner!==pi).forEach(t=>{ targets.set(t.c,{kind:'connect',l:t.l,type:t.type}); ghost.push({l:t.l,color:U.rgba(R.TYPE_COL[t.type],0.55)}); });
        Game.occupyTargets(pi,from).forEach(c=>targets.set(c,{kind:'occupy'}));
        if(G.attacksLeft>0 && G.cs[from].troops>=2) Game.attackTargets(from).forEach(c=>targets.set(c,{kind:'attack'}));
        break;
      }
    }
    const map=new Map();
    targets.forEach((t,c)=>map.set(c, t.kind==='connect'? R.TYPE_COL[t.type] : COL[t.kind]));
    R.setHighlights(map, src, ghost);
  }
  function cancelMode(){
    if(!mode) return;
    if(mode.type==='place'||mode.type==='block') return;
    setMode(null);
  }

  async function onClick(c){
    if(FX.active()){ FX.skip(); return; }
    if(c<0 || !G) return;
    const pi=G.turn;
    if(mode && mode.type==='block'){
      if(!targets.has(c)){ toast('El ladrón ya está ahí: elige otro territorio'); return; }
      answered=G.waitId; setMode(null); Net.act({k:'block',c}); return;
    }
    if(mode && mode.type==='place'){
      if(!targets.has(c)){ toast('Ese territorio ya tiene dueño: elige uno gris'); return; }
      answered=G.waitId; setMode(null); Net.act({k:'place',c}); return;
    }
    if(G.turn!==Net.me){ if(G.phase!=='over' && Net.me>=0) toast(`Ahora juega ${G.players[G.turn].name}: espera a tu turno`); return; }
    if(G.phase==='roll'){ toast('Primero tira los dados (botón de abajo)'); pulseRoll(); return; }
    if(!Game.canAct(pi)){ toast('Espera a que termine la acción en curso'); return; }
    const p=G.players[pi], t=targets.get(c), type=mode&&mode.type;

    if(type==='city'||type==='recruit'){
      if(!t){ toast(G.cs[c].owner!==pi? 'Debe ser uno de tus territorios' : 'Ese territorio ya tiene Ciudad'); return; }
      if(type==='city'){ setMode(null); Net.act({k:'city',c}); }
      else Net.act({k:'recruit',c});
      return;
    }
    if(type==='connectFrom'){
      if(t){ setMode({type:'connectTo',from:c,lt:mode.lt}); return; }
      toast(G.cs[c].owner===pi? 'Desde ese territorio no hay conexiones de este tipo' : 'Primero elige uno de TUS territorios');
      return;
    }
    if(type==='connectTo'){
      const from=mode.from;
      if(c===from){ setMode({type:'connectFrom',lt:mode.lt}); return; }
      if(t){
        const m=Game.missing(p,COST[t.type]); if(m){ toast(m); return; }
        setMode(null);
        Net.act({k:'connect',a:from,b:c});
        if(G.cs[c].owner<0) toast(`Cuando termine la construcción podrás ocupar ${tName(c)} con 🚩 Ocupar (${costTxt(COST.occupy)})`, false);
        return;
      }
      if(G.cs[c].owner===pi && connectFromList(pi,mode.lt).includes(c)){ setMode({type:'connectTo',from:c,lt:mode.lt}); return; }
      toast(Game.linkBetween(from,c)<0? 'Demasiado lejos de tu territorio elegido' : 'Ya existe esa conexión');
      return;
    }
    if(type==='occupy'){
      if(!t){ toast(G.cs[c].owner>=0? 'Ese territorio ya tiene dueño' : 'Antes tienes que conectarlo a uno de tus territorios'); return; }
      const m=Game.missing(p,COST.occupy); if(m){ toast(m); return; }
      setMode(null); Net.act({k:'occupy',c});
      return;
    }
    if(type==='attackFrom'){
      if(t){ setMode({type:'attackTo',from:c}); return; }
      toast(G.cs[c].owner!==pi? 'Primero elige uno de TUS territorios' : G.cs[c].troops<2? 'Necesita 2 tropas o más para atacar' : 'No está conectado con ningún enemigo');
      return;
    }
    if(type==='attackTo'){
      const from=mode.from;
      if(c===from){ setMode({type:'attackFrom'}); return; }
      if(t){
        if(!(await confirmAttack(from,c))) return;
        if(!Game.canAct(pi)) return;
        setMode(null); Net.act({k:'attack',a:from,b:c});
        return;
      }
      if(G.cs[c].owner===pi && Game.attackSources(pi).includes(c)){ setMode({type:'attackTo',from:c}); return; }
      toast(G.cs[c].owner<0? 'Los territorios libres no se atacan: se ocupan' : 'No hay conexión construida entre los dos');
      return;
    }
    if(type==='sel'){
      const from=mode.from;
      if(c===from){ setMode(null); return; }
      if(t){
        if(t.kind==='connect'){ const m=Game.missing(p,COST[t.type]); if(m){ toast(m); return; } Net.act({k:'connect',a:from,b:c}); }
        else if(t.kind==='occupy'){ const m=Game.missing(p,COST.occupy); if(m){ toast(m); return; } Net.act({k:'occupy',c}); }
        else if(t.kind==='attack'){ if(!(await confirmAttack(from,c))) return; if(!Game.canAct(pi)) return; Net.act({k:'attack',a:from,b:c}); }
        setMode(null);
        return;
      }
      if(G.cs[c].owner===pi){ setMode({type:'sel',from:c}); return; }
      if(G.cs[c].owner>=0) toast(Game.linkBetween(from,c)<0? 'Está demasiado lejos del territorio elegido' : (G.cs[from].troops<2? 'Necesitas 2 tropas o más para atacar' : 'No te quedan ataques este turno'));
      else toast(Game.linkBetween(from,c)<0? 'Demasiado lejos: elige otro territorio tuyo más cercano' : 'Ya hay conexión: ocúpalo');
      return;
    }
    // sin modo
    if(G.cs[c].owner===pi){ setMode({type:'sel',from:c}); return; }
    if(G.cs[c].owner<0 && Game.occupyTargets(pi).includes(c)){
      const m=Game.missing(p,COST.occupy); if(m){ toast(m); return; }
      Net.act({k:'occupy',c}); return;
    }
    toast(G.cs[c].owner<0? 'Usa 🔗 Conectar (izquierda) para llegar hasta aquí' : 'Usa ⚔️ Atacar (izquierda) desde un territorio tuyo conectado');
  }

  // ================= paneles =================
  function bindPanels(){
    const rs=$('reason');
    ['left','right','bottombar'].forEach(id=>{
      const el=$(id);
      el.addEventListener('click',e=>{
        const b=e.target.closest('[data-act]'); if(!b) return;
        if(b.classList.contains('off')){ toast(b.dataset.reason||'No disponible'); return; }
        doAct(b.dataset.act);
      });
      el.addEventListener('mouseover',e=>{
        const b=e.target.closest('[data-reason]');
        if(!b || !b.classList.contains('off')){ rs.classList.add('hidden'); return; }
        rs.textContent=b.dataset.reason; rs.classList.remove('hidden');
        const r=b.getBoundingClientRect(), w=rs.offsetWidth, h=rs.offsetHeight;
        let top=r.top-h-6; if(top<4) top=r.bottom+6;
        rs.style.left=Math.max(4,Math.min(innerWidth-w-4, r.left+r.width/2-w/2))+'px';
        rs.style.top=top+'px';
      });
      el.addEventListener('mouseleave',()=>{ rs.classList.add('hidden'); if(previewing){ previewing=false; updateTargets(); } });
    });
    // al pasar por un tipo de conexión del desplegable se ven en el mapa todas las posibles
    $('left').addEventListener('mouseover',e=>{
      const b=e.target.closest('[data-lt]');
      if(b){ previewType(b.dataset.lt); return; }
      if(previewing){ previewing=false; updateTargets(); }
    });
  }
  function previewType(lt){
    if(!G || mode || Net.me<0) return;
    const pi=Net.me, map=new Map(), ghost=[];
    Game.owned(pi).forEach(from=>connTargets(pi,from,lt).forEach(t=>{ map.set(t.c,R.TYPE_COL[lt]); map.set(from,'#ffffff'); ghost.push({l:t.l,color:U.rgba(R.TYPE_COL[lt],0.75)}); }));
    previewing=true; R.setHighlights(map,-1,ghost);
  }
  function doAct(a){
    if(!G) return;
    const pi=Net.me;
    $('reason').classList.add('hidden');
    SFX.play('click');
    if(a.startsWith('conn:')){
      const lt=a.slice(5); connMenu=false;
      const l=connectFromList(pi,lt);
      if(l.length===1) setMode({type:'connectTo',from:l[0],lt}); else setMode({type:'connectFrom',lt});
      return;
    }
    if(a==='connect'){
      if(mode && /^connect/.test(mode.type)){ setMode(null); connMenu=false; refreshActions(); return; }
      if(mode) setMode(null);
      connMenu=!connMenu; refreshActions(); return;
    }
    if(a==='roll'){ if(Game.reason('roll')) return; setMode(null); Net.act({k:'roll'}); return; }
    if(a==='end'){ if(Game.reason('end')) return; setMode(null); Net.act({k:'end'}); return; }
    if(a==='trade'){ setMode(null); tradeModal(); return; }
    const modeFor={connect:'connectFrom',occupy:'occupy',attack:'attackFrom',city:'city',recruit:'recruit'}[a];
    if(!modeFor) return;
    const same=mode && (mode.type===modeFor || (a==='connect'&&mode.type==='connectTo') || (a==='attack'&&mode.type==='attackTo'));
    if(same){ setMode(null); return; }
    if(a==='attack'){ const l=Game.attackSources(pi); if(l.length===1){ setMode({type:'attackTo',from:l[0]}); return; } }
    setMode({type:modeFor});
  }
  function actReason(kind, pi){
    const b=Game.reason(kind,pi); if(b) return b;
    if(pi<0) return 'Estás mirando la partida como espectador';
    const p=G.players[pi];
    if(kind==='connect'){
      const opts=[]; Game.owned(pi).forEach(c=>Game.connectTargets(pi,c).forEach(t=>opts.push(t)));
      if(!opts.length) return 'No hay conexiones nuevas posibles';
      if(!opts.some(t=>Game.canAfford(p,COST[t.type]))){
        const cheapest=opts.map(t=>COST[t.type]).sort((x,y)=>Object.values(x).reduce((a,b)=>a+b,0)-Object.values(y).reduce((a,b)=>a+b,0))[0];
        return Game.missing(p,cheapest);
      }
      return null;
    }
    if(kind==='occupy'){
      if(!Game.occupyTargets(pi).length) return 'Ningún territorio libre conectado: construye antes una conexión';
      return Game.missing(p,COST.occupy);
    }
    if(kind==='attack'){
      if(G.attacksLeft<=0) return 'Ya has hecho 3 ataques este turno';
      if(!Game.attackSources(pi).length) return 'Necesitas un territorio con 2+ tropas conectado a un enemigo';
      return null;
    }
    return null;
  }
  function actBtn(act, ic, title, sub, reason, on){
    return `<button class="act ${reason?'off':''} ${on?'on':''}" data-act="${act}" ${reason?`data-reason="${U.esc(reason)}"`:''}>
      <span class="ic">${ic}</span><span class="tx"><b>${title}</b><small>${sub}</small></span></button>`;
  }
  function refreshActions(){
    if(!G) return;
    const pi=Net.me, mt=mode&&mode.type;
    const on=(...k)=>k.includes(mt);
    if(G.phase!=='main' || G.turn!==Net.me) connMenu=false;
    const cr=actReason('connect',pi), curLt=mode&&mode.lt;
    const sub= (connMenu||curLt) && !cr ? `<div class="submenu">${LT.map(([k,ic,nm,ds])=>{
      const n=new Set(); Game.owned(pi).forEach(f=>connTargets(pi,f,k).forEach(t=>n.add(t.l)));
      const why= !n.size? `Ahora mismo no tienes ningún destino para ${nm.toLowerCase()}` : Game.missing(G.players[pi],COST[k]);
      return `<button class="sub ${why?'off':''} ${curLt===k?'on':''}" data-act="conn:${k}" data-lt="${k}" ${why?`data-reason="${U.esc(why)}"`:''}>
        <span class="ln" style="background:${R.TYPE_COL[k]}"></span><span class="ic">${ic}</span>
        <span class="tx"><b>${nm} ${costHtml(COST[k])}</b><small>${ds}</small></span><span class="nb">${n.size}</span></button>`; }).join('')}</div>` : '';
    $('actbox').innerHTML=[
      actBtn('connect','🔗',`Conectar ${connMenu||curLt?'▾':'▸'}`,'Elige carretera, puente, barco o avión',cr,on('connectFrom','connectTo')||connMenu)+sub,
      actBtn('occupy','🚩','Ocupar',`Territorio libre conectado · ${costHtml(COST.occupy)}`,actReason('occupy',pi),on('occupy')),
      actBtn('attack','⚔️','Atacar',`Quedan ${G.phase==='main'?G.attacksLeft:3} ataques este turno`,actReason('attack',pi),on('attackFrom','attackTo')),
      actBtn('city','🏙️','Ciudad',`Producción ×2 y +1 punto · ${costHtml(COST.city)}`,Game.reason('city',pi),on('city')),
      actBtn('recruit','🪖','Reclutar',`+1 tropa · ${costHtml(COST.recruit)}`,Game.reason('recruit',pi),on('recruit')),
      actBtn('trade','🤝','Comerciar','Banca 4:1 o con otros jugadores',Game.reason('trade',pi),false),
    ].join('');
    refreshBottom();
  }
  function dieHtml(v){
    const P={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]}[v]||[];
    let s='<span class="die">'; for(let i=0;i<9;i++) s+=`<i${P.includes(i)?'':' style="visibility:hidden"'}></i>`; return s+'</span>';
  }
  function refreshBottom(){
    if(!G) return;
    const dv=$('diceview');
    if(G.dice){ const s=G.dice[0]+G.dice[1]; dv.innerHTML=dieHtml(G.dice[0])+dieHtml(G.dice[1])+`<span class="sum ${s===7?'seven':''}">${s}</span>`; }
    else dv.innerHTML='';
    const rr=Game.reason('roll'), rb=$('btnRoll');
    rb.classList.toggle('off',!!rr); rb.classList.toggle('glow',!rr);
    if(rr) rb.dataset.reason=rr; else delete rb.dataset.reason;
    rb.style.display= (G.phase==='main' && isMyTurn())? 'none' : '';
    const er=Game.reason('end'), eb=$('btnEnd');
    eb.classList.toggle('off',!!er); eb.classList.toggle('ready',!er);
    if(er) eb.dataset.reason=er; else delete eb.dataset.reason;
    eb.style.display= (G.phase==='main' && isMyTurn())? '' : 'none';
  }
  function refreshStep(){
    if(!G) return;
    const p=G.players[G.turn], box=$('stepbox'), w=G.wait, me=Net.me;
    const nm=pi=>`<b style="color:${G.players[pi].color}">${U.esc(G.players[pi].name)}</b>`;
    let h='';
    if(G.phase==='over') h=`🏆 <b>${U.esc(G.players[G.winner].name)}</b> ha ganado la partida.`;
    else if(w && w.k==='discard'){
      h= w.pis.includes(me) && answered!==('d'+w.tag) ? `🃏 <b>¡Crisis!</b> Tienes más de 7 materiales: elige cuáles descartas.`
        : `⏳ Esperando a que descarten: ${w.pis.map(nm).join(', ')}`;
    }
    else if(w && w.k==='reply'){
      h= w.pis[0]===me ? `🤝 ${nm(w.from)} te ha hecho una oferta. Respóndela.` : `⏳ Esperando a que ${nm(w.pis[0])} responda la oferta de ${nm(w.from)}`;
    }
    else if(w && w.k==='block' && w.pis[0]!==me) h=`⏳ ${nm(w.pis[0])} está eligiendo qué territorio queda corrupto…`;
    else if(G.turn!==me){
      h= me<0 ? `👀 Estás mirando la partida. Juega ${nm(G.turn)}.` : G.players[G.turn].away ? `🔌 ${nm(G.turn)} está desconectado: su turno se pasará solo.`
        : G.phase==='setup' ? `⏳ ${nm(G.turn)} está eligiendo territorio…` : `⏳ Turno de ${nm(G.turn)}. Mira a la derecha lo que va pasando.`;
    }
    else if(G.phase==='setup') h= p.picks===0
      ? `👆 <b>Elige tu capital</b>: pulsa un territorio gris. Los números <b style="color:#ff7b6b">6 y 8</b> salen más a menudo.`
      : `👆 <b>Elige tu segundo territorio</b>. Te dará sus materiales y los de sus vecinos para empezar.`;
    else if(G.phase==='roll') h= mode&&mode.type==='block' ? `<img class="thief" src="img/ladron.png" alt="ladrón"> <b>¡Ha salido un 7!</b> Elige en el mapa qué territorio queda <b>corrupto</b> (deja de producir y robas 1 material a su dueño).` : `🎲 <b>Tira los dados</b> con el botón de abajo (o tecla R).`;
    else if(mode && HINTS[mode.type]) h=`👉 ${U.esc(mode.hint||HINTS[mode.type])}`;
    else h=`✅ <b>Elige una acción</b> aquí abajo, o pulsa uno de tus territorios en el mapa. Cuando acabes, <b>Terminar turno</b>.`;
    box.innerHTML=h;
  }
  function refresh(){
    if(!G) return;
    R.markDirty();
    const pi=G.turn, p=G.players[pi];
    const phaseTxt={setup:'Colocación inicial',roll:'Tirar dados',main:'Acciones',over:'Partida terminada'}[G.phase];
    $('turnbox').innerHTML=`<div class="pname" style="--c:${p.color}"><span class="dot"></span>${pi===Net.me?'Tu turno':U.esc(p.name)}${pi===Net.me?'':' <span class="tag">juega</span>'}</div>
      <div class="phase">Ronda ${G.round} · ${phaseTxt}</div>`;
    refreshStep();
    // materiales (del jugador que mira la pantalla)
    const vi=viewer(), vp=G.players[vi];
    $('resTitle').innerHTML= Net.me>=0 ? 'Tus materiales' : `Materiales de <span style="color:${vp.color}">${U.esc(vp.name)}</span>`;
    const flash=r=>prevRes && prevViewer===vi && vp.res[r]>prevRes[r];
    $('resbox').innerHTML=RES.map(r=>`<div class="res ${flash(r)?'flash':''}" id="res-${r}" title="${RES_ES[r]}"><span class="i">${RES_ICON[r]}</span><span class="n">${vp.res[r]}</span><span class="l">${RES_ES[r]}</span></div>`).join('');
    prevRes={...vp.res}; prevViewer=vi;
    const v=Game.vp(vi);
    $('vpbox').innerHTML=`<div class="vp">${v.total} <small>/ ${G.target} puntos</small></div>
      <div class="vpbar"><div style="width:${Math.min(100,v.total/G.target*100)}%"></div></div>
      <div class="bd">${v.countries} territorio${v.countries!==1?'s':''} · ${v.city} ciudad${v.city!==1?'es':''}${v.net?' · Mayor red +2':''}${v.army?' · Mayor ejército +2':''}</div>`;
    // jugadores
    $('plist').innerHTML=G.players.map(q=>{
      const vv=q.alive?Game.vp(q.id):{total:0,countries:0};
      const bonus=(G.netHolder===q.id?' 🛣️':'')+(G.armyHolder===q.id?' ⚔️':'');
      const host=Net.hostCid()===q.cid? ' <span class="emo" title="La sala vive en su PC">👑</span>':'';
      const conn= q.away? '<span class="off-dot" title="Desconectado"></span>' : '<span class="on-dot" title="Conectado"></span>';
      return `<div class="prow ${q.id===pi?'cur':''} ${q.alive?'':'dead'} ${q.away?'away':''}" id="prow-${q.id}" style="--c:${q.color}">
        <span class="dot"></span>
        <div class="nm">${conn}${U.esc(q.name)}${q.id===Net.me?' <small>(tú)</small>':''}${host}${q.away?' <small>desconectado</small>':''}<span class="emo">${bonus}</span>
          <div class="st">🗺️ ${vv.countries} · 🪖 ${Game.troops(q.id)} · 🃏 ${Game.total(q)}</div></div>
        <div class="meta"><span class="pv">${vv.total}</span><span class="st">puntos</span></div></div>`;
    }).join('');
    refreshActions();
    renderLog();
  }
  function renderLog(){ if(!G) return; $('log').innerHTML=G.log.slice(0,90).map(l=>`<div>${l}</div>`).join(''); }
  function pulseRoll(){ const b=$('btnRoll'); b.style.transform='scale(1.12)'; setTimeout(()=>b.style.transform='',220); }

  let toastT=0;
  function toast(msg, err){
    if(!msg) return;
    if(err!==false) SFX.play('error');
    const t=$('toast'); t.textContent=msg; t.classList.remove('hidden');
    clearTimeout(toastT); toastT=setTimeout(()=>t.classList.add('hidden'),3200);
  }
  // durante un ataque, que se vean los dos territorios por debajo del panel explicativo
  function frame(a,b){
    const A=R.labelScreen(a), B=R.labelScreen(b), v=R.view(), top=v.y+300;
    const ok=p=>p.x>v.x+70 && p.x<v.x+v.w-70 && p.y>top && p.y<v.y+v.h-110;
    if(!(ok(A)&&ok(B))) R.frameOn([a,b],300);
  }
  // ventana previa al ataque: qué dados tira cada uno y probabilidades de esta tirada
  const ODDS={};
  function odds(na,nd){
    const k=na+':'+nd; if(ODDS[k]) return ODDS[k];
    const n=na+nd, out={}; let tot=0; const d=new Array(n).fill(1);
    while(true){
      const a=d.slice(0,na).sort((x,y)=>y-x), b=d.slice(na).sort((x,y)=>y-x);
      let la=0, ld=0; for(let i=0;i<Math.min(na,nd);i++){ if(a[i]>b[i]) ld++; else la++; }
      const key=la+','+ld; out[key]=(out[key]||0)+1; tot++;
      let j=0; while(j<n && d[j]===6){ d[j]=1; j++; } if(j===n) break; d[j]++;
    }
    const res=Object.entries(out).map(([kk,c])=>{ const [la,ld]=kk.split(',').map(Number); return {la,ld,p:c/tot}; }).sort((x,y)=>y.ld-x.ld||x.la-y.la);
    return ODDS[k]=res;
  }
  let skipConfirm=false; try{ skipConfirm=localStorage.getItem('imperioshex.noAtkConfirm')==='1'; }catch(e){}
  function confirmAttack(from,to){
    if(skipConfirm) return Promise.resolve(true);
    return new Promise(res=>{
      const A=G.cs[from], D=G.cs[to], pa=G.players[A.owner], pd=G.players[D.owner];
      const na=Math.min(3,A.troops-1), nd=Math.min(2,D.troops);
      const rows=odds(na,nd).map(o=>{
        const conq=o.ld>=D.troops;
        const txt= o.la===0? `El defensor pierde ${o.ld}${conq?' → <b>¡conquistas!</b>':''}` : o.ld===0? `Tú pierdes ${o.la}` : `Cada uno pierde ${o.ld}`;
        const col= o.la===0? '#5be37d' : o.ld===0? '#ff6b6b' : '#ffcf4a';
        return `<div class="odd"><span class="ot">${txt}</span><span class="ob"><i style="width:${Math.round(o.p*100)}%;background:${col}"></i></span><span class="op">${Math.round(o.p*100)}%</span></div>`;
      }).join('');
      openModal(`<h2>⚔️ Atacar ${U.esc(tName(to))}</h2>
        <div class="atk">
          <div class="side" style="--c:${pa.color}"><b>${U.esc(pa.name)}</b><small>${U.esc(tName(from))}</small>
            <div class="big">${A.troops} tropas</div><div>Tiras <b>${na} dado${na>1?'s':''}</b></div><small>(1 tropa se queda siempre en casa)</small></div>
          <div class="vs">VS</div>
          <div class="side" style="--c:${pd.color}"><b>${U.esc(pd.name)}</b><small>${U.esc(tName(to))}</small>
            <div class="big">${D.troops} tropa${D.troops>1?'s':''}</div><div>Tira <b>${nd} dado${nd>1?'s':''}</b></div><small>(máximo 2)</small></div>
        </div>
        <p class="atk-rule">Se comparan los dados de mayor a menor, por parejas. Quien saca menos pierde 1 tropa; <b>el empate lo gana el defensor</b>. Si el defensor se queda a 0, el territorio es tuyo.</p>
        <h4>Probabilidades de esta tirada</h4>${rows}
        <label class="chk"><input type="checkbox" id="aSkip"> No volver a preguntar</label>
        <div class="btns"><button id="aNo">Cancelar</button><button id="aYes" class="primary">⚔️ ¡Atacar!</button></div>`, true);
      const done=v=>{ if($('aSkip') && $('aSkip').checked){ skipConfirm=true; try{ localStorage.setItem('imperioshex.noAtkConfirm','1'); }catch(e){} } closeModal(); res(v); };
      $('aYes').onclick=()=>done(true); $('aNo').onclick=()=>done(false);
      $('modal').onclick=e=>{ if(e.target===$('modal')) done(false); };
    });
  }
  function focus(c){
    if(c==null||c<0) return;
    const s=R.labelScreen(c), v=R.view();
    if(s.x<v.x+50||s.y<v.y+70||s.x>v.x+v.w-50||s.y>v.y+v.h-110) R.centerOn(c);
  }

  // ================= ventanas =================
  function openModal(html, closable){
    const m=$('modal'); m.dataset.closable=closable?'1':'0';
    $('modalbox').innerHTML=html; m.classList.remove('hidden');
    m.onclick= closable? (e=>{ if(e.target===m) closeModal(); }) : null;
    hideTip();
    return $('modalbox');
  }
  function closeModal(){ $('modal').classList.add('hidden'); $('modalbox').innerHTML=''; }

  // ================= lo que la partida espera de este PC =================
  function onWait(w){
    if(!G) return;
    const me=Net.me;
    if(!w || me<0){ refreshStep(); return; }
    if(w.k==='place' && w.pis[0]===me && answered!==G.waitId){ setMode({type:'place'}); }
    else if(w.k==='block' && w.pis[0]===me && answered!==G.waitId){ setMode({type:'block'}); SFX.play('bandit'); }
    else if(w.k==='discard' && w.pis.includes(me) && answered!==('d'+w.tag)){ if(!$('dOk')) discardModal(me, w.need[me], w.tag); }
    else if(w.k==='reply' && w.pis[0]===me && answered!==('r'+G.waitId)){ offerModal(w); }
    else if(mode && (mode.type==='place'||mode.type==='block')) setMode(null);
    refreshStep();
  }
  function discardModal(pi, need, tag){
    const p=G.players[pi]; const sel={food:0,wood:0,metal:0,energy:0,gold:0};
    const draw=()=>{
      const sum=RES.reduce((s,r)=>s+sel[r],0);
      const box=openModal(`<h2 style="color:${p.color}">¡Crisis! Descarta ${need}</h2>
        <p>Ha salido un 7 y tienes más de 7 materiales: debes devolver la mitad. Elegidos: <b>${sum}</b> / ${need}</p>
        <div class="rgrid">${RES.map(r=>`<div class="rcell">${emo(r)}<div>${RES_ES[r]}</div><div class="n">${p.res[r]-sel[r]}</div>
          <div style="color:#ff8a8a">−${sel[r]}</div><div class="ctl"><button data-m="${r}">−</button><button data-p="${r}">+</button></div></div>`).join('')}</div>
        <div class="btns"><button id="dOk" class="primary ${sum===need?'':'off'}">Descartar</button></div>`, false);
      box.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{ const r=b.dataset.p; if(sel[r]<p.res[r] && sum<need){ sel[r]++; draw(); } });
      box.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{ const r=b.dataset.m; if(sel[r]>0){ sel[r]--; draw(); } });
      $('dOk').onclick=()=>{ if(sum!==need){ toast(`Debes elegir exactamente ${need}`); return; } answered='d'+tag; closeModal(); Net.act({k:'discard',sel}); refreshStep(); };
    };
    draw();
  }
  function offerModal(w){
    const a=G.players[w.from];
    const fmt=o=>RES.filter(r=>o[r]).map(r=>`${o[r]} <span class="emo">${RES_ICON[r]}</span>`).join(' &nbsp; ')||'nada';
    const id=G.waitId;
    openModal(`<h2>🤝 Oferta de <span style="color:${a.color}">${U.esc(a.name)}</span></h2>
      <p>Te da: ${fmt(w.give)}</p><p>Y te pide: ${fmt(w.get)}</p>
      <div class="btns"><button id="oNo">Rechazar</button><button id="oYes" class="primary">Aceptar</button></div>`, false);
    SFX.play('trade');
    const reply=ok=>{ answered='r'+id; closeModal(); Net.act({k:'reply',ok}); refreshStep(); };
    $('oYes').onclick=()=>reply(true); $('oNo').onclick=()=>reply(false);
  }

  let tradeTab='bank';
  function tradeModal(){
    if(Game.reason('trade')){ toast(Game.reason('trade')); return; }
    const pi=Net.me, p=G.players[pi];
    let give=null, get=null;
    const offer={give:{},get:{}}; let target=G.players.find(q=>q.id!==pi&&q.alive&&!q.away); target=target?target.id:-1;
    const draw=()=>{
      let body='';
      if(tradeTab==='bank'){
        body=`<p>Entrega <b>4</b> materiales iguales y recibe 1 del tipo que quieras.</p>
        <h4>Das 4</h4><div class="rgrid">${RES.map(r=>`<div class="rcell ${give===r?'sel':''} ${p.res[r]<4?'dis':''}" data-g="${r}">${emo(r)}<div>${RES_ES[r]}</div><div class="n">${p.res[r]}</div></div>`).join('')}</div>
        <div class="row" style="justify-content:center;margin:8px 0"><span id="bank-ico" class="emo" style="font-size:34px">🏦</span></div>
        <h4>Recibes 1</h4><div class="rgrid">${RES.map(r=>`<div class="rcell ${get===r?'sel':''} ${give===r?'dis':''}" data-t="${r}">${emo(r)}<div>${RES_ES[r]}</div></div>`).join('')}</div>
        <div class="btns"><button id="tClose">Cerrar</button><button id="tDo" class="primary ${give&&get&&give!==get&&p.res[give]>=4?'':'off'}">Cambiar</button></div>`;
      } else {
        const others=G.players.filter(q=>q.id!==pi&&q.alive&&!q.away), tq=G.players[target];
        body= !others.length||!tq? '<p>No hay otros jugadores conectados con los que comerciar.</p><div class="btns"><button id="tClose">Cerrar</button></div>' : `
        <div class="row">Con: <select id="tSel">${others.map(q=>`<option value="${q.id}" ${q.id===target?'selected':''}>${U.esc(q.name)}</option>`).join('')}</select></div>
        <h4>Das (tienes)</h4><div class="rgrid">${RES.map(r=>`<div class="rcell">${emo(r)}<div class="n">${offer.give[r]||0}</div><div style="color:var(--muted)">de ${p.res[r]}</div><div class="ctl"><button data-gm="${r}">−</button><button data-gp="${r}">+</button></div></div>`).join('')}</div>
        <h4>Pides (${U.esc(tq.name)} tiene ${Game.total(tq)} en total)</h4><div class="rgrid">${RES.map(r=>`<div class="rcell">${emo(r)}<div class="n">${offer.get[r]||0}</div><div class="ctl"><button data-rm="${r}">−</button><button data-rp="${r}">+</button></div></div>`).join('')}</div>
        <p style="color:var(--muted)">${U.esc(tq.name)} verá la oferta en su pantalla y podrá aceptarla o rechazarla.</p>
        <div class="btns"><button id="tClose">Cerrar</button><button id="tOffer" class="primary">Proponer</button></div>`;
      }
      const box=openModal(`<h2>🤝 Comercio</h2><div class="tabs"><button id="tabB" class="${tradeTab==='bank'?'on':''}">Banca</button><button id="tabP" class="${tradeTab==='players'?'on':''}">Jugadores</button></div>${body}`, true);
      $('tabB').onclick=()=>{ tradeTab='bank'; draw(); };
      $('tabP').onclick=()=>{ tradeTab='players'; draw(); };
      $('tClose').onclick=closeModal;
      if(tradeTab==='bank'){
        box.querySelectorAll('[data-g]').forEach(el=>el.onclick=()=>{ if(p.res[el.dataset.g]<4){ toast(`Necesitas 4 de ${RES_ES[el.dataset.g]}`); return; } give=el.dataset.g; if(get===give) get=null; draw(); });
        box.querySelectorAll('[data-t]').forEach(el=>el.onclick=()=>{ if(el.dataset.t===give) return; get=el.dataset.t; draw(); });
        $('tDo').onclick=()=>{
          if(!(give&&get)){ toast('Elige qué das y qué recibes'); return; }
          if(p.res[give]<4){ toast(`Necesitas 4 de ${RES_ES[give]}`); return; }
          if(Game.reason('trade')){ toast(Game.reason('trade')); return; }
          Net.act({k:'bank',give,get}); closeModal();
        };
      } else if($('tSel')){
        $('tSel').onchange=e=>{ target=+e.target.value; offer.get={}; draw(); };
        box.querySelectorAll('[data-gp]').forEach(b=>b.onclick=()=>{ const r=b.dataset.gp; if((offer.give[r]||0)<p.res[r]){ offer.give[r]=(offer.give[r]||0)+1; draw(); } });
        box.querySelectorAll('[data-gm]').forEach(b=>b.onclick=()=>{ const r=b.dataset.gm; if(offer.give[r]>0){ offer.give[r]--; draw(); } });
        box.querySelectorAll('[data-rp]').forEach(b=>b.onclick=()=>{ const r=b.dataset.rp; if((offer.get[r]||0)<9){ offer.get[r]=(offer.get[r]||0)+1; draw(); } });
        box.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{ const r=b.dataset.rm; if(offer.get[r]>0){ offer.get[r]--; draw(); } });
        $('tOffer').onclick=()=>{
          const sum=o=>RES.reduce((s,r)=>s+(o[r]||0),0);
          if(!sum(offer.give)&&!sum(offer.get)){ toast('La oferta está vacía'); return; }
          if(Game.reason('trade')){ toast(Game.reason('trade')); return; }
          Net.act({k:'offer',to:target,give:{...offer.give},get:{...offer.get}});
          closeModal(); toast(`Oferta enviada a ${G.players[target].name}: esperando respuesta…`, false);
        };
      }
    };
    draw();
  }

  function showHelp(fromMenu){
    const row=(t,c)=>`<tr><td>${t}</td><td>${costHtml(c)}</td></tr>`;
    openModal(`<h2>Cómo se juega</h2><div class="help">
      <p>El mundo está dividido en ${MAP.countries.length} territorios. Cada uno produce un material (${RES.map(r=>`<span class="emo">${RES_ICON[r]}</span> ${RES_ES[r]}`).join(', ')}) cuando sale su número en los dados, como en Catán. Además, puedes atacar a tus rivales.</p>
      <h4>Objetivo</h4>
      <p>Gana quien llegue primero a <b>${G?G.target:10} puntos</b> (10 con 2–4 jugadores, 8 con 5–6):</p>
      <ul><li>1 punto por cada territorio</li><li>+1 por cada Ciudad</li><li>+2 la <b>Mayor red</b> (más conexiones, mínimo ${NET_MIN})</li><li>+2 el <b>Mayor ejército</b> (más conquistas, mínimo ${ARMY_MIN})</li></ul>
      <h4>1 · Inicio</h4>
      <p>Cada uno juega desde su PC. Por turnos (ida y vuelta) cada jugador elige 2 territorios grises. El primero es su <b>capital</b> (3 tropas); el segundo (2 tropas) le da materiales para empezar.</p>
      <h4>2 · Tu turno</h4>
      <ul><li><b>🎲 Tira los dados</b> (botón brillante de abajo). Todos los territorios con ese número producen para su dueño. El 6 y el 8 (en rojo) salen más. Tu capital te da 1 material extra cada turno (salvo si está corrupta).</li>
      <li><b>Si sale un 7:</b> nadie produce; quien tenga más de 7 materiales devuelve la mitad, y tú mandas al ladrón <img class="thief" src="img/ladron.png" alt="ladrón"> a un territorio: queda <b>corrupto</b> (rayado en rojo), deja de producir mientras siga allí (si es una capital, tampoco da su material extra) y robas 1 material a su dueño. Como en Catán, el ladrón no puede quedarse en el mismo sitio.</li>
      <li><b>Acciones</b> (panel izquierdo), en el orden y las veces que quieras. Luego <b>Terminar turno</b>.</li></ul>
      <h4>3 · Crecer</h4>
      <p>Pulsa <b>🔗 Conectar</b> y elige el tipo en el desplegable (al pasar el ratón por cada tipo ves en el mapa todos los destinos posibles). Primero <b>conecta</b> uno de tus territorios con otro; después puedes <b>ocuparlo</b> si está libre o <b>atacarlo</b> si es de un rival. El tipo de conexión depende de la geografía:</p>
      <table>
      ${row('🛣️ Carretera: territorios vecinos',COST.road)}
      ${row('🌉 Puente: estrecho muy corto',COST.bridge)}
      ${row('⛴️ Barco: mar corto',COST.boat)}
      ${row('✈️ Avión: gran distancia',COST.plane)}
      ${row('🚩 Ocupar un territorio libre conectado',COST.occupy)}
      ${row('🏙️ Ciudad (producción ×2, +1 punto)',COST.city)}
      ${row('🪖 Reclutar 1 tropa',COST.recruit)}
      </table>
      <h4>4 · Combate</h4>
      <p>Ataca desde un territorio con 2 tropas o más a uno enemigo conectado (máximo 3 ataques por turno). El atacante tira hasta 3 dados (siempre deja 1 tropa en casa) y el defensor hasta 2. Se comparan los más altos por parejas; el empate lo gana el defensor. Si el defensor se queda sin tropas, conquistas el territorio.</p>
      <h4>Comercio</h4>
      <p>Con la banca, 4 iguales por 1; o con otros jugadores: la oferta les aparece en su pantalla y la aceptan o rechazan.</p>
      <h4>Partida online</h4>
      <p>La sala vive en el PC del anfitrión (👑). Si se va, otro jugador recoge la sala automáticamente y se sigue jugando. Si alguien se desconecta, sus turnos se pasan solos hasta que vuelva con el enlace y el mismo nombre. No se guarda nada: si salís todos, la partida se pierde.</p>
      <h4>Controles</h4>
      <ul><li>Rueda o pellizco: zoom · arrastrar: mover el mapa · pasar el ratón: información.</li>
      <li>Espacio o clic: saltar animación · Esc o clic derecho: cancelar · R: tirar · Intro: terminar turno · 0: ver todo · H: ayuda.</li>
      <li>La velocidad de las animaciones y el sonido se cambian arriba (cada uno en su PC).</li></ul>
      </div><div class="btns"><button id="hOk" class="primary">Entendido</button></div>`, true);
    $('hOk').onclick=()=>{ if(fromMenu===true) showMenu(); else closeModal(); };
  }

  // ================= menú inicial, sala de espera y red =================
  const NAME_KEY='imperios.nombre';
  function savedName(){ try{ return localStorage.getItem(NAME_KEY)||''; }catch(e){ return ''; } }
  function urlRoom(){ try{ return (new URL(location.href).searchParams.get('sala')||'').toUpperCase(); }catch(e){ return ''; } }
  function showMenu(err){
    if(Net.inRoom()){ roomMenu(); return; }
    const code=urlRoom();
    const box=openModal(`<div class="title-big">Imperios</div><div class="subtitle">Materiales, conexiones y conquista por todo el mundo · online con amigos</div>
      <label class="fld">Tu nombre<input type="text" id="mName" maxlength="16" placeholder="Escribe tu nombre" value="${U.esc(savedName())}"></label>
      <div class="menu-cards">
        <div class="mcard ${code?'':'hl'}"><div class="mi">🏠</div><b>Crear sala</b><small>La partida vivirá en tu PC. Comparte el código o el enlace con tus amigos.</small>
          <button id="mCreate" class="primary">Crear sala</button></div>
        <div class="mcard ${code?'hl':''}"><div class="mi">🔑</div><b>Unirse a una sala</b><small>Escribe el código que te han pasado.</small>
          <input type="text" id="mCode" maxlength="8" placeholder="CÓDIGO" value="${U.esc(code)}" class="code-in">
          <button id="mJoin" class="${code?'primary':''}">Unirse</button></div>
      </div>
      <div id="mErr" class="merr ${err?'':'hidden'}">${U.esc(err||'')}</div>
      <div class="btns" style="justify-content:center"><button id="mHelp">Cómo se juega</button></div>
      <p class="mnote">De 1 a ${MAX_PLAYERS} jugadores, cada uno en su PC. No se guarda nada: si salís todos, la partida se pierde. Si el anfitrión se va, otro jugador recoge la sala automáticamente.</p>`, false);
    const name=()=>{ const v=$('mName').value.trim().slice(0,16); if(!v){ $('mName').focus(); setErr('Escribe tu nombre primero'); return null; } try{ localStorage.setItem(NAME_KEY,v); }catch(e){} return v; };
    const setErr=t=>{ const e=$('mErr'); if(!e) return; e.textContent=t; e.classList.toggle('hidden',!t); };
    const busy=(b,t)=>{ ['mCreate','mJoin'].forEach(id=>{ const el=$(id); if(el) el.disabled=b; }); if(t) setErr(t); };
    $('mCreate').onclick=async()=>{ const n=name(); if(!n) return; busy(true,'Creando sala…');
      try{ await Net.create(n); }catch(e){ busy(false); setErr(netMsg(e)); } };
    $('mJoin').onclick=async()=>{ const n=name(); if(!n) return; const c=$('mCode').value.trim(); if(!c){ setErr('Escribe el código de la sala'); return; }
      busy(true,'Conectando con la sala…');
      try{ await Net.join(c,n); setErr('Conectado. Esperando a la sala…'); }catch(e){ busy(false); setErr(netMsg(e)); } };
    $('mCode').oninput=e=>{ e.target.value=e.target.value.toUpperCase(); };
    $('mCode').onkeydown=e=>{ if(e.key==='Enter') $('mJoin').click(); };
    $('mHelp').onclick=()=>showHelp(true);
    void box;
  }
  function netMsg(e){
    const t=e&&e.type;
    if(t==='browser-incompatible') return 'Tu navegador no permite partidas online (WebRTC).';
    if(t==='network'||t==='server-error'||t==='socket-error') return 'No se puede contactar con el servidor de salas. Revisa tu conexión a Internet.';
    return (e&&e.message)||'Error de conexión';
  }
  function copyLink(){
    const l=Net.link(); if(!l) return;
    const ok=()=>toast('Enlace copiado: pásaselo a tus amigos', false);
    if(navigator.clipboard) navigator.clipboard.writeText(l).then(ok,()=>prompt('Copia este enlace:',l)); else prompt('Copia este enlace:',l);
  }
  function showLobby(){
    if(Net.inGame()) return;
    if(!G) clearGameUI();
    const L=Net.lobby(), host=Net.isHost(), n=L.players.length;
    const box=openModal(`<h2>Sala <span class="code">${U.esc(Net.code||'')}</span></h2>
      <div class="share"><input type="text" readonly value="${U.esc(Net.link())}"><button id="lCopy">📋 Copiar enlace</button></div>
      <h4>Jugadores (${n}/${MAX_PLAYERS})</h4>
      <div class="lobby">${L.players.map(p=>`<div class="lrow" style="--c:${p.color}">
          <button class="swb ${p.cid===Net.cid?'mine':''}" ${p.cid===Net.cid?'id="lColor" title="Cambiar tu color"':'disabled'} style="background:${p.color}"></button>
          <b>${U.esc(p.name)}</b>${p.cid===Net.cid?' <small>(tú)</small>':''}${p.cid===Net.hostCid()?' <span class="emo" title="La sala vive en su PC">👑 anfitrión</span>':''}
        </div>`).join('')}</div>
      <p class="mnote">${host? 'Eres el <b>anfitrión</b>: la partida se ejecuta en tu PC. Cuando estéis todos, pulsa Empezar.' : 'Esperando a que el anfitrión empiece la partida…'}
        Con 5 o 6 jugadores se gana con 8 puntos; con menos, con 10.</p>
      <div class="btns"><button id="lLeave">Salir de la sala</button>${host?`<button id="lStart" class="primary">▶ Empezar partida</button>`:''}</div>`, false);
    $('lCopy').onclick=copyLink;
    if($('lColor')) $('lColor').onclick=()=>Net.cycleColor();
    $('lLeave').onclick=()=>{ Net.leave(); showMenu(); };
    if($('lStart')) $('lStart').onclick=()=>{
      if(n<2 && !confirm('Estás tú solo en la sala. ¿Empezar igualmente (para probar)?')) return;
      Net.startGame();
    };
    void box;
  }
  // menú durante la partida
  function roomMenu(){
    if(!Net.inGame()){ showLobby(); return; }
    openModal(`<h2>Sala <span class="code">${U.esc(Net.code||'')}</span></h2>
      <div class="share"><input type="text" readonly value="${U.esc(Net.link())}"><button id="rCopy">📋 Copiar enlace</button></div>
      <p class="mnote">Quien entre con el enlace verá la partida como espectador. Si alguien se desconecta, puede volver con el enlace y el mismo nombre para recuperar su sitio.</p>
      <div class="btns" style="flex-wrap:wrap">
        <button id="rHelp">Cómo se juega</button>
        ${Net.isHost() && G && G.phase==='over'?'<button id="rLobby">Volver a la sala de espera</button>':''}
        <button id="rLeave">Salir de la partida</button>
        <button id="rBack" class="primary">Volver</button></div>`, true);
    $('rCopy').onclick=copyLink;
    $('rHelp').onclick=()=>showHelp();
    $('rBack').onclick=closeModal;
    if($('rLobby')) $('rLobby').onclick=()=>Net.backToLobby();
    $('rLeave').onclick=()=>{ if(!confirm('¿Seguro que quieres salir? Tus turnos se pasarán solos hasta que vuelvas.')) return; Net.leave(); clearGameUI(); showMenu(); };
  }
  function clearGameUI(){
    setMode(null);
    ['turnbox','stepbox','actbox','resbox','vpbox','plist','log','diceview'].forEach(id=>{ const e=$(id); if(e) e.innerHTML=''; });
    R.markDirty();
  }
  function netStatus(){
    const el=$('netbox'); if(!el) return;
    if(!Net.inRoom()){ el.innerHTML=''; el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const st= Net.migrating()? '<span class="nd warn"></span>Reconectando…' : Net.connected()? `<span class="nd ok"></span>Sala <b>${U.esc(Net.code)}</b>${Net.isHost()?' · 👑 en tu PC':''}` : '<span class="nd bad"></span>Sin conexión';
    el.innerHTML=st;
    el.onclick=roomMenu;
  }
  function netError(msg){ clearGameUI(); showMenu(msg); }

  function showVictory(){
    if(!G||G.winner<0) return;
    const w=G.players[G.winner];
    const rows=G.players.map(p=>({p,v:Game.vp(p.id)})).sort((a,b)=>b.v.total-a.v.total);
    openModal(`<div class="title-big" style="color:${w.color}">¡Victoria!</div>
      <p style="text-align:center;font-size:18px"><b style="color:${w.color}">${U.esc(w.name)}</b> domina el mundo con ${Game.vp(w.id).total} puntos en la ronda ${G.round}.</p>
      <table class="vtable"><tr><th>Jugador</th><th>Puntos</th><th>Territorios</th><th>Ciudades</th><th>Conexiones</th><th>Conquistas</th><th>Tropas</th></tr>
      ${rows.map(({p,v})=>`<tr><td><b style="color:${p.color}">${U.esc(p.name)}</b>${p.alive?'':' ☠'}</td><td>${v.total}</td><td>${v.countries}</td><td>${v.city}</td><td>${Game.netCount(p.id)}${v.net?' ★':''}</td><td>${p.conquests}${v.army?' ★':''}</td><td>${Game.troops(p.id)}</td></tr>`).join('')}
      </table>
      <div class="btns"><button id="vMap">Ver el mapa</button>${Net.isHost()?'<button id="vNew" class="primary">Otra partida (misma sala)</button>':'<span class="mnote">El anfitrión puede abrir otra partida en esta sala.</span>'}</div>`, true);
    $('vMap').onclick=closeModal;
    if($('vNew')) $('vNew').onclick=()=>Net.backToLobby();
  }

  function init(){
    initInput(); bindPanels();
    document.querySelectorAll('#speedbox [data-speed]').forEach(b=>{
      b.classList.toggle('on', +b.dataset.speed===FX.getSpeed());
      b.onclick=()=>{ FX.setSpeed(+b.dataset.speed); document.querySelectorAll('#speedbox [data-speed]').forEach(x=>x.classList.toggle('on',x===b)); };
    });
    $('btnZoomIn').onclick=()=>zoomCenter(1.3);
    $('btnZoomOut').onclick=()=>zoomCenter(1/1.3);
    $('btnFit').onclick=()=>R.fit();
    $('btnHelp').onclick=showHelp;
    $('btnMenu').onclick=()=>{ if(Net.inRoom()) roomMenu(); else showMenu(); };
    const sb=$('btnSound'), vr=$('vol');
    const showSnd=()=>{ sb.textContent=SFX.isMuted()||SFX.getVolume()===0?'🔇':'🔊'; vr.value=Math.round(SFX.getVolume()*100); };
    sb.onclick=()=>{ SFX.unlock(); SFX.setMuted(!SFX.isMuted()); showSnd(); SFX.play('click'); };
    vr.oninput=()=>{ SFX.unlock(); SFX.setVolume(vr.value/100); if(SFX.isMuted()) SFX.setMuted(false); showSnd(); };
    vr.onchange=()=>SFX.play('coin');
    showSnd();
  }

  return { init, refresh, refreshActions, renderLog, setMode, updateTargets, toast, focus, frame, viewer, onWait,
    showLobby, netStatus, netError, roomMenu,
    showMenu, showHelp, showVictory, closeModal };
})();
