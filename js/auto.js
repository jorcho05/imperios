'use strict';
/* Decisiones automáticas SOLO para jugadores desconectados (no hay IA rival):
   el anfitrión las usa para que la partida no se quede parada esperando a alguien que se ha ido. */
const Auto = (function(){
  const U=Util, prob=U.prob;
  // descarta primero de lo que más tiene
  function discard(pi,n){
    const res=Object.assign({},G.players[pi].res), out={};
    for(let i=0;i<n;i++){ const r=RES.reduce((a,b)=>res[a]>=res[b]?a:b); if(res[r]<=0) break; res[r]--; out[r]=(out[r]||0)+1; }
    return out;
  }
  // el ladrón va al territorio rival más productivo
  function chooseBlock(pi){
    let best=-1, bs=-1;
    for(let c=0;c<G.cs.length;c++){
      if(c===G.blocked) continue; const st=G.cs[c]; if(st.owner===pi) continue;
      const s=prob(st.num)*(st.city?2:1)*(st.owner>=0?1:0.05)+Math.random()*0.001;
      if(s>bs){ bs=s; best=c; }
    }
    if(best<0) best=G.cs.findIndex((s,i)=>i!==G.blocked);
    return best;
  }
  // colocación inicial: un territorio libre con buen número
  function choosePlacement(pi){
    const cands=Game.freeCountries(); if(!cands.length) return -1;
    return U.maxBy(cands,c=>prob(G.cs[c].num)*36+Math.random());
  }
  // respuesta automática a lo que la partida espera de un jugador ausente
  function inputFor(w, pi){
    switch(w.k){
      case 'place': return {k:'place', c:choosePlacement(pi)};
      case 'roll': return {k:'roll'};
      case 'main': return {k:'end'};
      case 'discard': return {k:'discard', sel:discard(pi, w.need[pi]||0)};
      case 'block': return {k:'block', c:chooseBlock(pi)};
      case 'reply': return {k:'reply', ok:false};
    }
    return null;
  }
  return { discard, chooseBlock, choosePlacement, inputFor };
})();
