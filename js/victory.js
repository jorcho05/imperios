'use strict';
/*
  Ceremonia de victoria a pantalla completa, con el nombre del ganador como protagonista:
  corona que cae → nombre letra a letra → fuegos artificiales y confeti → podio → resultados.
  Los textos van en HTML con animaciones CSS; los rayos y las partículas, en un canvas propio.
  Se puede saltar tocando la pantalla. Con "Sin animación" aparece directamente el final.
*/
const Victory = (function(){
  const U=Util;
  let raf=0, timers=[], parts=[], cv=null, ctx=null, dpr=1, W=0, H=0, t0=0, last=0, color='#ffcf4a', calm=false, lastBoom=0;
  const root=()=>document.getElementById('victory');

  const CROWN=`<svg viewBox="0 0 120 92" aria-hidden="true"><defs>
      <linearGradient id="vg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b8"/><stop offset=".45" stop-color="#ffcf4a"/><stop offset="1" stop-color="#d98a12"/></linearGradient></defs>
    <path d="M14 74 5 24l28 22L60 8l27 38 28-22-9 50z" fill="url(#vg)" stroke="#7a4a05" stroke-width="3" stroke-linejoin="round"/>
    <path d="M14 74h92v11a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4z" fill="url(#vg)" stroke="#7a4a05" stroke-width="3"/>
    <g stroke="#7a4a05" stroke-width="2.5"><circle cx="5" cy="21" r="5" fill="#fff3b8"/><circle cx="60" cy="7" r="6" fill="#fff3b8"/><circle cx="115" cy="21" r="5" fill="#fff3b8"/>
    <circle cx="60" cy="58" r="8" fill="var(--c)"/><circle cx="34" cy="62" r="5" fill="#fff"/><circle cx="86" cy="62" r="5" fill="#fff"/></g></svg>`;

  // ---------- partículas ----------
  function resize(){
    if(!cv) return; dpr=Math.min(2,window.devicePixelRatio||1); W=innerWidth; H=innerHeight;
    cv.width=Math.round(W*dpr); cv.height=Math.round(H*dpr);
  }
  const pal=()=>[color,U.shade(color,0.45),'#ffd75e','#ffffff',U.shade(color,-0.2)];
  function confetti(n, burst){
    const p=pal();
    for(let i=0;i<n;i++){
      const side=i%2? 1 : -1;
      parts.push(burst? {k:'c',x:side>0?-10:W+10,y:H*0.72,vx:side*U.rnd(0.25,0.95)*Math.min(1,W/900+0.45),vy:-U.rnd(0.55,1.25)*Math.min(1.1,H/800),g:0.0011,r:U.rnd(0,6.3),vr:U.rnd(-0.012,0.012),s:U.rnd(6,12),c:p[i%p.length],life:6000,t:0,w:U.rnd(0,6.3)}
        : {k:'c',x:U.rnd(0,W),y:-20,vx:U.rnd(-0.03,0.03),vy:U.rnd(0.06,0.14),g:0.00002,r:U.rnd(0,6.3),vr:U.rnd(-0.006,0.006),s:U.rnd(5,10),c:p[Math.floor(Math.random()*p.length)],life:12000,t:0,w:U.rnd(0,6.3)});
    }
  }
  function rocket(){ parts.push({k:'r',x:U.rnd(W*0.12,W*0.88),y:H+10,vy:-U.rnd(0.75,1.0)*H/900,to:U.rnd(H*0.1,H*0.42),c:pal()[Math.floor(Math.random()*3)],t:0,life:4000}); }
  function burst(x,y,c){
    const n=W<700?34:54, sp=U.rnd(0.14,0.24)*Math.min(1.2,Math.max(0.7,W/1000)), ring=Math.random()<0.35;
    for(let i=0;i<n;i++){ const a=i/n*Math.PI*2+Math.random()*0.1, v=ring? sp : sp*Math.sqrt(Math.random())*1.15; parts.push({k:'s',x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,g:0.00012,c:i%4?c:'#fff',s:U.rnd(1.6,3),life:U.rnd(900,1500),t:0}); }
    parts.push({k:'f',x,y,c,life:260,t:0});
  }
  function rays(t){
    const box=root().querySelector('.v-crown'); if(!box) return;
    const r=box.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2, R0=Math.hypot(W,H), a=Math.min(1,(t-250)/900); if(a<=0) return;
    ctx.save(); ctx.translate(x,y); ctx.rotate(t*0.00009);
    const g=ctx.createRadialGradient(0,0,10,0,0,R0*0.75);
    g.addColorStop(0,U.rgba('#ffe9a0',0.34*a)); g.addColorStop(0.25,U.rgba(color,0.2*a)); g.addColorStop(1,U.rgba(color,0)); ctx.fillStyle=g;
    const n=14; for(let i=0;i<n;i++){ const b=i/n*Math.PI*2, w=0.1+0.04*Math.sin(t*0.001+i*2); ctx.beginPath(); ctx.moveTo(0,0); ctx.arc(0,0,R0,b-w,b+w); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  function frame(now){
    raf=requestAnimationFrame(frame);
    const dt=Math.min(40,now-(last||now)); last=now; const t=now-t0;
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H);
    rays(t);
    if(!calm){
      const party=t>1700 && t<16000;
      if(party && now-lastBoom>(t<7000?420:1100)){ lastBoom=now; rocket(); if(t<9000||Math.random()<0.4) SFX.play('firework'); }
      if(t>2200 && Math.random()<dt*(W<700?0.012:0.022) && parts.length<420) confetti(1);
    }
    const next=[];
    for(const p of parts){
      p.t+=dt; if(p.t>p.life||p.y>H+30) continue;
      if(p.k==='r'){
        p.y+=p.vy*dt; ctx.fillStyle='#fff'; ctx.fillRect(p.x-1.5,p.y,3,3);
        for(let i=1;i<7;i++){ ctx.globalAlpha=0.5-i*0.07; ctx.fillStyle=p.c; ctx.fillRect(p.x-1+Math.sin(p.t*0.03+i),p.y+i*7,2,6); } ctx.globalAlpha=1;
        if(p.y<=p.to){ const at=parts.length; burst(p.x,p.y,p.c); next.push(...parts.splice(at)); continue; }
      } else if(p.k==='f'){
        const q=p.t/p.life, r=90*(0.4+q), g=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,r); g.addColorStop(0,`rgba(255,255,255,${0.7*(1-q)})`); g.addColorStop(1,U.rgba(p.c,0)); ctx.fillStyle=g; ctx.fillRect(p.x-r,p.y-r,r*2,r*2);
      } else {
        p.vy+=p.g*dt; const k=Math.pow(p.k==='s'?0.9985:0.9988,dt); p.vx*=k; if(p.k==='s'||p.vy<0||p.vy>0.16) p.vy*=k;
        p.x+=p.vx*dt; p.y+=p.vy*dt;
        const q=p.t/p.life;
        if(p.k==='s'){ ctx.globalAlpha=(1-q)*(0.7+0.3*Math.sin(p.t*0.05)); ctx.fillStyle=p.c; ctx.beginPath(); ctx.arc(p.x,p.y,p.s*(1-q*0.4),0,6.3); ctx.fill(); }
        else { p.r+=p.vr*dt; p.x+=Math.sin(p.t*0.003+p.w)*0.03*dt; ctx.globalAlpha=Math.min(1,(1-q)*4); ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.r); ctx.scale(1,Math.cos(p.t*0.006+p.w)); ctx.fillStyle=p.c; ctx.fillRect(-p.s/2,-p.s/3,p.s,p.s*0.66); ctx.restore(); }
        ctx.globalAlpha=1;
      }
      next.push(p);
    }
    parts=next;
  }

  // ---------- pantalla ----------
  const medal=['🥇','🥈','🥉'];
  function html(d){
    const w=d.winner, letters=[...w.name], me=d.me;
    const long=letters.length;
    // podio: segundo a la izquierda, ganador en el centro y tercero a la derecha
    const top=d.rows.slice(0,3), ord=top.length===3?[1,0,2]:top.length===2?[1,0]:[0];
    const pod=ord.map(i=>{ const r=top[i]; return `<div class="v-col p${i+1}" style="--c:${r.color};--d:${[0.5,0.25,0][i]+(top.length<3?-0.25:0)}s"><div class="v-who"><span class="emo">${medal[i]}</span><b>${U.esc(r.name)}</b></div><div class="v-bar"><strong data-count="${r.points}">${r.points}</strong><small>puntos</small></div></div>`; }).join('');
    const stat=(ic,n,tt,star)=>`<span title="${tt}"><i class="emo">${ic}</i>${n}${star?'<u title="Bonificación +2">★</u>':''}</span>`;
    const rows=d.rows.map((r,i)=>`<div class="v-row ${i?'':'first'}" style="--c:${r.color};--i:${i}"><em>${i+1}</em><div class="v-n"><b>${U.esc(r.name)}${r.me?' <small>(tú)</small>':''}${r.alive?'':' ☠'}</b><div class="v-st">${stat('🗺️',r.countries,'Territorios')}${stat('🏙️',r.city,'Ciudades')}${stat('🛣️',r.links,'Conexiones',r.net)}${stat('⚔️',r.conquests,'Conquistas',r.army)}${stat('🪖',r.troops,'Tropas')}</div></div><strong>${r.points}</strong></div>`).join('');
    return `<canvas></canvas><div class="v-scroll"><div class="v-in">
      <div class="v-crown">${CROWN}</div>
      <div class="v-kick">${me?'¡Has ganado la partida!':'Victoria de'}</div>
      <h1 class="v-name" style="--n:${Math.max(6,long)}" aria-label="${U.esc(w.name)}">${letters.map((ch,i)=>`<span aria-hidden="true" style="--i:${i}">${ch===' '?'&nbsp;':U.esc(ch)}</span>`).join('')}</h1>
      <div class="v-sub"><i></i><span>${me?'El mundo es tuyo':'domina el mundo'} · ronda ${d.round}</span><i></i></div>
      <div class="v-pod">${pod}</div>
      <div class="v-table">${rows}</div>
      <div class="v-btns"><button data-v="map">🗺️ Ver el mapa</button>${d.onNew?'<button data-v="new" class="primary">🔁 Otra partida</button>':''}</div>
      ${d.onNew?'':'<p class="v-note">El anfitrión puede abrir otra partida en esta misma sala.</p>'}
    </div></div><div class="v-skip">Toca para saltar</div>`;
  }
  const at=(ms,f)=>timers.push(setTimeout(f,ms));
  function count(el,ms){
    const n=+el.dataset.count, s=performance.now();
    const f=()=>{ if(!el.isConnected) return; const q=Math.min(1,(performance.now()-s)/ms); el.textContent=Math.round(n*U.easeOut(q)); if(q<1 && !root().classList.contains('done')) requestAnimationFrame(f); else el.textContent=n; }; f();
  }
  function finish(){
    timers.forEach(clearTimeout); timers=[];
    const el=root(); if(!el.classList.contains('done')) el.classList.add('done');
  }
  function show(d, full){
    hide();
    const el=root(); color=d.winner.color;
    calm=matchMedia('(prefers-reduced-motion:reduce)').matches || FX.getSpeed()===0; if(calm) full=false;
    el.style.setProperty('--c',color); el.style.setProperty('--cl',U.shade(color,0.55)); el.style.setProperty('--cd',U.shade(color,-0.72));
    el.innerHTML=html(d); el.className=full?'play':'done';
    cv=el.querySelector('canvas'); ctx=cv.getContext('2d'); resize(); window.addEventListener('resize',resize);
    parts=[]; t0=performance.now()-(full?0:2500); last=0; lastBoom=0; raf=requestAnimationFrame(frame);
    el.querySelector('[data-v="map"]').onclick=e=>{ e.stopPropagation(); hide(); };
    const nw=el.querySelector('[data-v="new"]'); if(nw) nw.onclick=e=>{ e.stopPropagation(); d.onNew(); };
    el.onclick=()=>{ if(!el.classList.contains('done')) finish(); };
    if(!full){ if(!calm) confetti(60,true); return; }
    // guion de la ceremonia (los tiempos coinciden con los retardos de style.css)
    SFX.play('banner');
    at(700,()=>{ SFX.play('crown'); el.classList.add('hit'); });
    const n=[...d.winner.name].length;
    for(let i=0;i<n;i++) at(1300+i*70,()=>SFX.play('letter'));
    at(1500+n*70,()=>{ SFX.play('victory'); confetti(W<700?90:170,true); });
    at(3600,()=>confetti(W<700?50:90,true));
    at(3700,()=>el.querySelectorAll('.v-col').forEach((c,i)=>{ const dl=parseFloat(c.style.getPropertyValue('--d'))*1000; at(dl,()=>{ SFX.play('podium'); count(c.querySelector('strong'),900); }); }));
    at(6400,finish);
  }
  function hide(){
    const el=root(); if(!el) return;
    cancelAnimationFrame(raf); raf=0; timers.forEach(clearTimeout); timers=[]; parts=[]; window.removeEventListener('resize',resize);
    el.className='hidden'; el.innerHTML=''; cv=ctx=null;
  }
  return { show, hide, finish };
})();
