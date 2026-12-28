'use strict';
/* Arranque */
window.addEventListener('load', ()=>{
  setTimeout(()=>{
    try{
      window.MAP = MapGen.build();
    }catch(e){
      console.error(e);
      document.querySelector('#loading .ld-sub').textContent='Error al generar el mapa: '+e.message;
      return;
    }
    R.init(); FX.init(); UI.init();
    document.getElementById('loading').classList.add('hidden');
    UI.showMenu();
    // avisar antes de cerrar la pestaña en mitad de una partida
    window.addEventListener('beforeunload',e=>{ if(Net.inGame() && G && G.phase!=='over'){ e.preventDefault(); e.returnValue=''; } });
  }, 40);
});
