'use strict';
/* Efectos de sonido sintetizados con Web Audio (sin archivos: funciona abriendo index.html directamente) */
const SFX = (function(){
  let ac=null, master=null, comp=null, noiseBuf=null;
  let vol=0.7, muted=false;
  try{ const v=localStorage.getItem('imperioshex.vol'); if(v!==null) vol=+v; muted=localStorage.getItem('imperioshex.mute')==='1'; }catch(e){}

  function ensure(){
    if(ac) return ac;
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return null;
    ac=new AC();
    comp=ac.createDynamicsCompressor(); comp.threshold.value=-14; comp.ratio.value=4;
    master=ac.createGain(); master.gain.value=muted?0:vol;
    master.connect(comp); comp.connect(ac.destination);
    const len=ac.sampleRate*2; noiseBuf=ac.createBuffer(1,len,ac.sampleRate);
    const d=noiseBuf.getChannelData(0); for(let i=0;i<len;i++) d[i]=Math.random()*2-1;
    return ac;
  }
  // el navegador solo deja sonar después de una interacción
  function unlock(){ const a=ensure(); if(a && a.state==='suspended') a.resume(); }
  ['pointerdown','keydown','touchstart'].forEach(ev=>window.addEventListener(ev,unlock,{passive:true}));

  function setVolume(v){ vol=v; if(master) master.gain.value=muted?0:vol; try{ localStorage.setItem('imperioshex.vol',String(v)); }catch(e){} }
  function setMuted(m){ muted=m; if(master) master.gain.value=muted?0:vol; try{ localStorage.setItem('imperioshex.mute',m?'1':'0'); }catch(e){} }

  // ---------- primitivas ----------
  function env(g, t0, a, peak, dur){
    g.gain.setValueAtTime(0.0001,t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t0+a);
    g.gain.exponentialRampToValueAtTime(0.0001,t0+Math.max(a+0.01,dur));
  }
  // tono: f frecuencia, d duración, o {type, v, a, to, at, lp, det}
  function tone(f, d, o){
    o=o||{}; const t0=ac.currentTime+(o.at||0);
    const os=ac.createOscillator(), g=ac.createGain();
    os.type=o.type||'sine'; os.frequency.setValueAtTime(f,t0);
    if(o.to) os.frequency.exponentialRampToValueAtTime(o.to,t0+d);
    if(o.det) os.detune.value=o.det;
    env(g,t0,o.a||0.005,o.v||0.3,d);
    let node=os;
    if(o.lp){ const fl=ac.createBiquadFilter(); fl.type='lowpass'; fl.frequency.value=o.lp; os.connect(fl); node=fl; }
    node.connect(g); g.connect(master);
    os.start(t0); os.stop(t0+d+0.05);
  }
  // ruido filtrado: o {type:'lowpass'|'highpass'|'bandpass', f, to, q, v, a, at}
  function noise(d, o){
    o=o||{}; const t0=ac.currentTime+(o.at||0);
    const src=ac.createBufferSource(); src.buffer=noiseBuf; src.loop=true;
    const fl=ac.createBiquadFilter(); fl.type=o.type||'lowpass'; fl.Q.value=o.q||0.8;
    fl.frequency.setValueAtTime(o.f||1000,t0); if(o.to) fl.frequency.exponentialRampToValueAtTime(o.to,t0+d);
    const g=ac.createGain(); env(g,t0,o.a||0.005,o.v||0.3,d);
    src.connect(fl); fl.connect(g); g.connect(master);
    src.start(t0,Math.random()); src.stop(t0+d+0.05);
  }
  const notes=(arr,step,o)=>arr.forEach((f,i)=>tone(f,(o&&o.d)||step*1.6,Object.assign({},o,{at:((o&&o.at)||0)+i*step})));

  // ---------- sonidos ----------
  const S={
    click(){ tone(1100,0.04,{type:'triangle',v:0.12}); },
    select(){ tone(660,0.07,{type:'triangle',v:0.15}); tone(990,0.09,{type:'triangle',v:0.12,at:0.05}); },
    error(){ tone(240,0.12,{type:'square',v:0.07,lp:900}); tone(180,0.16,{type:'square',v:0.07,lp:900,at:0.1}); },
    banner(){ tone(523,0.3,{v:0.12}); tone(784,0.4,{v:0.1,at:0.08}); },
    yourturn(){ notes([523,659,784,1047],0.09,{type:'triangle',v:0.16,d:0.35}); },
    diceShake(d){
      d=d||0.6; const n=Math.round(d*18);
      for(let i=0;i<n;i++){ const at=i/n*d+Math.random()*0.02; noise(0.03,{type:'bandpass',f:2500+Math.random()*2500,q:3,v:0.25,at}); tone(300+Math.random()*500,0.03,{type:'square',v:0.03,at,lp:2000}); }
    },
    diceLand(){ [0,0.07].forEach(at=>{ noise(0.08,{type:'lowpass',f:900,v:0.4,at}); tone(140,0.1,{v:0.3,to:70,at}); }); tone(880,0.25,{type:'triangle',v:0.1,at:0.16}); },
    seven(){ tone(196,0.5,{type:'sawtooth',v:0.12,lp:700,to:98}); tone(185,0.5,{type:'sawtooth',v:0.1,lp:700,to:92,at:0.02}); },
    produce(){ notes([880,1175,1568],0.06,{type:'triangle',v:0.13,d:0.18}); },
    coin(){ tone(1318,0.08,{type:'square',v:0.07,lp:5000}); tone(1760,0.22,{type:'square',v:0.07,lp:5000,at:0.06}); },
    crisis(){ for(let i=0;i<4;i++){ tone(i%2?392:523,0.2,{type:'sawtooth',v:0.1,lp:1500,at:i*0.22}); } noise(0.9,{type:'lowpass',f:200,v:0.15}); },
    bandit(){ notes([392,370,349,330],0.11,{type:'triangle',v:0.12,d:0.12}); noise(0.4,{type:'bandpass',f:500,to:3000,q:1.5,v:0.15,at:0.25}); },
    thud(){ noise(0.15,{type:'lowpass',f:600,v:0.45}); tone(110,0.18,{v:0.35,to:50}); },
    steal(){ noise(0.35,{type:'bandpass',f:3000,to:600,q:1.2,v:0.15}); S.coin(); },
    flag(){ noise(0.35,{type:'bandpass',f:800,to:2500,q:1,v:0.15}); },
    claim(){ notes([523,659,784],0.08,{type:'triangle',v:0.12,d:0.5}); },
    hammer(){ tone(1900,0.06,{type:'square',v:0.06,lp:4000}); noise(0.05,{type:'highpass',f:3000,v:0.2}); tone(300,0.06,{v:0.15,to:150}); },
    // camión: motor ronroneando durante d segundos
    road(d){
      d=d||1.2; const t0=ac.currentTime;
      const os=ac.createOscillator(), lf=ac.createOscillator(), lg=ac.createGain(), fl=ac.createBiquadFilter(), g=ac.createGain();
      os.type='sawtooth'; os.frequency.value=55; lf.frequency.value=9; lg.gain.value=10; lf.connect(lg); lg.connect(os.frequency);
      os.frequency.linearRampToValueAtTime(80,t0+d*0.5); os.frequency.linearRampToValueAtTime(60,t0+d);
      fl.type='lowpass'; fl.frequency.value=420;
      g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(0.2,t0+0.12); g.gain.setValueAtTime(0.2,t0+d*0.8); g.gain.exponentialRampToValueAtTime(0.0001,t0+d);
      os.connect(fl); fl.connect(g); g.connect(master);
      os.start(t0); lf.start(t0); os.stop(t0+d+0.05); lf.stop(t0+d+0.05);
      noise(d,{type:'lowpass',f:300,v:0.08});
    },
    bridge(){ [0,0.18,0.36].forEach(at=>{ tone(520,0.25,{type:'triangle',v:0.1,at}); tone(1310,0.2,{type:'sine',v:0.06,at}); noise(0.04,{type:'highpass',f:2500,v:0.15,at}); }); },
    horn(d){ d=Math.min(1.1,d||0.9); tone(110,d,{type:'sawtooth',v:0.15,a:0.08,lp:520}); tone(165,d,{type:'sawtooth',v:0.11,a:0.08,lp:520}); },
    waves(d){ d=d||1.2; noise(d,{type:'lowpass',f:500,to:900,v:0.12,a:d*0.4}); },
    plane(d){
      d=d||1.6;
      noise(d,{type:'bandpass',f:350,to:1800,q:1.2,v:0.22,a:d*0.45});
      tone(140,d,{type:'sawtooth',v:0.05,a:d*0.3,to:220,lp:900});
    },
    splash(){ noise(0.35,{type:'lowpass',f:2000,to:300,v:0.25}); },
    build(){ notes([392,523,659,784,1047],0.07,{type:'triangle',v:0.13,d:0.4}); },
    drum(){ tone(160,0.14,{v:0.35,to:70}); noise(0.06,{type:'lowpass',f:1500,v:0.15}); },
    recruit(){ [0,0.14,0.28].forEach(at=>{ tone(170,0.12,{v:0.3,to:80,at}); noise(0.05,{type:'highpass',f:2000,v:0.08,at}); }); tone(784,0.25,{type:'triangle',v:0.1,at:0.42}); },
    march(d){ d=d||0.8; const n=Math.max(2,Math.round(d*5)); for(let i=0;i<n;i++){ const at=i*d/n; tone(150,0.1,{v:0.22,to:75,at}); noise(0.04,{type:'highpass',f:1800,v:0.06,at}); } },
    engine(d){ S.road(d); },
    shot(){ noise(0.08,{type:'highpass',f:1200,v:0.25}); tone(800,0.06,{type:'square',v:0.04,to:200}); },
    boom(){ noise(0.9,{type:'lowpass',f:1600,to:80,v:0.55}); tone(70,0.6,{v:0.45,to:30}); },
    clash(){ tone(2100,0.3,{type:'triangle',v:0.06}); tone(3170,0.25,{type:'sine',v:0.05}); noise(0.08,{type:'highpass',f:3000,v:0.15}); },
    tick(){ tone(1500,0.025,{type:'square',v:0.05,lp:4000}); },
    win(){ tone(880,0.12,{type:'triangle',v:0.12}); tone(1320,0.2,{type:'triangle',v:0.1,at:0.08}); },
    lose(){ tone(330,0.15,{type:'triangle',v:0.12}); tone(247,0.25,{type:'triangle',v:0.1,at:0.1}); },
    conquer(){ notes([392,523,659],0.11,{type:'sawtooth',v:0.09,lp:2200,d:0.2}); tone(784,0.6,{type:'sawtooth',v:0.1,lp:2200,at:0.33}); tone(523,0.6,{type:'sawtooth',v:0.07,lp:2200,at:0.33}); },
    trade(){ [0,0.1,0.2].forEach(at=>{ tone(1568+Math.random()*200,0.12,{type:'square',v:0.05,lp:5000,at}); }); },
    drumroll(d){ d=d||2; const n=Math.round(d*22); for(let i=0;i<n;i++) noise(0.05,{type:'bandpass',f:260+i*4,q:1,v:0.06+0.2*i/n,at:i*d/n}); tone(90,d,{type:'sawtooth',v:0.07,a:d*0.8,to:260,lp:700}); },
    crown(){ noise(0.9,{type:'highpass',f:4000,v:0.18}); tone(70,0.7,{v:0.4,to:35}); notes([1047,1319,1568,2093],0.05,{type:'triangle',v:0.1,d:0.9}); },
    letter(){ tone(900+Math.random()*500,0.06,{type:'triangle',v:0.08}); },
    firework(){ tone(500,0.28,{type:'sine',v:0.03,to:1500}); noise(0.55,{type:'lowpass',f:2400,to:200,v:0.16,at:0.28}); noise(0.5,{type:'highpass',f:5000,v:0.04,at:0.36}); },
    podium(){ tone(130,0.16,{v:0.3,to:75}); tone(523,0.2,{type:'triangle',v:0.08,at:0.04}); },
    victory(){
      const seq=[[523,0,0.2],[523,0.14,0.2],[523,0.28,0.2],[698,0.42,0.6],[880,0.82,0.6],[784,1.2,0.25],[880,1.34,0.25],[1047,1.5,1.6]];
      seq.forEach(([f,at,d])=>{ tone(f,d,{type:'sawtooth',v:0.09,lp:2600,at}); tone(f*0.75,d,{type:'sawtooth',v:0.05,lp:1800,at,det:6}); tone(f/2,d,{type:'triangle',v:0.09,at}); });
      [349,440,523,698].forEach(f=>tone(f,2.2,{type:'triangle',v:0.05,a:0.1,at:1.5}));
      noise(2.2,{type:'bandpass',f:1500,q:0.6,v:0.07,a:0.6,at:1.4});
    },
  };

  function play(name, dur){
    if(muted || vol<=0) return;
    const a=ensure(); if(!a || a.state!=='running') return;
    const fn=S[name]; if(!fn) return;
    try{ fn(dur); }catch(e){ console.warn('sonido',name,e); }
  }

  return { play, setVolume, setMuted, getVolume:()=>vol, isMuted:()=>muted, unlock };
})();
