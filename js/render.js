'use strict';
/*
  Render del mapa
  - Capa estática (caché): mapa de píxeles (gris / color del dueño), conexiones y fichas.
    Solo se rehace al cambiar la vista o el estado.
  - Capa dinámica: país elevado bajo el cursor (efecto ola), resaltados, barcos y aviones circulando.
*/
const R = (function(){
  let main, mctx, stat, sctx, dpr=1, cw=0, ch=0;
  const cam={x:0,y:0,z:1};
  let dirty=true, lastT=0, needMain=true;
  let lift=null; const liftSet=new Set(); let hover=-1;
  const VIS={ o:{}, tint:null, hideConn:new Set() };
  const view={x:0,y:0,w:100,h:100,pt:0,pb:0};   // zona libre para el mapa; pt/pb: franjas tapadas por barras flotantes
  let recol=true;                 // hay que volver a colorear los territorios (mover la cámara no lo necesita)
  let demo=null;                  // colores de adorno del mapa mientras se está en el menú
  let gl=null, fling=null, loose=false, atHome=true;
  let hl={ map:null, src:-1, ghost:null };
  let zMin=0.5, zMax=20, fitZ=1;
  let mapCv, mapCtx, mapImg;
  const maskCache=new Map();
  const OCEAN=[[22,26,34],[30,35,46],[42,48,60]];
  const CORR_S=[150,10,25], CORR_B=[255,60,80];   // rayas y borde del territorio corrupto
  const TYPE_COL={road:'#e8d9a8',bridge:'#ffd27a',boat:'#7fc8ff',plane:'#d8e4ff'};

  function init(){
    main=document.getElementById('map'); mctx=main.getContext('2d');
    stat=document.createElement('canvas'); sctx=stat.getContext('2d');
    mapCv=document.createElement('canvas'); mapCv.width=MAP.W; mapCv.height=MAP.H;
    mapCtx=mapCv.getContext('2d'); mapImg=mapCtx.createImageData(MAP.W,MAP.H);
    lift=new Float32Array(MAP.countries.length);
    resize();
    window.addEventListener('resize', resize);
    if(document.fonts&&document.fonts.ready) document.fonts.ready.then(()=>{ dirty=true; });
    requestAnimationFrame(frame);
  }
  function resize(){
    const oldFit=fitZ, rel=cam.z/oldFit, mx=cam.x+(view.x+view.w/2)/cam.z, my=cam.y+midY()/cam.z;
    dpr=Math.min(2, window.devicePixelRatio||1);
    cw=window.innerWidth; ch=window.innerHeight;
    const pw=Math.round(cw*dpr), ph=Math.round(ch*dpr);
    if(main.width!==pw||main.height!==ph) for(const c of [main, stat]){ c.width=pw; c.height=ph; }
    main.style.width=cw+'px'; main.style.height=ch+'px';
    const box=id=>document.getElementById(id).getBoundingClientRect(), lay=document.body.dataset.layout;
    if(!document.body.classList.contains('playing')) Object.assign(view,{x:0,y:0,w:cw,h:ch,pt:20,pb:20});
    else if(lay==='desk'){ const L=box('left'), r=box('right'); Object.assign(view,{x:L.right,y:0,w:Math.max(100,r.left-L.right),h:ch,pt:64,pb:92}); }
    else {
      const top=box('mhead').bottom, D=box('dock');
      if(lay==='land') Object.assign(view,{x:0,y:top,w:Math.max(100,D.left),h:Math.max(80,ch-top),pt:4,pb:6});
      else Object.assign(view,{x:0,y:top,w:cw,h:Math.max(80,D.top-top),pt:8,pb:62});
    }
    const ih=Math.max(60,view.h-view.pt-view.pb);
    fitZ=Math.min(view.w/MAP.W, ih/MAP.H)*0.98;            // zoom de "ver todo"
    zMin=fitZ; zMax=Math.max(fitZ*10, 12);
    const st=document.documentElement.style;
    st.setProperty('--vx',view.x+'px'); st.setProperty('--vw',view.w+'px'); st.setProperty('--vy',view.y+'px'); st.setProperty('--vb',(ch-view.y-view.h)+'px');
    gl=fling=null; basePb=null;
    if(atHome) home();
    else { cam.z=Util.clamp(rel*fitZ,zMin,zMax); cam.x=mx-(view.x+view.w/2)/cam.z; cam.y=my-midY()/cam.z; clampCam(); }
    dirty=true;
  }
  function midY(){ return view.y+view.pt+(view.h-view.pt-view.pb)/2; }
  // movimiento suave de la cámara: se aplica el cambio, se guarda el destino y se llega a él poco a poco
  function glide(fn, ms){
    const a={x:cam.x,y:cam.y,z:cam.z}; fling=null; gl=null; fn();
    if(FX.getSpeed()===0){ dirty=true; return; }
    const cx=view.x+view.w/2, cy=midY(), P=o=>({mx:o.x+cx/o.z, my:o.y+cy/o.z, lz:Math.log(o.z)});
    gl={a:P(a), b:P(cam), end:{x:cam.x,y:cam.y,z:cam.z}, t:0, ms:ms||380}; Object.assign(cam,a); dirty=true;
  }
  function stepCam(dt){
    if(gl){
      gl.t+=dt; const q=Util.easeOut(Math.min(1,gl.t/gl.ms));
      if(gl.t>=gl.ms){ Object.assign(cam,gl.end); gl=null; }
      else {
        const m=(p,r)=>p+(r-p)*q; cam.z=Math.exp(m(gl.a.lz,gl.b.lz));
        cam.x=m(gl.a.mx,gl.b.mx)-(view.x+view.w/2)/cam.z; cam.y=m(gl.a.my,gl.b.my)-midY()/cam.z;
      }
      dirty=true;
    } else if(fling){
      cam.x-=fling.x*dt/cam.z; cam.y-=fling.y*dt/cam.z; clampCam(); dirty=true;
      const k=Math.pow(0.9945,dt); fling.x*=k; fling.y*=k;
      if(Math.hypot(fling.x,fling.y)<0.02) fling=null;
    }
  }
  // en pantallas verticales el mundo entero queda diminuto: la vista inicial llena el alto
  function homeZ(){ const ih=(view.h-view.pt-view.pb)/MAP.H; return ih>fitZ*1.35 && document.body.dataset.layout!=='desk' ? Math.min(ih,fitZ*2.6) : fitZ; }
  function setCam(z,mx,my){ cam.z=z; cam.x=mx-(view.x+view.w/2)/z; cam.y=my-midY()/z; clampCam(); }
  function home(){ loose=false; atHome=true; setCam(homeZ(), MAP.W*0.53, MAP.H/2); dirty=true; }
  // botón de encuadre: alterna entre el mundo entero y la vista inicial
  function fit(){ glide(()=>{ loose=false; if(homeZ()>fitZ && cam.z<fitZ*1.05) home(); else { atHome=homeZ()<=fitZ; setCam(fitZ, MAP.W/2, MAP.H/2); } }); }
  // el mapa nunca se pierde de vista: si cabe se centra, y si no cabe no se despega de los bordes
  function clampAxis(pos, size, a0, a1, slack){
    const s=size*cam.z, off=-pos*cam.z;                     // posición en pantalla del borde inicial
    if(s<=a1-a0) return -((a0+a1-s)/2)/cam.z;
    return -Util.clamp(off, a1-s-slack, a0+slack)/cam.z;
  }
  function clampCam(){
    if(loose){
      cam.z=Util.clamp(cam.z,zMin*0.55,zMax);
      const cx=Util.clamp(cam.x+(view.x+view.w/2)/cam.z, 0, MAP.W), cy=Util.clamp(cam.y+(view.y+view.h/2)/cam.z, -MAP.H*0.4, MAP.H);
      cam.x=cx-(view.x+view.w/2)/cam.z; cam.y=cy-(view.y+view.h/2)/cam.z; return;
    }
    cam.z=Util.clamp(cam.z,zMin,zMax);
    cam.x=clampAxis(cam.x,MAP.W,view.x,view.x+view.w,Math.min(70,view.w*0.12));
    cam.y=clampAxis(cam.y,MAP.H,view.y+view.pt,view.y+view.h-view.pb,30);
  }
  function zoomRaw(sx,sy,f){
    const z=Util.clamp(cam.z*f,zMin,zMax), mx=sx/cam.z+cam.x, my=sy/cam.z+cam.y;
    cam.z=z; cam.x=mx-sx/z; cam.y=my-sy/z; loose=false; atHome=false; clampCam(); dirty=true;
  }
  function zoomAt(sx,sy,f,soft){ if(soft) glide(()=>zoomRaw(sx,sy,f),260); else { gl=fling=null; zoomRaw(sx,sy,f); } }
  function panBy(dx,dy){ gl=fling=null; atHome=false; cam.x-=dx/cam.z; cam.y-=dy/cam.z; clampCam(); dirty=true; }
  function throwBy(vx,vy){ if(Math.hypot(vx,vy)>0.15) fling={x:Util.clamp(vx,-3,3),y:Util.clamp(vy,-3,3)}; }
  function centerOn(c){ const C=MAP.countries[c]; glide(()=>{ atHome=false; loose=false; setCam(cam.z,C.lx,C.ly); }); }
  // altura tapada por abajo mientras hay una ficha abierta (null: la normal)
  let basePb=null;
  function coverBottom(px){
    if(px==null){ if(basePb==null) return; view.pb=basePb; basePb=null; glide(clampCam); return; }
    if(basePb==null) basePb=view.pb; view.pb=Math.min(px,view.h*0.7);
  }
  function settle(){ if(loose) glide(()=>{ loose=false; clampCam(); }); }
  // encuadra varios territorios dejando libre una franja superior (padTop) para paneles
  function frameOn(cs, padTop){
    glide(()=>{
      atHome=false; loose=!!padTop; padTop=padTop||0;
      let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
      cs.forEach(c=>{ const C=MAP.countries[c]; x0=Math.min(x0,C.lx); x1=Math.max(x1,C.lx); y0=Math.min(y0,C.ly); y1=Math.max(y1,C.ly); });
      const top=view.pt+padTop, aw=view.w-Math.min(180,view.w*0.3), ah=Math.max(50,view.h-top-view.pb-40);
      const need=Math.min(aw/Math.max(1,x1-x0), ah/Math.max(1,y1-y0));
      const z=Util.clamp(Math.min(need,cam.z),loose?zMin*0.55:zMin,zMax);
      cam.z=z; cam.x=(x0+x1)/2-(view.x+view.w/2)/z; cam.y=(y0+y1)/2-(view.y+top+20+ah/2)/z; clampCam();
    });
  }
  function toScreen(mx,my){ return {x:(mx-cam.x)*cam.z, y:(my-cam.y)*cam.z}; }
  function labelScreen(c){ const C=MAP.countries[c]; return {x:(C.lx-cam.x)*cam.z, y:(C.ly-cam.y)*cam.z, s:Math.sqrt(C.idx.length)*cam.z}; }

  // ---------- detección del país bajo el cursor (no se mueve con la elevación) ----------
  function countryAt(sx,sy){
    if(sx<view.x||sy<view.y||sx>view.x+view.w||sy>view.y+view.h) return -1;
    const mx=sx/cam.z+cam.x, my=sy/cam.z+cam.y;
    const x=Math.floor(mx), y=Math.floor(my);
    if(x>=0&&y>=0&&x<MAP.W&&y<MAP.H){ const c=MAP.cells[y*MAP.W+x]; if(c>=0) return c; }
    let best=-1, bd=11*11;
    MAP.countries.forEach(C=>{ const dx=(C.lx-cam.x)*cam.z-sx, dy=(C.ly-cam.y)*cam.z-sy; const d=dx*dx+dy*dy; if(d<bd){ bd=d; best=C.i; } });
    return best;
  }

  // ---------- estado visual ----------
  function setVis(c, o){ if(o) VIS.o[c]=Object.assign(VIS.o[c]||{}, o); else delete VIS.o[c]; dirty=recol=true; }
  function clearVis(){ VIS.o={}; VIS.tint=null; VIS.hideConn.clear(); dirty=recol=true; }
  function setTint(c){ VIS.tint=c; dirty=recol=true; }
  function hideConn(id,on){ if(on) VIS.hideConn.add(id); else VIS.hideConn.delete(id); dirty=true; }
  const EMPTY={owner:-1,troops:0,mat:null,num:0,city:false};
  function stateOf(c){
    const g=G? G.cs[c] : EMPTY; const o=VIS.o[c];
    return o? Object.assign({}, g, o) : g;
  }
  function fillOf(c, st){
    st=st||stateOf(c);
    if(VIS.tint) return VIS.tint;
    if(!G && demo && demo.has(c)) return demo.get(c);
    if(st.owner>=0 && G) return G.players[st.owner].color;
    return MAP.countries[c].grey;
  }

  // ---------- mapa de píxeles ----------
  function recolor(){
    const d=mapImg.data, cells=MAP.cells, B=MAP.border, OC=MAP.ocean, W=MAP.W, n=W*MAP.H;
    const base=[], dark=[], alt=[], inner=[];
    const bl= G && !VIS.tint ? G.blocked : -1;
    MAP.countries.forEach((C,i)=>{ const st=stateOf(i); const rgb=Util.hexToRgb(fillOf(i,st));
      base[i]=rgb; dark[i]=rgb.map(v=>v*0.5); inner[i]=rgb.map(v=>v*0.84); alt[i]=st.city&&!VIS.tint? rgb.map(v=>Math.min(255,v*1.15)) : rgb.map(v=>v*0.93); });
    for(let i=0;i<n;i++){
      const c=cells[i]; let col;
      if(c<0) col=OCEAN[OC[i]];
      else if(c===bl){ const x=i%W, y=(i/W)|0; col= B[i]===1? CORR_B : ((x+y)%6<2)? CORR_S : dark[c].map((v,k)=>v*0.8+CORR_S[k]*0.2); }
      else if(B[i]===1) col=dark[c];
      else if(B[i]===2) col=inner[c];
      else { const x=i%W, y=(i/W)|0; col=((x*7+y*13)%11===0)? alt[c] : base[c]; }
      const o=i*4; d[o]=col[0]; d[o+1]=col[1]; d[o+2]=col[2]; d[o+3]=255;
    }
    mapCtx.putImageData(mapImg,0,0);
  }
  function mask(c,color,borderOnly){
    const k=c+'|'+color+'|'+(borderOnly?1:0); let m=maskCache.get(k); if(m) return m;
    if(maskCache.size>1800) maskCache.clear();
    const C=MAP.countries[c], w=C.bx1-C.bx0+1, h=C.by1-C.by0+1, W=MAP.W;
    m=document.createElement('canvas'); m.width=w; m.height=h;
    const x=m.getContext('2d'); const img=x.createImageData(w,h); const [r,g,b]=Util.hexToRgb(color);
    for(const i of C.idx){
      if(borderOnly && MAP.border[i]!==1) continue;
      const o=(((((i/W)|0)-C.by0)*w)+(i%W-C.bx0))*4;
      img.data[o]=r; img.data[o+1]=g; img.data[o+2]=b; img.data[o+3]=255;
    }
    x.putImageData(img,0,0); maskCache.set(k,m); return m;
  }
  function drawMask(ctx,c,color,dx,dy,borderOnly){
    const C=MAP.countries[c], m=mask(c,color,borderOnly);
    ctx.drawImage(m,(C.bx0-cam.x)*cam.z+(dx||0),(C.by0-cam.y)*cam.z+(dy||0),m.width*cam.z,m.height*cam.z);
  }
  function inView(c,pad){
    const C=MAP.countries[c]; pad=pad||20;
    const x0=(C.bx0-cam.x)*cam.z, x1=(C.bx1+1-cam.x)*cam.z, y0=(C.by0-cam.y)*cam.z, y1=(C.by1+1-cam.y)*cam.z;
    return !(x1<view.x-pad||x0>view.x+view.w+pad||y1<view.y-pad||y0>view.y+view.h+pad);
  }

  // ---------- conexiones ----------
  function linkPts(L){
    const a=toScreen(L.ax,L.ay), b=toScreen(L.ax+MAP.wdx(L.bx-L.ax), L.by);
    return {a,b};
  }
  function ctrlOf(a,b,type){
    const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy)||1;
    const k= type==='plane'?0.28 : type==='boat'?0.14 : 0;
    let px=dy/len, py=-dx/len; if(py>0){ px=-px; py=-py; }
    return {x:(a.x+b.x)/2+px*len*k, y:(a.y+b.y)/2+py*len*k};
  }
  // punto en la conexión (u de 0 = extremo a, 1 = extremo b)
  function pointOn(L,u){
    const {a,b}=linkPts(L);
    if(L.type==='road'||L.type==='bridge') return {x:a.x+(b.x-a.x)*u, y:a.y+(b.y-a.y)*u, ang:Math.atan2(b.y-a.y,b.x-a.x)};
    const c=ctrlOf(a,b,L.type), m=1-u;
    const x=m*m*a.x+2*m*u*c.x+u*u*b.x, y=m*m*a.y+2*m*u*c.y+u*u*b.y;
    const tx=2*m*(c.x-a.x)+2*u*(b.x-c.x), ty=2*m*(c.y-a.y)+2*u*(b.y-c.y);
    return {x,y,ang:Math.atan2(ty,tx)};
  }
  function pathTo(ctx,L,u0,u1){
    const N=L.type==='road'||L.type==='bridge'? 1 : 24;
    ctx.beginPath();
    for(let k=0;k<=N;k++){ const u=u0+(u1-u0)*k/N; const p=pointOn(L,u); if(k) ctx.lineTo(p.x,p.y); else ctx.moveTo(p.x,p.y); }
  }
  function linkWidth(){ return Util.clamp(cam.z*0.9,2,8); }
  // dibuja una conexión construida (u1<1 para dibujarla parcialmente durante la animación)
  // desplazamiento en pantalla de la copia de una conexión que cruza el borde izquierdo/derecho del mapa
  function wrapShift(L){ const bx=L.ax+MAP.wdx(L.bx-L.ax); return bx>MAP.W? -MAP.W*cam.z : bx<0? MAP.W*cam.z : 0; }
  function drawConn(ctx,L,color,u1){
    drawConn0(ctx,L,color,u1);
    const sh=wrapShift(L); if(sh){ ctx.save(); ctx.translate(sh,0); drawConn0(ctx,L,color,u1); ctx.restore(); }
  }
  function drawConn0(ctx,L,color,u1){
    if(u1==null) u1=1; if(u1<=0) return;
    const w=linkWidth();
    ctx.lineCap='round'; ctx.lineJoin='round';
    if(L.type==='road'||L.type==='bridge'){
      pathTo(ctx,L,0,u1); ctx.lineWidth=w+3; ctx.strokeStyle='#0d0f14'; ctx.stroke();
      ctx.lineWidth=w; ctx.strokeStyle=color; ctx.stroke();
      if(w>=4){ ctx.setLineDash([3,4]); ctx.lineWidth=1; ctx.strokeStyle='rgba(255,255,255,0.7)'; ctx.stroke(); ctx.setLineDash([]); }
      if(L.type==='bridge'){
        const {a,b}=linkPts(L); const len=Math.hypot(b.x-a.x,b.y-a.y); const n=Math.max(2,Math.floor(len*u1/9));
        const nx=-(b.y-a.y)/(len||1), ny=(b.x-a.x)/(len||1);
        ctx.strokeStyle='#c9ced6'; ctx.lineWidth=Math.max(1,w*0.4);
        for(let i=1;i<n;i++){ const p=pointOn(L,u1*i/n); ctx.beginPath(); ctx.moveTo(p.x+nx*w,p.y+ny*w); ctx.lineTo(p.x+nx*(w+4),p.y+ny*(w+4)); ctx.stroke(); }
        pathTo(ctx,L,0,u1); ctx.save(); ctx.translate(-nx*w*0.9,-ny*w*0.9); ctx.lineWidth=1; ctx.strokeStyle='#e9edf2'; ctx.stroke(); ctx.restore();
      }
    } else if(L.type==='boat'){
      pathTo(ctx,L,0,u1); ctx.setLineDash([w*1.6,w*1.6]); ctx.lineWidth=w*0.8+2; ctx.strokeStyle='rgba(10,14,20,0.8)'; ctx.stroke();
      ctx.lineWidth=w*0.8; ctx.strokeStyle=color; ctx.stroke(); ctx.setLineDash([]);
    } else {
      pathTo(ctx,L,0,u1); ctx.setLineDash([1,5]); ctx.lineWidth=Math.max(2,w*0.7); ctx.strokeStyle=color; ctx.stroke(); ctx.setLineDash([]);
    }
    // extremos
    const ends=[pointOn(L,0)]; if(u1>=1) ends.push(pointOn(L,1));
    ends.forEach(p=>{ const s=Math.max(3,w); ctx.fillStyle='#0d0f14'; ctx.fillRect(Math.round(p.x-s/2-1),Math.round(p.y-s/2-1),s+2,s+2); ctx.fillStyle=color; ctx.fillRect(Math.round(p.x-s/2),Math.round(p.y-s/2),s,s); });
  }
  function drawGhost(ctx,L,color){
    drawGhost0(ctx,L,color);
    const sh=wrapShift(L); if(sh){ ctx.save(); ctx.translate(sh,0); drawGhost0(ctx,L,color); ctx.restore(); }
  }
  function drawGhost0(ctx,L,color){
    pathTo(ctx,L,0,1); ctx.setLineDash([4,4]); ctx.lineWidth=2; ctx.strokeStyle=color; ctx.stroke(); ctx.setLineDash([]);
  }

  // ---------- fichas (número, material, tropas) ----------
  const FONT='"Inter","Segoe UI",system-ui,sans-serif';
  const EMOJI='"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  function rrect(ctx,x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
  const HIDE_ZR=0.85, MIN_R=8.5;
  // Calcula tamaño y posición de la ficha para que quepa en la caja interior del territorio (C.tk, proporción 2.4:1)
  function tokenLayout(c, force){
    const C=MAP.countries[c], zr=cam.z/fitZ;
    if(!force && zr<HIDE_ZR) return null;                       // muy alejado: no se muestra nada
    const hh=C.tk*cam.z, hw=C.tk*2.4*cam.z;                     // media caja en píxeles
    let r=Math.min(Util.clamp(12*Math.pow(Math.max(zr,1),0.6),11,38), hw/2.6, hh/1.3);
    if(r<MIN_R){ if(!force) return null; r=12; }
    let fs=0;
    if(zr>=1.25 || force){
      fs=Util.clamp(r*0.78,10,22);
      ctx0.font=`700 ${Math.round(fs)}px ${FONT}`; const tw=ctx0.measureText(C.nameEs).width;
      if(!force){
        if(tw>hw*1.9) fs*=hw*1.9/tw;
        if(fs<9.5) fs=0;
        else if(2.6*r+1.3*fs>hh*2){ const r2=(hh*2-1.3*fs)/2.6; if(r2>=MIN_R) r=r2; else fs=0; }
      }
    }
    return {r, fs: Math.round(fs)};
  }
  const ctx0=document.createElement('canvas').getContext('2d');
  // ---------- ladrón (img/ladron.png) y territorio corrupto ----------
  const THIEF=new Image(); THIEF.onload=()=>{ dirty=true; }; THIEF.src='img/ladron.png';
  // tarjeta blanca con el logo; h = alto en píxeles
  function drawThief(ctx,x,y,h,rot){
    const ar=THIEF.naturalWidth? THIEF.naturalWidth/THIEF.naturalHeight : 2, w=h*ar;
    ctx.save(); ctx.translate(x,y); if(rot) ctx.rotate(rot);
    ctx.fillStyle='rgba(0,0,0,0.4)'; rrect(ctx,-w/2+2,-h/2+3,w,h,h*0.18); ctx.fill();
    ctx.fillStyle='#ffffff'; rrect(ctx,-w/2,-h/2,w,h,h*0.18); ctx.fill();
    ctx.lineWidth=Math.max(1.5,h*0.06); ctx.strokeStyle='#e30613'; ctx.stroke();
    if(THIEF.complete && THIEF.naturalWidth){ const sm=ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled=true; ctx.drawImage(THIEF,-w/2+h*0.04,-h/2+h*0.04,w-h*0.08,h-h*0.08); ctx.imageSmoothingEnabled=sm; }
    ctx.restore();
  }
  function stamp(ctx,x,y,size){
    ctx.save(); ctx.translate(x,y); ctx.rotate(-0.16);
    ctx.font=`900 ${Math.round(size)}px ${FONT}`; ctx.textAlign='center'; ctx.textBaseline='middle';
    const w=ctx.measureText('CORRUPTO').width+size*0.7, h=size*1.35;
    ctx.fillStyle='rgba(120,0,10,0.82)'; rrect(ctx,-w/2,-h/2,w,h,size*0.25); ctx.fill();
    ctx.lineWidth=Math.max(1.5,size*0.12); ctx.strokeStyle='#ff4d5e'; ctx.stroke();
    ctx.fillStyle='#fff'; ctx.fillText('CORRUPTO',0,1);
    ctx.restore();
  }
  // marca del territorio con el ladrón: visible a cualquier zoom
  function drawCorrupt(ctx,c){
    const C=MAP.countries[c], p=labelScreen(c), lay=tokenLayout(c,false);
    if(lay){
      const bh=2.6*lay.r+(lay.fs?1.3*lay.fs:0), top=p.y-bh/2;
      const h=Util.clamp(lay.r*1.5,16,54);
      drawThief(ctx,p.x,top-h/2-2,h);
      stamp(ctx,p.x,top+1.3*lay.r,Util.clamp(lay.r*0.62,9,20));
    } else {
      const h=Util.clamp(C.tk*cam.z*1.1,15,26);
      drawThief(ctx,p.x,p.y-h*0.35,h);
      stamp(ctx,p.x,p.y+h*0.55,9);
    }
  }
  function drawToken(ctx,c,x,y,force){
    if(!G) return;
    const st=stateOf(c); if(st.hidden) return;
    const lay=tokenLayout(c,force); if(!lay) return;
    const C=MAP.countries[c], r=lay.r, fs=lay.fs;
    const owned=st.owner>=0;
    const pc=owned? G.players[st.owner].color : null;
    const blocked=G.blocked===c;
    const isCap=owned && G.players[st.owner].capital===c;
    // bloque centrado en la caja: ficha arriba y nombre debajo
    const bh=2.6*r+(fs?1.3*fs:0); const ty=y-bh/2+1.3*r;
    ctx.save();
    ctx.textAlign='center'; ctx.textBaseline='middle';
    // material (izquierda)
    const mr=r*0.72, mx=x-r-mr+2;
    ctx.beginPath(); ctx.arc(mx+1,ty+2,mr,0,Math.PI*2); ctx.fillStyle='rgba(0,0,0,0.35)'; ctx.fill();
    ctx.beginPath(); ctx.arc(mx,ty,mr,0,Math.PI*2); ctx.fillStyle='#1d2129'; ctx.fill(); ctx.lineWidth=Math.max(1.5,r*0.12); ctx.strokeStyle=TER[st.mat].color; ctx.stroke();
    ctx.font=`${Math.round(mr*1.15)}px ${EMOJI}`; ctx.fillStyle='#fff'; ctx.fillText(RES_ICON[st.mat],mx,ty+1);
    // número (estilo Catán)
    ctx.beginPath(); ctx.arc(x+1.5,ty+2.5,r,0,Math.PI*2); ctx.fillStyle='rgba(0,0,0,0.35)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x,ty,r,0,Math.PI*2);
    ctx.fillStyle=blocked?'#5c5f66':'#f3ead2'; ctx.fill();
    ctx.lineWidth=owned?Math.max(2.5,r*0.18):1.5; ctx.strokeStyle=owned? pc : '#2a2d33'; ctx.stroke();
    const hot=st.num===6||st.num===8;
    ctx.font=`800 ${Math.round(r*1.0)}px ${FONT}`;
    ctx.fillStyle=hot?'#c62828':'#23262c'; ctx.fillText(String(st.num),x,ty-r*0.12);
    const pips=6-Math.abs(7-st.num);
    for(let i=0;i<pips;i++){ ctx.beginPath(); ctx.arc(x+(i-(pips-1)/2)*r*0.2, ty+r*0.5, Math.max(1,r*0.07),0,Math.PI*2); ctx.fill(); }
    // tropas (derecha)
    if(owned){
      const txt=String(st.troops); ctx.font=`800 ${Math.round(r*0.85)}px ${FONT}`;
      const tw=Math.max(ctx.measureText(txt).width+r*0.8, r*1.3), th=r*1.2, bx=x+r-2;
      rrect(ctx,bx,ty-th/2,tw,th,th/2); ctx.fillStyle=pc; ctx.fill(); ctx.lineWidth=Math.max(1.5,r*0.12); ctx.strokeStyle='rgba(0,0,0,0.55)'; ctx.stroke();
      ctx.fillStyle=Util.hexToRgb(pc).reduce((a,b)=>a+b,0)>600?'#15181e':'#fff'; ctx.fillText(txt,bx+tw/2,ty+1);
    }
    // insignias pequeñas sobre la ficha
    if(isCap){ ctx.font=`800 ${Math.round(r*0.8)}px ${FONT}`; ctx.fillStyle='#ffcf4a'; ctx.strokeStyle='#14171d'; ctx.lineWidth=Math.max(2,r*0.2); ctx.strokeText('★',x-r*0.8,ty-r*0.85); ctx.fillText('★',x-r*0.8,ty-r*0.85); }
    if(st.city){ ctx.font=`${Math.round(r*0.75)}px ${EMOJI}`; ctx.fillText('🏙️',x+r*0.85,ty-r*0.9); }
    // nombre
    if(fs){
      const ny=ty+1.3*r+fs*0.62;
      ctx.font=`700 ${fs}px ${FONT}`; ctx.lineWidth=Math.max(3,fs*0.28); ctx.lineJoin='round'; ctx.strokeStyle='rgba(12,14,18,0.85)';
      ctx.strokeText(C.nameEs,x,ny); ctx.fillStyle='#f2f4f8'; ctx.fillText(C.nameEs,x,ny);
    }
    ctx.restore();
  }

  // ---------- capa estática ----------
  // misma trama que el océano de mapgen (periodo 14 x 42 celdas)
  let seaPat=null;
  function makeSea(){
    const tw=14, th=42, cv=document.createElement('canvas'); cv.width=tw; cv.height=th;
    const x=cv.getContext('2d'), img=x.createImageData(tw,th);
    for(let y=0;y<th;y++) for(let xx=0;xx<tw;xx++){
      const line=((y%6===0)&&((xx+y*2)%14<3))||((y%6===3)&&((xx+y*2+7)%14<3));
      const col=OCEAN[line?1:0], o=(y*tw+xx)*4; img.data[o]=col[0]; img.data[o+1]=col[1]; img.data[o+2]=col[2]; img.data[o+3]=255;
    }
    x.putImageData(img,0,0); return sctx.createPattern(cv,'repeat');
  }
  function buildStatic(){
    if(recol){ recolor(); recol=false; }
    sctx.setTransform(1,0,0,1,0,0);
    // el mar con rayas es el fondo de todo el tablero (también fuera del mapa)
    if(!seaPat) seaPat=makeSea();
    sctx.imageSmoothingEnabled=false;
    sctx.setTransform(dpr*cam.z,0,0,dpr*cam.z,-cam.x*cam.z*dpr,-cam.y*cam.z*dpr);
    sctx.fillStyle=seaPat; sctx.fillRect(cam.x-2, cam.y-2, stat.width/dpr/cam.z+4, stat.height/dpr/cam.z+4);
    sctx.setTransform(dpr,0,0,dpr,0,0);
    sctx.imageSmoothingEnabled=false;
    sctx.drawImage(mapCv, -cam.x*cam.z, -cam.y*cam.z, MAP.W*cam.z, MAP.H*cam.z);
    if(G){
      for(const cn of G.conns){ if(VIS.hideConn.has(cn.l)) continue; const L=MAP.links[cn.l]; drawConn(sctx,L,G.players[cn.owner].color); }
      // fichas: primero las de países pequeños, encima las grandes
      const order=MAP.countries.map(C=>C.i).sort((a,b)=>MAP.countries[a].idx.length-MAP.countries[b].idx.length);
      for(const c of order){ if(!inView(c)) continue; const p=labelScreen(c); drawToken(sctx,c,p.x,p.y); }
      if(G.blocked>=0 && inView(G.blocked) && !VIS.hideThief) drawCorrupt(sctx,G.blocked);
    }
    dirty=false; needMain=true;
  }

  // ---------- hover con relieve ----------
  function setHover(c){ if(c===hover) return; hover=c; if(c>=0) liftSet.add(c); needMain=true; }
  function drawLifted(ctx,c,e){
    if(!inView(c)) return;
    const st=stateOf(c); if(st.hidden) return;
    const L=Math.max(1,Math.round(Math.min(6, 2+cam.z*1.2)*e));
    const fill=fillOf(c,st);
    ctx.globalAlpha=0.5*e; drawMask(ctx,c,'#000000',L*0.7,L*0.9); ctx.globalAlpha=1;
    const side=Util.shade(fill,-0.5);
    for(let k=0;k<L;k++) drawMask(ctx,c,side,0,-k);
    drawMask(ctx,c,Util.shade(fill,0.15),0,-L);
    drawMask(ctx,c,Util.shade(fill,0.65),0,-L,true);
    if(hl.map&&hl.map.has(c)){ ctx.globalAlpha=0.35; drawMask(ctx,c,hl.map.get(c),0,-L); ctx.globalAlpha=1; }
    const p=labelScreen(c); drawToken(ctx,c,p.x,p.y-L,true);
    if(G && G.blocked===c && !VIS.hideThief){ ctx.save(); ctx.translate(0,-L); drawCorrupt(ctx,c); ctx.restore(); }
  }

  // ---------- resaltados ----------
  // map: Map(país -> color); src: país seleccionado; ghost: [{l,color}] conexiones posibles
  function setHighlights(map, src, ghost){ hl={ map:map&&map.size?map:null, src:src==null?-1:src, ghost:ghost&&ghost.length?ghost:null }; needMain=true; }

  // ---------- vehículos circulando por las conexiones ----------
  function drawTraffic(ctx,t){
    if(!G||!G.conns.length) return false;
    let any=false; const k=Util.clamp(Math.round(cam.z*0.7),1,5);
    for(const cn of G.conns){
      if(VIS.hideConn.has(cn.l)) continue;
      const L=MAP.links[cn.l];
      if(L.type==='road' && cam.z<2.2) continue;
      const {a,b}=linkPts(L); const len=Math.hypot(b.x-a.x,b.y-a.y);
      if(len<14) continue;
      const period=(L.type==='plane'?2600:L.type==='boat'?4200:3200)+len*12;
      const ph=(t/period+(cn.l*0.37)%1)%2; const fwd=ph<1; const u=fwd?ph:2-ph;
      const p0=pointOn(L,Util.easeInOut(u)), sh=wrapShift(L);
      for(const dx of sh?[0,sh]:[0]){
      const p={x:p0.x+dx,y:p0.y,ang:p0.ang};
      if(p.x<view.x-20||p.y<view.y-20||p.x>view.x+view.w+20||p.y>view.y+view.h+20) continue;
      any=true;
      if(L.type==='plane'){
        ctx.save(); ctx.translate(Math.round(p.x),Math.round(p.y)); ctx.rotate(p.ang+(fwd?0:Math.PI)); SPR.draw(ctx,'plane',0,0,k); ctx.restore();
      } else if(L.type==='boat'){
        SPR.draw(ctx,'boat',p.x,p.y-2+Math.sin(t/300+cn.l)*1,k);
      } else {
        ctx.save(); ctx.translate(Math.round(p.x),Math.round(p.y)); const ang=p.ang+(fwd?0:Math.PI); const flip=Math.cos(ang)<0;
        if(flip) ctx.scale(-1,1); SPR.draw(ctx,'truck',0,-3,1,G.players[cn.owner].color); ctx.restore();
      }
      }
    }
    return any;
  }

  // ---------- bucle principal ----------
  function frame(t){
    const dt=Math.min(60, t-(lastT||t)); lastT=t;
    let changed=false;
    for(const c of liftSet){
      const v=lift[c], target=(c===hover)?1:0;
      const nv= target? Math.min(1,v+dt/150) : Math.max(0,v-dt/150);
      if(nv!==v){ lift[c]=nv; changed=true; }
      if(nv===0 && c!==hover) liftSet.delete(c);
    }
    stepCam(dt);
    if(typeof FX!=='undefined') FX.step(dt);
    if(dirty) buildStatic();
    mctx.setTransform(1,0,0,1,0,0);
    mctx.drawImage(stat,0,0);
    mctx.setTransform(dpr,0,0,dpr,0,0);
    mctx.imageSmoothingEnabled=false;
    if(hl.ghost){ for(const g of hl.ghost) drawGhost(mctx,MAP.links[g.l],g.color); }
    if(hl.map){
      const a=0.18+0.17*Math.sin(t/200);
      hl.map.forEach((col,c)=>{ if(liftSet.has(c)||!inView(c)) return; mctx.globalAlpha=a; drawMask(mctx,c,col); mctx.globalAlpha=1; drawMask(mctx,c,col,0,0,true); });
    }
    if(hl.src>=0 && !liftSet.has(hl.src)){ mctx.globalAlpha=0.6+0.4*Math.sin(t/180); drawMask(mctx,hl.src,'#ffffff',0,0,true); mctx.globalAlpha=1; }
    if(G && G.blocked>=0 && !VIS.hideThief && inView(G.blocked) && !liftSet.has(G.blocked)){ mctx.globalAlpha=0.45+0.45*Math.sin(t/260); drawMask(mctx,G.blocked,'#ff3048',0,0,true); mctx.globalAlpha=1; }
    drawTraffic(mctx,t);
    const order=[...liftSet].sort((a,b)=>lift[a]-lift[b]);
    for(const c of order){ const e=Util.smooth(lift[c]); if(e>0.001) drawLifted(mctx,c,e); }
    void changed; needMain=false;
    if(typeof FX!=='undefined') FX.render();
    requestAnimationFrame(frame);
  }

  return { init, resize, fit, home, zoomAt, panBy, throwBy, centerOn, frameOn, settle, coverBottom, setDemo:m=>{ demo=m; dirty=recol=true; }, toScreen, labelScreen, countryAt, setHover, getHover:()=>hover,
    setVis, clearVis, setTint, hideConn, wrapShift, drawThief, stamp, hideThief:on=>{ VIS.hideThief=on; dirty=true; }, stateOf, fillOf, drawMask, drawToken, drawConn, linkPts, pointOn, setHighlights,
    markDirty:()=>{ dirty=recol=true; }, zoomRel:()=>cam.z/fitZ, cam, view:()=>view, TYPE_COL, FONT, EMOJI, rrect };
})();
