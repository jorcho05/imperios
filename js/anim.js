'use strict';
/*
  Animaciones (pixel art sobre el mapa) con sonido sincronizado mediante "cues" [fracción, sonido, duración relativa].
  Se aceleran, se desactivan ("Sin animación") o se saltan (Espacio / clic). Nunca cambian el estado del juego.
*/
const FX = (function(){
  const U=Util;
  let cv, ctx, dpr=1, list=[], speed=1, had=false, instant=false;
  const SLOW=1.45;   // todo un poco más pausado

  function init(){
    cv=document.getElementById('fx'); ctx=cv.getContext('2d');
    resize(); window.addEventListener('resize',resize);
    try{ const s=localStorage.getItem('imperioshex.speed'); if(s!==null) speed=+s; }catch(e){}
  }
  function resize(){
    dpr=Math.min(2,window.devicePixelRatio||1);
    cv.width=Math.round(innerWidth*dpr); cv.height=Math.round(innerHeight*dpr);
  }
  function setSpeed(s){ speed=s; try{ localStorage.setItem('imperioshex.speed',String(s)); }catch(e){} if(s===0) skip(); }
  function getSpeed(){ return speed; }
  function setInstant(v){ instant=!!v; if(instant) skip(); }
  function add(dur, draw, opt){
    opt=opt||{};
    const cues=(opt.cues||[]).slice().sort((a,b)=>a[0]-b[0]);
    if(instant){ if(opt.end) opt.end(); return Promise.resolve(); }   // poniéndose al día: sin animación ni sonido
    if(speed===0){ if(cues.length) SFX.play(cues[cues.length-1][1]); if(opt.end) opt.end(); return Promise.resolve(); }
    dur*=SLOW;
    return new Promise(res=>list.push({t:0,dur,draw,res,end:opt.end,map:opt.map!==false,cues,ci:0,skipped:false}));
  }
  function step(dt){ for(const e of list) e.t+=dt*speed; }
  function skip(){ for(const e of list){ e.t=e.dur; e.skipped=true; } }
  function active(){ return list.length>0; }
  function render(){
    if(!list.length && !had) return;
    ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,cv.width,cv.height);
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.imageSmoothingEnabled=false;
    const done=[]; const v=R.view();
    for(const e of list){
      const p=Math.min(1,e.t/e.dur);
      while(e.ci<e.cues.length && e.cues[e.ci][0]<=p){ const q=e.cues[e.ci++]; if(!e.skipped) SFX.play(q[1], q[2]? q[2]*e.dur/Math.max(0.1,speed)/1000 : undefined); }
      ctx.save();
      if(e.map){ ctx.beginPath(); ctx.rect(v.x,v.y,v.w,v.h); ctx.clip(); }
      try{ e.draw(ctx,p); }catch(err){ console.error(err); }
      ctx.restore();
      if(p>=1) done.push(e);
    }
    for(const e of done){ list.splice(list.indexOf(e),1); try{ if(e.end) e.end(); }catch(err){ console.error(err); } e.res(); }
    had = list.length>0 || done.length>0;
  }

  // ---------- utilidades de dibujo ----------
  const L=c=>R.labelScreen(c);
  function elCenter(id){
    const el=typeof id==='string'?document.getElementById(id):id;
    if(!el) return {x:innerWidth-170,y:120};
    const r=el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2};
  }
  function pixText(c, txt, x, y, size, fill, stroke){
    size=Math.round(size*1.6);
    c.font=`800 ${size}px ${R.FONT}`; c.textAlign='center'; c.textBaseline='middle';
    c.lineWidth=Math.max(3,size*0.22); c.strokeStyle=stroke||'rgba(10,12,16,0.9)'; c.lineJoin='round';
    c.strokeText(txt,x,y); c.fillStyle=fill; c.fillText(txt,x,y);
  }
  // texto centrado que se encoge o se parte en dos líneas para caber en maxW
  function fitText(c, txt, x, y, maxW, size, weight){
    const f=s=>{ c.font=`${weight} ${s}px ${R.FONT}`; return c.measureText(txt).width; };
    let s=size, w=f(s); if(w<=maxW){ c.fillText(txt,x,y); return; }
    s=Math.max(size*0.86,size*maxW/w); w=f(s); if(w<=maxW){ c.fillText(txt,x,y); return; }
    const ws=txt.split(' '); let a='', i=0; while(i<ws.length && (i===0 || c.measureText(a+' '+ws[i]).width<=w/2+8)) a+=(a?' ':'')+ws[i++];
    c.fillText(a,x,y-s*0.6,maxW); c.fillText(ws.slice(i).join(' '),x,y+s*0.65,maxW);
  }
  function emoji(c, ch, x, y, size){ c.font=`${Math.round(size)}px ${R.EMOJI}`; c.textAlign='center'; c.textBaseline='middle'; c.fillStyle='#fff'; c.fillText(ch,x,y); }
  function px(c, x, y, s, col){ c.fillStyle=col; c.fillRect(Math.round(x-s/2),Math.round(y-s/2),s,s); }
  function sk(){ return U.clamp(Math.round(R.cam.z*0.8)+1,2,6); }
  function zs(){ return U.clamp(Math.pow(R.zoomRel(),0.5),1,2.4); }   // tamaño de iconos según el zoom
  function makeParts(n, spd, up){
    const a=[]; for(let i=0;i<n;i++){ const ang=Math.random()*Math.PI*2, v=spd*(0.4+Math.random()*0.8); a.push({vx:Math.cos(ang)*v, vy:Math.sin(ang)*v-(up||0), s:2+Math.floor(Math.random()*3)}); } return a;
  }
  function drawParts(c, parts, x, y, t, cols, grav){
    const a=1-t; if(a<=0) return;
    c.globalAlpha=a;
    parts.forEach((p,i)=>px(c, x+p.vx*t, y+p.vy*t+0.5*(grav||0)*t*t, p.s, cols[i%cols.length]));
    c.globalAlpha=1;
  }
  function drawDie(c, x, y, size, val, rot, red){
    c.save(); c.translate(x,y); c.rotate(rot||0);
    const s=size, h=s/2;
    c.fillStyle='rgba(0,0,0,0.35)'; R.rrect(c,-h+2,-h+4,s,s,s*0.2); c.fill();
    c.fillStyle=red?'#e5484d':'#f7f7f7'; R.rrect(c,-h,-h,s,s,s*0.2); c.fill();
    c.fillStyle=red?'rgba(0,0,0,0.18)':'rgba(0,0,0,0.12)'; R.rrect(c,-h,h-s*0.12,s,s*0.12,s*0.06); c.fill();
    c.fillStyle=red?'#fff':'#1b1e25';
    const q=s*0.27, P={1:[[0,0]],2:[[-1,-1],[1,1]],3:[[-1,-1],[0,0],[1,1]],4:[[-1,-1],[1,-1],[-1,1],[1,1]],5:[[-1,-1],[1,-1],[0,0],[-1,1],[1,1]],6:[[-1,-1],[1,-1],[-1,0],[1,0],[-1,1],[1,1]]};
    (P[Math.max(1,Math.min(6,val))]||[]).forEach(([a,b])=>{ c.beginPath(); c.arc(a*q,b*q,s*0.09,0,Math.PI*2); c.fill(); });
    c.restore();
  }
  function bez(a,b,ctrl,t){ const m=1-t; return {x:m*m*a.x+2*m*t*ctrl.x+t*t*b.x, y:m*m*a.y+2*m*t*ctrl.y+t*t*b.y}; }
  // el color se extiende por el país en forma de onda circular desde su capital/etiqueta
  function wave(c, cId, color, q){
    if(q<=0) return;
    const C=MAP.countries[cId], p=L(cId);
    const diag=Math.hypot(C.bx1-C.bx0+2, C.by1-C.by0+2)*R.cam.z;
    c.save(); c.beginPath(); c.arc(p.x,p.y,Math.max(4,diag*q),0,Math.PI*2); c.clip();
    R.drawMask(c,cId,color); c.restore();
  }
  function soldiers(c, x, y, n, color, k, t){
    const m=Math.max(1,Math.min(3,n));
    for(let i=0;i<m;i++){ const bob=Math.abs(Math.sin(t*Math.PI*8+i))*2*k; SPR.draw(c,'soldier',x+(i-(m-1)/2)*7*k*0.8,y-bob,k,color); }
  }
  // vehículo según el tipo de conexión
  function vehicle(c, Lk, u, color, k, t, n){
    const sh=R.wrapShift(Lk);
    if(sh){ c.save(); c.translate(sh,0); vehicle0(c,Lk,u,color,k,t,n); c.restore(); }
    return vehicle0(c,Lk,u,color,k,t,n);
  }
  function vehicle0(c, Lk, u, color, k, t, n){
    const p=R.pointOn(Lk,u);
    if(Lk.type==='plane'){ c.save(); c.translate(Math.round(p.x),Math.round(p.y)); c.rotate(p.ang); SPR.draw(c,'plane',0,0,k+1); c.restore(); }
    else if(Lk.type==='boat'){ SPR.draw(c,'boat',p.x,p.y+2*k+Math.sin(t*20)*1.5,k+1); soldiers(c,p.x,p.y-3*k,n||2,color,k,t); }
    else soldiers(c,p.x,p.y,n||3,color,k,t);
    return p;
  }

  // ---------- animaciones ----------
  function banner(text, color, sound){
    return add(950,(c,p)=>{
      const v=R.view(); const inP=U.easeOut(U.seg(p,0,0.22)), outP=U.easeIn(U.seg(p,0.8,1));
      const w=Math.min(v.w*0.8,520), x=v.x+v.w/2 + (1-inP)*(-v.w) + outP*v.w, y=v.y+v.pt+Math.max(34,v.h*0.12);
      c.fillStyle='rgba(0,0,0,0.35)'; R.rrect(c,x-w/2+3,y-27,w,60,16); c.fill();
      c.fillStyle='rgba(22,25,32,0.95)'; R.rrect(c,x-w/2,y-30,w,60,16); c.fill();
      c.fillStyle=color; R.rrect(c,x-w/2,y-30,10,60,5); c.fill();
      c.strokeStyle=U.rgba(color,0.7); c.lineWidth=2; R.rrect(c,x-w/2,y-30,w,60,16); c.stroke();
      pixText(c,text,x+5,y+1,Math.min(14,Math.floor(w/text.length*0.95)),'#fff');
    },{cues:[[0.05,sound||'banner']]});
  }
  function dice(a,b){
    const seeds=[Math.random()*10,Math.random()*10];
    return add(950,(c,p)=>{
      const v=R.view(); const cx=v.x+v.w/2, cy=v.y+v.h*0.35; const s=Math.min(70,v.w/9);
      const roll=p<0.62;
      [a,b].forEach((val,i)=>{
        const ox=(i?1:-1)*s*0.8; let face=val, rot=0, oy=0;
        if(roll){ const k=Math.floor(p*40+seeds[i]); face=1+(k*7+i*3)%6; rot=Math.sin(p*30+seeds[i])*0.6*(1-p); oy=-Math.abs(Math.sin(p*Math.PI*4+seeds[i]))*40*(1-p/0.62); }
        const sc= roll?1: 1+0.25*Math.sin(U.seg(p,0.62,0.8)*Math.PI);
        drawDie(c,cx+ox,cy+oy,s*sc,face,rot,false);
      });
      if(!roll){ const sum=a+b; c.globalAlpha=U.seg(p,0.62,0.75); pixText(c,'= '+sum,cx,cy+s*0.95,18,sum===7?'#ff5d5d':'#ffd34d'); c.globalAlpha=1; }
    },{cues:[[0,'diceShake',0.6],[0.62,'diceLand']].concat(a+b===7?[[0.7,'seven']]:[])});
  }
  // items: [{c, res, amt, pi}]
  function produce(items){
    if(!items.length) return Promise.resolve();
    const n=items.length;
    return add(1300,(c,p)=>{
      const glow=U.seg(p,0,0.5);
      if(glow<1){
        const a=Math.sin(glow*Math.PI);
        items.forEach(it=>{ c.globalAlpha=0.55*a; R.drawMask(c,it.c,'#fff6b0'); c.globalAlpha=1; R.drawMask(c,it.c,'#ffffff',0,0,true); });
      }
      items.forEach((it,i)=>{
        const st=0.25+(n>1? i/(n-1)*0.3 : 0), q=U.seg(p,st,st+0.42); if(q<=0||q>=1) return;
        const s=L(it.c);
        const target=(it.pi===UI.viewer())? elCenter('res-'+it.res) : elCenter('prow-'+it.pi);
        const ctrl={x:(s.x+target.x)/2, y:Math.min(s.y,target.y)-120};
        const pt=bez({x:s.x,y:s.y},target,ctrl,U.easeInOut(q));
        for(let k=0;k<Math.min(it.amt,3);k++) emoji(c,RES_ICON[it.res],pt.x+k*10,pt.y-k*5,26);
      });
    },{map:false, cues:[[0.02,'produce']].concat(items.slice(0,6).map((it,i)=>[0.25+(n>1?i/(n-1)*0.3:0)+0.4,'coin']))});
  }
  function crisis(){
    return add(1100,(c,p)=>{
      const blink=Math.sin(p*Math.PI*7)>0; const W=innerWidth, H=innerHeight;
      c.fillStyle=`rgba(255,30,30,${blink?0.18:0.05})`; c.fillRect(0,0,W,H);
      if(blink){ c.fillStyle='#ff3030'; c.fillRect(0,0,W,10); c.fillRect(0,H-10,W,10); c.fillRect(0,0,10,H); c.fillRect(W-10,0,10,H); }
      const v=R.view(); const sh=(1-p)*6;
      const tx=v.x+v.w/2+(Math.random()-0.5)*sh, ty=v.y+v.h*0.5+(Math.random()-0.5)*sh;
      pixText(c,'¡CRISIS!',tx,ty,Math.round(30*U.backOut(U.seg(p,0,0.25)))+1,'#ffdd55','#7a0000');
      c.globalAlpha=U.seg(p,0.25,0.4); pixText(c,'Sale un 7: llega el ladrón',tx,ty+40,10,'#fff'); c.globalAlpha=1;
    },{map:false, cues:[[0,'crisis']]});
  }
  function bandit(cId){
    R.hideThief(true);
    return add(1500,(c,p)=>{
      const s=L(cId), z=zs();
      const q=U.seg(p,0,0.45), y=s.y-(1-U.bounce(q))*110;
      if(p>0.45){ const t=U.seg(p,0.45,1); c.globalAlpha=(1-t)*0.7; R.drawMask(c,cId,'#ff1030'); c.globalAlpha=1; }
      R.drawThief(c,s.x,y-14*z,Math.round(30*z));
      if(p>0.5){ const t=U.seg(p,0.5,0.7); c.globalAlpha=1-U.seg(p,0.9,1); R.stamp(c,s.x,s.y+16*z,Math.max(6,15*z*U.backOut(t))); c.globalAlpha=1; }
    },{cues:[[0,'bandit'],[0.45,'thud'],[0.52,'lose']], end:()=>R.hideThief(false)});
  }
  // ocupar / colocar: cae la bandera y el color se extiende
  function claim(cId, color, oldState){
    R.setVis(cId, oldState);
    const dust=makeParts(10,40,10);
    return add(1200,(c,p)=>{
      const s=L(cId), k=sk();
      wave(c,cId,color,U.easeOut(U.seg(p,0.3,1)));
      const q=U.seg(p,0,0.35), fy=s.y-(1-U.bounce(q))*70;
      SPR.draw(c,'flag',s.x+3*k,fy-4*k,k+1,color);
      if(p>0.3&&p<0.7) drawParts(c,dust,s.x,s.y+4,U.seg(p,0.3,0.7),['#d8c9a3','#fff'],60);
    },{end:()=>R.setVis(cId,null), cues:[[0,'flag'],[0.3,'thud'],[0.38,'claim']]});
  }
  // construcción de una conexión
  const CONN_CUES={
    road:[[0,'road',0.8],[0.3,'hammer'],[0.55,'hammer'],[0.82,'build']],
    bridge:[[0,'road',0.8],[0.2,'bridge'],[0.76,'bridge'],[0.84,'build']],
    boat:[[0,'horn',0.5],[0.05,'waves',0.85],[0.9,'splash'],[0.92,'build']],
    plane:[[0,'plane',0.92],[0.93,'build']],
  };
  function connect(Lk, color){
    R.hideConn(Lk.id,true);
    const sparks=makeParts(12,50,20);
    const dur=Lk.type==='plane'?1400:1250;
    return add(dur,(c,p)=>{
      const k=sk(); const t=p;
      if(Lk.type==='road'||Lk.type==='bridge'){
        const u=U.easeInOut(U.seg(p,0,0.8));
        R.drawConn(c,Lk,color,u);
        const pt=R.pointOn(Lk,u);
        c.save(); c.translate(Math.round(pt.x),Math.round(pt.y)); if(Math.cos(pt.ang)<0) c.scale(-1,1); SPR.draw(c,'truck',0,-4,k,color); c.restore();
        if(Lk.type==='bridge' && p>0.75){ const q=U.seg(p,0.75,1); const m=R.pointOn(Lk,0.5); c.globalAlpha=1-q; c.strokeStyle='#fff'; c.lineWidth=2; c.beginPath(); c.arc(m.x,m.y,6+q*20,Math.PI,0); c.stroke(); c.globalAlpha=1; }
        if(p>0.8) drawParts(c,sparks,R.pointOn(Lk,1).x,R.pointOn(Lk,1).y,U.seg(p,0.8,1),['#ffd34d','#fff'],40);
      } else if(Lk.type==='boat'){
        const u=U.easeInOut(U.seg(p,0,0.9));
        R.drawConn(c,Lk,color,u);
        const pt=R.pointOn(Lk,u);
        for(let i=1;i<6;i++){ const w=R.pointOn(Lk,Math.max(0,u-i*0.03)); px(c,w.x,w.y+3,2,`rgba(255,255,255,${0.5-i*0.08})`); }
        SPR.draw(c,'boat',pt.x,pt.y+Math.sin(t*25)*1.5,k+1);
      } else {
        const u=U.easeInOut(U.seg(p,0,0.92));
        R.drawConn(c,Lk,color,u);
        for(let i=1;i<10;i++){ const w=R.pointOn(Lk,Math.max(0,u-i*0.02)); px(c,w.x,w.y,2,`rgba(255,255,255,${0.7-i*0.07})`); }
        const pt0=R.pointOn(Lk,u), sh=R.wrapShift(Lk); const sc=k+1+Math.round(Math.sin(u*Math.PI)*1.5);
        for(const dx of sh?[0,sh]:[0]){ const pt={x:pt0.x+dx,y:pt0.y,ang:pt0.ang};
          c.globalAlpha=0.3; SPR.draw(c,'plane',pt.x+6,pt.y+10+Math.sin(u*Math.PI)*8,k); c.globalAlpha=1;
          c.save(); c.translate(Math.round(pt.x),Math.round(pt.y)); c.rotate(pt.ang); SPR.draw(c,'plane',0,0,sc); c.restore(); }
      }
    },{end:()=>R.hideConn(Lk.id,false), cues:CONN_CUES[Lk.type]});
  }
  function recruit(cId, n, color, oldTroops){
    R.setVis(cId,{troops:oldTroops});
    const m=Math.min(n,5);
    return add(750,(c,p)=>{
      const s=L(cId), k=sk();
      for(let i=0;i<m;i++){
        const q=U.seg(p,i*0.08,0.5+i*0.08); if(q<=0) continue;
        const sc=U.backOut(q), ang=-Math.PI/2+(i-(m-1)/2)*0.5, rr=14+k*3;
        SPR.draw(c,'soldier',s.x+Math.cos(ang)*rr,s.y+Math.sin(ang)*rr*0.6-6*sc,Math.max(1,Math.round(k*sc)),color);
      }
      c.globalAlpha=1-U.seg(p,0.6,1); pixText(c,'+'+n,s.x,s.y-28-p*14,10,'#7dff9a'); c.globalAlpha=1;
    },{end:()=>R.setVis(cId,null), cues:[[0,'recruit']]});
  }
  function build(cId, kind, color){
    R.setVis(cId,{[kind]:false});
    const sparks=[makeParts(6,50,20),makeParts(6,50,20),makeParts(6,50,20)];
    return add(1350,(c,p)=>{
      const s=L(cId), k=sk(), w=16+k*4;
      const hh=w*U.seg(p,0,0.3); const base=s.y+6;
      if(p<0.85){
        c.globalAlpha=p<0.75?1:1-U.seg(p,0.75,0.85); c.strokeStyle='#b07a3a'; c.lineWidth=Math.max(2,k);
        for(let i=0;i<=3;i++){ const xx=s.x-w/2+i*w/3; c.beginPath(); c.moveTo(xx,base); c.lineTo(xx,base-hh); c.stroke(); }
        for(let j=1;j<=3;j++){ const yy=base-hh*j/3; c.beginPath(); c.moveTo(s.x-w/2,yy); c.lineTo(s.x+w/2,yy); c.stroke(); }
        c.globalAlpha=1;
      }
      if(p>0.2&&p<0.8){
        const hp=U.seg(p,0.2,0.8)*3, ph=hp%1, ang=-1.1+Math.sin(ph*Math.PI)*1.3;
        c.save(); c.translate(s.x+w*0.6,s.y-w*0.5); c.rotate(ang); SPR.draw(c,'hammer',-4*k,-4*k,k+1); c.restore();
        const hit=Math.floor(hp); if(hit<3&&ph<0.5) drawParts(c,sparks[hit],s.x+w*0.2,s.y-w*0.2,ph*1.5,['#ffd34d','#fff','#ff9a3d'],80);
      }
      if(p>0.78){ const q=U.seg(p,0.78,1); emoji(c,'🏙️',s.x,s.y-22*zs(),Math.max(4,34*zs()*U.backOut(q)));
        c.globalAlpha=(1-q)*0.6; R.drawMask(c,cId,'#ffffff'); c.globalAlpha=1; }
    },{end:()=>R.setVis(cId,null), cues:[[0.22,'hammer'],[0.42,'hammer'],[0.62,'hammer'],[0.8,'build']]});
  }
  // ataque explicado paso a paso:
  //  1) presentación (quién ataca a quién, tropas y dados)  2) las tropas viajan por la conexión
  //  3) se tiran los dados  4) se comparan por parejas, una a una, con explicación y explosión
  //  5) resumen del resultado
  // r: {ra, rd, pairs, la, ld, oa, od, dp, an, dn, conquered}
  function attack(a, b, Lk, r, color, defColor){
    const fromA = Lk.a===a; const u0=fromA?0:1, u1=fromA?0.72:0.28;
    const np=r.pairs.length, cols=Math.max(r.ra.length,r.rd.length);
    const T0=0.36, T1=0.80;                       // tramo en el que se revelan las parejas
    const tp=i=>T0+(i+0.15)*(T1-T0)/np;            // instante en que se revela la pareja i
    const booms=r.pairs.map(()=>makeParts(16,70,10));
    const seeds=[...Array(cols*2)].map(()=>Math.random()*10);
    const An=MAP.countries[a].nameEs, Bn=MAP.countries[b].nameEs;
    // sonidos
    const move=Lk.type==='plane'?'plane':Lk.type==='boat'?'horn':'march';
    const cues=[[0,'clash'],[0.08,move,0.18],[0.27,'diceShake',0.08],[0.35,'diceLand']];
    r.pairs.forEach((win,i)=>{ cues.push([tp(i),'tick']); cues.push([tp(i)+0.02, win?'boom':'clash']); if(!win) cues.push([tp(i)+0.05,'lose']); });
    cues.push([0.84, r.conquered?'conquer':(r.ld>r.la?'win':r.ld<r.la?'lose':'banner')]);
    let shownK=-1;
    const setTroops=k=>{
      if(k===shownK) return; shownK=k;
      let la=0, ld=0; for(let i=0;i<k;i++){ if(r.pairs[i]) ld++; else la++; }
      R.setVis(a,{troops:r.oa-la}); R.setVis(b,{troops:r.od-ld, owner:r.dp});
    };
    return add(3600,(c,p)=>{
      const v=R.view(), A=L(a), B=L(b), k=sk(), z=zs();
      // revelado progresivo de las tropas perdidas
      let rev=0; for(let i=0;i<np;i++) if(p>=tp(i)) rev=i+1; setTroops(rev);
      // 1) territorios resaltados
      const pulse=0.25+0.2*Math.sin(p*Math.PI*10);
      c.globalAlpha=pulse; R.drawMask(c,a,color); R.drawMask(c,b,'#ff3030'); c.globalAlpha=1;
      R.drawMask(c,a,'#ffffff',0,0,true); R.drawMask(c,b,'#ff6060',0,0,true);
      // flecha de ataque
      const ap=U.easeOut(U.seg(p,0,0.1));
      if(ap>0 && p<0.95){
        const ex=A.x+(B.x-A.x)*ap, ey=A.y+(B.y-A.y)*ap;
        c.globalAlpha=0.85*(1-U.seg(p,0.9,0.95)); c.strokeStyle='#ff5050'; c.lineWidth=4; c.setLineDash([10,7]); c.lineDashOffset=-p*200;
        c.beginPath(); c.moveTo(A.x,A.y); c.lineTo(ex,ey); c.stroke(); c.setLineDash([]);
        const ang=Math.atan2(B.y-A.y,B.x-A.x); c.fillStyle='#ff5050'; c.beginPath();
        c.moveTo(ex,ey); c.lineTo(ex-14*Math.cos(ang-0.45),ey-14*Math.sin(ang-0.45)); c.lineTo(ex-14*Math.cos(ang+0.45),ey-14*Math.sin(ang+0.45)); c.fill(); c.globalAlpha=1;
      }
      // 2) las tropas viajan (a pie, en barco o en avión)
      const adv=U.easeInOut(U.seg(p,0.08,0.27));
      let front={x:A.x,y:A.y};
      if(p>0.06 && p<0.9) front=vehicle(c,Lk,u0+(u1-u0)*adv,color,k,p,Math.min(3,r.ra.length));
      // escudo del defensor
      if(p>0.2&&p<0.9){ const g=Math.min(1,U.seg(p,0.2,0.3))*(1-U.seg(p,0.85,0.9)); c.globalAlpha=g; emoji(c,'🛡️',B.x,B.y-30*z,26*z); c.globalAlpha=1; }
      // 4) explosiones por pareja, en el lado que pierde
      r.pairs.forEach((win,i)=>{ const q=U.seg(p,tp(i),tp(i)+0.1); if(q<=0||q>=1) return;
        const P=win? B : front; drawParts(c,booms[i],P.x,P.y,q,['#ff5a1f','#ffd34d','#fff','#666'],50);
        if(q<0.45) SPR.draw(c,'boom',P.x,P.y,k+1);
        c.globalAlpha=1-q; pixText(c,'−1',P.x,P.y-30*z-q*24,12,'#ff6b6b'); c.globalAlpha=1; });

      // ---- panel explicativo (arriba, centrado en la vista) ----
      const tight=v.h<330, ds=Math.round(U.clamp(v.w/16,tight?26:30,44)), narrow=v.w<450, gap=Math.max(14,64-ds);
      const pw=Math.min(v.w-30, Math.max(440, cols*(ds+gap)+300)), ph=ds*2+(tight?112:150);
      const px0=v.x+v.w/2-pw/2, py0=v.y+v.pt+4;
      const fade=U.seg(p,0,0.06)*(1-U.seg(p,0.96,1));
      c.globalAlpha=fade;
      c.fillStyle='rgba(0,0,0,0.4)'; R.rrect(c,px0+3,py0+5,pw,ph,16); c.fill();
      c.fillStyle='rgba(20,23,30,0.96)'; R.rrect(c,px0,py0,pw,ph,16); c.fill();
      c.strokeStyle='#3a404c'; c.lineWidth=1.5; R.rrect(c,px0,py0,pw,ph,16); c.stroke();
      c.textBaseline='middle';
      // título
      c.textAlign='center'; c.fillStyle='#fff';
      fitText(c,`⚔️  ${r.an} ataca ${Bn}`,v.x+v.w/2,py0+(tight?16:22),pw-24,17,800);
      c.fillStyle='#aab3c2';
      if(!tight) fitText(c,`desde ${An} (${r.oa} tropas) contra ${r.dn} (${r.od} tropas)`,v.x+v.w/2,py0+43,pw-24,12.5,600);
      // filas de dados
      const rowA=py0+(tight?32:62)+ds/2, rowD=rowA+ds+(tight?22:26), lx=px0+(pw<420?12:18), dx0=px0+(pw<420?146:170);
      c.textAlign='left';
      c.fillStyle=color; R.rrect(c,lx,rowA-ds/2,5,ds,2); c.fill(); c.fillStyle=defColor; R.rrect(c,lx,rowD-ds/2,5,ds,2); c.fill();
      c.font=`800 13px ${R.FONT}`; c.fillStyle='#fff'; c.fillText('Atacante',lx+12,rowA-8); c.fillText('Defensor',lx+12,rowD-8);
      c.font=`500 11.5px ${R.FONT}`; c.fillStyle='#aab3c2';
      c.fillText(`${r.ra.length} dado${r.ra.length>1?'s':''} (máx. 3)`,lx+12,rowA+9); c.fillText(`${r.rd.length} dado${r.rd.length>1?'s':''} (máx. 2)`,lx+12,rowD+9);
      const rolling=p<0.35, dShow=U.seg(p,0.25,0.29);
      for(let i=0;i<cols;i++){
        const x=dx0+i*(ds+gap)+ds/2;
        const paired=i<np, done=paired && p>=tp(i), active=paired && p>=tp(i) && (i===np-1 || p<tp(i+1));
        const dimmed=!rolling && (!paired || (rev>0 && !done && false));
        [[r.ra,rowA,true,0],[r.rd,rowD,false,1]].forEach(([arr,ry,red,o])=>{
          if(i>=arr.length || dShow<=0) return;
          let face=arr[i], rot=0, oy=0;
          if(rolling){ const kk=Math.floor(p*60+seeds[i*2+o]); face=1+(kk*7+i*3+o)%6; rot=Math.sin(p*40+seeds[i*2+o])*0.5; oy=-Math.abs(Math.sin(p*30+seeds[i*2+o]))*6; }
          c.globalAlpha=fade*dShow*(dimmed?0.4:1);
          drawDie(c,x,ry+oy,ds*(active?1.12:1),face,rot,red);
        });
        c.globalAlpha=fade;
        // resultado de la pareja
        if(done){
          const win=r.pairs[i];
          c.fillStyle=win?'#5be37d':'#ff5d5d';
          R.rrect(c,x-ds/2-3,(win?rowA:rowD)-ds/2-3,ds+6,ds+6,ds*0.25); c.lineWidth=3; c.strokeStyle=win?'#5be37d':'#ff5d5d'; c.stroke();
          c.font=`800 ${narrow?11.5:13}px ${R.FONT}`; c.textAlign='center'; c.fillStyle=win?'#5be37d':'#ff9a9a';
          c.fillText(win?'▼ −1 def.':'▲ −1 atac.',x,(rowA+rowD)/2);
        } else if(!rolling && !paired && i<cols){
          c.font=`600 10.5px ${R.FONT}`; c.textAlign='center'; c.fillStyle='#7d8696'; c.fillText('sin pareja',x,(rowA+rowD)/2);
        }
      }
      // línea de explicación
      c.textAlign='center'; const ey=py0+ph-(tight?20:25);
      let msg='', mcol='#ffeab0';
      if(p<0.08) msg='Las tropas salen hacia el territorio enemigo…';
      else if(p<0.27) msg=`Se mueven por la conexión (${LINK_ES[Lk.type].toLowerCase()})`;
      else if(p<0.35) msg='Se tiran los dados…';
      else if(rev===0) msg='Se ordenan de mayor a menor y se comparan por parejas';
      else if(p<T1+0.03){
        const i=rev-1, va=r.ra[i], vd=r.rd[i], win=r.pairs[i];
        msg= win? `Pareja ${i+1}: ${va} contra ${vd} → gana el atacante, el defensor pierde 1 tropa`
                : va===vd? `Pareja ${i+1}: ${va} contra ${vd} → empate: gana el defensor, el atacante pierde 1`
                         : `Pareja ${i+1}: ${va} contra ${vd} → gana el defensor, el atacante pierde 1 tropa`;
        mcol= win? '#a8f0b8' : '#ffb0b0';
      } else {
        msg= r.conquered? `¡${Bn} conquistado! Entran ${r.ra.length} tropa${r.ra.length>1?'s':''}.`
           : `Resultado: atacante −${r.la}, defensor −${r.ld}. ${Bn} resiste con ${r.od-r.ld} tropa${r.od-r.ld!==1?'s':''}.`;
        mcol= r.conquered? '#ffd34d' : '#ffffff';
      }
      c.fillStyle=mcol; fitText(c,msg,v.x+v.w/2,ey,pw-24,13.5,700);
      c.globalAlpha=1;
    },{cues, end:()=>setTroops(np)});
  }
  function conquer(cId, color, oldState){
    R.setVis(cId, oldState);
    return add(950,(c,p)=>{
      const s=L(cId);
      wave(c,cId,color,U.easeOut(U.seg(p,0.05,0.85)));
      for(let i=0;i<3;i++){ const t=U.seg(p,i*0.15,0.6+i*0.15); if(t<=0||t>=1) continue;
        c.globalAlpha=1-t; c.beginPath(); c.arc(s.x,s.y,10+t*60,0,Math.PI*2); c.lineWidth=3; c.strokeStyle=i%2?'#fff':color; c.stroke(); }
      c.globalAlpha=1;
      if(p>0.4){ c.globalAlpha=1-U.seg(p,0.85,1); SPR.draw(c,'flag',s.x+6,s.y-16,sk()+1,color); c.globalAlpha=1; }
    },{end:()=>R.setVis(cId,null), cues:[[0,'conquer']]});
  }
  function trade(fromId, toId, give, get){
    const g=[], r=[];
    for(const k in give) for(let i=0;i<Math.min(give[k],4);i++) g.push(k);
    for(const k in get) for(let i=0;i<Math.min(get[k],4);i++) r.push(k);
    return add(1050,(c,p)=>{
      const A=elCenter(fromId), B=elCenter(toId);
      const draw=(arr,from,to,up)=>arr.forEach((res,i)=>{
        const st=i*0.06, q=U.seg(p,st,st+0.75); if(q<=0||q>=1) return;
        const ctrl={x:(from.x+to.x)/2+(up?-40:40), y:(from.y+to.y)/2+(up?-60:60)};
        const pt=bez(from,to,ctrl,U.easeInOut(q)); emoji(c,RES_ICON[res],pt.x,pt.y,26);
      });
      draw(g,A,B,true); draw(r,B,A,false);
    },{map:false, cues:[[0,'trade'],[0.7,'coin']]});
  }
  function steal(fromC, toPi, res){
    return add(900,(c,p)=>{
      const s=L(fromC), t=elCenter('prow-'+toPi);
      const q=U.easeInOut(p); const pt=bez(s,t,{x:(s.x+t.x)/2,y:Math.min(s.y,t.y)-80},q);
      emoji(c,RES_ICON[res||'gold'],pt.x+14,pt.y,26); R.drawThief(c,pt.x-20,pt.y,22);
    },{map:false, cues:[[0,'steal']]});
  }
  // el imperio ganador se extiende por todo el mundo desde su capital; después llega la ceremonia (victory.js)
  function victory(pi){
    if(instant || speed===0) return Promise.resolve();
    const P=G.players[pi], own=MAP.countries.filter(C=>G.cs[C.i].owner===pi);
    const from=MAP.countries[P.capital>=0? P.capital : own.length? own[0].i : 0];
    const dist=C=>Math.hypot(MAP.wdx(C.lx-from.lx),C.ly-from.ly);
    const order=MAP.countries.slice().sort((a,b)=>dist(a)-dist(b)), far=dist(order[order.length-1])||1;
    const T=C=>0.12+0.62*Math.pow(dist(C)/far,0.8);
    let k=0;
    R.home(); R.setHover(-1);
    order.forEach(C=>R.setVis(C.i,{hidden:true}));
    return add(2300,(c,p)=>{
      const v=R.view(), o=L(from.i);
      while(k<order.length && p>=T(order[k])) R.setVis(order[k++].i,{owner:pi,hidden:true});
      for(let i=0;i<3;i++){                                   // ondas que barren el mapa
        const q=U.seg(p,0.08+i*0.1,0.75+i*0.1); if(q<=0||q>=1) continue;
        c.globalAlpha=(1-q)*0.8; c.beginPath(); c.arc(o.x,o.y,U.easeOut(q)*Math.max(v.w,v.h),0,Math.PI*2); c.lineWidth=5-i; c.strokeStyle=i%2?'#ffffff':P.color; c.stroke();
      }
      order.forEach(C=>{ const q=U.seg(p,T(C),T(C)+0.14); if(q>0&&q<1){ c.globalAlpha=(1-q)*0.85; R.drawMask(c,C.i,'#ffffff'); } });
      c.globalAlpha=1;
      const f=U.seg(p,0.86,1); if(f>0){ c.fillStyle=`rgba(255,250,230,${f*0.85})`; c.fillRect(0,0,innerWidth,innerHeight); }
    },{map:false, cues:[[0,'drumroll',0.85],[0.1,'claim'],[0.35,'claim'],[0.6,'claim']], end:()=>R.clearVis()});
  }

  return { init, setSpeed, getSpeed, setInstant, add, step, render, skip, active,
    banner, dice, produce, crisis, bandit, claim, connect, recruit, build, attack, conquer, trade, steal, victory };
})();
