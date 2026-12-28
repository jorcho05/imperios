'use strict';
// Utilidades comunes
const Util = (function(){
  const D2R = Math.PI/180;
  function clamp(v,a,b){ return v<a?a:(v>b?b:v); }
  function clamp01(v){ return v<0?0:(v>1?1:v); }
  function seg(p,a,b){ return clamp01((p-a)/(b-a)); }
  function easeOut(t){ return 1-Math.pow(1-t,3); }
  function easeIn(t){ return t*t*t; }
  function easeInOut(t){ return t<0.5? 4*t*t*t : 1-Math.pow(-2*t+2,3)/2; }
  function smooth(t){ return t*t*(3-2*t); }
  function bounce(t){
    const n1=7.5625, d1=2.75;
    if(t<1/d1) return n1*t*t;
    if(t<2/d1){ t-=1.5/d1; return n1*t*t+0.75; }
    if(t<2.5/d1){ t-=2.25/d1; return n1*t*t+0.9375; }
    t-=2.625/d1; return n1*t*t+0.984375;
  }
  function backOut(t){ const c1=1.70158, c3=c1+1; return 1+c3*Math.pow(t-1,3)+c1*Math.pow(t-1,2); }
  function hexToRgb(h){
    h=h.replace('#','');
    if(h.length===3) h=h.split('').map(c=>c+c).join('');
    const n=parseInt(h,16); return [(n>>16)&255,(n>>8)&255,n&255];
  }
  function rgbToHex(r,g,b){ return '#'+[r,g,b].map(v=>Math.round(clamp(v,0,255)).toString(16).padStart(2,'0')).join(''); }
  const shadeCache = new Map();
  // amt >0 aclara hacia blanco, <0 oscurece hacia negro
  function shade(hex, amt){
    const key=hex+'|'+amt; const c=shadeCache.get(key); if(c) return c;
    const [r,g,b]=hexToRgb(hex); let out;
    if(amt>=0) out=rgbToHex(r+(255-r)*amt, g+(255-g)*amt, b+(255-b)*amt);
    else out=rgbToHex(r*(1+amt), g*(1+amt), b*(1+amt));
    shadeCache.set(key,out); return out;
  }
  function mix(a,b,t){
    const A=hexToRgb(a), B=hexToRgb(b);
    return rgbToHex(A[0]+(B[0]-A[0])*t, A[1]+(B[1]-A[1])*t, A[2]+(B[2]-A[2])*t);
  }
  function rgba(hex,a){ const [r,g,b]=hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; }
  function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
  function esc(s){ return String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function rnd(a,b){ return a+Math.random()*(b-a); }
  function irnd(a,b){ return a+Math.floor(Math.random()*(b-a+1)); }
  function shuffle(arr){ for(let i=arr.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [arr[i],arr[j]]=[arr[j],arr[i]]; } return arr; }
  function maxBy(arr, f){ let best=null, bv=-Infinity; for(const x of arr){ const v=f(x); if(v>bv){ bv=v; best=x; } } return best; }
  function d6(){ return 1+Math.floor(Math.random()*6); }
  function prob(n){ return n? (6-Math.abs(7-n))/36 : 0; }
  return {D2R,clamp,clamp01,seg,easeOut,easeIn,easeInOut,smooth,bounce,backOut,hexToRgb,rgbToHex,shade,mix,rgba,wait,esc,rnd,irnd,shuffle,maxBy,d6,prob};
})();
